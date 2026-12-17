"""PRIMZEE Admin, inventory: stock per SKU, lots and expiry, receiving deliveries, adjustments, the ledger."""

from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Count, F, Max, OuterRef, Q, Subquery, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_field
from rest_framework import serializers
from rest_framework.response import Response

from accounting.models import Supplier
from administration import store_settings
from administration.reports import _csv
from administration.staff import StaffView, audit, permission_codes
from administration.store import ListChoiceSerializer
from administration.warehouses import per_row
from catalog.models import ExpiryRule, Sku
from catalog.serializers import LocalizedCharField, attribute_value
from content.services import published
from core.errors import ApiError
from core.i18n import localized
from core.pagination import PagePagination
from core.parsers import query_int
from inventory import services as stock
from inventory.models import WALK, InventoryItem, InventoryLot, InventoryMovement, PriceMarkdown, Shelf, Warehouse

READ, WRITE = "inventory.view", "inventory.update"


def _skus(warehouse_id: int | None = None):
    """Stock per item, in all warehouses or one. Subqueries: joining items and lots would multiply the sums."""
    items = InventoryItem.objects.all()
    lots = InventoryLot.objects.filter(quantity_on_hand__gt=0)
    if warehouse_id:
        items, lots = items.filter(warehouse_id=warehouse_id), lots.filter(inventory_item__warehouse_id=warehouse_id)
    return (
        Sku.objects.select_related("variant__product__category")
        .prefetch_related("attribute_values__attribute", "attribute_values__option")
        .annotate(
            on_hand=per_row(items, "sku", Sum("quantity_on_hand")),
            reserved=per_row(items, "sku", Sum("quantity_reserved")),
            reorder_level=per_row(InventoryItem.objects.all(), "sku", Max("reorder_level")),
            lot_count=per_row(lots, "inventory_item__sku", Count("lot_number", distinct=True)),
            next_expiry=Subquery(
                lots.filter(inventory_item__sku=OuterRef("pk")).order_by("expiry_date").values("expiry_date")[:1]
            ),
        )
        .annotate(available=F("on_hand") - F("reserved"))
    )


class PlaceSerializer(serializers.Serializer):
    warehouse_id = serializers.IntegerField(source="inventory_item.warehouse_id")
    shelf_id = serializers.IntegerField(allow_null=True)
    shelf_code = serializers.CharField(source="shelf.code", allow_null=True, default=None)
    boxes = serializers.IntegerField(source="quantity_on_hand")


def _places(sku_ids, warehouse_id: int | None = None) -> dict[int, list]:
    """Where each item's boxes sit: shelf by shelf, in walking order (no shelf last)."""
    lots = InventoryLot.objects.filter(inventory_item__sku_id__in=sku_ids, quantity_on_hand__gt=0)
    if warehouse_id:
        lots = lots.filter(inventory_item__warehouse_id=warehouse_id)
    out: dict[int, list] = {}
    for lot in lots.select_related("inventory_item", "shelf").order_by("inventory_item__warehouse_id", *WALK):
        out.setdefault(lot.inventory_item.sku_id, []).append(lot)
    return out


class StockRowSerializer(serializers.Serializer):
    sku_code = serializers.CharField()
    barcode = serializers.CharField(allow_null=True)
    product_id = serializers.IntegerField(source="variant.product_id")
    product_name = LocalizedCharField(source="variant.product.product_name")
    variant_name = LocalizedCharField(source="variant.variant_name")
    item_label = serializers.CharField()
    expiry_rule = serializers.ChoiceField(
        ExpiryRule.choices, source="variant.product.category.expiry_rule", help_text="Whether a delivery needs a date"
    )
    attributes = serializers.SerializerMethodField()
    on_hand = serializers.IntegerField()
    reserved = serializers.IntegerField()
    available = serializers.IntegerField()
    reorder_level = serializers.IntegerField()
    lot_count = serializers.IntegerField()
    next_expiry = serializers.DateField(allow_null=True)
    places = serializers.SerializerMethodField(help_text="Where its boxes are: shelf by shelf, no shelf last")

    @extend_schema_field({"type": "object", "additionalProperties": {"type": "string"}})
    def get_attributes(self, sku) -> dict[str, str]:
        return {r.attribute.attribute_code: attribute_value(r)[0] for r in sku.attribute_values.all()}

    @extend_schema_field(PlaceSerializer(many=True))
    def get_places(self, sku) -> list[dict]:
        return list(PlaceSerializer(self.context.get("places", {}).get(sku.pk, []), many=True).data)


class StockPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = StockRowSerializer(many=True)


class StockView(StaffView):
    """Stock per SKU (all warehouses). `code` finds one SKU by its code or barcode (scanner input)."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        operation_id="admin_inventory_list",
        parameters=[
            OpenApiParameter("q", str, description="Product, shade or SKU"),
            OpenApiParameter("code", str, description="Exact SKU code or barcode"),
            OpenApiParameter("low", bool, description="Only SKUs at or below their reorder level"),
            OpenApiParameter("warehouse", int, description="Stock in this warehouse only"),
            OpenApiParameter("page", int),
            OpenApiParameter("page_size", int),
        ],
        responses=StockPage,
    )
    def get(self, request):
        p = request.query_params
        warehouse = query_int(request, "warehouse", 0, 10**9) or None
        skus = _skus(warehouse).order_by("variant__product__product_name", "variant__sort_order", "sku_code")
        if code := p.get("code", "").strip():
            skus = skus.filter(Q(sku_code__iexact=code) | Q(barcode=code))
        if q := p.get("q", "").strip():
            skus = skus.filter(
                Q(variant__product__product_name__icontains=q)
                | Q(variant__variant_name__icontains=q)
                | Q(sku_code__icontains=q)
            )
        if p.get("low") in ("1", "true"):
            skus = skus.filter(available__lte=F("reorder_level"))
        pager = PagePagination()
        page: list = pager.paginate_queryset(skus, request, view=self) or []
        places = _places([s.pk for s in page], warehouse)
        return pager.get_paginated_response(StockRowSerializer(page, many=True, context={"places": places}).data)


class StockLotSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    lot_number = serializers.CharField()
    expiry_date = serializers.DateField()
    quantity_on_hand = serializers.IntegerField()
    warehouse_id = serializers.IntegerField(source="inventory_item.warehouse_id")
    warehouse_name = serializers.CharField(source="inventory_item.warehouse.warehouse_name")
    shelf_id = serializers.IntegerField(allow_null=True)
    shelf_code = serializers.CharField(source="shelf.code", allow_null=True, default=None)
    recalled = serializers.SerializerMethodField()
    unit_cost = serializers.DecimalField(
        max_digits=12, decimal_places=3, allow_null=True, help_text="One box's cost (QAR); null until entered"
    )
    sellable = serializers.SerializerMethodField(help_text="False once it's inside the minimum shelf life")

    def get_sellable(self, lot) -> bool:
        return lot.expiry_date >= self.context["sellable_from"]

    def get_recalled(self, lot) -> bool:
        return lot.recalled_at is not None


class MovementSerializer(serializers.Serializer):
    movement_type = serializers.CharField()
    quantity_delta = serializers.IntegerField()
    lot_number = serializers.CharField(source="inventory_lot.lot_number", allow_null=True, default=None)
    warehouse_name = serializers.CharField(source="inventory_item.warehouse.warehouse_name")
    shelf_code = serializers.CharField(source="inventory_lot.shelf.code", allow_null=True, default=None)
    note = serializers.CharField()
    reference = serializers.SerializerMethodField()
    by = serializers.EmailField(source="created_by_user.email", allow_null=True, default=None)
    created_at = serializers.DateTimeField()

    def get_reference(self, movement) -> str:
        return self.context["orders"].get(movement.reference_id, "") if movement.reference_type == "order" else ""


class ReorderInput(serializers.Serializer):
    reorder_level = serializers.IntegerField(min_value=0, max_value=10000, help_text="Low-stock alert at or below this")


class SkuStockSerializer(StockRowSerializer):
    lots = StockLotSerializer(many=True)
    movements = MovementSerializer(many=True)
    adjust_reasons = serializers.SerializerMethodField()

    @extend_schema_field(ListChoiceSerializer(many=True))
    def get_adjust_reasons(self, sku) -> list[dict]:
        return store_settings.get("stock_adjust_reasons")  # Settings > Lists


class SkuStockView(StaffView):
    """One SKU: where its boxes are (warehouse, shelf, batch) and the last 100 stock movements."""

    permissions = {"GET": READ, "PUT": WRITE}

    def _detail(self, request, sku_code: str) -> Response:
        from orders.models import Order

        sku = get_object_or_404(_skus(), sku_code=sku_code)
        lots = (
            InventoryLot.objects.filter(inventory_item__sku=sku, quantity_on_hand__gt=0)
            .select_related("inventory_item__warehouse", "shelf")
            .order_by("inventory_item__warehouse_id", "expiry_date", *WALK, "pk")
        )
        movements = list(
            InventoryMovement.objects.filter(inventory_item__sku=sku)
            .select_related("inventory_lot__shelf", "inventory_item__warehouse", "created_by_user")
            .order_by("-created_at", "-pk")[:100]
        )
        order_ids = {m.reference_id for m in movements if m.reference_type == "order" and m.reference_id}
        context = {
            "sellable_from": stock.sellable_from(),
            "orders": dict(Order.objects.filter(pk__in=order_ids).values_list("pk", "order_number")),
        }
        sku.lots, sku.movements = lots, movements
        return Response(SkuStockSerializer(sku, context=context).data)

    @extend_schema(responses=SkuStockSerializer, tags=["admin"])
    def get(self, request, sku_code: str):
        return self._detail(request, sku_code)

    @extend_schema(request=ReorderInput, responses=SkuStockSerializer, tags=["admin"])
    def put(self, request, sku_code: str):
        data = ReorderInput(data=request.data)
        data.is_valid(raise_exception=True)
        level = data.validated_data["reorder_level"]
        updated = InventoryItem.objects.filter(sku__sku_code=sku_code).update(reorder_level=level)
        if not updated:
            raise ApiError("no_stock_row", _("This item has no stock record yet. Receive it first."), 404)
        audit(request, "inventory.reorder_level", Sku.objects.get(sku_code=sku_code), {"reorder_level": level})
        return self._detail(request, sku_code)


class ReceiptLine(serializers.Serializer):
    code = serializers.CharField(max_length=60, help_text="SKU code or barcode, as scanned")
    quantity = serializers.IntegerField(min_value=1, max_value=10000)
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
    unit_cost = serializers.DecimalField(
        max_digits=12,
        decimal_places=3,
        min_value=Decimal("0"),
        required=False,
        allow_null=True,
        help_text="What one box cost (QAR), from the supplier invoice. Profit and stock value use it.",
    )
    shelf_id = serializers.IntegerField(
        required=False, allow_null=True, default=None, help_text="Empty: put away later"
    )


class ReceiptInput(serializers.Serializer):
    warehouse_id = serializers.PrimaryKeyRelatedField(
        queryset=Warehouse.objects.filter(is_active=True),
        required=False,
        allow_null=True,
        default=None,
        help_text="Where it was delivered; empty: the first warehouse",
    )
    lines = serializers.ListField(child=ReceiptLine(), min_length=1, max_length=500)
    note = serializers.CharField(
        max_length=255, allow_blank=True, required=False, default="", help_text="e.g. supplier invoice"
    )
    supplier_id = serializers.PrimaryKeyRelatedField(
        queryset=Supplier.objects.filter(is_active=True),
        required=False,
        allow_null=True,
        default=None,
        help_text="Who delivered it: its cost is owed to them until paid",
    )


class Received(serializers.Serializer):
    boxes = serializers.IntegerField()
    skus = serializers.IntegerField()


class ReceiptsView(StaffView):
    """A delivery: every line lands, or none does (one bad line stops the whole receipt, with its code)."""

    permissions = {"POST": WRITE}

    @extend_schema(request=ReceiptInput, responses={201: Received}, tags=["admin"])
    def post(self, request):
        data = ReceiptInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        codes = {line["code"] for line in v["lines"]}
        skus = {
            s.sku_code: s
            for s in Sku.objects.filter(Q(sku_code__in=codes) | Q(barcode__in=codes)).select_related(
                "variant__product__category"
            )
        }
        skus |= {s.barcode: s for s in skus.values() if s.barcode}
        unknown = sorted(codes - set(skus))
        if unknown:
            raise ApiError(
                "unknown_sku",
                _("No item has the code or barcode %(codes)s. Add that item to its product first.")
                % {"codes": ", ".join(unknown)},
                fields={code: ["unknown"] for code in unknown},
            )
        shelves = Shelf.objects.in_bulk([line["shelf_id"] for line in v["lines"] if line["shelf_id"]])
        if any(line["shelf_id"] and line["shelf_id"] not in shelves for line in v["lines"]):
            raise ApiError("shelf_not_found", _("A shelf was switched off or removed. Reload and try again."))
        with transaction.atomic():
            for line in v["lines"]:
                stock.receive(
                    skus[line["code"]],
                    line["quantity"],
                    line["lot_number"],
                    line["expiry_date"],
                    request.user,
                    v["note"],
                    line.get("unit_cost"),
                    v["supplier_id"],
                    warehouse=v["warehouse_id"],
                    shelf=shelves.get(line["shelf_id"]),
                )
        boxes = sum(line["quantity"] for line in v["lines"])
        first = skus[v["lines"][0]["code"]]
        audit(request, "inventory.receive", first, {"boxes": boxes, "lines": len(v["lines"]), "note": v["note"]})
        published("catalog")  # sold-out shades come back on the site
        return Response({"boxes": boxes, "skus": len({skus[c].pk for c in codes})}, status=201)


class AdjustInput(serializers.Serializer):
    lot_id = serializers.IntegerField()
    quantity_delta = serializers.IntegerField(min_value=-10000, max_value=10000)
    reason = serializers.CharField(max_length=30, help_text="A value from adjust_reasons.")
    note = serializers.CharField(max_length=200, allow_blank=True, required=False, default="")

    def validate_reason(self, value: str) -> str:
        """The history keeps the reason in words, as it read when the change was made."""
        label = next((o["en"] for o in store_settings.get("stock_adjust_reasons") if o["value"] == value), None)
        if label is None:
            raise serializers.ValidationError(_("Pick a reason from the list."))
        return label

    def validate_quantity_delta(self, delta: int) -> int:
        if delta == 0:
            raise serializers.ValidationError(_("Enter how many boxes to add (+) or remove (-)."))
        return delta


class AdjustmentsView(StaffView):
    permissions = {"POST": WRITE}

    @extend_schema(request=AdjustInput, responses=SkuStockSerializer, tags=["admin"])
    def post(self, request):
        data = AdjustInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        lot = get_object_or_404(InventoryLot.objects.select_related("inventory_item__sku"), pk=v["lot_id"])
        reason = f"{v['reason']}: {v['note']}" if v["note"] else v["reason"]
        stock.adjust(lot, v["quantity_delta"], reason, by=request.user)
        sku = lot.inventory_item.sku
        audit(request, "inventory.adjust", sku, {"lot": lot.lot_number, "delta": v["quantity_delta"], "reason": reason})
        published("catalog")
        return SkuStockView()._detail(request, sku.sku_code)


class ExpiringLotSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    lot_number = serializers.CharField()
    expiry_date = serializers.DateField()
    quantity_on_hand = serializers.IntegerField()
    sku_code = serializers.CharField(source="inventory_item.sku.sku_code")
    product_name = LocalizedCharField(source="inventory_item.sku.variant.product.product_name")
    variant_name = LocalizedCharField(source="inventory_item.sku.variant.variant_name")
    warehouse_name = serializers.CharField(source="inventory_item.warehouse.warehouse_name")
    shelf_code = serializers.CharField(source="shelf.code", allow_null=True, default=None)
    sellable = serializers.SerializerMethodField()

    def get_sellable(self, lot) -> bool:
        return lot.expiry_date >= self.context["sellable_from"]


class LotsView(StaffView):
    """Lots running out of shelf life: already unsellable ones first, then those within the next 60 days. One row
    per shelf, so staff know where to pull them from."""

    permissions = {"GET": READ}

    @extend_schema(
        responses=ExpiringLotSerializer(many=True),
        tags=["admin"],
        parameters=[
            OpenApiParameter("days", int, description="Look ahead this many days past the minimum shelf life"),
            OpenApiParameter("warehouse", int),
        ],
    )
    def get(self, request):
        days = query_int(request, "days", 60, 730)
        cutoff = stock.sellable_from()
        lots = InventoryLot.objects.filter(quantity_on_hand__gt=0, expiry_date__lt=cutoff + timedelta(days=days))
        if warehouse := query_int(request, "warehouse", 0, 10**9):
            lots = lots.filter(inventory_item__warehouse_id=warehouse)
        lots = lots.select_related(
            "inventory_item__sku__variant__product", "inventory_item__warehouse", "shelf"
        ).order_by("expiry_date", "inventory_item__warehouse_id", *WALK, "pk")[:500]
        return Response(ExpiringLotSerializer(lots, many=True, context={"sellable_from": cutoff}).data)


class LotCostInput(serializers.Serializer):
    unit_cost = serializers.DecimalField(max_digits=12, decimal_places=3, min_value=Decimal("0"))


class LotCostView(StaffView):
    """Set a batch's box cost (stock received before costs were recorded). Its past movements without a cost get it,
    so profit and stock value include them; movements that already had a cost keep theirs. Stock staff or finance (who
    hold the supplier invoices) may set it."""

    permissions = {"PUT": (WRITE, "accounts.manage")}

    @extend_schema(request=LotCostInput, responses={200: LotCostInput}, tags=["admin"])
    def put(self, request, lot_id: int):
        lot = get_object_or_404(InventoryLot, pk=lot_id)
        data = LotCostInput(data=request.data)
        data.is_valid(raise_exception=True)
        cost = data.validated_data["unit_cost"]
        filled = stock.set_lot_cost([lot.pk], cost)
        audit(request, "inventory.lot_cost", lot, {"lot": lot.lot_number, "unit_cost": str(cost), "filled": filled})
        return Response({"unit_cost": cost})


class LotsCostInput(LotCostInput):
    lot_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), min_length=1, max_length=2000)


class LotsCostView(StaffView):
    """One cost for many batches at once: a supplier invoice usually prices every power of a shade the same."""

    permissions = {"POST": (WRITE, "accounts.manage")}

    @extend_schema(request=LotsCostInput, responses={200: LotsCostInput}, tags=["admin"])
    def post(self, request):
        data = LotsCostInput(data=request.data)
        data.is_valid(raise_exception=True)
        ids, cost = list(set(data.validated_data["lot_ids"])), data.validated_data["unit_cost"]
        lots = list(InventoryLot.objects.filter(pk__in=ids).values_list("pk", "lot_number"))
        if len(lots) != len(ids):
            raise ApiError("lots_not_found", _("Some of those batches don't exist any more. Reload and try again."))
        filled = stock.set_lot_cost(ids, cost)
        audit(  # one row for the whole action, naming every batch
            request,
            "inventory.lot_cost",
            InventoryLot(pk=lots[0][0]),
            {"lots": [number for _pk, number in lots], "unit_cost": str(cost), "filled": filled},
        )
        return Response({"lot_ids": ids, "unit_cost": cost})


# ---------------------------------------------------------------- a batch: where it went, and recalling it


class TraceRowSerializer(serializers.Serializer):
    order_number = serializers.CharField()
    order_status = serializers.CharField()
    boxes = serializers.IntegerField()
    stage = serializers.CharField(help_text="packed (still here) | on_the_way | delivered | returned")
    packed_at = serializers.DateTimeField()
    delivered_at = serializers.DateTimeField(allow_null=True)
    customer = serializers.CharField(allow_null=True, help_text="Only for staff who can see customers")
    phone_number = serializers.CharField(allow_null=True)
    email = serializers.CharField(allow_null=True)
    user_id = serializers.IntegerField(allow_null=True)


class BatchSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    lot_number = serializers.CharField()
    expiry_date = serializers.DateField()
    sell_by = serializers.DateField(help_text="The last day its boxes are sold (minimum shelf life)")
    quantity_on_hand = serializers.IntegerField()
    unit_cost = serializers.DecimalField(max_digits=12, decimal_places=3, allow_null=True)
    sku_code = serializers.CharField()
    product_id = serializers.IntegerField()
    product_name = serializers.CharField()
    variant_name = serializers.CharField()
    received = serializers.IntegerField(help_text="Boxes received into this batch, in all")
    received_first = serializers.DateTimeField(allow_null=True)
    supplier = serializers.CharField(allow_null=True)
    recalled_at = serializers.DateTimeField(allow_null=True)
    recall_note = serializers.CharField()
    recalled_quantity = serializers.IntegerField()
    places = serializers.SerializerMethodField(help_text="Where its boxes are: every warehouse and shelf")
    orders = TraceRowSerializer(many=True)
    totals = serializers.DictField(child=serializers.IntegerField(), help_text="Boxes by stage, and customers")

    @extend_schema_field(StockLotSerializer(many=True))
    def get_places(self, data) -> list[dict]:
        context = {"sellable_from": stock.sellable_from()}
        return list(StockLotSerializer(data["places"], many=True, context=context).data)


STAGES = {"packed": "packed", "shipped": "on_the_way", "delivered": "delivered"}


def _batch(lot: InventoryLot, people: bool) -> dict:
    from inventory.expiry import sell_by
    from shipping.models import ShipmentItem

    sku = lot.inventory_item.sku
    rows = list(
        stock.batch_rows(sku.pk, lot.lot_number)
        .select_related("inventory_item__warehouse", "shelf")
        .order_by("inventory_item__warehouse_id", *WALK, "pk")
    )
    receipts = InventoryMovement.objects.filter(inventory_lot__in=rows, movement_type="receipt")
    first = receipts.select_related("supplier").order_by("created_at").first()
    items = (
        ShipmentItem.objects.filter(inventory_lot__in=rows)
        .select_related("shipment__order__user")
        .prefetch_related("shipment__order__addresses")
        .order_by("-shipment__created_at")
    )
    per_order: dict[str, dict] = {}
    for item in items:
        order = item.shipment.order
        row = per_order.get(order.order_number)
        if row is None:
            stage = (
                "returned"
                if order.order_status in ("returned", "partially_returned", "cancelled")
                else STAGES.get(order.order_status, "on_the_way")
            )
            user = order.user
            name = " ".join(filter(None, [user.first_name, user.last_name])) if user else ""
            row = per_order[order.order_number] = {
                "order_number": order.order_number,
                "order_status": order.order_status,
                "boxes": 0,
                "stage": stage,
                "packed_at": item.shipment.created_at,
                "delivered_at": item.shipment.delivered_at,
                "customer": (name or next((a.recipient_name for a in order.addresses.all()), "") or None)
                if people
                else None,
                "phone_number": order.customer_phone if people else None,
                "email": (order.customer_email or None) if people else None,
                "user_id": order.user_id if people else None,
            }
        row["boxes"] += item.quantity
    trace = list(per_order.values())
    totals = {
        stage: sum(r["boxes"] for r in trace if r["stage"] == stage)
        for stage in ("packed", "on_the_way", "delivered", "returned")
    }
    totals["customers"] = len(
        {r["phone_number"] or r["order_number"] for r in trace if r["stage"] in ("on_the_way", "delivered")}
    )
    return {
        "id": lot.pk,
        "lot_number": lot.lot_number,
        "expiry_date": lot.expiry_date,
        "sell_by": sell_by(lot),
        "quantity_on_hand": sum(r.quantity_on_hand for r in rows),
        "unit_cost": lot.unit_cost,
        "sku_code": sku.sku_code,
        "product_id": sku.variant.product_id,
        "product_name": localized(sku.variant.product, "product_name"),
        "variant_name": localized(sku.variant, "variant_name"),
        "received": receipts.aggregate(n=Sum("quantity_delta"))["n"] or 0,
        "received_first": first.created_at if first else None,
        "supplier": first.supplier.name if first and first.supplier else None,
        "recalled_at": lot.recalled_at,
        "recall_note": lot.recall_note,
        "recalled_quantity": sum(r.recalled_quantity for r in rows),
        "places": [r for r in rows if r.quantity_on_hand > 0],
        "orders": trace,
        "totals": totals,
    }


def _lot(lot_id: int) -> InventoryLot:
    return get_object_or_404(InventoryLot.objects.select_related("inventory_item__sku__variant__product"), pk=lot_id)


class BatchView(StaffView):
    """One batch: where every box went (orders, customers), what's on the shelf, and whether it's recalled. The CSV
    (customers' contact details) is the list to call, or to hand to the Ministry of Public Health in a recall."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("export", str, enum=["csv"], description="Needs customers.view")],
        responses=BatchSerializer,
    )
    def get(self, request, lot_id: int):
        people = "customers.view" in permission_codes(request.user)
        data = _batch(_lot(lot_id), people)
        if request.query_params.get("export") == "csv":
            if not people:
                self.permission_denied(request)
            return _csv(
                f"primzee-batch-{data['lot_number']}",
                ["Order", "Status", "Boxes", "Stage", "Packed", "Delivered", "Customer", "Phone", "Email"],
                [
                    [
                        r["order_number"],
                        r["order_status"],
                        r["boxes"],
                        r["stage"],
                        timezone.localdate(r["packed_at"]),  # Doha's day, as the order shows
                        timezone.localdate(r["delivered_at"]) if r["delivered_at"] else "",
                        r["customer"] or "",
                        r["phone_number"] or "",
                        r["email"] or "",
                    ]
                    for r in data["orders"]
                ],
            )
        return Response(BatchSerializer(data).data)


class RecallInput(serializers.Serializer):
    note = serializers.CharField(max_length=255, help_text="Why: the supplier's notice, the ministry's reference")


class BatchRecallView(StaffView):
    """Recall a batch: off sale at once. Lifting it (DELETE) puts the boxes taken off back on sale."""

    permissions = {"POST": WRITE, "DELETE": WRITE}

    @extend_schema(tags=["admin"], request=RecallInput, responses=BatchSerializer)
    def post(self, request, lot_id: int):
        lot = _lot(lot_id)
        data = RecallInput(data=request.data)
        data.is_valid(raise_exception=True)
        taken = stock.recall(lot, data.validated_data["note"], request.user)
        audit(request, "inventory.recall", lot, {"note": data.validated_data["note"], "boxes": taken})
        published("catalog")  # the shade may now be sold out on the site
        people = "customers.view" in permission_codes(request.user)
        return Response(BatchSerializer(_batch(_lot(lot_id), people)).data)

    @extend_schema(tags=["admin"], request=None, responses={200: BatchSerializer})
    def delete(self, request, lot_id: int):
        lot = _lot(lot_id)
        back = stock.lift_recall(lot, request.user)
        audit(request, "inventory.recall_lifted", lot, {"boxes": back})
        published("catalog")
        people = "customers.view" in permission_codes(request.user)
        return Response(BatchSerializer(_batch(_lot(lot_id), people)).data)


# ---------------------------------------------------------------- selling before the sell-by date


class MarkdownSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    sku_id = serializers.IntegerField()
    sku_code = serializers.CharField(source="sku.sku_code")
    regular_price = serializers.DecimalField(max_digits=12, decimal_places=3)
    sale_price = serializers.DecimalField(max_digits=12, decimal_places=3)
    percent_off = serializers.IntegerField()
    ends_on = serializers.DateField()


class RadarRowSerializer(serializers.Serializer):
    lot_id = serializers.IntegerField(source="lot.pk")
    lot_number = serializers.CharField(source="lot.lot_number")
    expiry_date = serializers.DateField(source="lot.expiry_date")
    boxes = serializers.IntegerField(source="lot.quantity_on_hand")
    sku_id = serializers.IntegerField(source="sku.pk")
    sku_code = serializers.CharField(source="sku.sku_code")
    product_name = LocalizedCharField(source="sku.variant.product.product_name")
    variant_name = LocalizedCharField(source="sku.variant.variant_name")
    item_label = serializers.CharField(source="sku.item_label")
    price = serializers.DecimalField(source="sku.price_amount", max_digits=12, decimal_places=3)
    sell_by = serializers.DateField()
    days_left = serializers.IntegerField()
    per_day = serializers.DecimalField(max_digits=8, decimal_places=2, help_text="Boxes a day, last 60 days")
    will_sell = serializers.IntegerField(help_text="Boxes expected to sell before the sell-by date")
    at_risk = serializers.IntegerField(help_text="Boxes expected to be left")
    at_risk_cost = serializers.DecimalField(max_digits=14, decimal_places=3, allow_null=True)
    markdown = MarkdownSerializer(allow_null=True)


class RadarSerializer(serializers.Serializer):
    rows = RadarRowSerializer(many=True)
    at_risk = serializers.IntegerField()
    at_risk_cost = serializers.DecimalField(max_digits=14, decimal_places=3)
    within_days = serializers.IntegerField()


class ExpiryRadarView(StaffView):
    """Batches reaching their sell-by date soon, and how many boxes will be left at today's pace, biggest loss
    first."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("days", int, description="Sell-by dates in the next N days (default 90)")],
        responses=RadarSerializer,
    )
    def get(self, request):
        from inventory.expiry import radar

        days = query_int(request, "days", 90, 365)
        rows = radar(days)
        return Response(
            RadarSerializer(
                {
                    "rows": rows,
                    "at_risk": sum(r["at_risk"] for r in rows),
                    "at_risk_cost": sum((r["at_risk_cost"] or Decimal(0) for r in rows), Decimal(0)),
                    "within_days": days,
                }
            ).data
        )


class MarkdownInput(serializers.Serializer):
    sku_ids = serializers.ListField(child=serializers.IntegerField(), min_length=1, max_length=200)
    percent_off = serializers.IntegerField()
    ends_on = serializers.DateField()


class MarkdownsView(StaffView):
    """Live markdowns (GET), or mark items down (POST): their price drops by the percentage until the end date,
    with the regular price shown as the was-price on the website."""

    permissions = {"GET": READ, "POST": "catalog.update"}

    @extend_schema(tags=["admin"], responses=MarkdownSerializer(many=True))
    def get(self, request):
        live = PriceMarkdown.objects.filter(ended_at__isnull=True).select_related("sku").order_by("ends_on", "pk")
        return Response(MarkdownSerializer(live, many=True).data)

    @extend_schema(tags=["admin"], request=MarkdownInput, responses=MarkdownSerializer(many=True))
    def post(self, request):
        from inventory.expiry import mark_down

        data = MarkdownInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        made = mark_down(v["sku_ids"], v["percent_off"], v["ends_on"], request.user)
        for markdown in made:
            audit(
                request,
                "catalog.markdown",
                markdown.sku,
                {"percent_off": v["percent_off"], "ends_on": str(v["ends_on"])},
            )
        published("catalog")
        return Response(MarkdownSerializer(made, many=True).data, status=201)


class MarkdownView(StaffView):
    """End a markdown now: the regular price comes back."""

    permissions = {"DELETE": "catalog.update"}

    @extend_schema(tags=["admin"], request=None, responses={204: None})
    def delete(self, request, markdown_id: int):
        from inventory.expiry import end_markdown

        markdown = get_object_or_404(PriceMarkdown.objects.select_related("sku"), pk=markdown_id)
        end_markdown(markdown)
        audit(request, "catalog.markdown_ended", markdown.sku)
        published("catalog")
        return Response(status=204)
