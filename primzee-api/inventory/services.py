"""Stock rules. Overselling is impossible: reserve() is one conditional UPDATE and the DB CHECKs reserved <= on_hand.

Lifecycle (lot traceability needs stock to leave when a box is packed, not when it is paid):
  reserve  -> reserved += qty                    (order placed; card orders expire after reservation_minutes)
  commit   -> reservation committed, no expiry   (card paid, or COD placed)
  release  -> reserved -= qty                    (cancelled, payment failed or expired)
  pick     -> holds end (released), on_hand and lot on_hand -= qty (packing, PRIMZEE Admin): sum(lots) == on_hand
  restock  -> on_hand and lot on_hand += qty     (a packed or shipped order comes back unopened)
  receive  -> on_hand and lot on_hand += qty     (a delivery, PRIMZEE Admin; same lot number adds to the lot)
  adjust   -> on_hand and lot on_hand +/- qty    (count corrections, damage; never below what orders hold)
  write-off-> unsellable lots leave on_hand      (nightly: expiring sooner than min_expiry_days)
"""

from datetime import date, datetime, timedelta
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import F, Q, Sum
from django.utils import timezone
from django.utils.translation import gettext as _

from administration import store_settings
from catalog.models import Sku
from core.errors import ApiError
from inventory.models import InventoryItem, InventoryLot, InventoryMovement, InventoryReservation, Warehouse


def available(sku: Sku) -> int:
    totals = InventoryItem.objects.filter(sku=sku).aggregate(n=Sum(F("quantity_on_hand") - F("quantity_reserved")))
    return max(0, totals["n"] or 0)


def insufficient(sku: Sku, left: int) -> ApiError:
    message = _("This power is sold out.") if left <= 0 else _("Only %(n)d left in this power.") % {"n": left}
    return ApiError("insufficient_stock", message, 409, fields={sku.sku_code: [f"max_available_{left}"]})


def reserve(order, sku: Sku, quantity: int, expires_at: datetime) -> InventoryReservation:
    """Holds stock for an order in the caller's transaction. Raises 409 insufficient_stock if it isn't there."""
    for item_id in InventoryItem.objects.filter(sku=sku).order_by("pk").values_list("pk", flat=True):
        held = InventoryItem.objects.filter(pk=item_id, quantity_on_hand__gte=F("quantity_reserved") + quantity).update(
            quantity_reserved=F("quantity_reserved") + quantity, updated_at=timezone.now()
        )
        if held:  # ponytail: one warehouse (Doha) at launch; split across warehouses when a second one opens
            InventoryMovement.objects.create(
                inventory_item_id=item_id,
                movement_type="reservation",
                quantity_delta=quantity,
                reference_type="order",
                reference_id=order.pk,
            )
            return InventoryReservation.objects.create(
                inventory_item_id=item_id, order=order, quantity=quantity, expires_at=expires_at
            )
    raise insufficient(sku, available(sku))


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
    """Lots a packer may take for this SKU, first-expiring first (FEFO)."""
    return InventoryLot.objects.filter(
        inventory_item__sku_id=sku_id, quantity_on_hand__gt=0, expiry_date__gte=sellable_from()
    ).order_by("expiry_date", "pk")


def pick(order, picks: list[tuple[int, InventoryLot, int]], by=None) -> None:
    """Packing, in the caller's transaction: the order's holds end and the picked boxes leave their lots.

    `picks` is (sku_id, lot, quantity). The caller checks they cover the order exactly; this checks each lot.
    """
    for reservation in InventoryReservation.objects.select_for_update().filter(
        order=order, reservation_status__in=["active", "committed"]
    ):
        InventoryItem.objects.filter(pk=reservation.inventory_item_id).update(
            quantity_reserved=F("quantity_reserved") - reservation.quantity, updated_at=timezone.now()
        )
        reservation.reservation_status = "released"  # schema has no "picked": the shipment movement records it
        reservation.save(update_fields=["reservation_status"])
    for sku_id, lot, quantity in picks:
        if lot.inventory_item.sku_id != sku_id or lot.expiry_date < sellable_from():
            raise ApiError(
                "lot_not_pickable",
                _("Batch %(lot)s can't be used for this item. Pick a batch of the same power that isn't near expiry.")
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
    """Unopened boxes back on the shelf, into the lots they were picked from."""
    for lot, quantity in lots:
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


def receive(
    sku: Sku,
    quantity: int,
    lot_number: str,
    expiry: date,
    by=None,
    note: str = "",
    unit_cost: Decimal | None = None,
    supplier=None,
) -> InventoryLot:
    """A delivery into the main warehouse. Refuses lots that could never be sold (too close to expiry).

    `unit_cost`: what one box cost. More boxes into a batch that already has a cost average by quantity; without
    one, boxes into a costed batch take its cost (same batch, same price). `supplier`: who delivered it (it's
    owed to them until paid)."""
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
    warehouse = Warehouse.objects.filter(is_active=True).order_by("pk").first()
    if warehouse is None:
        raise ApiError("no_warehouse", _("Add a warehouse before receiving stock."), 409)
    item, _created = InventoryItem.objects.get_or_create(sku=sku, warehouse=warehouse)
    lot, created = InventoryLot.objects.get_or_create(
        inventory_item=item, lot_number=lot_number, defaults={"expiry_date": expiry}
    )
    if not created and lot.expiry_date != expiry:
        raise ApiError(
            "lot_expiry_mismatch",
            _("Batch %(lot)s is already in stock with expiry %(date)s. Check the box: same batch, same expiry.")
            % {"lot": lot_number, "date": lot.expiry_date.isoformat()},
            fields={sku.sku_code: ["expiry_mismatch"]},
        )
    if unit_cost is not None:
        lot = InventoryLot.objects.select_for_update().get(pk=lot.pk)
        held = lot.quantity_on_hand
        lot.unit_cost = (
            unit_cost
            if lot.unit_cost is None or held <= 0
            else ((lot.unit_cost * held + unit_cost * quantity) / (held + quantity)).quantize(Decimal("0.001"))
        )
        lot.save(update_fields=["unit_cost"])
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
        supplier=supplier,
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


def write_off_unsellable() -> int:
    """Nightly: boxes in lots past the minimum shelf life stop counting as stock (shoppers can't buy them).

    ponytail: boxes already held for orders stay until the order is packed from another lot or cancelled;
    the lot is written off down to what's free.
    """
    written = 0
    for lot in InventoryLot.objects.filter(quantity_on_hand__gt=0, expiry_date__lt=sellable_from()).select_related(
        "inventory_item"
    ):
        item = lot.inventory_item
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
    Movements first costed now are opening stock (cost_added_later); corrected ones keep how they were booked."""
    from accounting.ledger import locked_through

    locked, today = locked_through(), timezone.localdate()
    with transaction.atomic():
        lots = list(InventoryLot.objects.select_for_update().filter(pk__in=lot_ids))
        moves = InventoryMovement.objects.filter(inventory_lot__in=lot_ids, movement_type__in=VALUED)
        closed = (
            Q(cost_booked_on__isnull=True, created_at__date__lte=locked) | Q(cost_booked_on__lte=locked)
            if locked
            else Q(pk__in=[])
        )
        stuck = moves.filter(closed, unit_cost__isnull=False).exclude(unit_cost=unit_cost).first()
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
        changed += opened.filter(unit_cost__isnull=False).exclude(unit_cost=unit_cost).update(unit_cost=unit_cost)
        return changed
