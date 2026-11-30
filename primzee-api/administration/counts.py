"""PRIMZEE Admin: Stock > Counts. Count the boxes of some products batch by batch (blind: the system's number is
hidden unless asked for), save as you go, then apply: each difference is booked as a count correction."""

from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema, extend_schema_field
from rest_framework import serializers
from rest_framework.response import Response

from administration.people import _page
from administration.staff import StaffView, audit
from catalog.models import Product
from content.services import published
from core.i18n import localized
from inventory import counts
from inventory.models import WALK, StockCount, Warehouse

READ, WRITE = "inventory.view", "inventory.update"


def _counts():
    return StockCount.objects.select_related("created_by", "warehouse").annotate(
        lines_total=Count("lines"), lines_counted=Count("lines", filter=Q(lines__counted__isnull=False))
    )


class CountRowSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    number = serializers.CharField()
    count_status = serializers.CharField()
    note = serializers.CharField()
    created_at = serializers.DateTimeField()
    created_by = serializers.EmailField(source="created_by.email", allow_null=True, default=None)
    applied_at = serializers.DateTimeField(allow_null=True)
    lines_total = serializers.IntegerField()
    lines_counted = serializers.IntegerField()
    warehouse_name = serializers.CharField(source="warehouse.warehouse_name", allow_null=True, default=None)
    aisle = serializers.CharField()


class CountLineSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    sku_code = serializers.CharField(source="inventory_lot.inventory_item.sku.sku_code")
    product_name = serializers.SerializerMethodField()
    variant_name = serializers.SerializerMethodField()
    lens_power = serializers.SerializerMethodField()
    lot_id = serializers.IntegerField(source="inventory_lot_id")
    lot_number = serializers.CharField(source="inventory_lot.lot_number")
    expiry_date = serializers.DateField(source="inventory_lot.expiry_date")
    warehouse_name = serializers.CharField(source="inventory_lot.inventory_item.warehouse.warehouse_name")
    shelf_code = serializers.CharField(source="inventory_lot.shelf.code", allow_null=True, default=None)
    unit_cost = serializers.DecimalField(
        source="inventory_lot.unit_cost", max_digits=12, decimal_places=3, allow_null=True
    )
    expected = serializers.IntegerField(help_text="Boxes in the system when the count started")
    counted = serializers.IntegerField(allow_null=True)
    counted_at = serializers.DateTimeField(allow_null=True)
    difference = serializers.SerializerMethodField(
        help_text="Counted less what the system held when it was counted (booked once applied); null if not counted"
    )

    def _sku(self, line):
        return line.inventory_lot.inventory_item.sku

    def get_product_name(self, line) -> str:
        return localized(self._sku(line).variant.product, "product_name")

    def get_variant_name(self, line) -> str:
        return localized(self._sku(line).variant, "variant_name")

    def get_lens_power(self, line) -> str:
        values = self._sku(line).attribute_values.all()
        return next((str(a.value_number) for a in values if a.attribute.attribute_code == "lens_power"), "")

    def get_difference(self, line) -> int | None:
        if line.difference is not None or line.counted is None:
            return line.difference
        return line.counted - counts.held_when_counted(line)


class EmptyBatchSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    lot_number = serializers.CharField()
    sku_code = serializers.CharField(source="inventory_item.sku.sku_code")
    expiry_date = serializers.DateField()
    warehouse_name = serializers.CharField(source="inventory_item.warehouse.warehouse_name")
    shelf_code = serializers.CharField(source="shelf.code", allow_null=True, default=None)


class CountSerializer(CountRowSerializer):
    lines = serializers.SerializerMethodField()
    empty_batches = serializers.SerializerMethodField(
        help_text="Batches of these products the system shows as empty, to add if boxes turn up"
    )

    @extend_schema_field(EmptyBatchSerializer(many=True))
    def get_empty_batches(self, count) -> list[dict]:
        if count.count_status != "counting":
            return []
        return list(EmptyBatchSerializer(counts.empty_batches(count)[:300], many=True).data)

    @extend_schema_field(CountLineSerializer(many=True))
    def get_lines(self, count) -> list[dict]:
        lines = count.lines.select_related(
            "inventory_lot__inventory_item__sku__variant__product",
            "inventory_lot__inventory_item__warehouse",
            "inventory_lot__shelf",
        ).prefetch_related("inventory_lot__inventory_item__sku__attribute_values__attribute")
        rows = lines.order_by(
            "inventory_lot__inventory_item__warehouse_id",
            *(f"inventory_lot__{f}" for f in WALK),
            "inventory_lot__inventory_item__sku__sku_code",
            "inventory_lot__expiry_date",
            "pk",
        )
        return list(CountLineSerializer(rows, many=True).data)


class CountsPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = CountRowSerializer(many=True)


def _count(count_id: int) -> StockCount:
    return get_object_or_404(_counts(), pk=count_id)


class StartInput(serializers.Serializer):
    product_ids = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.all(), many=True, required=False, default=list
    )
    warehouse_id = serializers.PrimaryKeyRelatedField(
        queryset=Warehouse.objects.all(), required=False, allow_null=True, default=None
    )
    aisle = serializers.RegexField(
        r"^[A-Za-z]{0,2}$", required=False, allow_blank=True, default="", help_text="Only with a warehouse"
    )
    note = serializers.CharField(max_length=255, allow_blank=True, required=False, default="")


class CountsView(StaffView):
    """Counts, newest first; starting one lists every batch with boxes on the shelf, of the chosen products and/or
    in one warehouse (or one aisle of it), in shelf order."""

    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(tags=["admin"], operation_id="admin_stock_counts_list", responses=CountsPage)
    def get(self, request):
        return _page(_counts().order_by("-created_at", "-pk"), request, self, CountRowSerializer)

    @extend_schema(tags=["admin"], request=StartInput, responses={201: CountSerializer})
    def post(self, request):
        data = StartInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        count = counts.start(
            [p.pk for p in v["product_ids"]], v["note"], request.user, v["warehouse_id"], v["aisle"].upper()
        )
        audit(
            request,
            "inventory.count_start",
            count,
            {"products": len(v["product_ids"]), "warehouse": count.warehouse_id, "aisle": count.aisle},
        )
        return Response(CountSerializer(_count(count.pk)).data, status=201)


class LineCount(serializers.Serializer):
    line_id = serializers.IntegerField()
    counted = serializers.IntegerField(min_value=0, max_value=100000, allow_null=True)


class RecordInput(serializers.Serializer):
    lines = serializers.ListField(child=LineCount(), min_length=1, max_length=2000)


class CountView(StaffView):
    """One count: save what was counted (as often as you like), or cancel it."""

    permissions = {"GET": READ, "PATCH": WRITE, "DELETE": WRITE}

    @extend_schema(tags=["admin"], responses=CountSerializer)
    def get(self, request, count_id: int):
        return Response(CountSerializer(_count(count_id)).data)

    @extend_schema(tags=["admin"], request=RecordInput, responses=CountSerializer)
    def patch(self, request, count_id: int):
        data = RecordInput(data=request.data)
        data.is_valid(raise_exception=True)
        counts.record(_count(count_id), {x["line_id"]: x["counted"] for x in data.validated_data["lines"]})
        return Response(CountSerializer(_count(count_id)).data)

    @extend_schema(tags=["admin"], request=None, responses={200: CountSerializer})
    def delete(self, request, count_id: int):
        count = counts._open(_count(count_id))
        count.count_status = "cancelled"
        count.save(update_fields=["count_status"])
        audit(request, "inventory.count_cancel", count)
        return Response(CountSerializer(_count(count_id)).data)


class AddBatchInput(serializers.Serializer):
    lot_id = serializers.IntegerField()


class AddBatchView(StaffView):
    """Count a batch the count didn't list: boxes found that the system shows as none."""

    permissions = {"POST": WRITE}

    @extend_schema(tags=["admin"], request=AddBatchInput, responses=CountSerializer)
    def post(self, request, count_id: int):
        from inventory.models import InventoryLot

        data = AddBatchInput(data=request.data)
        data.is_valid(raise_exception=True)
        lot = get_object_or_404(
            InventoryLot.objects.select_related("inventory_item__sku__variant"), pk=data.validated_data["lot_id"]
        )
        counts.add_batch(_count(count_id), lot)
        return Response(CountSerializer(_count(count_id)).data)


class ApplyView(StaffView):
    """Book the differences: stock becomes what was counted (allowing for what moved since)."""

    permissions = {"POST": WRITE}

    @extend_schema(tags=["admin"], request=None, responses=CountSerializer)
    def post(self, request, count_id: int):
        count = counts.apply(_count(count_id), request.user)
        lines = count.lines.exclude(difference=0).exclude(difference__isnull=True)
        audit(request, "inventory.count_apply", count, {"lines_changed": lines.count()})
        published("catalog")  # a shade found or lost changes what the site sells
        return Response(CountSerializer(_count(count_id)).data)
