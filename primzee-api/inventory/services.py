"""Stock rules. Overselling is impossible: reserve() is one conditional UPDATE and the DB CHECKs reserved <= on_hand.

Lifecycle (lot traceability needs stock to leave when a box is packed, not when it is paid):
  reserve  -> reserved += qty                    (order placed; card orders expire after reservation_minutes;
                                                  from as many warehouses as it takes: staff choose where to pack)
  commit   -> reservation committed, no expiry   (card paid, or COD placed)
  release  -> reserved -= qty                    (cancelled, payment failed or expired)
  pick     -> holds end (released), on_hand and lot on_hand -= qty (packing in one warehouse, PRIMZEE Admin);
              other orders' holds in the way move to warehouses with free boxes. sum(lots) == on_hand
  restock  -> on_hand and lot on_hand += qty     (a packed or shipped order comes back unopened)
  receive  -> on_hand and lot on_hand += qty     (a delivery, PRIMZEE Admin; same lot number adds to the lot)
  adjust   -> on_hand and lot on_hand +/- qty    (count corrections, damage; never below what orders hold)
  move     -> lot on_hand -= qty on one shelf, += on another (same warehouse; on_hand unchanged)
  write-off-> unsellable lots leave on_hand      (nightly: expiring sooner than min_expiry_days)
"""

from collections import Counter
from datetime import date, datetime, timedelta
from decimal import Decimal
from functools import reduce
from operator import or_

from django.db import IntegrityError, transaction
from django.db.models import DecimalField, ExpressionWrapper, F, Q, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from django.utils.translation import gettext as _

from administration import store_settings
from catalog.models import Sku
from core.errors import ApiError
from inventory.models import (
    WALK,
    InventoryItem,
    InventoryLot,
    InventoryMovement,
    InventoryReservation,
    Shelf,
    StockTransferLine,
    Warehouse,
)


def available(sku: Sku) -> int:
    totals = InventoryItem.objects.filter(sku=sku).aggregate(n=Sum(F("quantity_on_hand") - F("quantity_reserved")))
    return max(0, totals["n"] or 0)


def insufficient(sku: Sku, left: int) -> ApiError:
    if sku.variant.product.category.product_kind == "lenses":
        message = _("This power is sold out.") if left <= 0 else _("Only %(n)d left in this power.") % {"n": left}
    else:
        message = _("This item is sold out.") if left <= 0 else _("Only %(n)d left of this item.") % {"n": left}
    return ApiError("insufficient_stock", message, 409, fields={sku.sku_code: [f"max_available_{left}"]})


def _hold(order_id: int, item_id: int, quantity: int, expires_at: datetime, status: str = "active"):
    InventoryItem.objects.filter(pk=item_id).update(
        quantity_reserved=F("quantity_reserved") + quantity, updated_at=timezone.now()
    )
    InventoryMovement.objects.create(
        inventory_item_id=item_id,
        movement_type="reservation",
        quantity_delta=quantity,
        reference_type="order",
        reference_id=order_id,
    )
    return InventoryReservation.objects.create(
        inventory_item_id=item_id,
        order_id=order_id,
        quantity=quantity,
        expires_at=expires_at,
        reservation_status=status,
    )


def _unhold(reservation: InventoryReservation, quantity: int) -> None:
    InventoryItem.objects.filter(pk=reservation.inventory_item_id).update(
        quantity_reserved=F("quantity_reserved") - quantity, updated_at=timezone.now()
    )
    InventoryMovement.objects.create(
        inventory_item_id=reservation.inventory_item_id,
        movement_type="release",
        quantity_delta=-quantity,
        reference_type="order",
        reference_id=reservation.order_id,
    )


def _items(sku_id: int) -> list[InventoryItem]:
    """Every warehouse's row of an item, locked (always in pk order, so two checkouts never deadlock)."""
    return list(InventoryItem.objects.select_for_update().filter(sku_id=sku_id).order_by("pk"))


def reserve(order, sku: Sku, quantity: int, expires_at: datetime) -> None:
    """Holds stock for an order in the caller's transaction, from as many warehouses as it takes (staff choose
    where to pack). Raises 409 insufficient_stock if all of them together don't have it."""
    items = _items(sku.pk)
    if sum(max(0, i.quantity_on_hand - i.quantity_reserved) for i in items) < quantity:
        raise insufficient(sku, available(sku))
    left = quantity
    for item in items:
        take = min(left, item.quantity_on_hand - item.quantity_reserved)
        if take > 0:
            _hold(order.pk, item.pk, take, expires_at)
            left -= take


def make_room(item_id: int, boxes: int) -> None:
    """`boxes` are about to leave this warehouse's shelves (packed or sent away): other orders' holds here that are
    in the way move to warehouses with free boxes of the same item. Holds only promise a box somewhere; staff
    choose where it's packed. Refused, with a message, when the other warehouses have no room either."""
    items = {i.pk: i for i in _items(InventoryItem.objects.get(pk=item_id).sku_id)}
    here = items[item_id]
    short = boxes - (here.quantity_on_hand - here.quantity_reserved)
    if short <= 0:
        return
    room = {pk: i.quantity_on_hand - i.quantity_reserved for pk, i in items.items() if pk != item_id}
    holds = InventoryReservation.objects.select_for_update().filter(
        inventory_item_id=item_id, reservation_status__in=["active", "committed"]
    )
    for hold in holds.order_by("-pk"):  # newest holds move first
        for pk in room:
            n = min(short, hold.quantity, room[pk])
            if n <= 0:
                continue
            _unhold(hold, n)
            _hold(hold.order_id, pk, n, hold.expires_at, hold.reservation_status)
            room[pk] -= n
            short -= n
            if n == hold.quantity:  # all of it moved
                hold.reservation_status = "released"
            else:
                hold.quantity -= n
            hold.save(update_fields=["quantity", "reservation_status"])
            if short <= 0:
                return
            if hold.reservation_status == "released":
                break
    raise ApiError(
        "held_for_orders",
        _("Boxes of %(sku)s free in %(warehouse)s: %(n)d. The rest are held for other orders.")
        % {
            "n": max(0, here.quantity_on_hand - here.quantity_reserved),
            "sku": here.sku.sku_code,
            "warehouse": here.warehouse.warehouse_name,
        },
        409,
        fields={here.sku.sku_code: ["held_for_orders"]},
    )


def commit(order) -> None:
    InventoryReservation.objects.filter(order=order, reservation_status="active").update(reservation_status="committed")


def release(order, status: str = "released") -> None:
    """Gives back every unpicked hold of an order (cancelled / failed / expired)."""
    for reservation in InventoryReservation.objects.select_for_update().filter(
        order=order, reservation_status__in=["active", "committed"]
    ):
        InventoryItem.objects.filter(pk=reservation.inventory_item_id).update(
            quantity_reserved=F("quantity_reserved") - reservation.quantity, updated_at=timezone.now()
        )
        InventoryMovement.objects.create(
            inventory_item_id=reservation.inventory_item_id,
            movement_type="release",
            quantity_delta=-reservation.quantity,
            reference_type="order",
            reference_id=order.pk,
        )
        reservation.reservation_status = status
        reservation.save(update_fields=["reservation_status"])


def sellable_from() -> date:
    """Lots expiring before this date are never packed (min_expiry_days, so a customer gets months of wear)."""
    return timezone.localdate() + timedelta(days=int(store_settings.get("min_expiry_days")))


def pickable_lots(sku_id: int):
    """Lots a packer may take for this SKU, first-expiring first (FEFO), then in shelf order. Never a recalled one.
    Every warehouse's: the packer chooses one."""
    return (
        InventoryLot.objects.filter(
            inventory_item__sku_id=sku_id,
            quantity_on_hand__gt=0,
            expiry_date__gte=sellable_from(),
            recalled_at__isnull=True,
        )
        .select_related("inventory_item__warehouse", "shelf")
        .order_by("expiry_date", *WALK, "pk")
    )


def batch_rows(sku_id: int, lot_number: str):
    """Every row of a batch: the same item and batch number, on any shelf of any warehouse."""
    return InventoryLot.objects.filter(inventory_item__sku_id=sku_id, lot_number=lot_number)


def batches(lot_ids):
    """The lot ids widened to every row of their batches."""
    pairs = set(InventoryLot.objects.filter(pk__in=lot_ids).values_list("inventory_item__sku_id", "lot_number"))
    if not pairs:
        return []
    match = reduce(or_, (Q(inventory_item__sku_id=sku, lot_number=number) for sku, number in pairs))
    return list(InventoryLot.objects.filter(match).values_list("pk", flat=True))


def pick(order, picks: list[tuple[int, InventoryLot, int]], by=None) -> None:
    """Packing, in the caller's transaction: the order's holds end and the picked boxes leave their lots.

    `picks` is (sku_id, lot, quantity), all from one warehouse (one parcel). The caller checks they cover the order
    exactly; this checks each lot.
    """
    if len({lot.inventory_item.warehouse_id for _sku, lot, _q in picks}) > 1:
        raise ApiError(
            "pack_one_warehouse",
            _("Pack all of an order's boxes in one warehouse. Move the missing boxes there with a transfer first."),
            409,
        )
    for reservation in InventoryReservation.objects.select_for_update().filter(
        order=order, reservation_status__in=["active", "committed"]
    ):
        InventoryItem.objects.filter(pk=reservation.inventory_item_id).update(
            quantity_reserved=F("quantity_reserved") - reservation.quantity, updated_at=timezone.now()
        )
        reservation.reservation_status = "released"  # schema has no "picked": the shipment movement records it
        reservation.save(update_fields=["reservation_status"])
    need: Counter[int] = Counter()
    for _sku, lot, quantity in picks:
        need[lot.inventory_item_id] += quantity
    for item_id, boxes in need.items():
        make_room(item_id, boxes)
    for sku_id, lot, quantity in picks:
        if lot.inventory_item.sku_id != sku_id or lot.expiry_date < sellable_from() or lot.recalled_at:
            raise ApiError(
                "lot_not_pickable",
                _("Batch %(lot)s can't be used for this item. Pick another batch that isn't near expiry.")
                % {"lot": lot.lot_number},
                409,
                fields={lot.lot_number: ["not_pickable"]},
            )
        taken = InventoryLot.objects.filter(pk=lot.pk, quantity_on_hand__gte=quantity).update(
            quantity_on_hand=F("quantity_on_hand") - quantity
        )
        if not taken:
            raise ApiError(
                "lot_short",
                _("Batch %(lot)s has fewer boxes than that. Split the item across another batch.")
                % {"lot": lot.lot_number},
                409,
                fields={lot.lot_number: ["short"]},
            )
        InventoryItem.objects.filter(pk=lot.inventory_item_id).update(
            quantity_on_hand=F("quantity_on_hand") - quantity, updated_at=timezone.now()
        )
        InventoryMovement.objects.create(
            inventory_item_id=lot.inventory_item_id,
            inventory_lot=lot,
            movement_type="shipment",
            quantity_delta=-quantity,
            unit_cost=lot.unit_cost,
            reference_type="order",
            reference_id=order.pk,
            created_by_user=by,
        )


def restock(order, lots: list[tuple[InventoryLot, int]], by=None, note: str = "") -> None:
    """Unopened boxes back on the shelf, into the lots they were picked from. A recalled batch's boxes stay off
    the shelf: they are set aside with the rest of the recall."""
    for lot, quantity in lots:
        if InventoryLot.objects.filter(pk=lot.pk, recalled_at__isnull=False).exists():
            InventoryLot.objects.filter(pk=lot.pk).update(recalled_quantity=F("recalled_quantity") + quantity)
            continue
        InventoryLot.objects.filter(pk=lot.pk).update(quantity_on_hand=F("quantity_on_hand") + quantity)
        InventoryItem.objects.filter(pk=lot.inventory_item_id).update(
            quantity_on_hand=F("quantity_on_hand") + quantity, updated_at=timezone.now()
        )
        InventoryMovement.objects.create(
            inventory_item_id=lot.inventory_item_id,
            inventory_lot=lot,
            movement_type="return",
            quantity_delta=quantity,
            unit_cost=lot.unit_cost,
            reference_type="order",
            reference_id=order.pk,
            note=note[:255],
            created_by_user=by,
        )


NO_EXPIRY = date(9999, 12, 31)  # a batch that never expires (frames): screens say "No expiry" for this date
NO_BATCH = "NO-BATCH"  # boxes without a batch number, where the category doesn't need one


def _batch_rule(sku: Sku, lot_number: str, expiry: date | None) -> tuple[str, date]:
    """The batch and expiry a delivery is kept under, by its category's rule: lenses need both, frames neither."""
    rule = sku.variant.product.category.expiry_rule
    if rule == "required" and not (lot_number and expiry):
        raise ApiError(
            "expiry_required",
            _("Enter the batch number and expiry date printed on the box of %(item)s.") % {"item": sku.sku_code},
            fields={sku.sku_code: ["expiry"]},
        )
    return lot_number or NO_BATCH, NO_EXPIRY if rule == "none" or expiry is None else expiry


def receive(
    sku: Sku,
    quantity: int,
    lot_number: str,
    expiry: date | None,
    by=None,
    note: str = "",
    unit_cost: Decimal | None = None,
    supplier=None,
    landed: Decimal | None = None,
    purchase_order=None,
    warehouse: Warehouse | None = None,
    shelf: Shelf | None = None,
) -> InventoryLot:
    """A delivery into `warehouse` (default: the first one), onto `shelf` (or "no shelf yet"). Refuses lots that
    could never be sold (too close to expiry).

    `unit_cost`: what one box cost. More boxes into a batch that already has a cost average by quantity; without
    one, boxes into a costed batch take its cost (same batch, same price). `supplier`: who delivered it (it's
    owed to them until paid). `landed`: one box's share of the delivery's shipping and customs, added to the batch's
    cost but not owed to the supplier. `purchase_order`: the order it was delivered against. Expiry, cost and recall
    are the batch's: the same on every shelf and in every warehouse."""
    lot_number, expiry = _batch_rule(sku, lot_number, expiry)
    if expiry < sellable_from():
        raise ApiError(
            "lot_expires_too_soon",
            _(
                "Batch %(lot)s expires on %(date)s, too soon to sell "
                "(minimum shelf life %(days)s days). Don't receive it."
            )
            % {"lot": lot_number, "date": expiry.isoformat(), "days": store_settings.get("min_expiry_days")},
            fields={sku.sku_code: ["expires_too_soon"]},
        )
    warehouse = warehouse or (
        shelf.warehouse if shelf else Warehouse.objects.filter(is_active=True).order_by("pk").first()
    )
    if warehouse is None or not warehouse.is_active:
        raise ApiError("no_warehouse", _("Add a warehouse before receiving stock."), 409)
    if shelf is not None and (shelf.warehouse_id != warehouse.pk or not shelf.is_active):
        raise ApiError(
            "shelf_not_here",
            _("Shelf %(shelf)s isn't in use in %(warehouse)s. Pick one of its shelves.")
            % {"shelf": shelf.code, "warehouse": warehouse.warehouse_name},
            fields={sku.sku_code: ["shelf"]},
        )
    rows = list(batch_rows(sku.pk, lot_number).select_for_update().order_by("pk"))
    if any(r.recalled_at for r in rows):
        raise ApiError(
            "lot_recalled",
            _("Batch %(lot)s is recalled. Don't receive it; lift the recall first if it was a mistake.")
            % {"lot": lot_number},
            409,
            fields={sku.sku_code: ["recalled"]},
        )
    if rows and rows[0].expiry_date != expiry:
        raise ApiError(
            "lot_expiry_mismatch",
            _("Batch %(lot)s is already in stock with expiry %(date)s. Check the box: same batch, same expiry.")
            % {"lot": lot_number, "date": rows[0].expiry_date.isoformat()},
            fields={sku.sku_code: ["expiry_mismatch"]},
        )
    cost = next((r.unit_cost for r in rows if r.unit_cost is not None), None)
    if unit_cost is not None:
        box = unit_cost + (landed or 0)
        uncosted = InventoryMovement.objects.filter(
            inventory_lot__in=rows, movement_type__in=VALUED, unit_cost__isnull=True
        )
        if cost is None and uncosted.exists():  # its earlier boxes take this cost, in the books too (QA-W01)
            set_lot_cost([r.pk for r in rows], box)
            cost = box
        travelling = StockTransferLine.objects.filter(transfer__transfer_status="on_the_way", from_lot__in=rows)
        held = sum(r.quantity_on_hand for r in rows) + (travelling.aggregate(n=Sum("quantity"))["n"] or 0)  # QA-W03
        cost = (
            box
            if cost is None or held <= 0
            else ((cost * held + box * quantity) / (held + quantity)).quantize(Decimal("0.001"))
        )
        batch_rows(sku.pk, lot_number).update(unit_cost=cost)
    item, _created = InventoryItem.objects.get_or_create(sku=sku, warehouse=warehouse)
    lot, _created = InventoryLot.objects.get_or_create(
        inventory_item=item, lot_number=lot_number, shelf=shelf, defaults={"expiry_date": expiry, "unit_cost": cost}
    )
    InventoryLot.objects.filter(pk=lot.pk).update(quantity_on_hand=F("quantity_on_hand") + quantity)
    InventoryItem.objects.filter(pk=item.pk).update(
        quantity_on_hand=F("quantity_on_hand") + quantity, updated_at=timezone.now()
    )
    InventoryMovement.objects.create(
        inventory_item=item,
        inventory_lot=lot,
        movement_type="receipt",
        quantity_delta=quantity,
        unit_cost=unit_cost if unit_cost is not None else lot.unit_cost,
        landed_cost=landed if unit_cost is not None and landed else None,
        supplier=supplier,
        reference_type="purchase_order" if purchase_order else "",
        reference_id=purchase_order.pk if purchase_order else None,
        note=note[:255],
        created_by_user=by,
    )
    return lot


def adjust(lot: InventoryLot, delta: int, reason: str, by=None) -> None:
    """A correction on one lot (count, damage, samples). The database refuses going below 0 or below what
    orders already hold; that comes back as a message, not an error page."""
    try:
        with transaction.atomic():
            InventoryLot.objects.filter(pk=lot.pk).update(quantity_on_hand=F("quantity_on_hand") + delta)
            InventoryItem.objects.filter(pk=lot.inventory_item_id).update(
                quantity_on_hand=F("quantity_on_hand") + delta, updated_at=timezone.now()
            )
            InventoryMovement.objects.create(
                inventory_item_id=lot.inventory_item_id,
                inventory_lot=lot,
                movement_type="adjustment",
                quantity_delta=delta,
                unit_cost=lot.unit_cost,
                note=reason[:255],
                created_by_user=by,
            )
    except IntegrityError:
        raise ApiError(
            "adjustment_too_large",
            _("That would take batch %(lot)s below zero, or below boxes already held for orders.")
            % {"lot": lot.lot_number},
            409,
            fields={"quantity_delta": ["too_large"]},
        ) from None


def move(lot: InventoryLot, quantity: int, shelf: Shelf | None, by=None) -> InventoryLot:
    """Boxes of one batch from one shelf to another in the same warehouse (or put away, from "no shelf yet").
    Stock doesn't change, only where it sits. Returns the batch's row on the new shelf."""
    with transaction.atomic():
        lot = (
            InventoryLot.objects.select_for_update(of=("self",))
            .select_related("inventory_item__warehouse", "shelf")
            .get(pk=lot.pk)
        )
        warehouse = lot.inventory_item.warehouse
        if shelf is None or shelf.warehouse_id != warehouse.pk or not shelf.is_active:
            raise ApiError(
                "shelf_not_here",
                _("Pick a shelf in use in %(warehouse)s. To another warehouse, send a transfer.")
                % {"warehouse": warehouse.warehouse_name},
                fields={"shelf_id": ["not_here"]},
            )
        if shelf.pk == lot.shelf_id:
            raise ApiError("same_shelf", _("These boxes are already on %(shelf)s.") % {"shelf": shelf.code})
        if lot.recalled_at:
            raise ApiError(
                "lot_recalled",
                _("Batch %(lot)s is recalled: leave its boxes where they are until the recall is dealt with.")
                % {"lot": lot.lot_number},
                409,
            )
        if not 0 < quantity <= lot.quantity_on_hand:
            raise ApiError(
                "lot_short",
                _("Boxes of batch %(lot)s here: %(n)d. Move that many or fewer.")
                % {"n": lot.quantity_on_hand, "lot": lot.lot_number},
                409,
                fields={"quantity": ["too_many"]},
            )
        to, _created = InventoryLot.objects.get_or_create(
            inventory_item_id=lot.inventory_item_id,
            lot_number=lot.lot_number,
            shelf=shelf,
            defaults={"expiry_date": lot.expiry_date, "unit_cost": lot.unit_cost},
        )
        InventoryLot.objects.filter(pk=lot.pk).update(quantity_on_hand=F("quantity_on_hand") - quantity)
        InventoryLot.objects.filter(pk=to.pk).update(quantity_on_hand=F("quantity_on_hand") + quantity)
        where = lot.shelf.code if lot.shelf else "no shelf"  # stock notes are in English for everyone
        for row, delta, note in ((lot, -quantity, f"to {shelf.code}"), (to, quantity, f"from {where}")):
            InventoryMovement.objects.create(
                inventory_item_id=lot.inventory_item_id,
                inventory_lot=row,
                movement_type="transfer",
                quantity_delta=delta,
                reference_type="shelf",
                note=f"Moved {note}",
                created_by_user=by,
            )
        return to


def recall(lot: InventoryLot, note: str, by=None) -> int:
    """Takes a batch off sale at once, on every shelf of every warehouse: the boxes not already held for orders
    leave stock (booked as written off, like damage), and none can be packed, received into it or put back on the
    shelf until the recall is lifted. Returns how many boxes were taken off. Boxes held for orders show on the
    batch's page to be repacked."""
    with transaction.atomic():
        lot = InventoryLot.objects.select_related("inventory_item").get(pk=lot.pk)
        rows = list(batch_rows(lot.inventory_item.sku_id, lot.lot_number).select_for_update().order_by("pk"))
        if any(r.recalled_at for r in rows):
            raise ApiError("already_recalled", _("Batch %(lot)s is already recalled.") % {"lot": lot.lot_number}, 409)
        taken, now = 0, timezone.now()
        for row in rows:
            item = InventoryItem.objects.get(pk=row.inventory_item_id)  # fresh: an earlier row may have changed it
            free = max(0, min(row.quantity_on_hand, item.quantity_on_hand - item.quantity_reserved))
            if free:
                adjust(row, -free, f"recall: {note}"[:255], by)
            row.recalled_at, row.recall_note, row.recalled_quantity = now, note[:255], free
            row.save(update_fields=["recalled_at", "recall_note", "recalled_quantity"])
            taken += free
        return taken


def lift_recall(lot: InventoryLot, by=None) -> int:
    """A recall that turned out not to be needed: the boxes taken off (and any returned since) go back on sale, on
    the shelves they were taken from."""
    with transaction.atomic():
        lot = InventoryLot.objects.select_related("inventory_item").get(pk=lot.pk)
        rows = list(batch_rows(lot.inventory_item.sku_id, lot.lot_number).select_for_update().order_by("pk"))
        if not any(r.recalled_at for r in rows):
            raise ApiError("not_recalled", _("Batch %(lot)s isn't recalled.") % {"lot": lot.lot_number}, 409)
        back = 0
        for row in rows:
            if row.recalled_quantity:
                adjust(row, row.recalled_quantity, "recall lifted", by)
                back += row.recalled_quantity
            row.recalled_at, row.recall_note, row.recalled_quantity = None, "", 0
            row.save(update_fields=["recalled_at", "recall_note", "recalled_quantity"])
        return back


def write_off_unsellable() -> int:
    """Nightly: boxes in lots past the minimum shelf life stop counting as stock (shoppers can't buy them).

    ponytail: boxes already held for orders stay until the order is packed from another lot or cancelled;
    the lot is written off down to what's free.
    """
    written = 0
    for lot in InventoryLot.objects.filter(quantity_on_hand__gt=0, expiry_date__lt=sellable_from()):
        item = InventoryItem.objects.get(pk=lot.inventory_item_id)  # fresh: another shelf's row may have changed it
        free = min(lot.quantity_on_hand, item.quantity_on_hand - item.quantity_reserved)
        if free > 0:
            adjust(lot, -free, f"write-off: expires {lot.expiry_date.isoformat()}, below minimum shelf life")
            written += free
    return written


VALUED = ["receipt", "shipment", "return", "adjustment"]


def set_lot_cost(lot_ids: list[int], unit_cost: Decimal) -> int:
    """Give batches a box cost, or correct a wrong one: every valued movement of the batches takes it, so profit and
    stock value follow. Returns how many movements changed.

    Closed months never change (accounting.PeriodClose): a movement there with no cost gets it booked today
    (cost_booked_on); one there that already has a different cost refuses the whole change, reopen that month first.
    Movements first costed now are opening stock (cost_added_later); corrected ones keep how they were booked.

    `unit_cost` is the whole box cost. A receipt's own cost is the supplier's part: its shipping and customs share
    (landed_cost) stays as it was booked, so the receipt takes the rest (QA-W17)."""
    from accounting.ledger import locked_through

    locked, today = locked_through(), timezone.localdate()
    lot_ids = batches(lot_ids)  # a batch has one cost, on every shelf and in every warehouse
    with transaction.atomic():
        lots = list(InventoryLot.objects.select_for_update().filter(pk__in=lot_ids))
        share = Coalesce(F("landed_cost"), Value(Decimal(0)))
        moves = InventoryMovement.objects.filter(inventory_lot__in=lot_ids, movement_type__in=VALUED).annotate(
            whole=ExpressionWrapper(F("unit_cost") + share, output_field=DecimalField(max_digits=12, decimal_places=3))
        )
        if (low := moves.filter(landed_cost__gt=unit_cost).first()) is not None:
            raise ApiError(
                "cost_below_shipping",
                _("A box of this batch carries QAR %(share)s of shipping and customs: its cost can't be less.")
                % {"share": low.landed_cost},
                fields={"unit_cost": ["below_shipping"]},
            )
        closed = (
            Q(cost_booked_on__isnull=True, created_at__date__lte=locked) | Q(cost_booked_on__lte=locked)
            if locked
            else Q(pk__in=[])
        )
        stuck = moves.filter(closed, unit_cost__isnull=False).exclude(whole=unit_cost).first()
        if stuck:
            number = next((lot.lot_number for lot in lots if lot.pk == stuck.inventory_lot_id), "")
            raise ApiError(
                "cost_in_closed_month",
                _(
                    "Batch %(lot)s already has boxes costed in months closed through %(date)s. "
                    "Reopen them in Month end to correct its cost."
                )
                % {"lot": number, "date": locked.isoformat() if locked else ""},
                409,
            )
        InventoryLot.objects.filter(pk__in=lot_ids).update(unit_cost=unit_cost)
        changed = moves.filter(closed, unit_cost__isnull=True).update(
            unit_cost=unit_cost, cost_added_later=True, cost_booked_on=today
        )
        opened = moves.exclude(closed)
        changed += opened.filter(unit_cost__isnull=True).update(unit_cost=unit_cost, cost_added_later=True)
        wrong = list(opened.filter(unit_cost__isnull=False).exclude(whole=unit_cost).values_list("pk", flat=True))
        changed += InventoryMovement.objects.filter(pk__in=wrong).update(unit_cost=Value(unit_cost) - share)
        return changed
