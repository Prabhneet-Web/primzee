"""PRIMZEE Admin: Purchase orders. What to order (inventory.purchasing.reorder), supplier prices, and orders from a
draft to sent to received in one or more deliveries (inventory.view to see, inventory.update to change)."""

from decimal import Decimal

from django.db import transaction
from django.db.models import Count, DecimalField, ExpressionWrapper, F, IntegerField, Q, Sum
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_field
from rest_framework import serializers
from rest_framework.response import Response

from accounting.insights import Reorder, reorder
from accounting.models import Supplier
from administration.people import _page
from administration.staff import StaffView, audit
from catalog.models import ExpiryRule, Product, Sku
from content.services import published
from core.errors import ApiError
from core.i18n import localized
from inventory import purchasing
from inventory.models import (
    InventoryMovement,
    PurchaseOrder,
    PurchaseOrderLine,
    PurchaseOrderStatus,
    Shelf,
    SupplierPrice,
    Warehouse,
)

READ, WRITE = "inventory.view", "inventory.update"
SEE_ORDERS = (READ, "reports.finance")  # finance pays for them: what's been ordered is money soon owed


def _orders():
    value = ExpressionWrapper(
        F("lines__quantity") * F("lines__unit_cost"), output_field=DecimalField(max_digits=14, decimal_places=3)
    )
    return PurchaseOrder.objects.select_related("supplier").annotate(
        boxes=Coalesce(Sum("lines__quantity"), 0, output_field=IntegerField()),
        received=Coalesce(Sum("lines__received_quantity"), 0, output_field=IntegerField()),
        value=Coalesce(Sum(value), Decimal(0), output_field=DecimalField(max_digits=14, decimal_places=3)),
        received_value=Coalesce(
            Sum(F("lines__received_quantity") * F("lines__unit_cost")),
            Decimal(0),
            output_field=DecimalField(max_digits=14, decimal_places=3),
        ),
        line_count=Count("lines"),
    )


def _mismatched(rows):
    """Orders whose supplier invoice differs from what arrived by a riyal (or unit) or more."""
    from django.db.models.functions import Abs

    gap = ExpressionWrapper(
        Abs(F("invoice_amount") - F("received_value")), output_field=DecimalField(max_digits=14, decimal_places=3)
    )
    return rows.filter(invoice_amount__isnull=False).annotate(gap=gap).filter(gap__gte=1)


class PurchaseOrderRowSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    number = serializers.CharField()
    supplier_id = serializers.IntegerField()
    supplier = serializers.CharField(source="supplier.name")
    po_status = serializers.CharField()
    expected_on = serializers.DateField(allow_null=True)
    created_at = serializers.DateTimeField()
    sent_at = serializers.DateTimeField(allow_null=True)
    boxes = serializers.IntegerField(help_text="Boxes ordered")
    received = serializers.IntegerField(help_text="Boxes delivered so far")
    value = serializers.DecimalField(
        max_digits=14, decimal_places=3, help_text="What the boxes cost at the order's prices, in its currency"
    )
    currency_code = serializers.CharField()
    late = serializers.SerializerMethodField(help_text="Sent, past its expected date, and not all delivered")

    def get_late(self, po) -> bool:
        late = bool(po.expected_on) and po.expected_on < timezone.localdate()
        return po.po_status in ("sent", "partly_received") and late


class PurchaseOrdersPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = PurchaseOrderRowSerializer(many=True)
    counts = serializers.DictField(child=serializers.IntegerField(), help_text="Orders per status")


class PurchaseLineSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    sku_code = serializers.CharField(source="sku.sku_code")
    product_name = serializers.SerializerMethodField()
    variant_name = serializers.SerializerMethodField()
    item_label = serializers.CharField(source="sku.item_label")
    expiry_rule = serializers.ChoiceField(
        ExpiryRule.choices,
        source="sku.variant.product.category.expiry_rule",
        help_text="Whether a delivery needs a date",
    )
    quantity = serializers.IntegerField()
    received_quantity = serializers.IntegerField()
    unit_cost = serializers.DecimalField(max_digits=14, decimal_places=3)

    def get_product_name(self, line) -> str:
        return localized(line.sku.variant.product, "product_name")

    def get_variant_name(self, line) -> str:
        return localized(line.sku.variant, "variant_name")


class PurchaseDeliverySerializer(serializers.Serializer):
    created_at = serializers.DateTimeField()
    sku_code = serializers.CharField(source="inventory_item.sku.sku_code")
    lot_id = serializers.IntegerField(source="inventory_lot_id")
    lot_number = serializers.CharField(source="inventory_lot.lot_number")
    quantity = serializers.IntegerField(source="quantity_delta")
    landed_cost = serializers.DecimalField(
        max_digits=14, decimal_places=3, allow_null=True, help_text="Shipping and customs, per box"
    )
    by = serializers.EmailField(source="created_by_user.email", allow_null=True, default=None)


class PurchaseOrderSerializer(PurchaseOrderRowSerializer):
    note = serializers.CharField()
    exchange_rate = serializers.DecimalField(
        source="rate", max_digits=12, decimal_places=6, allow_null=True, help_text="QAR for one unit of its currency"
    )
    received_value = serializers.DecimalField(
        max_digits=14, decimal_places=3, help_text="What arrived, at the order's prices, in its currency"
    )
    invoice_number = serializers.CharField()
    invoice_date = serializers.DateField(allow_null=True)
    invoice_amount = serializers.DecimalField(max_digits=14, decimal_places=3, allow_null=True)
    invoice_difference = serializers.SerializerMethodField(
        help_text="Invoice less what arrived (positive: billed for more than arrived); null until an invoice is in"
    )

    def get_invoice_difference(self, po) -> Decimal | None:
        return None if po.invoice_amount is None else po.invoice_amount - po.received_value

    supplier_contact = serializers.CharField(source="supplier.contact")
    closed_at = serializers.DateTimeField(allow_null=True)
    created_by = serializers.EmailField(source="created_by.email", allow_null=True, default=None)
    lines = serializers.SerializerMethodField()
    deliveries = serializers.SerializerMethodField(help_text="Boxes received against it, newest first")

    @extend_schema_field(PurchaseLineSerializer(many=True))
    def get_lines(self, po) -> list[dict]:
        lines = po.lines.select_related("sku__variant__product__category")
        return list(PurchaseLineSerializer(lines.order_by("sku__sku_code"), many=True).data)

    @extend_schema_field(PurchaseDeliverySerializer(many=True))
    def get_deliveries(self, po) -> list[dict]:
        rows = InventoryMovement.objects.filter(
            reference_type="purchase_order", reference_id=po.pk, movement_type="receipt"
        ).select_related("inventory_item__sku", "inventory_lot", "created_by_user")
        return list(PurchaseDeliverySerializer(rows.order_by("-created_at", "-pk"), many=True).data)


def _order(po_id: int) -> PurchaseOrder:
    return get_object_or_404(_orders(), pk=po_id)


def _skus(codes: set[str]) -> dict[str, Sku]:
    found = {s.sku_code: s for s in Sku.objects.filter(sku_code__in=codes).select_related("variant__product")}
    unknown = sorted(codes - set(found))
    if unknown:
        raise ApiError(
            "unknown_sku",
            _("No item has the code %(codes)s.") % {"codes": ", ".join(unknown)},
            fields={c: ["unknown"] for c in unknown},
        )
    return found


class PurchaseLineInput(serializers.Serializer):
    sku_code = serializers.CharField(max_length=60)
    quantity = serializers.IntegerField(min_value=1, max_value=100000)
    unit_cost = serializers.DecimalField(
        max_digits=14,
        decimal_places=3,
        min_value=Decimal(0),
        required=False,
        help_text="Leave out to use the supplier's price",
    )


def _unique(lines: list[dict]) -> list[dict]:
    if len({x["sku_code"] for x in lines}) != len(lines):
        raise serializers.ValidationError(_("Each item once: add the boxes up on one line."))
    return lines


class PurchaseOrderInput(serializers.Serializer):
    supplier_id = serializers.PrimaryKeyRelatedField(queryset=Supplier.objects.filter(is_active=True))
    lines = serializers.ListField(child=PurchaseLineInput(), max_length=500, required=False, default=list)
    expected_on = serializers.DateField(required=False, allow_null=True)
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")

    def validate_lines(self, lines):
        return _unique(lines)


class OrdersView(StaffView):
    """Purchase orders, newest first; late ones (sent, past their expected date) can be listed alone."""

    permissions = {"GET": SEE_ORDERS, "POST": WRITE}

    @extend_schema(
        tags=["admin"],
        operation_id="admin_purchase_orders_list",
        parameters=[
            OpenApiParameter("status", str, enum=[*PurchaseOrderStatus.values, "open", "late", "mismatch"]),
            OpenApiParameter("q", str, description="Order number (PO-00012) or supplier"),
            OpenApiParameter("page", int),
        ],
        responses=PurchaseOrdersPage,
    )
    def get(self, request):
        rows = _orders()
        p = request.query_params
        status = p.get("status", "")
        if status in PurchaseOrderStatus.values:
            rows = rows.filter(po_status=status)
        elif status == "open":
            rows = rows.filter(po_status__in=("draft", "sent", "partly_received"))
        elif status == "late":
            rows = rows.filter(po_status__in=("sent", "partly_received"), expected_on__lt=timezone.localdate())
        elif status == "mismatch":
            rows = _mismatched(rows)
        if q := p.get("q", "").strip():
            digits = q.upper().removeprefix("PO-").lstrip("0")
            rows = rows.filter(Q(supplier__name__icontains=q) | (Q(pk=int(digits)) if digits.isdigit() else Q()))
        page = _page(rows.order_by("-created_at", "-pk"), request, self, PurchaseOrderRowSerializer)
        page.data["counts"] = dict(
            PurchaseOrder.objects.values_list("po_status").annotate(n=Count("pk")).values_list("po_status", "n")
        )
        return page

    @extend_schema(tags=["admin"], request=PurchaseOrderInput, responses={201: PurchaseOrderSerializer})
    def post(self, request):
        data = PurchaseOrderInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        skus = _skus({x["sku_code"] for x in v["lines"]})
        with transaction.atomic():
            po = purchasing.draft(
                v["supplier_id"].pk, [(skus[x["sku_code"]], x["quantity"]) for x in v["lines"]], request.user
            )
            if v.get("expected_on") is not None or v["note"]:
                po.expected_on = v.get("expected_on") or po.expected_on
                po.note = v["note"]
                po.save(update_fields=["expected_on", "note"])
            for x in v["lines"]:
                if "unit_cost" in x:
                    po.lines.filter(sku=skus[x["sku_code"]]).update(unit_cost=x["unit_cost"])
        audit(request, "purchase_order.create", po, {"lines": len(v["lines"])})
        return Response(PurchaseOrderSerializer(_order(po.pk)).data, status=201)


class PurchaseOrderEdit(serializers.Serializer):
    lines = serializers.ListField(child=PurchaseLineInput(), max_length=500)
    expected_on = serializers.DateField(allow_null=True)
    note = serializers.CharField(max_length=255, allow_blank=True)
    exchange_rate = serializers.DecimalField(
        max_digits=12,
        decimal_places=6,
        min_value=Decimal("0.000001"),
        required=False,
        allow_null=True,
        help_text="QAR for one unit of the order's currency (ignored for QAR orders)",
    )

    def validate_lines(self, lines):
        return _unique(lines)


def _draft(po: PurchaseOrder) -> PurchaseOrder:
    if po.po_status != "draft":
        raise ApiError(
            "order_not_draft",
            _("%(po)s has been sent, so it can't be changed. Close it and make a new one.") % {"po": po.number},
            409,
        )
    return po


class OrderView(StaffView):
    """One order. A draft can be changed (its lines replaced) or deleted; after sending it's only received or closed."""

    permissions = {"GET": SEE_ORDERS, "PUT": WRITE, "DELETE": WRITE}

    @extend_schema(tags=["admin"], responses=PurchaseOrderSerializer)
    def get(self, request, po_id: int):
        return Response(PurchaseOrderSerializer(_order(po_id)).data)

    @extend_schema(tags=["admin"], request=PurchaseOrderEdit, responses=PurchaseOrderSerializer)
    def put(self, request, po_id: int):
        data = PurchaseOrderEdit(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        with transaction.atomic():
            po = _draft(get_object_or_404(PurchaseOrder.objects.select_for_update(), pk=po_id))
            skus = _skus({x["sku_code"] for x in v["lines"]})
            kept = {line.sku_id: line for line in po.lines.all()}
            po.lines.exclude(sku__in=[s.pk for s in skus.values()]).delete()
            for x in v["lines"]:
                sku = skus[x["sku_code"]]
                cost = x.get("unit_cost")
                if cost is None:
                    cost = kept[sku.pk].unit_cost if sku.pk in kept else purchasing._line_cost(sku, po.supplier_id)
                PurchaseOrderLine.objects.update_or_create(
                    purchase_order=po, sku=sku, defaults={"quantity": x["quantity"], "unit_cost": cost}
                )
            po.expected_on, po.note = v["expected_on"], v["note"]
            if po.currency_code != "QAR" and v.get("exchange_rate"):
                po.exchange_rate = v["exchange_rate"]
            po.save(update_fields=["expected_on", "note", "exchange_rate"])
        audit(request, "purchase_order.update", po, {"lines": len(v["lines"])})
        return Response(PurchaseOrderSerializer(_order(po_id)).data)

    @extend_schema(tags=["admin"], responses={204: None})
    def delete(self, request, po_id: int):
        po = _draft(get_object_or_404(PurchaseOrder, pk=po_id))
        audit(request, "purchase_order.delete", po, {"number": po.number, "name": po.number})
        po.delete()
        return Response(status=204)


class SendView(StaffView):
    """A draft is final: it goes to the supplier (print it, or copy it into WhatsApp) and waits for the boxes."""

    permissions = {"POST": WRITE}

    @extend_schema(tags=["admin"], request=None, responses=PurchaseOrderSerializer)
    def post(self, request, po_id: int):
        with transaction.atomic():
            po = _draft(get_object_or_404(PurchaseOrder.objects.select_for_update(), pk=po_id))
            if not po.lines.exists():
                raise ApiError("order_empty", _("Add the boxes to order before sending it."), 409)
            if po.rate is None:
                raise ApiError(
                    "exchange_rate_needed",
                    _("Enter the exchange rate first: QAR for one %(currency)s.") % {"currency": po.currency_code},
                    409,
                    fields={"exchange_rate": ["required"]},
                )
            po.po_status, po.sent_at = "sent", timezone.now()
            products = po.lines.values_list("sku__variant__product_id", flat=True)
            po.expected_on = po.expected_on or purchasing.expected(po.supplier_id, products)  # staff's date wins
            po.save(update_fields=["po_status", "sent_at", "expected_on"])
        audit(request, "purchase_order.send", po)
        return Response(PurchaseOrderSerializer(_order(po_id)).data)


class CloseView(StaffView):
    """Nothing more is coming: cancelled if nothing arrived, else received as it stands."""

    permissions = {"POST": WRITE}

    @extend_schema(tags=["admin"], request=None, responses=PurchaseOrderSerializer)
    def post(self, request, po_id: int):
        with transaction.atomic():
            po = purchasing.close(get_object_or_404(PurchaseOrder.objects.select_for_update(), pk=po_id))
        audit(request, "purchase_order.close", po, {"status": po.po_status})
        return Response(PurchaseOrderSerializer(_order(po_id)).data)


class InvoiceInput(serializers.Serializer):
    invoice_number = serializers.CharField(max_length=60, allow_blank=True)
    invoice_date = serializers.DateField(allow_null=True)
    invoice_amount = serializers.DecimalField(
        max_digits=14, decimal_places=3, min_value=Decimal(0), allow_null=True, help_text="In the order's currency"
    )


class InvoiceView(StaffView):
    """The supplier's invoice for an order, checked against what arrived (finance or stock staff enter it)."""

    permissions = {"PUT": (WRITE, "accounts.manage")}

    @extend_schema(tags=["admin"], request=InvoiceInput, responses=PurchaseOrderSerializer)
    def put(self, request, po_id: int):
        po = get_object_or_404(PurchaseOrder, pk=po_id)
        if po.po_status in ("draft", "cancelled"):
            raise ApiError(
                "order_not_sent", _("%(po)s hasn't been sent, so there's no invoice for it.") % {"po": po.number}, 409
            )
        data = InvoiceInput(data=request.data)
        data.is_valid(raise_exception=True)
        for k, v in data.validated_data.items():
            setattr(po, k, v)
        po.save(update_fields=list(data.validated_data))
        audit(request, "purchase_order.invoice", po, {k: str(v) for k, v in data.validated_data.items()})
        return Response(PurchaseOrderSerializer(_order(po_id)).data)


class PurchaseDeliveryLine(serializers.Serializer):
    line_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1, max_value=100000)
    lot_number = serializers.RegexField(
        r"^[A-Za-z0-9._/-]{1,40}$",
        required=False,
        allow_blank=True,
        default="",
        help_text="As printed on the box; only lenses must have one",
    )
    expiry_date = serializers.DateField(
        required=False, allow_null=True, default=None, help_text="Needed when the category's expiry_rule is required"
    )
    shelf_id = serializers.IntegerField(
        required=False, allow_null=True, default=None, help_text="Empty: put away later"
    )


class PurchaseDeliveryInput(serializers.Serializer):
    warehouse_id = serializers.PrimaryKeyRelatedField(
        queryset=Warehouse.objects.filter(is_active=True),
        required=False,
        allow_null=True,
        default=None,
        help_text="Where it was delivered; empty: the first warehouse",
    )
    lines = serializers.ListField(child=PurchaseDeliveryLine(), min_length=1, max_length=500)
    extra_costs = serializers.DecimalField(
        max_digits=14,
        decimal_places=3,
        min_value=Decimal(0),
        required=False,
        default=Decimal(0),
        help_text="Shipping and customs for this delivery, spread over its boxes by value. Record the bill for it "
        "under Accounts with the category Shipping and customs on stock.",
    )
    exchange_rate = serializers.DecimalField(
        max_digits=12,
        decimal_places=6,
        min_value=Decimal("0.000001"),
        required=False,
        allow_null=True,
        help_text="QAR for one unit of the order's currency (ignored for QAR orders)",
    )


class ReceiveView(StaffView):
    """A delivery against the order: every line lands, or none does."""

    permissions = {"POST": WRITE}

    @extend_schema(tags=["admin"], request=PurchaseDeliveryInput, responses={201: PurchaseOrderSerializer})
    def post(self, request, po_id: int):
        data = PurchaseDeliveryInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        shelves = Shelf.objects.in_bulk([x["shelf_id"] for x in v["lines"] if x["shelf_id"]])
        if any(x["shelf_id"] and x["shelf_id"] not in shelves for x in v["lines"]):
            raise ApiError("shelf_not_found", _("A shelf was switched off or removed. Reload and try again."))
        for x in v["lines"]:
            x["shelf"] = shelves.get(x["shelf_id"])
        po = purchasing.receive(
            get_object_or_404(PurchaseOrder, pk=po_id),
            v["lines"],
            v["extra_costs"],
            request.user,
            v.get("exchange_rate"),
            v["warehouse_id"],
        )
        boxes = sum(x["quantity"] for x in v["lines"])
        audit(request, "purchase_order.receive", po, {"boxes": boxes, "extra_costs": str(v["extra_costs"])})
        published("catalog")  # sold-out shades come back on the site
        return Response(PurchaseOrderSerializer(_order(po_id)).data, status=201)


class PlanView(StaffView):
    """What to order: see inventory.purchasing.reorder."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("cover", int, description="Days the stock should last after it arrives")],
        responses=Reorder,
    )
    def get(self, request):
        try:
            cover = min(180, max(14, int(request.query_params.get("cover", 60))))
        except ValueError:
            cover = 60
        return Response(Reorder(reorder(cover)).data)


class PlanPick(serializers.Serializer):
    sku_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1, max_value=100000)


class PlanPicks(serializers.Serializer):
    lines = serializers.ListField(child=PlanPick(), min_length=1, max_length=500)


class FromPlanView(StaffView):
    """Draft orders from the plan's ticked items: one per supplier, at their prices."""

    permissions = {"POST": WRITE}

    @extend_schema(tags=["admin"], request=PlanPicks, responses={201: PurchaseOrderRowSerializer(many=True)})
    def post(self, request):
        data = PlanPicks(data=request.data)
        data.is_valid(raise_exception=True)
        picks = {x["sku_id"]: x["quantity"] for x in data.validated_data["lines"]}
        made = purchasing.from_reorder(picks, request.user)
        for po in made:
            audit(request, "purchase_order.create", po, {"from": "plan"})
        rows = _orders().filter(pk__in=[po.pk for po in made]).order_by("pk")
        return Response(PurchaseOrderRowSerializer(rows, many=True).data, status=201)


# ------------------------------------------------------------------ supplier prices


class SupplierPriceSerializer(serializers.ModelSerializer):
    supplier = serializers.CharField(source="supplier.name", read_only=True)
    currency_code = serializers.CharField(source="supplier.currency_code", read_only=True)
    product_name = serializers.SerializerMethodField()

    class Meta:
        model = SupplierPrice
        fields = [
            "id",
            "supplier_id",
            "supplier",
            "product_id",
            "product_name",
            "currency_code",
            "unit_cost",
            "lead_time_days",
            "min_boxes",
            "supplier_code",
            "updated_at",
        ]

    def get_product_name(self, p) -> str:
        return localized(p.product, "product_name")


class SupplierPriceInput(serializers.Serializer):
    supplier_id = serializers.PrimaryKeyRelatedField(queryset=Supplier.objects.all())
    product_id = serializers.PrimaryKeyRelatedField(queryset=Product.objects.all())
    unit_cost = serializers.DecimalField(max_digits=14, decimal_places=3, min_value=Decimal(0))
    lead_time_days = serializers.IntegerField(min_value=0, max_value=365)
    min_boxes = serializers.IntegerField(min_value=1, max_value=10000)
    supplier_code = serializers.CharField(max_length=60, allow_blank=True, required=False, default="")


class PricedProduct(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()


class SupplierPrices(serializers.Serializer):
    rows = SupplierPriceSerializer(many=True)
    products = PricedProduct(many=True, help_text="Products to price (every one not archived)")


def _prices():
    return SupplierPrice.objects.select_related("supplier", "product")


class PricesView(StaffView):
    """What each supplier charges a box, per product (every shade and power), how long they take, the fewest boxes."""

    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(tags=["admin"], responses=SupplierPrices)
    def get(self, request):
        rows = _prices().order_by("supplier__name", "product__product_name")
        products = Product.objects.exclude(product_status="archived").order_by("product_name")
        return Response(
            SupplierPrices(
                {
                    "rows": rows,
                    "products": [{"id": p.pk, "name": localized(p, "product_name")} for p in products],
                }
            ).data
        )

    @extend_schema(tags=["admin"], request=SupplierPriceInput, responses={201: SupplierPriceSerializer})
    def post(self, request):
        data = SupplierPriceInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = dict(data.validated_data)
        supplier, product = v.pop("supplier_id"), v.pop("product_id")
        price, _made = SupplierPrice.objects.update_or_create(supplier=supplier, product=product, defaults=v)
        audit(request, "supplier_price.save", price, {"unit_cost": str(price.unit_cost)})
        return Response(SupplierPriceSerializer(_prices().get(pk=price.pk)).data, status=201)


class PriceView(StaffView):
    permissions = {"PUT": WRITE, "DELETE": WRITE}

    @extend_schema(tags=["admin"], request=SupplierPriceInput, responses=SupplierPriceSerializer)
    def put(self, request, price_id: int):
        price = get_object_or_404(SupplierPrice, pk=price_id)
        data = SupplierPriceInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = dict(data.validated_data)
        price.supplier, price.product = v.pop("supplier_id"), v.pop("product_id")
        if SupplierPrice.objects.filter(supplier=price.supplier, product=price.product).exclude(pk=price.pk).exists():
            raise ApiError(
                "price_exists",
                _("This supplier already has a price for that product. Change that one instead."),
                409,
                fields={"product_id": ["exists"]},
            )
        for k, value in v.items():
            setattr(price, k, value)
        price.save()
        audit(request, "supplier_price.save", price, {"unit_cost": str(price.unit_cost)})
        return Response(SupplierPriceSerializer(_prices().get(pk=price.pk)).data)

    @extend_schema(tags=["admin"], responses={204: None})
    def delete(self, request, price_id: int):
        price = get_object_or_404(_prices(), pk=price_id)
        audit(
            request, "supplier_price.delete", price, {"name": f"{price.supplier.name} · {price.product.product_name}"}
        )
        price.delete()
        return Response(status=204)
