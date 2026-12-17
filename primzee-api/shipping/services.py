"""Fulfilment (PRIMZEE Admin): pack with a lot per box, ship, deliver. One shipment per order at launch.

processing --pack--> packed --ship--> shipped --deliver--> delivered (cash on delivery is captured here)
"""

from collections import defaultdict

from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _

from core.errors import ApiError
from engagement.services import notify
from inventory import services as stock
from inventory.models import InventoryLot
from optical.services import waiting
from orders.models import Order
from orders.services import transition
from payments.models import Payment
from shipping.models import Shipment, ShipmentEvent, ShipmentItem


def pack(order: Order, picks: list[tuple[int, int, int]], by=None) -> Shipment:
    """`picks` is (order_item_id, lot_id, quantity). Every box of the order must come from a named lot."""
    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=order.pk)
        if waiting(order):
            raise ApiError(
                "lenses_not_ready",
                _("The prescription glasses in this order aren't ready. Pack it after their quality check."),
                409,
            )
        items = {item.pk: item for item in order.items.all()}
        lots = InventoryLot.objects.select_related("inventory_item").in_bulk([lot_id for _, lot_id, _ in picks])
        covered: dict[int, int] = defaultdict(int)
        for item_id, lot_id, quantity in picks:
            if item_id not in items or lot_id not in lots or quantity <= 0:
                raise ApiError("invalid_pick", _("A picked line doesn't belong to this order. Reload and try again."))
            covered[item_id] += quantity
        short = [item.sku_code for item in items.values() if covered[item.pk] != item.quantity]
        if short:
            raise ApiError(
                "pick_incomplete",
                _("Pick exactly the ordered number of boxes for every line: %(skus)s.") % {"skus": ", ".join(short)},
                fields={code: ["quantity_mismatch"] for code in short},
            )
        transition(order, "packed", by=by)
        stock.pick(order, [(items[i].sku_id, lots[lot], q) for i, lot, q in picks], by=by)
        cod = order.payments.filter(payment_method="cash_on_delivery", payment_status="initiated").first()
        shipment = Shipment.objects.create(
            order=order,
            shipping_method=order.shipping_method,
            carrier_code=order.shipping_method.carrier_code,
            cod_amount=cod.amount if cod else None,  # what's left after any gift card
        )
        ShipmentItem.objects.bulk_create(
            ShipmentItem(shipment=shipment, order_item_id=i, inventory_lot_id=lot, quantity=q) for i, lot, q in picks
        )
    return shipment


def ship(order: Order, tracking_number: str = "", by=None) -> None:
    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=order.pk)
        transition(order, "shipped", by=by)
        shipment = order.shipments.get(shipment_status="label_created")
        tracking_number = tracking_number.strip()
        taken = (
            Shipment.objects.filter(carrier_code=shipment.carrier_code, tracking_number=tracking_number)
            .exclude(pk=shipment.pk)
            .select_related("order")
            .first()
            if tracking_number
            else None
        )
        if taken:  # a reused or mistyped label: say so (the database would refuse it anyway, as a crash)
            raise ApiError(
                "tracking_taken",
                _("Waybill %(number)s is already on order %(order)s. Check the number on the label.")
                % {"number": tracking_number, "order": taken.order.order_number},
                409,
                fields={"tracking_number": ["taken"]},
            )
        shipment.tracking_number = tracking_number or None
        shipment.shipment_status, shipment.shipped_at = "in_transit", timezone.now()
        shipment.save(update_fields=["tracking_number", "shipment_status", "shipped_at", "updated_at"])
        ShipmentEvent.objects.create(shipment=shipment, event_status="in_transit", occurred_at=shipment.shipped_at)
        pickup = order.shipping_method.carrier_code == "pickup"  # "shipped" = ready at the pickup point
        transaction.on_commit(lambda: notify(order, "order.ready_for_pickup" if pickup else "order.shipped"))


def deliver(order: Order, by=None) -> None:
    """Handed over. For cash on delivery this is when the money is collected (reconciled against the carrier)."""
    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=order.pk)
        transition(order, "delivered", by=by)
        now = timezone.now()
        for shipment in order.shipments.filter(shipment_status="in_transit"):
            shipment.shipment_status, shipment.delivered_at = "delivered", now
            shipment.save(update_fields=["shipment_status", "delivered_at", "updated_at"])
            ShipmentEvent.objects.create(shipment=shipment, event_status="delivered", occurred_at=now)
        collected = Payment.objects.filter(
            order=order, payment_method="cash_on_delivery", payment_status="initiated"
        ).update(payment_status="captured", captured_at=now, updated_at=now)
        if collected:
            order.payment_status, order.paid_at = "paid", now
            order.save(update_fields=["payment_status", "paid_at", "updated_at"])
        # Points come once the order can no longer be returned (rewards.finalize_due, nightly), not now.
        transaction.on_commit(lambda: notify(order, "order.delivered"))


def unpack(order: Order, by=None, note: str = "") -> None:
    """A packed or shipped order is cancelled (refused, returned to sender): its boxes go back to their lots."""
    for shipment in order.shipments.exclude(shipment_status__in=["delivered", "returned_to_sender"]):
        picked = shipment.items.select_related("inventory_lot")
        stock.restock(order, [(i.inventory_lot, i.quantity) for i in picked if i.inventory_lot], by, note)
        shipment.shipment_status = "returned_to_sender"
        shipment.save(update_fields=["shipment_status", "updated_at"])
