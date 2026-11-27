"""Stock counts: staff count the boxes of some products batch by batch, then the differences are booked as count
corrections. A line counted at 10:00 and applied at 16:00 is compared with what the system held at 10:00 (today's
boxes less whatever moved in or out of that batch since), so packing during a count never shows as a loss."""

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from django.utils.translation import gettext as _

from core.errors import ApiError
from inventory import services as stock
from inventory.models import InventoryLot, InventoryMovement, StockCount, StockCountLine


def start(product_ids: list[int], note: str = "", by=None) -> StockCount:
    """Every batch of these products with boxes on the shelf (recalled ones are counted too: they're still there)."""
    lots = list(
        InventoryLot.objects.filter(
            inventory_item__sku__variant__product_id__in=product_ids, quantity_on_hand__gt=0
        ).order_by("inventory_item__sku__sku_code", "expiry_date", "pk")
    )
    if not lots:
        raise ApiError("nothing_to_count", _("These products have no boxes on the shelf to count."), 409)
    with transaction.atomic():
        count = StockCount.objects.create(note=note, created_by=by)
        StockCountLine.objects.bulk_create(
            StockCountLine(stock_count=count, inventory_lot=lot, expected=lot.quantity_on_hand) for lot in lots
        )
    return count


def _open(count: StockCount) -> StockCount:
    if count.count_status != "counting":
        raise ApiError(
            "count_closed",
            _("%(count)s is finished, so it can't change. Start a new count.") % {"count": count.number},
            409,
        )
    return count


def record(count: StockCount, counts: dict[int, int | None]) -> None:
    """line id -> boxes counted (None clears it). Each line remembers when it was counted."""
    _open(count)
    lines = {line.pk: line for line in count.lines.filter(pk__in=counts)}
    if len(lines) != len(counts):
        raise ApiError("unknown_line", _("Some lines aren't on this count any more. Reload and try again."), 404)
    now = timezone.now()
    for pk, boxes in counts.items():
        line = lines[pk]
        if line.counted != boxes:
            line.counted, line.counted_at = boxes, now if boxes is not None else None
            line.save(update_fields=["counted", "counted_at"])


def held_when_counted(line: StockCountLine) -> int:
    """The batch's boxes in the system at the moment the line was counted."""
    since = InventoryMovement.objects.filter(inventory_lot=line.inventory_lot, created_at__gt=line.counted_at)
    moved = since.aggregate(n=Sum("quantity_delta"))["n"] or 0
    return line.inventory_lot.quantity_on_hand - moved


def apply(count: StockCount, by=None) -> StockCount:
    """Book each counted line's difference; lines not counted are left as they are. All or nothing."""
    with transaction.atomic():
        count = _open(StockCount.objects.select_for_update().get(pk=count.pk))
        lines = list(count.lines.filter(counted__isnull=False).select_related("inventory_lot"))
        if not lines:
            raise ApiError("nothing_counted", _("Count at least one batch before applying the count."), 409)
        for line in lines:
            line.inventory_lot = InventoryLot.objects.select_for_update().get(pk=line.inventory_lot_id)
            if line.counted is None or line.counted_at is None:  # (filtered out above)
                continue
            line.difference = line.counted - held_when_counted(line)
            if line.difference:
                # In English, like the other stock reasons: the history reads the same for everyone.
                stock.adjust(line.inventory_lot, line.difference, f"Count correction: {count.number}", by=by)
            line.save(update_fields=["difference"])
        count.count_status, count.applied_at = "applied", timezone.now()
        count.save(update_fields=["count_status", "applied_at"])
    return count
