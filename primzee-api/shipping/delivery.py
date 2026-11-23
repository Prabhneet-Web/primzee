"""Delivery windows and pickup points: what checkout offers, and the same check again when the order is placed.

Windows apply to PRIMZEE's own deliveries (carrier_code "primzee") once staff add any; carrier deliveries (Aramex)
can't promise a time. Pickup methods (carrier_code "pickup") need at least one active pickup point.
"""

from collections import Counter
from datetime import date, datetime, timedelta
from typing import TypedDict
from zoneinfo import ZoneInfo

from django.db.models import Count
from django.utils import timezone

from administration import store_settings
from administration.store_settings import WEEKDAYS
from shipping.models import DeliverySlot, PickupPoint, ShippingMethod

DOHA = ZoneInfo("Asia/Qatar")
CLOSED_ORDERS = ["cancelled", "payment_failed"]  # their windows are free again


class SlotOption(TypedDict):
    slot: DeliverySlot
    available: bool


class Day(TypedDict):
    date: date
    slots: list[SlotOption]


def is_pickup(method: ShippingMethod | None) -> bool:
    return method is not None and method.carrier_code == "pickup"


def pickup_points():
    return PickupPoint.objects.filter(is_active=True).order_by("sort_order", "pk")


def _slots() -> list[DeliverySlot]:
    return list(DeliverySlot.objects.filter(is_active=True).order_by("sort_order", "start_time", "pk"))


def _dates(method: ShippingMethod, today: date) -> list[date]:
    closed = set(store_settings.get("delivery_closed_days"))
    first = today + timedelta(days=method.estimated_days_min)
    wanted = int(store_settings.get("delivery_days_ahead"))
    days = (first + timedelta(days=i) for i in range(wanted + 7))  # a week's slack covers closed days
    return [d for d in days if WEEKDAYS[d.weekday()] not in closed][:wanted]


def _open(slot: DeliverySlot, day: date, now: datetime, taken: int) -> bool:
    lead = timedelta(minutes=int(store_settings.get("slot_lead_minutes")))
    starts = datetime.combine(day, slot.start_time, DOHA)
    return starts - lead > now and (slot.capacity_per_day is None or taken < slot.capacity_per_day)


def delivery_days(method: ShippingMethod | None, now: datetime | None = None) -> list[Day]:
    """The days and windows checkout offers for `method`; [] when it takes no window."""
    if method is None or method.carrier_code != "primzee":
        return []
    slots = _slots()
    if not slots:
        return []
    now = (now or timezone.now()).astimezone(DOHA)
    dates = _dates(method, now.date())
    from orders.models import Order

    taken = Counter(
        {
            (row["delivery_date"], row["delivery_slot"]): row["n"]
            for row in Order.objects.filter(delivery_date__in=dates)
            .exclude(order_status__in=CLOSED_ORDERS)
            .values("delivery_date", "delivery_slot")
            .annotate(n=Count("pk"))
        }
    )
    return [
        {"date": d, "slots": [{"slot": s, "available": _open(s, d, now, taken[(d, s.pk)])} for s in slots]}
        for d in dates
    ]


def window_open(method: ShippingMethod, day: date, slot: DeliverySlot) -> bool:
    """At placement, after locking the slot row: still offered, and not filled meanwhile."""
    from orders.models import Order

    now = timezone.now().astimezone(DOHA)
    if day not in _dates(method, now.date()):
        return False
    taken = Order.objects.filter(delivery_date=day, delivery_slot=slot).exclude(order_status__in=CLOSED_ORDERS).count()
    return _open(slot, day, now, taken)
