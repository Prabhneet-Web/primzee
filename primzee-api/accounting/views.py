"""PRIMZEE Admin > Accounts: the books (overview, profit and loss, balance sheet, cash, journal), expenses, money
transfers (courier and gateway payouts, owner money) and batch costs. Reading needs reports.finance; recording needs
accounts.manage. Suppliers and bills, month end and adjustments, and the bank live in their own modules."""

from datetime import date, timedelta
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import Count, Min, OuterRef, Q, Subquery, Sum
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone, translation
from django.utils.translation import gettext as _
from django.utils.translation import ngettext
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from accounting import ledger as books
from accounting.locks import ensure_open, ensure_unmatched, not_future
from accounting.models import BankLine, Expense, Transfer, TransferKind, TransferPayment
from administration import store_settings
from administration.reports import _csv
from administration.staff import StaffView, audit
from catalog.serializers import LocalizedCharField
from core.errors import ApiError
from core.parsers import query_date
from inventory.models import InventoryLot, InventoryMovement
from orders.models import Order
from payments.models import Payment, Refund
from shopping.models import PointsEntry

READ, WRITE = "reports.finance", "accounts.manage"


def money(**kw) -> serializers.DecimalField:
    """A QAR amount in a response (3 decimals: dirhams)."""
    return serializers.DecimalField(max_digits=14, decimal_places=3, **kw)


def _range(request) -> tuple[date, date]:
    """?from&to, default this month so far; up to two years so a year can sit next to the one before."""
    today = timezone.localdate()
    start = query_date(request, "from") or today.replace(day=1)
    end = query_date(request, "to") or today
    if start > end or (end - start).days > 731:
        raise ApiError(
            "invalid_dates", _("Pick a period of up to two years, start before end."), fields={"from": ["invalid"]}
        )
    return start, end


def _month_starts(end: date, count: int) -> list[date]:
    out, d = [], end.replace(day=1)
    for _i in range(count):
        out.append(d)
        d = (d - timedelta(days=1)).replace(day=1)
    return out[::-1]


# ------------------------------------------------------------------ overview


class AccountSerializer(serializers.Serializer):
    code = serializers.CharField()
    name = serializers.CharField()
    type = serializers.CharField()


class AmountLine(serializers.Serializer):
    account = serializers.CharField()
    amount = money()


class PnlSerializer(serializers.Serializer):
    gross_sales = money()
    discounts = money()
    points_used = money()
    returns = money()
    delivery_charges = money()
    net_sales = money()
    cost_of_goods_sold = money()
    stock_written_off = money()
    gross_profit = money()
    gross_margin = serializers.DecimalField(max_digits=6, decimal_places=1, allow_null=True)
    breakage = money(help_text="Expired gift card and credit balances")
    other_income = money()
    expenses = AmountLine(many=True)
    total_expenses = money()
    net_profit = money()


class BalanceSerializer(serializers.Serializer):
    at = serializers.DateField()
    assets = AmountLine(many=True)
    total_assets = money()
    liabilities = AmountLine(many=True)
    total_liabilities = money()
    owner_money = money()
    profit_to_date = money()
    equity = money()
    balanced = serializers.BooleanField()


class CashLine(serializers.Serializer):
    account = serializers.CharField()
    opening = money()
    money_in = money()
    money_out = money()
    closing = money()


class MonthSerializer(serializers.Serializer):
    month = serializers.DateField()
    net_sales = money()
    gross_profit = money()
    expenses = money()
    net_profit = money()


class CheckSerializer(serializers.Serializer):
    code = serializers.CharField()
    level = serializers.ChoiceField(choices=["ok", "info", "warn", "error"])
    title = serializers.CharField()
    detail = serializers.CharField()
    amount = money(allow_null=True)
    count = serializers.IntegerField(allow_null=True)


class OverviewSerializer(serializers.Serializer):
    start = serializers.DateField()
    end = serializers.DateField()
    previous_start = serializers.DateField()
    previous_end = serializers.DateField()
    accounts = AccountSerializer(many=True)
    pnl = PnlSerializer()
    previous_pnl = PnlSerializer()
    balance = BalanceSerializer()
    cash = CashLine(many=True)
    months = MonthSerializer(many=True)
    checks = CheckSerializer(many=True)
    points_outstanding = serializers.IntegerField(help_text="Reward points customers hold")
    points_value = money(help_text="What those points are worth at checkout")
    locked_through = serializers.DateField(allow_null=True, help_text="The books are closed through this day")


def _month_name(day: date) -> str:
    from django.utils import formats

    return formats.date_format(day, "F Y")


LEAD = timedelta(days=90)  # orders are paid when placed: their payments sit at most this long before delivery


def integrity_checks(today: dict, unsettled: list, drift: list) -> list[dict]:
    """Do the books agree with the shop's own records and with the months already closed? `today`: balances now;
    `unsettled` and `drift`: books.unsettled_orders / books.closed_drift, live (Month end) or nightly (overview)."""
    checks: list[dict] = []

    def add(code, level, title, detail="", amount=None, count=None):
        checks.append(
            {"code": code, "level": level, "title": title, "detail": detail, "amount": amount, "count": count}
        )

    t = today
    total = sum(t.values(), books.ZERO)
    add(
        "books_balance",
        "ok" if total == 0 else "error",
        _("Debits equal credits") if total == 0 else _("The books don't balance"),
        _("Every entry is double-sided.") if total == 0 else _("Tell support: an entry is one-sided."),
    )
    off = [r for r in books.reconcile(t) if not r["ok"]]
    add(
        "records_match",
        "error" if off else "ok",
        _("The books don't match the shop's records") if off else _("The books match the shop's records"),
        "; ".join(
            _("%(account)s: books %(books)s, records %(records)s")
            % {"account": _(books.ACCOUNTS[r["account"]][0]), "books": r["books"], "records": r["records"]}
            for r in off
        )
        if off
        else _("Stock at cost, gift cards, wallets and courier cash all agree."),
    )
    spread = t.get("1250", books.ZERO)  # shipping and customs: bills in, spread over received boxes out
    if spread.copy_abs() >= 1:
        add(
            "landed_unbilled" if spread < 0 else "landed_unspread",
            "warn",
            _("Shipping and customs spread over stock without a bill")
            if spread < 0
            else _("Shipping and customs bills not yet spread over stock"),
            _("Add the bill in Bills, with the category Shipping and customs on stock.")
            if spread < 0
            else _("Enter the amount when you receive that delivery against its purchase order."),
            amount=spread.copy_abs(),
        )
    if unsettled:
        add(
            "orders_unsettled",
            "warn",
            _("%(n)s delivered orders were paid more or less than their total") % {"n": len(unsettled)},
            ", ".join(u["order_number"] for u in unsettled[:10]),
            amount=sum((u["difference"] for u in unsettled), books.ZERO),
            count=len(unsettled),
        )
    if drift:
        add(
            "closed_changed",
            "error",
            _("Closed months have changed since they were closed"),
            ", ".join(books.ACCOUNTS.get(d["account"], (d["account"],))[0] for d in drift),
            count=len(drift),
        )
    return checks


def _checks(today_totals: dict, start: date, end: date) -> list[dict]:
    nightly = books.nightly_checks()
    checks = integrity_checks(today_totals, nightly["unsettled"], nightly["drift"])

    def add(code, level, title, detail="", amount=None, count=None):
        checks.append(
            {"code": code, "level": level, "title": title, "detail": detail, "amount": amount, "count": count}
        )

    today = timezone.localdate()
    last_month_end = today.replace(day=1) - timedelta(days=1)
    locked = books.locked_through()
    first = books.first_day() if locked is None else None
    if (locked is not None and locked < last_month_end) or (first is not None and first <= last_month_end):
        add(
            "month_to_close",
            "info",
            _("%(month)s has ended and isn't closed") % {"month": _month_name(last_month_end)},
            _("Check it and close it in Month end, so nothing in it can change."),
        )
    unmatched = BankLine.objects.filter(matched_key="").aggregate(n=Count("pk"), total=Sum("amount"))
    if unmatched["n"]:
        add(
            "bank_unmatched",
            "warn",
            _("%(n)s bank statement lines aren't in the books yet") % {"n": unmatched["n"]},
            _("Match or record them in Bank."),
            count=unmatched["n"],
        )
    uncosted = InventoryLot.objects.filter(quantity_on_hand__gt=0, unit_cost__isnull=True).aggregate(
        n=Count("pk"), boxes=Sum("quantity_on_hand")
    )
    if uncosted["n"]:
        add(
            "lots_without_cost",
            "warn",
            _("%(boxes)s boxes in stock have no cost") % {"boxes": uncosted["boxes"]},
            _("Profit and stock value leave them out. Enter each batch's cost in Stock."),
            count=uncosted["n"],
        )
    sold_uncosted = InventoryMovement.objects.filter(
        movement_type="shipment", unit_cost__isnull=True, created_at__date__gte=start, created_at__date__lte=end
    ).aggregate(n=Count("pk"), boxes=Sum("quantity_delta"))
    if sold_uncosted["n"]:
        add(
            "sales_without_cost",
            "warn",
            _("%(boxes)s boxes sold this period have no cost") % {"boxes": -(sold_uncosted["boxes"] or 0)},
            _("Gross profit is overstated until their batches have a cost."),
            count=sold_uncosted["n"],
        )
    held = _cod_outstanding()
    if held.exists():
        totals = held.aggregate(total=Sum("amount"), oldest=Min("captured_at"), n=Count("pk"))
        days = (timezone.now() - totals["oldest"]).days if totals["oldest"] else 0
        add(
            "cod_with_couriers",
            "warn" if days > 7 else "info",
            _("Couriers hold cash from %(n)s deliveries") % {"n": totals["n"]},
            _("Oldest collected %(days)s days ago. Record the payout when it reaches the bank.") % {"days": days},
            amount=totals["total"],
            count=totals["n"],
        )
    waiting = Refund.objects.filter(refund_status__in=["requested", "processing"]).aggregate(
        n=Count("pk"), total=Sum("refund_amount")
    )
    if waiting["n"]:
        add(
            "refunds_waiting",
            "warn",
            ngettext("%(n)s refund is waiting to be paid", "%(n)s refunds are waiting to be paid", waiting["n"])
            % {"n": waiting["n"]},
            _("Customers are owed this money. Issue them in Refunds."),
            amount=waiting["total"],
            count=waiting["n"],
        )
    stuck = (
        Order.objects.filter(order_status__in=["cancelled", "payment_failed"])
        .annotate(
            paid=Sum("payments__amount", filter=Q(payments__payment_status="captured")),
            refunding=Count("refunds", filter=Q(refunds__refund_status__in=["requested", "processing", "succeeded"])),
        )
        .filter(paid__gt=0, refunding=0)
    )
    if stuck.exists():
        add(
            "cancelled_but_paid",
            "error",
            _("%(n)s cancelled orders still hold the customer's money") % {"n": stuck.count()},
            _("No refund was started. Open each order and refund it."),
            amount=sum((o.paid for o in stuck), books.ZERO),
            count=stuck.count(),
        )
    gateway = today_totals.get("1100", books.ZERO)
    if gateway > 0 and not Transfer.objects.filter(kind="gateway_payout").exists():
        add(
            "gateway_payouts",
            "info",
            _("Card money is shown at the gateway"),
            _("When the gateway pays into your bank, record the payout here so Bank shows it."),
            amount=gateway,
        )
    return checks


def _cod_outstanding():
    """Cash collected on delivery that the courier hasn't paid over. A later refund doesn't change that: it goes to
    the customer from the bank, while the courier still holds the cash."""
    return Payment.objects.filter(
        payment_method="cash_on_delivery",
        payment_status__in=["captured", "partially_refunded", "refunded"],
        captured_at__isnull=False,
        courier_payout__isnull=True,
    )


class OverviewView(StaffView):
    """Everything on the Accounts overview, from one pass over the books."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("from", date), OpenApiParameter("to", date)],
        responses=OverviewSerializer,
    )
    def get(self, request):
        start, end = _range(request)
        span = end - start
        prev_end = start - timedelta(days=1)
        prev_start = prev_end - span
        today = timezone.localdate()
        read = books.Reader(today)  # closed months from cache, the open ones read once
        at_end = read.balances(end)
        balance = books.balance_sheet(end, at_end)
        before = read.balances(start - timedelta(days=1))
        during = read.flows(start, end)
        cash = [
            {
                "account": code,
                "opening": before.get(code, books.ZERO),
                "money_in": during[code][0] if code in during else books.ZERO,
                "money_out": during[code][1] if code in during else books.ZERO,
                "closing": before.get(code, books.ZERO)
                + (during[code][0] - during[code][1] if code in during else books.ZERO),
            }
            for code in ("1000", "1010", "1100", "1110")
        ]
        months = []
        for m in _month_starts(end, 12):
            p = books.profit_and_loss(m, min(books.month_end(m), end), t=read.net(m, min(books.month_end(m), end)))
            months.append(
                {
                    "month": m,
                    "net_sales": p["net_sales"],
                    "gross_profit": p["gross_profit"],
                    "expenses": p["total_expenses"],
                    "net_profit": p["net_profit"],
                }
            )
        points = PointsEntry.objects.aggregate(n=Sum("points"))["n"] or 0
        data = {
            "start": start,
            "end": end,
            "previous_start": prev_start,
            "previous_end": prev_end,
            "accounts": [{"code": c, "name": n, "type": t} for c, (n, t) in books.ACCOUNTS.items()],
            "pnl": books.profit_and_loss(start, end, t=read.net(start, end)),
            "previous_pnl": books.profit_and_loss(prev_start, prev_end, t=read.net(prev_start, prev_end)),
            "balance": balance,
            "cash": cash,
            "months": months,
            "checks": _checks(at_end if end == today else read.balances(today), start, end),
            "points_outstanding": points,
            "points_value": Decimal(points) * Decimal(str(store_settings.get("point_value"))),
            "locked_through": books.locked_through(),
        }
        return Response(OverviewSerializer(data).data)


# ------------------------------------------------------------------ journal


class JournalLine(serializers.Serializer):
    account = serializers.CharField()
    debit = money()
    credit = money()


class JournalEntry(serializers.Serializer):
    on = serializers.DateField()
    kind = serializers.CharField()
    ref = serializers.CharField()
    memo = serializers.CharField()
    key = serializers.CharField(help_text="The record it comes from, e.g. ex:12; adjustments (aj:) can be deleted")
    lines = JournalLine(many=True)


class JournalView(StaffView):
    """Every entry in the period, newest first; ?account narrows to entries touching it. ?export=csv: one row per
    line (date, entry, reference, description, account, debit, credit), for the accountant."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("from", date),
            OpenApiParameter("to", date),
            OpenApiParameter("account", str),
            OpenApiParameter("export", str, enum=["csv"]),
        ],
        responses=JournalEntry(many=True),
    )
    def get(self, request):
        start, end = _range(request)
        account = request.query_params.get("account", "")
        if account and account not in books.ACCOUNTS:
            raise ApiError("unknown_account", _("There's no account %(code)s.") % {"code": account})
        csv = request.query_params.get("export") == "csv"
        with translation.override("en" if csv else translation.get_language()):  # the accountant's file stays English
            entries = [
                e for e in books.journal(start, end) if not account or any(a == account for a, _d, _c in e.lines)
            ]
        if csv:
            rows = [
                [e.on.isoformat(), e.key, e.kind, e.ref, e.memo, a, books.ACCOUNTS[a][0], d or "", c or ""]
                for e in entries
                for a, d, c in e.lines
            ]
            return _csv(
                f"primzee-journal-{start}-{end}",
                [
                    "Date",
                    "Entry ID",
                    "Entry",
                    "Reference",
                    "Description",
                    "Account",
                    "Account name",
                    "Debit (QAR)",
                    "Credit (QAR)",
                ],
                rows,
            )
        payload = [
            {
                "on": e.on,
                "kind": e.kind,
                "ref": e.ref,
                "memo": e.memo,
                "key": e.key,
                "lines": [{"account": a, "debit": d, "credit": c} for a, d, c in e.lines],
            }
            for e in reversed(entries)
        ]
        return Response(JournalEntry(payload, many=True).data)


# ------------------------------------------------------------------ expenses


class ExpenseSerializer(serializers.ModelSerializer):
    created_by = serializers.EmailField(source="created_by.email", read_only=True, allow_null=True, default=None)

    class Meta:
        model = Expense
        fields = [
            "id",
            "spent_on",
            "category",
            "description",
            "vendor",
            "amount",
            "paid_from",
            "receipt_url",
            "campaign",
            "created_by",
            "created_at",
        ]
        read_only_fields = ["id", "created_by", "created_at"]
        extra_kwargs = {"amount": {"min_value": Decimal("0.001")}}

    def validate_spent_on(self, value: date) -> date:
        if value > timezone.localdate():
            raise serializers.ValidationError(_("An expense can't be in the future."))
        return value

    def validate(self, attrs):
        return tagged(attrs, self.instance)


def tagged(attrs: dict, instance=None) -> dict:
    """A campaign belongs to marketing costs only, written the way shoppers' links are kept (lower case)."""
    category = attrs.get("category", getattr(instance, "category", ""))
    if "campaign" in attrs or "category" in attrs:
        attrs["campaign"] = attrs.get("campaign", getattr(instance, "campaign", "")).strip().lower()
        if category != "marketing":
            attrs["campaign"] = ""
    return attrs


class ExpensesView(StaffView):
    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("from", date), OpenApiParameter("to", date), OpenApiParameter("category", str)],
        responses=ExpenseSerializer(many=True),
    )
    def get(self, request):
        start, end = _range(request)
        rows = Expense.objects.filter(spent_on__gte=start, spent_on__lte=end).select_related("created_by")
        if category := request.query_params.get("category"):
            rows = rows.filter(category=category)
        return Response(ExpenseSerializer(rows.order_by("-spent_on", "-pk"), many=True).data)

    @extend_schema(tags=["admin"], request=ExpenseSerializer, responses={201: ExpenseSerializer})
    def post(self, request):
        data = ExpenseSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        ensure_open(data.validated_data["spent_on"], field="spent_on")
        expense = data.save(created_by=request.user)
        audit(
            request, "accounts.expense_create", expense, {"amount": str(expense.amount), "category": expense.category}
        )
        return Response(ExpenseSerializer(expense).data, status=201)


class ExpenseView(StaffView):
    permissions = {"PUT": WRITE, "DELETE": WRITE}

    @extend_schema(tags=["admin"], request=ExpenseSerializer, responses=ExpenseSerializer)
    def put(self, request, expense_id: int):
        expense = get_object_or_404(Expense, pk=expense_id)
        data = ExpenseSerializer(expense, data=request.data)
        data.is_valid(raise_exception=True)
        ensure_open(expense.spent_on, data.validated_data["spent_on"], field="spent_on")
        ensure_unmatched(f"ex:{expense.pk}")
        expense = data.save()
        audit(request, "accounts.expense_update", expense, {"amount": str(expense.amount)})
        return Response(ExpenseSerializer(expense).data)

    @extend_schema(tags=["admin"], responses={204: None})
    def delete(self, request, expense_id: int):
        expense = get_object_or_404(Expense, pk=expense_id)
        ensure_open(expense.spent_on, field="spent_on")
        ensure_unmatched(f"ex:{expense.pk}")
        audit(request, "accounts.expense_delete", expense, {"amount": str(expense.amount), "what": expense.description})
        expense.delete()
        return Response(status=204)


# ------------------------------------------------------------------ transfers and cash with couriers


class TransferSerializer(serializers.ModelSerializer):
    payment_ids = serializers.ListField(
        child=serializers.IntegerField(),
        write_only=True,
        required=False,
        default=list,
        help_text="Courier payouts: the cash-on-delivery collections it covers",
    )
    collected = serializers.SerializerMethodField()
    created_by = serializers.EmailField(source="created_by.email", read_only=True, allow_null=True, default=None)

    class Meta:
        model = Transfer
        fields = [
            "id",
            "kind",
            "occurred_on",
            "amount",
            "fee",
            "carrier_code",
            "reference",
            "note",
            "payment_ids",
            "collected",
            "created_by",
            "created_at",
        ]
        read_only_fields = ["id", "fee", "created_by", "created_at"]

    def get_collected(self, transfer) -> Decimal | None:
        return transfer.lines.aggregate(n=Sum("payment__amount"))["n"]


class TransferInput(serializers.Serializer):
    kind = serializers.ChoiceField(choices=TransferKind.choices)
    occurred_on = serializers.DateField()
    amount = serializers.DecimalField(
        max_digits=12, decimal_places=3, min_value=Decimal("0.001"), help_text="What reached (or left) the bank"
    )
    fee = serializers.DecimalField(
        max_digits=12,
        decimal_places=3,
        min_value=Decimal("0"),
        required=False,
        default=Decimal("0"),
        help_text="Gateway payouts: what the gateway kept",
    )
    carrier_code = serializers.CharField(max_length=30, required=False, allow_blank=True, default="")
    reference = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    payment_ids = serializers.ListField(child=serializers.IntegerField(), required=False, default=list, max_length=2000)


class TransfersView(StaffView):
    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("from", date), OpenApiParameter("to", date)],
        responses=TransferSerializer(many=True),
    )
    def get(self, request):
        start, end = _range(request)
        rows = Transfer.objects.filter(occurred_on__gte=start, occurred_on__lte=end).select_related("created_by")
        return Response(TransferSerializer(rows.order_by("-occurred_on", "-pk"), many=True).data)

    @extend_schema(tags=["admin"], request=TransferInput, responses={201: TransferSerializer})
    def post(self, request):
        data = TransferInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        not_future(v["occurred_on"], "occurred_on")
        ensure_open(v["occurred_on"], field="occurred_on")
        with transaction.atomic():
            fee = v["fee"] if v["kind"] == "gateway_payout" else Decimal("0")
            payments: list[Payment] = []
            if v["kind"] == "cod_payout":
                payments = list(_cod_outstanding().select_for_update(of=("self",)).filter(pk__in=v["payment_ids"]))
                if not payments or len(payments) != len(set(v["payment_ids"])):
                    raise ApiError(
                        "collections_unavailable",
                        _("Pick cash-on-delivery collections that haven't been paid over yet."),
                        fields={"payment_ids": ["unavailable"]},
                    )
                collected = sum((p.amount for p in payments), Decimal("0"))
                if v["amount"] > collected:
                    raise ApiError(
                        "payout_too_big",
                        _("The courier paid more than these deliveries collected (QAR %(n)s). Check the amount.")
                        % {"n": collected},
                        fields={"amount": ["too_big"]},
                    )
                fee = collected - v["amount"]  # what the courier kept
            transfer = Transfer.objects.create(
                kind=v["kind"],
                occurred_on=v["occurred_on"],
                amount=v["amount"],
                fee=fee,
                carrier_code=v["carrier_code"],
                reference=v["reference"],
                note=v["note"],
                created_by=request.user,
            )
            try:  # two payouts racing for the same collection: the database keeps one
                with transaction.atomic():
                    TransferPayment.objects.bulk_create(
                        [TransferPayment(transfer=transfer, payment=p) for p in payments]
                    )
            except IntegrityError:
                raise ApiError(
                    "collections_unavailable",
                    _("Pick cash-on-delivery collections that haven't been paid over yet."),
                    fields={"payment_ids": ["unavailable"]},
                ) from None
        audit(
            request,
            "accounts.transfer_create",
            transfer,
            {"kind": transfer.kind, "amount": str(transfer.amount), "fee": str(fee)},
        )
        return Response(TransferSerializer(transfer).data, status=201)


class TransferView(StaffView):
    permissions = {"DELETE": WRITE}

    @extend_schema(tags=["admin"], responses={204: None})
    def delete(self, request, transfer_id: int):
        transfer = get_object_or_404(Transfer, pk=transfer_id)
        ensure_open(transfer.occurred_on, field="occurred_on")
        ensure_unmatched(f"tr:{transfer.pk}")
        audit(request, "accounts.transfer_delete", transfer, {"kind": transfer.kind, "amount": str(transfer.amount)})
        transfer.delete()  # its collections are free to be paid over again
        return Response(status=204)


class CollectionSerializer(serializers.Serializer):
    payment_id = serializers.IntegerField(source="pk")
    order_number = serializers.CharField(source="order.order_number")
    amount = money()
    collected_on = serializers.DateTimeField(source="captured_at")
    carrier_code = serializers.SerializerMethodField()

    def get_carrier_code(self, payment) -> str:
        shipment = payment.order.shipments.exclude(carrier_code="").first() if payment.order else None
        return shipment.carrier_code if shipment else ""


class LotCostSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    lot_number = serializers.CharField()
    expiry_date = serializers.DateField()
    quantity_on_hand = serializers.IntegerField()
    unit_cost = money(allow_null=True)
    sold = serializers.IntegerField(help_text="Boxes shipped from it so far")
    sold_without_cost = serializers.IntegerField(help_text="Boxes already shipped from it with no cost")
    received_on = serializers.DateTimeField(source="created_at")
    sku_code = serializers.CharField(source="inventory_item.sku.sku_code")
    product_name = LocalizedCharField(source="inventory_item.sku.variant.product.product_name")
    variant_name = LocalizedCharField(source="inventory_item.sku.variant.variant_name")


class LotCostsView(StaffView):
    """Batches and their box cost, so finance can fill in or correct costs in one place. ?show=missing (default):
    batches with no cost that still hold stock or already sold boxes; ?show=all: every batch that has moved."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("show", str, enum=["missing", "all"])],
        responses=LotCostSerializer(many=True),
    )
    def get(self, request):
        def shipped(**extra):
            return (
                Coalesce(
                    Subquery(
                        InventoryMovement.objects.filter(
                            inventory_lot=OuterRef("pk"), movement_type="shipment", **extra
                        )
                        .values("inventory_lot")
                        .annotate(boxes=Sum("quantity_delta"))
                        .values("boxes")
                    ),
                    0,
                )
                * -1
            )

        lots = InventoryLot.objects.annotate(sold=shipped(), sold_without_cost=shipped(unit_cost__isnull=True))
        if request.query_params.get("show", "missing") == "all":
            lots = lots.filter(Q(quantity_on_hand__gt=0) | Q(sold__gt=0))
        else:
            lots = lots.filter(unit_cost__isnull=True).filter(Q(quantity_on_hand__gt=0) | Q(sold_without_cost__gt=0))
        lots = lots.select_related("inventory_item__sku__variant__product").order_by("created_at", "pk")
        batch: dict[tuple[int, str], InventoryLot] = {}  # one row per batch: its shelves and warehouses added up
        for lot in lots[:3000]:
            first = batch.setdefault((lot.inventory_item.sku_id, lot.lot_number), lot)
            if first is not lot:
                first.quantity_on_hand += lot.quantity_on_hand
                first.sold += lot.sold  # type: ignore[attr-defined]
                first.sold_without_cost += lot.sold_without_cost  # type: ignore[attr-defined]
        return Response(LotCostSerializer(batch.values(), many=True).data)


class CodOutstandingView(StaffView):
    """Cash couriers collected on delivery and haven't paid over yet, oldest first."""

    permissions = {"GET": READ}

    @extend_schema(tags=["admin"], responses=CollectionSerializer(many=True))
    def get(self, request):
        rows = _cod_outstanding().select_related("order").prefetch_related("order__shipments").order_by("captured_at")
        return Response(CollectionSerializer(rows[:2000], many=True).data)
