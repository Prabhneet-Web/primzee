"""Suppliers, the bills they send and what's paid to them. A supplier is owed the cost of the stock they delivered
(Receive stock with a supplier and cost) plus their bills, less what's been paid; that's account 2500 in the books."""

from collections import defaultdict
from datetime import date
from decimal import Decimal

from django.db import transaction
from django.db.models import F, Max, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from accounting.locks import ensure_open, ensure_unmatched, not_future
from accounting.models import Bill, ExpenseCategory, PaidFrom, Supplier, SupplierPayment
from accounting.views import READ, WRITE, _range, money, tagged
from administration.staff import StaffView, audit
from core.errors import ApiError
from inventory.models import InventoryMovement

ZERO = Decimal("0")


def _received(supplier_ids=None) -> dict[int, Decimal]:
    """supplier id -> the cost of the stock they delivered (receipts valued at delivery, owed to them)."""
    rows = InventoryMovement.objects.filter(
        movement_type="receipt", supplier__isnull=False, unit_cost__isnull=False, cost_added_later=False
    )
    if supplier_ids is not None:
        rows = rows.filter(supplier__in=supplier_ids)
    return {
        r["supplier"]: r["v"] for r in rows.values("supplier").annotate(v=Sum(F("quantity_delta") * F("unit_cost")))
    }


def _bill_paid() -> dict[int, Decimal]:
    return {
        r["bill"]: r["n"]
        for r in SupplierPayment.objects.filter(bill__isnull=False).values("bill").annotate(n=Sum("amount"))
    }


def bill_status(bill: Bill, paid: Decimal, today: date) -> str:
    if paid >= bill.amount:
        return "paid"
    if bill.due_date and bill.due_date < today:
        return "overdue"
    return "part_paid" if paid > 0 else "unpaid"


# ------------------------------------------------------------------ suppliers


class SupplierSerializer(serializers.ModelSerializer):
    currency_code = serializers.RegexField(
        r"^[A-Z]{3}$", required=False, help_text="What they bill stock in (ISO code, e.g. QAR, USD, EUR)"
    )

    class Meta:
        model = Supplier
        fields = ["id", "name", "contact", "note", "is_active", "currency_code"]
        read_only_fields = ["id"]


class SupplierRow(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    contact = serializers.CharField()
    note = serializers.CharField()
    is_active = serializers.BooleanField()
    currency_code = serializers.CharField()
    stock_received = money()
    billed = money()
    paid = money()
    owed = money(help_text="Stock received plus bills, less payments")
    open_bills = serializers.IntegerField()
    overdue = money(help_text="Unpaid on bills past their due date")
    last_activity = serializers.DateField(allow_null=True)


def _rows(suppliers) -> list[dict]:
    ids = [s.pk for s in suppliers]
    received = _received(ids)
    billed: dict[int, dict] = {
        r["supplier"]: dict(r)
        for r in Bill.objects.filter(supplier__in=ids)
        .values("supplier")
        .annotate(n=Sum("amount"), last=Max("bill_date"))
    }
    paid: dict[int, dict] = {
        r["supplier"]: dict(r)
        for r in SupplierPayment.objects.filter(supplier__in=ids)
        .values("supplier")
        .annotate(n=Sum("amount"), last=Max("paid_on"))
    }
    paid_by_bill, today = _bill_paid(), timezone.localdate()
    open_bills: dict[int, int] = defaultdict(int)
    overdue: dict[int, Decimal] = defaultdict(lambda: ZERO)
    for bill in Bill.objects.filter(supplier__in=ids):
        left = bill.amount - paid_by_bill.get(bill.pk, ZERO)
        if left > 0:
            open_bills[bill.supplier_id] += 1
            if bill.due_date and bill.due_date < today:
                overdue[bill.supplier_id] += left
    out = []
    for s in suppliers:
        r, b, p = received.get(s.pk, ZERO), billed.get(s.pk, {}).get("n") or ZERO, paid.get(s.pk, {}).get("n") or ZERO
        last = [d for d in (billed.get(s.pk, {}).get("last"), paid.get(s.pk, {}).get("last")) if d]
        out.append(
            {
                "id": s.pk,
                "name": s.name,
                "contact": s.contact,
                "note": s.note,
                "is_active": s.is_active,
                "currency_code": s.currency_code,
                "stock_received": r,
                "billed": b,
                "paid": p,
                "owed": r + b - p,
                "open_bills": open_bills[s.pk],
                "overdue": overdue[s.pk],
                "last_activity": max(last) if last else None,
            }
        )
    return out


class SuppliersView(StaffView):
    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(tags=["admin"], responses=SupplierRow(many=True))
    def get(self, request):
        return Response(SupplierRow(_rows(list(Supplier.objects.order_by("-is_active", "name"))), many=True).data)

    @extend_schema(tags=["admin"], request=SupplierSerializer, responses={201: SupplierSerializer})
    def post(self, request):
        data = SupplierSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        supplier = data.save()
        audit(request, "accounts.supplier_create", supplier, {"name": supplier.name})
        return Response(SupplierSerializer(supplier).data, status=201)


class SupplierNamesView(StaffView):
    """Who can be picked as the supplier of a stock delivery (stock staff see names, not balances)."""

    permissions = {"GET": ("inventory.update", READ)}

    @extend_schema(tags=["admin"], responses=SupplierSerializer(many=True))
    def get(self, request):
        return Response(SupplierSerializer(Supplier.objects.filter(is_active=True).order_by("name"), many=True).data)


class StatementLine(serializers.Serializer):
    on = serializers.DateField()
    kind = serializers.ChoiceField(choices=["stock", "bill", "payment"])
    ref = serializers.CharField()
    memo = serializers.CharField()
    amount = money(help_text="+ owed more, - paid")
    balance = money()


class SupplierDetail(serializers.Serializer):
    supplier = SupplierRow()
    statement = StatementLine(many=True)


class SupplierView(StaffView):
    permissions = {"GET": READ, "PUT": WRITE}

    @extend_schema(tags=["admin"], responses=SupplierDetail)
    def get(self, request, supplier_id: int):
        """The supplier with every delivery, bill and payment, oldest first, and what's owed after each."""
        supplier = get_object_or_404(Supplier, pk=supplier_id)
        lines: list[dict] = []
        deliveries: dict[tuple, Decimal] = defaultdict(lambda: ZERO)
        for m in InventoryMovement.objects.filter(
            movement_type="receipt", supplier=supplier, unit_cost__isnull=False, cost_added_later=False
        ):
            deliveries[(timezone.localdate(m.created_at), m.note)] += m.quantity_delta * (m.unit_cost or ZERO)
        for (on, note), value in deliveries.items():
            lines.append({"on": on, "kind": "stock", "ref": note, "memo": _("Stock delivered"), "amount": value})
        for b in supplier.bills.all():
            lines.append(
                {"on": b.bill_date, "kind": "bill", "ref": b.bill_number, "memo": b.description, "amount": b.amount}
            )
        for p in supplier.payments.select_related("bill"):
            ref = p.reference or (p.bill.bill_number if p.bill else "")
            lines.append(
                {"on": p.paid_on, "kind": "payment", "ref": ref, "memo": p.note or _("Payment"), "amount": -p.amount}
            )
        lines.sort(key=lambda x: (x["on"], {"stock": 0, "bill": 1, "payment": 2}[x["kind"]]))
        running = ZERO
        for line in lines:
            running += line["amount"]
            line["balance"] = running
        return Response(SupplierDetail({"supplier": _rows([supplier])[0], "statement": lines}).data)

    @extend_schema(tags=["admin"], request=SupplierSerializer, responses=SupplierSerializer)
    def put(self, request, supplier_id: int):
        supplier = get_object_or_404(Supplier, pk=supplier_id)
        data = SupplierSerializer(supplier, data=request.data)
        data.is_valid(raise_exception=True)
        supplier = data.save()
        audit(request, "accounts.supplier_update", supplier, {"name": supplier.name})
        return Response(SupplierSerializer(supplier).data)


# ------------------------------------------------------------------ bills


class BillSerializer(serializers.ModelSerializer):
    supplier_id = serializers.PrimaryKeyRelatedField(source="supplier", queryset=Supplier.objects.all())
    supplier_name = serializers.CharField(source="supplier.name", read_only=True)
    paid = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()

    class Meta:
        model = Bill
        fields = [
            "id",
            "supplier_id",
            "supplier_name",
            "bill_number",
            "bill_date",
            "due_date",
            "category",
            "description",
            "amount",
            "receipt_url",
            "campaign",
            "paid",
            "status",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]
        extra_kwargs = {"amount": {"min_value": Decimal("0.001")}, "category": {"choices": ExpenseCategory.choices}}

    def _paid(self, bill) -> Decimal:
        cache = self.context.get("paid")
        if cache is None:  # a single bill: look its payments up once
            cache = self.__dict__.setdefault("_paid_map", _bill_paid())
        return cache.get(bill.pk, ZERO)

    def get_paid(self, bill) -> Decimal:
        return self._paid(bill)

    def get_status(self, bill) -> str:
        return bill_status(bill, self._paid(bill), timezone.localdate())

    def validate(self, attrs):
        if attrs["bill_date"] > timezone.localdate():
            raise serializers.ValidationError({"bill_date": _("A bill can't be dated in the future.")})
        if attrs.get("due_date") and attrs["due_date"] < attrs["bill_date"]:
            raise serializers.ValidationError({"due_date": _("The due date can't be before the bill date.")})
        return tagged(attrs, self.instance)


class BillsView(StaffView):
    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("status", str, enum=["open", "all"], description="open (default): not fully paid"),
            OpenApiParameter("supplier", int),
        ],
        responses=BillSerializer(many=True),
    )
    def get(self, request):
        rows = Bill.objects.select_related("supplier").order_by("due_date", "bill_date", "pk")
        if supplier := request.query_params.get("supplier"):
            rows = rows.filter(supplier_id=supplier if supplier.isdigit() else 0)
        paid = _bill_paid()
        bills = list(rows)
        if request.query_params.get("status", "open") == "open":
            bills = [b for b in bills if paid.get(b.pk, ZERO) < b.amount]
        return Response(BillSerializer(bills[:2000], many=True, context={"paid": paid}).data)

    @extend_schema(tags=["admin"], request=BillSerializer, responses={201: BillSerializer})
    def post(self, request):
        data = BillSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        ensure_open(data.validated_data["bill_date"], field="bill_date")
        bill = data.save(created_by=request.user)
        audit(request, "accounts.bill_create", bill, {"amount": str(bill.amount), "supplier": bill.supplier.name})
        return Response(BillSerializer(bill).data, status=201)


class BillView(StaffView):
    permissions = {"PUT": WRITE, "DELETE": WRITE}

    @extend_schema(tags=["admin"], request=BillSerializer, responses=BillSerializer)
    def put(self, request, bill_id: int):
        bill = get_object_or_404(Bill, pk=bill_id)
        data = BillSerializer(bill, data=request.data)
        data.is_valid(raise_exception=True)
        ensure_open(bill.bill_date, data.validated_data["bill_date"], field="bill_date")
        paid = bill.payments.aggregate(n=Sum("amount"))["n"] or ZERO
        if data.validated_data["amount"] < paid:
            raise ApiError(
                "bill_below_paid",
                _("QAR %(paid)s is already paid on this bill; it can't be less than that.") % {"paid": paid},
                fields={"amount": ["below_paid"]},
            )
        if data.validated_data["supplier"] != bill.supplier and paid:
            raise ApiError(
                "bill_has_payments",
                _("This bill has payments; its supplier can't change."),
                fields={"supplier_id": ["paid"]},
            )
        bill = data.save()
        audit(request, "accounts.bill_update", bill, {"amount": str(bill.amount)})
        return Response(BillSerializer(bill).data)

    @extend_schema(tags=["admin"], responses={204: None})
    def delete(self, request, bill_id: int):
        bill = get_object_or_404(Bill, pk=bill_id)
        ensure_open(bill.bill_date, field="bill_date")
        if bill.payments.exists():
            raise ApiError("bill_has_payments", _("This bill has payments. Delete them first."), 409)
        audit(request, "accounts.bill_delete", bill, {"amount": str(bill.amount), "what": bill.description})
        bill.delete()
        return Response(status=204)


# ------------------------------------------------------------------ supplier payments


class SupplierPaymentSerializer(serializers.ModelSerializer):
    supplier_id = serializers.PrimaryKeyRelatedField(source="supplier", queryset=Supplier.objects.all())
    supplier_name = serializers.CharField(source="supplier.name", read_only=True)
    bill_id = serializers.PrimaryKeyRelatedField(
        source="bill", queryset=Bill.objects.all(), required=False, allow_null=True, default=None
    )
    bill_number = serializers.CharField(source="bill.bill_number", read_only=True, default="")

    class Meta:
        model = SupplierPayment
        fields = [
            "id",
            "supplier_id",
            "supplier_name",
            "bill_id",
            "bill_number",
            "paid_on",
            "amount",
            "paid_from",
            "reference",
            "note",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]
        extra_kwargs = {"amount": {"min_value": Decimal("0.001")}, "paid_from": {"choices": PaidFrom.choices}}


class SupplierPaymentsView(StaffView):
    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("from", date), OpenApiParameter("to", date), OpenApiParameter("supplier", int)],
        responses=SupplierPaymentSerializer(many=True),
    )
    def get(self, request):
        start, end = _range(request)
        rows = SupplierPayment.objects.filter(paid_on__gte=start, paid_on__lte=end).select_related("supplier", "bill")
        if supplier := request.query_params.get("supplier"):
            rows = rows.filter(supplier_id=supplier if supplier.isdigit() else 0)
        return Response(SupplierPaymentSerializer(rows.order_by("-paid_on", "-pk"), many=True).data)

    @extend_schema(tags=["admin"], request=SupplierPaymentSerializer, responses={201: SupplierPaymentSerializer})
    def post(self, request):
        data = SupplierPaymentSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        not_future(v["paid_on"], "paid_on")
        ensure_open(v["paid_on"], field="paid_on")
        with transaction.atomic():
            if bill := v.get("bill"):
                bill = Bill.objects.select_for_update().get(pk=bill.pk)
                if bill.supplier_id != v["supplier"].pk:
                    raise ApiError(
                        "bill_other_supplier", _("That bill is from another supplier."), fields={"bill_id": ["other"]}
                    )
                left = bill.amount - (bill.payments.aggregate(n=Sum("amount"))["n"] or ZERO)
                if v["amount"] > left:
                    raise ApiError(
                        "payment_too_big",
                        _("Only QAR %(left)s is left to pay on this bill.") % {"left": left},
                        fields={"amount": ["too_big"]},
                    )
            payment = data.save(created_by=request.user)
        audit(
            request,
            "accounts.supplier_payment_create",
            payment,
            {"amount": str(payment.amount), "supplier": payment.supplier.name},
        )
        return Response(SupplierPaymentSerializer(payment).data, status=201)


class SupplierPaymentView(StaffView):
    permissions = {"DELETE": WRITE}

    @extend_schema(tags=["admin"], responses={204: None})
    def delete(self, request, payment_id: int):
        payment = get_object_or_404(SupplierPayment, pk=payment_id)
        ensure_open(payment.paid_on, field="paid_on")
        ensure_unmatched(f"sp:{payment.pk}")
        audit(request, "accounts.supplier_payment_delete", payment, {"amount": str(payment.amount)})
        payment.delete()
        return Response(status=204)
