"""Transfers: boxes sent from one warehouse to another. Sending takes them off the sending shelves at once; they're
"on the way" until the other warehouse receives them onto its shelves. Boxes that never arrive are booked as missing
(an adjustment, so the books show the loss). Moves are not valued: the boxes are still ours, at their batch's cost.
"""

from django.db import transaction
from django.db.models import F
from django.utils import timezone
from django.utils.translation import gettext as _

from core.errors import ApiError
from inventory import services as stock
from inventory.models import (
    InventoryItem,
    InventoryLot,
    InventoryMovement,
    Shelf,
    StockTransfer,
    StockTransferLine,
    Warehouse,
)


def _book(lot: InventoryLot, delta: int, transfer: StockTransfer, by) -> None:
    InventoryLot.objects.filter(pk=lot.pk).update(quantity_on_hand=F("quantity_on_hand") + delta)
    InventoryItem.objects.filter(pk=lot.inventory_item_id).update(
        quantity_on_hand=F("quantity_on_hand") + delta, updated_at=timezone.now()
    )
    InventoryMovement.objects.create(
        inventory_item_id=lot.inventory_item_id,
        inventory_lot=lot,
        movement_type="transfer",
        quantity_delta=delta,
        reference_type="transfer",
        reference_id=transfer.pk,
        note=transfer.number,
        created_by_user=by,
    )


def _arrive(lot: InventoryLot, boxes: int, transfer: StockTransfer, by) -> None:
    """Boxes land on `lot`'s shelf. A batch recalled while they were on the way is set aside like the rest of it."""
    _book(lot, boxes, transfer, by)
    recalled = stock.batch_rows(lot.inventory_item.sku_id, lot.lot_number).filter(recalled_at__isnull=False).first()
    if recalled:
        stock.adjust(lot, -boxes, f"recall: {recalled.recall_note}"[:255], by)
        InventoryLot.objects.filter(pk=lot.pk).update(
            recalled_at=recalled.recalled_at,
            recall_note=recalled.recall_note,
            recalled_quantity=F("recalled_quantity") + boxes,
        )


def send(source: Warehouse, to: Warehouse, lines: list[tuple[InventoryLot, int]], note: str = "", by=None):
    """`lines`: (a batch's row on one of `source`'s shelves, boxes). Holds for orders on those boxes move to other
    warehouses if they can; otherwise it's refused."""
    if source.pk == to.pk:
        raise ApiError("same_warehouse", _("Send the boxes to a different warehouse."))
    if not to.is_active:
        raise ApiError("warehouse_closed", _("%(name)s is switched off.") % {"name": to.warehouse_name}, 409)
    with transaction.atomic():
        transfer = StockTransfer.objects.create(from_warehouse=source, to_warehouse=to, note=note[:255], sent_by=by)
        for lot, boxes in lines:
            lot = InventoryLot.objects.select_for_update().select_related("inventory_item__sku").get(pk=lot.pk)
            if lot.inventory_item.warehouse_id != source.pk:
                raise ApiError(
                    "not_in_warehouse",
                    _("Batch %(lot)s isn't in %(name)s. Reload and try again.")
                    % {"lot": lot.lot_number, "name": source.warehouse_name},
                    409,
                )
            if lot.recalled_at:
                raise ApiError(
                    "lot_recalled", _("Batch %(lot)s is recalled: don't send it.") % {"lot": lot.lot_number}, 409
                )
            if not 0 < boxes <= lot.quantity_on_hand:
                raise ApiError(
                    "lot_short",
                    _("Boxes of batch %(lot)s on that shelf: %(n)d. Send that many or fewer.")
                    % {"n": lot.quantity_on_hand, "lot": lot.lot_number},
                    409,
                    fields={lot.inventory_item.sku.sku_code: ["too_many"]},
                )
            stock.make_room(lot.inventory_item_id, boxes)
            _book(lot, -boxes, transfer, by)
            transfer.lines.create(from_lot=lot, quantity=boxes)
    return transfer


def _open(transfer: StockTransfer) -> StockTransfer:
    transfer = StockTransfer.objects.select_for_update().select_related("to_warehouse").get(pk=transfer.pk)
    if transfer.transfer_status != "on_the_way":
        raise ApiError(
            "transfer_closed",
            _("%(number)s isn't on the way any more. Reload to see what happened.") % {"number": transfer.number},
            409,
        )
    return transfer


def receive(transfer: StockTransfer, arrived: dict[int, tuple[int, Shelf | None]], by=None) -> StockTransfer:
    """`arrived`: line id -> (boxes that arrived, the shelf they go on). Every line must be given; boxes short of
    what was sent are booked as missing."""
    with transaction.atomic():
        transfer = _open(transfer)
        lines = list(transfer.lines.select_related("from_lot__inventory_item"))
        if {line.pk for line in lines} != set(arrived):
            raise ApiError("lines_mismatch", _("Enter what arrived for every line of the transfer."))
        for line in lines:
            boxes, shelf = arrived[line.pk]
            if boxes > line.quantity:
                raise ApiError(
                    "more_than_sent",
                    _("Boxes of batch %(lot)s sent: %(n)d. Enter that many or fewer.")
                    % {"n": line.quantity, "lot": line.from_lot.lot_number},
                    fields={str(line.pk): ["more_than_sent"]},
                )
            if shelf is not None and (shelf.warehouse_id != transfer.to_warehouse_id or not shelf.is_active):
                raise ApiError(
                    "shelf_not_here",
                    _("Shelf %(shelf)s isn't in use in %(warehouse)s. Pick one of its shelves.")
                    % {"shelf": shelf.code, "warehouse": transfer.to_warehouse.warehouse_name},
                    fields={str(line.pk): ["shelf"]},
                )
            source = line.from_lot
            item, _made = InventoryItem.objects.get_or_create(
                sku_id=source.inventory_item.sku_id, warehouse=transfer.to_warehouse
            )
            to, _made = InventoryLot.objects.get_or_create(
                inventory_item=item,
                lot_number=source.lot_number,
                shelf=shelf,
                defaults={"expiry_date": source.expiry_date, "unit_cost": source.unit_cost},
            )
            recalled = stock.batch_rows(source.inventory_item.sku_id, source.lot_number).filter(
                recalled_at__isnull=False
            )
            if (first := recalled.first()) is not None:  # every row of a recalled batch says so (QA-W02)
                InventoryLot.objects.filter(pk=to.pk, recalled_at__isnull=True).update(
                    recalled_at=first.recalled_at, recall_note=first.recall_note
                )
            if boxes:
                _arrive(to, boxes, transfer, by)
            if missing := line.quantity - boxes:  # booked in, then out as a loss: the books see it at cost
                _book(to, missing, transfer, by)
                stock.adjust(to, -missing, f"Missing from transfer {transfer.number}", by)
            line.received_quantity, line.to_lot = boxes, to
            line.save(update_fields=["received_quantity", "to_lot"])
        transfer.transfer_status, transfer.closed_by, transfer.closed_at = "received", by, timezone.now()
        transfer.save(update_fields=["transfer_status", "closed_by", "closed_at"])
    return transfer


def cancel(transfer: StockTransfer, by=None) -> StockTransfer:
    """Sent by mistake: the boxes go back to the shelves they left."""
    with transaction.atomic():
        transfer = _open(transfer)
        for line in transfer.lines.select_related("from_lot__inventory_item"):
            _arrive(line.from_lot, line.quantity, transfer, by)
        transfer.transfer_status, transfer.closed_by, transfer.closed_at = "cancelled", by, timezone.now()
        transfer.save(update_fields=["transfer_status", "closed_by", "closed_at"])
    return transfer


def on_the_way():
    """Lines still travelling (they count as stock at their batch's cost)."""
    return StockTransferLine.objects.filter(transfer__transfer_status="on_the_way").select_related("from_lot")
