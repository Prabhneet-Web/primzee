"""Delivery windows and pickup points: what checkout offers, and the same check again when the order is placed.

Windows apply to PRIMZEE's own deliveries (carrier_code "primzee") once staff add any; carrier deliveries (Aramex)
can't promise a time. Pickup methods (carrier_code "pickup") need at least one active pickup point.
"""

from collections import Counter
from collections.abc import Callable
from datetime import date, datetime, timedelta
from typing import TypedDict
from zoneinfo import ZoneInfo

from django.db.models import Count
from django.utils import timezone
from django.utils.translation import get_language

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


def days_off() -> Callable[[date], bool]:
    """Whether a day has no deliveries: a holiday (Settings), or a weekday the drivers don't work. The settings are
    read once, so checking many days costs one query."""
    holidays, closed = store_settings.many("delivery_holidays", "delivery_closed_days")
    return lambda day: day.isoformat() in set(holidays) or WEEKDAYS[day.weekday()] in set(closed)


def _working_days(day: date, n: int) -> date:
    """`n` working days after `day` (holidays and days off skipped)."""
    off = days_off()
    while n > 0:
        day += timedelta(days=1)
        n -= not off(day)
    return day


def arrives_by(
    method: ShippingMethod | None, placed: datetime, chosen_day: date | None = None, making_days: int = 0
) -> date | None:
    """The day an order should arrive, promised when it's placed: the window's day if one was chosen; else the
    method's longest time in working days, after `making_days` to make any prescription glasses. None for pickup."""
    if chosen_day:
        return chosen_day
    if method is None or is_pickup(method):
        return None
    return _working_days(placed.astimezone(DOHA).date(), making_days + method.estimated_days_max)


def one_doha(city: str) -> str:
    """Doha is kept one way, whichever language she shops in: staff group and filter orders by the city's spelling."""
    return "Doha" if city.strip() == "الدوحة" else city


def shown_city(city: str) -> str:
    """And shown back in the page's language, as she typed it."""
    return "الدوحة" if city == "Doha" and get_language() == "ar" else city


def same_day_reaches(city: str) -> bool:
    """Same-day reaches this city: no areas set means anywhere; else the city names one (English or Arabic, however
    it's spelled: "Doha, West Bay", "الدوحة")."""
    from catalog.services import plain

    areas = store_settings.get("same_day_areas")
    if not areas:
        return True
    typed = " ".join(plain(w) for w in city.split())
    return any(plain(a[lang]) in typed for a in areas for lang in ("en", "ar") if a.get(lang))


def _dates(method: ShippingMethod, today: date, making_days: int = 0) -> list[date]:
    first = _working_days(today, making_days) + timedelta(days=method.estimated_days_min)
    wanted = int(store_settings.get("delivery_days_ahead"))
    days = (first + timedelta(days=i) for i in range(wanted + 30))  # slack for days off and holidays
    off = days_off()
    return [d for d in days if not off(d)][:wanted]


def _open(slot: DeliverySlot, day: date, now: datetime, taken: int) -> bool:
    lead = timedelta(minutes=int(store_settings.get("slot_lead_minutes")))
    starts = datetime.combine(day, slot.start_time, DOHA)
    return starts - lead > now and (slot.capacity_per_day is None or taken < slot.capacity_per_day)


def delivery_days(method: ShippingMethod | None, now: datetime | None = None, making_days: int = 0) -> list[Day]:
    """The days and windows checkout offers for `method`; [] when it takes no window. `making_days`: working days
    before prescription glasses in the bag are ready to go."""
    if method is None or method.carrier_code != "primzee":
        return []
    slots = _slots()
    if not slots:
        return []
    now = (now or timezone.now()).astimezone(DOHA)
    dates = _dates(method, now.date(), making_days)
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


def window_open(method: ShippingMethod, day: date, slot: DeliverySlot, making_days: int = 0) -> bool:
    """At placement, after locking the slot row: still offered, and not filled meanwhile."""
    from orders.models import Order

    now = timezone.now().astimezone(DOHA)
    if day not in _dates(method, now.date(), making_days):
        return False
    taken = Order.objects.filter(delivery_date=day, delivery_slot=slot).exclude(order_status__in=CLOSED_ORDERS).count()
    return _open(slot, day, now, taken)
