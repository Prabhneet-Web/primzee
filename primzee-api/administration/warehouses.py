"""PRIMZEE Admin: warehouses, their shelves (aisle-rack-shelf, e.g. A-03-2) and what's on each, moving boxes between
shelves, and transfers between warehouses (sent, then received)."""

import re
from string import ascii_uppercase

from django.db import IntegrityError
from django.db.models import Count, OuterRef, Q, Subquery, Sum
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration.people import _page
from administration.staff import StaffView, audit
from catalog.serializers import LocalizedCharField, attribute_value
from content.services import published
from core.errors import ApiError
from inventory import services as stock
from inventory import transfers
from inventory.models import WALK, InventoryLot, Shelf, StockTransfer, StockTransferLine, Warehouse

READ, WRITE = "inventory.view", "inventory.update"


# ---------------------------------------------------------------- warehouses


def per_row(rows, key: str, total):
    """One number per outer row from another table, 0 when there's nothing (a join would multiply the sums)."""
    return Coalesce(
        Subquery(rows.filter(**{key: OuterRef("pk")}).order_by().values(key).annotate(n=total).values("n")), 0
    )


def _warehouses():
    held = InventoryLot.objects.filter(quantity_on_hand__gt=0)
    return Warehouse.objects.annotate(
        boxes=per_row(InventoryLot.objects.all(), "inventory_item__warehouse", Sum("quantity_on_hand")),
        unshelved=per_row(held.filter(shelf__isnull=True), "inventory_item__warehouse", Sum("quantity_on_hand")),
        shelves_total=per_row(Shelf.objects.filter(is_active=True), "warehouse", Count("pk")),
        shelves_used=per_row(held, "inventory_item__warehouse", Count("shelf", distinct=True)),
    )


class WarehouseSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    warehouse_code = serializers.CharField(max_length=20, help_text="Short, e.g. DOH-01 (stored in capitals)")
    warehouse_name = serializers.CharField(max_length=80)
    city = serializers.CharField(max_length=80, allow_blank=True, required=False, default="")
    address = serializers.CharField(max_length=255, allow_blank=True, required=False, default="")
    is_active = serializers.BooleanField(required=False, default=True)
    boxes = serializers.IntegerField(read_only=True)
    unshelved = serializers.IntegerField(read_only=True, help_text="Boxes with no shelf yet")
    shelves_total = serializers.IntegerField(read_only=True)
    shelves_used = serializers.IntegerField(read_only=True)
    on_the_way_in = serializers.SerializerMethodField()

    def get_on_the_way_in(self, warehouse) -> int:
        return self.context.get("incoming", {}).get(warehouse.pk, 0)

    def validate_warehouse_code(self, code: str) -> str:
        code = code.strip().upper()
        if not re.fullmatch(r"[A-Z0-9-]{2,20}", code):
            raise serializers.ValidationError(_("Use 2 to 20 letters, numbers or dashes, e.g. WAK-01."))
        others = Warehouse.objects.filter(warehouse_code=code)
        if self.instance is not None:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError(_("Another warehouse already has this code."))
        return code


def _code_taken() -> ApiError:
    return ApiError("code_taken", _("Another warehouse already has this code."), fields={"warehouse_code": ["taken"]})


def _incoming() -> dict[int, int]:
    rows = (
        StockTransferLine.objects.filter(transfer__transfer_status="on_the_way")
        .values("transfer__to_warehouse")
        .annotate(n=Sum("quantity"))
    )
    return {r["transfer__to_warehouse"]: r["n"] for r in rows}


def _empty(warehouse: Warehouse) -> bool:
    on_the_way = StockTransfer.objects.filter(transfer_status="on_the_way").filter(
        Q(from_warehouse=warehouse) | Q(to_warehouse=warehouse)
    )
    return not (
        InventoryLot.objects.filter(inventory_item__warehouse=warehouse, quantity_on_hand__gt=0).exists()
        or on_the_way.exists()
    )


class WarehousesView(StaffView):
    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(tags=["admin"], operation_id="admin_warehouses_list", responses=WarehouseSerializer(many=True))
    def get(self, request):
        rows = _warehouses().order_by("-is_active", "pk")
        return Response(WarehouseSerializer(rows, many=True, context={"incoming": _incoming()}).data)

    @extend_schema(tags=["admin"], request=WarehouseSerializer, responses={201: WarehouseSerializer})
    def post(self, request):
        data = WarehouseSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            warehouse = Warehouse.objects.create(**data.validated_data)
        except IntegrityError:  # the same code saved a moment ago by someone else
            raise _code_taken() from None
        audit(request, "warehouse.create", warehouse, {"code": warehouse.warehouse_code})
        return Response(WarehouseSerializer(_warehouses().get(pk=warehouse.pk)).data, status=201)


class LotPlaceSerializer(serializers.Serializer):
    """Boxes of one batch on one shelf (or with no shelf yet)."""

    lot_id = serializers.IntegerField(source="pk")
    sku_code = serializers.CharField(source="inventory_item.sku.sku_code")
    product_name = LocalizedCharField(source="inventory_item.sku.variant.product.product_name")
    variant_name = LocalizedCharField(source="inventory_item.sku.variant.variant_name")
    attributes = serializers.SerializerMethodField()
    lot_number = serializers.CharField()
    expiry_date = serializers.DateField()
    boxes = serializers.IntegerField(source="quantity_on_hand")
    recalled = serializers.SerializerMethodField()
    shelf_id = serializers.IntegerField(allow_null=True)

    def get_attributes(self, lot) -> dict[str, str]:
        values = lot.inventory_item.sku.attribute_values.all()
        return {r.attribute.attribute_code: attribute_value(r)[0] for r in values}

    def get_recalled(self, lot) -> bool:
        return lot.recalled_at is not None


class ShelfSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    code = serializers.CharField()
    aisle = serializers.CharField()
    rack = serializers.IntegerField()
    level = serializers.IntegerField()
    is_active = serializers.BooleanField()


class WarehouseDetailSerializer(WarehouseSerializer):
    shelves = ShelfSerializer(many=True)
    lots = LotPlaceSerializer(many=True, help_text="Every batch with boxes here, in shelf order (no shelf last)")


class WarehouseView(StaffView):
    """One warehouse: its shelves and what's on each, and boxes not put away yet."""

    permissions = {"GET": READ, "PUT": WRITE}

    def _detail(self, warehouse_id: int) -> Response:
        warehouse = get_object_or_404(_warehouses(), pk=warehouse_id)
        lots = (
            InventoryLot.objects.filter(inventory_item__warehouse=warehouse, quantity_on_hand__gt=0)
            .select_related("inventory_item__sku__variant__product")
            .prefetch_related(
                "inventory_item__sku__attribute_values__attribute", "inventory_item__sku__attribute_values__option"
            )
            .order_by(*WALK, "inventory_item__sku__sku_code", "expiry_date", "pk")
        )
        data = WarehouseSerializer(warehouse, context={"incoming": _incoming()}).data
        data["shelves"] = ShelfSerializer(warehouse.shelves.order_by("aisle", "rack", "level"), many=True).data
        data["lots"] = LotPlaceSerializer(lots, many=True).data
        return Response(data)

    @extend_schema(tags=["admin"], responses=WarehouseDetailSerializer)
    def get(self, request, warehouse_id: int):
        return self._detail(warehouse_id)

    @extend_schema(tags=["admin"], request=WarehouseSerializer, responses=WarehouseDetailSerializer)
    def put(self, request, warehouse_id: int):
        warehouse = get_object_or_404(Warehouse, pk=warehouse_id)
        data = WarehouseSerializer(warehouse, data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if warehouse.is_active and not v["is_active"] and not _empty(warehouse):
            raise ApiError(
                "warehouse_not_empty",
                _("%(name)s still has boxes, or a transfer on the way. Move them out before switching it off.")
                % {"name": warehouse.warehouse_name},
                409,
            )
        for field, value in v.items():
            setattr(warehouse, field, value)
        try:
            warehouse.save()
        except IntegrityError:
            raise _code_taken() from None
        audit(request, "warehouse.update", warehouse, {k: v[k] for k in v})
        return self._detail(warehouse_id)


# ---------------------------------------------------------------- shelves


def _aisles(start: str, end: str) -> list[str]:
    """A..D, or AA..AC: the letters in between, same length."""
    if len(start) != len(end):
        raise ApiError("aisle_range", _("Use aisles of the same length, e.g. A to D or AA to AD."))
    names = (
        [a for a in ascii_uppercase] if len(start) == 1 else [a + b for a in ascii_uppercase for b in ascii_uppercase]
    )
    if start not in names or end not in names or names.index(start) > names.index(end):
        raise ApiError("aisle_range", _("The first aisle must come before the last, e.g. A to D."))
    return names[names.index(start) : names.index(end) + 1]


class ShelfBlockInput(serializers.Serializer):
    aisle_from = serializers.RegexField(r"^[A-Za-z]{1,2}$")
    aisle_to = serializers.RegexField(r"^[A-Za-z]{1,2}$")
    rack_from = serializers.IntegerField(min_value=1, max_value=99)
    rack_to = serializers.IntegerField(min_value=1, max_value=99)
    level_from = serializers.IntegerField(min_value=1, max_value=20)
    level_to = serializers.IntegerField(min_value=1, max_value=20)

    def validate(self, attrs):
        if attrs["rack_from"] > attrs["rack_to"] or attrs["level_from"] > attrs["level_to"]:
            raise serializers.ValidationError(_("Each range must go from low to high, e.g. racks 1 to 10."))
        return attrs


class ShelfBlockResult(serializers.Serializer):
    added = serializers.IntegerField()
    skipped = serializers.IntegerField(help_text="Already there")


MAX_BLOCK = 1000


class ShelvesView(StaffView):
    """A warehouse's shelves in walking order (for pickers); POST adds a block of them: every aisle x rack x shelf
    in the ranges (ones already there are skipped)."""

    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(tags=["admin"], operation_id="admin_warehouse_shelves_list", responses=ShelfSerializer(many=True))
    def get(self, request, warehouse_id: int):
        shelves = get_object_or_404(Warehouse, pk=warehouse_id).shelves.order_by("aisle", "rack", "level")
        return Response(ShelfSerializer(shelves, many=True).data)

    @extend_schema(tags=["admin"], request=ShelfBlockInput, responses={201: ShelfBlockResult})
    def post(self, request, warehouse_id: int):
        warehouse = get_object_or_404(Warehouse, pk=warehouse_id)
        data = ShelfBlockInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        aisles = _aisles(v["aisle_from"].upper(), v["aisle_to"].upper())
        racks = range(v["rack_from"], v["rack_to"] + 1)
        levels = range(v["level_from"], v["level_to"] + 1)
        wanted = {(a, r, lv) for a in aisles for r in racks for lv in levels}
        if len(wanted) > MAX_BLOCK:
            raise ApiError(
                "too_many_shelves",
                _("That's %(n)d shelves. Add up to %(max)d at a time.") % {"n": len(wanted), "max": MAX_BLOCK},
            )
        before = warehouse.shelves.count()
        Shelf.objects.bulk_create(  # ones already there (or added a moment ago by someone else) are skipped
            (Shelf(warehouse=warehouse, aisle=a, rack=r, level=lv) for a, r, lv in sorted(wanted)),
            ignore_conflicts=True,
        )
        added = warehouse.shelves.count() - before
        audit(request, "warehouse.shelves", warehouse, {"added": added, "aisles": f"{aisles[0]}-{aisles[-1]}"})
        return Response({"added": added, "skipped": len(wanted) - added}, status=201)


class ShelfInput(serializers.Serializer):
    is_active = serializers.BooleanField()


class ShelfView(StaffView):
    """Switch a shelf off (only when nothing is on it) or back on."""

    permissions = {"PUT": WRITE}

    @extend_schema(tags=["admin"], request=ShelfInput, responses=ShelfSerializer)
    def put(self, request, shelf_id: int):
        shelf = get_object_or_404(Shelf, pk=shelf_id)
        data = ShelfInput(data=request.data)
        data.is_valid(raise_exception=True)
        active = data.validated_data["is_active"]
        if not active and shelf.lots.filter(quantity_on_hand__gt=0).exists():
            raise ApiError(
                "shelf_not_empty",
                _("Shelf %(shelf)s still has boxes. Move them to another shelf first.") % {"shelf": shelf.code},
                409,
            )
        shelf.is_active = active
        shelf.save(update_fields=["is_active"])
        audit(request, "shelf.on" if active else "shelf.off", shelf, {"code": shelf.code})
        return Response(ShelfSerializer(shelf).data)


# ---------------------------------------------------------------- moving boxes between shelves


class MoveInput(serializers.Serializer):
    lot_id = serializers.IntegerField(help_text="The batch's row on the shelf the boxes leave")
    quantity = serializers.IntegerField(min_value=1, max_value=100000)
    shelf_id = serializers.IntegerField(help_text="Where they go, in the same warehouse")


class Moved(serializers.Serializer):
    lot_id = serializers.IntegerField(help_text="The batch's row on the new shelf")
    shelf_code = serializers.CharField()


class MovesView(StaffView):
    permissions = {"POST": WRITE}

    @extend_schema(tags=["admin"], request=MoveInput, responses={201: Moved})
    def post(self, request):
        data = MoveInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        lot = get_object_or_404(InventoryLot.objects.select_related("inventory_item__sku", "shelf"), pk=v["lot_id"])
        shelf = get_object_or_404(Shelf, pk=v["shelf_id"])
        to = stock.move(lot, v["quantity"], shelf, request.user)
        audit(
            request,
            "inventory.move",
            lot.inventory_item.sku,
            {
                "lot": lot.lot_number,
                "boxes": v["quantity"],
                "from": lot.shelf.code if lot.shelf else None,
                "to": shelf.code,
            },
        )
        return Response({"lot_id": to.pk, "shelf_code": shelf.code}, status=201)


# ---------------------------------------------------------------- transfers between warehouses


class StockTransferLineSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    sku_code = serializers.CharField(source="from_lot.inventory_item.sku.sku_code")
    product_name = LocalizedCharField(source="from_lot.inventory_item.sku.variant.product.product_name")
    variant_name = LocalizedCharField(source="from_lot.inventory_item.sku.variant.variant_name")
    lot_number = serializers.CharField(source="from_lot.lot_number")
    expiry_date = serializers.DateField(source="from_lot.expiry_date")
    from_shelf = serializers.CharField(source="from_lot.shelf.code", allow_null=True, default=None)
    quantity = serializers.IntegerField()
    received_quantity = serializers.IntegerField(allow_null=True)
    to_shelf = serializers.CharField(source="to_lot.shelf.code", allow_null=True, default=None)
    suggested_shelf_id = serializers.SerializerMethodField(
        help_text="Where this item already sits in the receiving warehouse (while on the way)"
    )

    def get_suggested_shelf_id(self, line) -> int | None:
        return self.context.get("suggest", {}).get(line.from_lot.inventory_item.sku_id)


class StockTransferRowSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    number = serializers.CharField()
    transfer_status = serializers.CharField()
    from_warehouse_id = serializers.IntegerField()
    from_warehouse = serializers.CharField(source="from_warehouse.warehouse_name")
    to_warehouse_id = serializers.IntegerField()
    to_warehouse = serializers.CharField(source="to_warehouse.warehouse_name")
    note = serializers.CharField()
    boxes = serializers.IntegerField()
    sent_at = serializers.DateTimeField()
    sent_by = serializers.EmailField(source="sent_by.email", allow_null=True, default=None)
    closed_at = serializers.DateTimeField(allow_null=True)
    closed_by = serializers.EmailField(source="closed_by.email", allow_null=True, default=None)


class StockTransferSerializer(StockTransferRowSerializer):
    lines = StockTransferLineSerializer(many=True)


class StockTransferPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = StockTransferRowSerializer(many=True)


def _transfers():
    return StockTransfer.objects.select_related("from_warehouse", "to_warehouse", "sent_by", "closed_by").annotate(
        boxes=Sum("lines__quantity")
    )


def _transfer(transfer_id: int) -> dict:
    transfer = get_object_or_404(_transfers(), pk=transfer_id)
    lines = list(
        transfer.lines.select_related(
            "from_lot__inventory_item__sku__variant__product", "from_lot__shelf", "to_lot__shelf"
        ).order_by(*(f"from_lot__{f}" for f in WALK), "pk")
    )
    suggest: dict[int, int] = {}
    if transfer.transfer_status == "on_the_way":
        skus = {line.from_lot.inventory_item.sku_id for line in lines}
        for sku_id, shelf_id in (
            InventoryLot.objects.filter(
                inventory_item__warehouse_id=transfer.to_warehouse_id,
                inventory_item__sku_id__in=skus,
                shelf__isnull=False,
                shelf__is_active=True,
            )
            .order_by("-quantity_on_hand")
            .values_list("inventory_item__sku_id", "shelf_id")
        ):
            suggest.setdefault(sku_id, shelf_id)
    data = StockTransferRowSerializer(transfer).data
    data["lines"] = StockTransferLineSerializer(lines, many=True, context={"suggest": suggest}).data
    return data


class TransferSendLine(serializers.Serializer):
    lot_id = serializers.IntegerField(help_text="The batch's row on the sending shelf")
    quantity = serializers.IntegerField(min_value=1, max_value=100000)


class TransferSendInput(serializers.Serializer):
    from_warehouse_id = serializers.PrimaryKeyRelatedField(queryset=Warehouse.objects.filter(is_active=True))
    to_warehouse_id = serializers.PrimaryKeyRelatedField(queryset=Warehouse.objects.filter(is_active=True))
    lines = serializers.ListField(child=TransferSendLine(), min_length=1, max_length=500)
    note = serializers.CharField(max_length=255, allow_blank=True, required=False, default="")

    def validate_lines(self, lines):
        if len({line["lot_id"] for line in lines}) != len(lines):
            raise serializers.ValidationError(_("A batch is listed twice. Put all its boxes on one line."))
        return lines


class TransfersView(StaffView):
    """Transfers, newest first (?status=on_the_way|received|cancelled); POST sends one."""

    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(
        tags=["admin"],
        operation_id="admin_transfers_list",
        parameters=[OpenApiParameter("status", str, enum=["on_the_way", "received", "cancelled"])],
        responses=StockTransferPage,
    )
    def get(self, request):
        rows = _transfers().order_by("-sent_at", "-pk")
        if status := request.query_params.get("status"):
            rows = rows.filter(transfer_status=status)
        return _page(rows, request, self, StockTransferRowSerializer)

    @extend_schema(tags=["admin"], request=TransferSendInput, responses={201: StockTransferSerializer})
    def post(self, request):
        data = TransferSendInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        lots = InventoryLot.objects.in_bulk([line["lot_id"] for line in v["lines"]])
        if len(lots) != len(v["lines"]):
            raise ApiError("lots_not_found", _("Some of those batches don't exist any more. Reload and try again."))
        transfer = transfers.send(
            v["from_warehouse_id"],
            v["to_warehouse_id"],
            [(lots[line["lot_id"]], line["quantity"]) for line in v["lines"]],
            v["note"],
            request.user,
        )
        audit(request, "transfer.send", transfer, {"number": transfer.number, "lines": len(v["lines"])})
        return Response(_transfer(transfer.pk), status=201)


class TransferView(StaffView):
    permissions = {"GET": READ}

    @extend_schema(tags=["admin"], responses=StockTransferSerializer)
    def get(self, request, transfer_id: int):
        return Response(_transfer(transfer_id))


class ArrivedLine(serializers.Serializer):
    line_id = serializers.IntegerField()
    received_quantity = serializers.IntegerField(min_value=0, max_value=100000)
    shelf_id = serializers.IntegerField(required=False, allow_null=True, default=None)


class TransferArrivalInput(serializers.Serializer):
    lines = serializers.ListField(child=ArrivedLine(), min_length=1, max_length=500)


class TransferReceiveView(StaffView):
    """What arrived, line by line, and the shelf it goes on. Boxes short of what was sent are booked as missing."""

    permissions = {"POST": WRITE}

    @extend_schema(tags=["admin"], request=TransferArrivalInput, responses=StockTransferSerializer)
    def post(self, request, transfer_id: int):
        transfer = get_object_or_404(StockTransfer, pk=transfer_id)
        data = TransferArrivalInput(data=request.data)
        data.is_valid(raise_exception=True)
        lines = data.validated_data["lines"]
        shelves = Shelf.objects.in_bulk([x["shelf_id"] for x in lines if x["shelf_id"]])
        if any(x["shelf_id"] and x["shelf_id"] not in shelves for x in lines):
            raise ApiError("shelf_not_found", _("A shelf was switched off or removed. Reload and try again."))
        transfers.receive(
            transfer,
            {x["line_id"]: (x["received_quantity"], shelves.get(x["shelf_id"])) for x in lines},
            request.user,
        )
        out = _transfer(transfer_id)
        missing = sum(line["quantity"] - (line["received_quantity"] or 0) for line in out["lines"])
        audit(request, "transfer.receive", transfer, {"number": out["number"], "missing": missing})
        published("catalog")  # sold-out shades may be back on sale
        return Response(out)


class TransferCancelView(StaffView):
    """Sent by mistake: the boxes go back to the shelves they left."""

    permissions = {"POST": WRITE}

    @extend_schema(tags=["admin"], request=None, responses=StockTransferSerializer)
    def post(self, request, transfer_id: int):
        transfer = get_object_or_404(StockTransfer, pk=transfer_id)
        transfers.cancel(transfer, request.user)
        audit(request, "transfer.cancel", transfer, {"number": transfer.number})
        published("catalog")
        return Response(_transfer(transfer_id))
