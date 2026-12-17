"""Rewards: points per QAR on final orders (tiers raise the rate), spent as money off at checkout; referrals.

An order is final once it can no longer be returned (delivered, the return window passed, no return still open):
only then does it earn, so points are never handed out and taken back. Every change is a PointsEntry row; the
balance is their sum. An order earns, spends, gets back and pays a referral at most once (a DB constraint), so
repeated events (a webhook twice, a retried task) can't double-count.
"""

import calendar
import secrets
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import ROUND_FLOOR, Decimal

from django.db import IntegrityError, transaction
from django.db.models import F, Sum
from django.utils import timezone
from django.utils.translation import gettext as _

from administration import store_settings
from administration.models import StoreSetting
from shopping.models import Coupon, PointsEntry, Promotion, RewardTier

SOLD = ["delivered", "partially_returned"]
OPEN_RETURNS = ["requested", "approved", "received"]
# How far back the daily job looks for orders turning final: a missed night or two is caught up, but switching
# rewards back on never pays out old orders.
CATCH_UP = timedelta(days=30)
REMIND_BEFORE = timedelta(days=30)  # the "your points expire soon" message goes this long before
_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"


def enabled() -> bool:
    return bool(store_settings.get("rewards_enabled"))


def _setting(key: str) -> Decimal:
    return Decimal(str(store_settings.get(key)))


def balance(user) -> int:
    if user is None:
        return 0
    return user.points_entries.aggregate(n=Sum("points"))["n"] or 0


def spend_12m(user) -> Decimal:
    from orders.models import Order

    since = timezone.now() - timedelta(days=365)
    total = Order.objects.filter(user=user, order_status__in=SOLD, placed_at__gte=since).aggregate(
        n=Sum(F("subtotal_amount") - F("discount_amount"))
    )["n"]
    return total or Decimal(0)


@dataclass
class Standing:
    spend: Decimal
    tier: RewardTier | None
    next_tier: RewardTier | None


def standing(user) -> Standing:
    spend = spend_12m(user)
    tiers = list(RewardTier.objects.order_by("min_spend_12m", "pk"))
    reached = [t for t in tiers if t.min_spend_12m <= spend]
    ahead = [t for t in tiers if t.min_spend_12m > spend]
    return Standing(spend, reached[-1] if reached else None, ahead[0] if ahead else None)


def redeemable(user, base: Decimal, wanted: int) -> tuple[int, Decimal, str]:
    """(points, their value, why not) for spending `wanted` points on an order worth `base` after other discounts."""
    from shopping.pricing import money

    if not wanted or user is None or not enabled():
        return 0, Decimal(0), ""
    have, minimum, each = balance(user), int(store_settings.get("points_min_redeem")), _setting("point_value")
    if each <= 0:
        return 0, Decimal(0), ""
    cap = base * _setting("points_max_percent") / 100
    points = min(wanted, have, int((cap / each).to_integral_value(ROUND_FLOOR)))
    if points < max(minimum, 1):
        if have < minimum:
            why = _("You need at least %(n)s points to use them.")
        elif wanted < minimum:
            why = _("Use at least %(n)s points at a time.")
        else:
            why = _("This order is too small to use %(n)s points.")
        return 0, Decimal(0), why % {"n": minimum}
    return points, money(points * each), ""


def _once(**row) -> None:
    """Writes a ledger row the order may only have once; a second attempt is a no-op."""
    try:
        with transaction.atomic():
            PointsEntry.objects.create(**row)
    except IntegrityError:
        pass


def redeem(order, points: int) -> None:
    _once(user=order.user, points=-points, entry_type="redeemed", order=order, note=order.order_number)


def restore(order) -> None:
    """A cancelled (or unpaid) order gives back the points spent on it."""
    spent = PointsEntry.objects.filter(order=order, entry_type="redeemed").first()
    if spent:
        _once(user=spent.user, points=-spent.points, entry_type="restored", order=order, note=order.order_number)


def _kept(order) -> Decimal:
    """What was paid for the goods and kept: after discounts, less refunds for returned boxes (delivery excluded)."""
    from payments.models import Refund

    returned = Refund.objects.filter(order=order, return_request__isnull=False, refund_status="succeeded").aggregate(
        n=Sum("refund_amount")
    )["n"] or Decimal(0)
    return max(Decimal(0), order.subtotal_amount - order.discount_amount - returned)


def _points(user, amount: Decimal) -> int:
    tier = standing(user).tier
    rate = _setting("points_per_qar") * (tier.earn_multiplier if tier else 1)
    return int((amount * rate).to_integral_value(ROUND_FLOOR))


def earn(order) -> None:
    """Once the order is final: points per QAR paid for the goods and kept, times the tier."""
    if order.user is None or not enabled():
        return
    points = _points(order.user, _kept(order))
    if points > 0:
        _once(user=order.user, points=points, entry_type="earned", order=order, note=order.order_number)


def _window() -> timedelta:
    return timedelta(days=int(store_settings.get("return_window_days")))


def _delivered_at(order) -> datetime | None:
    return max((s.delivered_at for s in order.shipments.all() if s.delivered_at), default=None)


def _earned():
    return PointsEntry.objects.filter(entry_type="earned", order__isnull=False).values("order_id")


def finalize_due() -> int:
    """Daily: orders that can no longer be returned earn their points, and pay their referrer. Returns how many."""
    from orders.models import Order

    cutoff = timezone.now() - _window()
    due = (
        Order.objects.filter(
            order_status__in=SOLD,
            user__isnull=False,
            shipments__delivered_at__lte=cutoff,
            shipments__delivered_at__gte=cutoff - CATCH_UP,
        )
        .exclude(returns__return_status__in=OPEN_RETURNS)
        .exclude(pk__in=_earned())
        .distinct()
    )
    count = 0
    for order in due.select_related("user", "coupon"):
        with transaction.atomic():
            earn(order)
            referral(order)
        count += 1
    return count


def on_the_way(order) -> dict | None:
    """The points a delivered order will bring and the day they arrive (None for `on` while a return is open)."""
    if order.user is None or not enabled() or order.order_status not in SOLD:
        return None
    delivered = _delivered_at(order)
    if delivered is None or delivered < timezone.now() - _window() - CATCH_UP:
        return None
    if PointsEntry.objects.filter(order=order, entry_type="earned").exists():
        return None
    points = _points(order.user, _kept(order))
    if points <= 0:
        return None
    waiting = order.returns.filter(return_status__in=OPEN_RETURNS).exists()
    final = timezone.localdate(delivered + _window())
    on: date | None = None if waiting else max(final, timezone.localdate()) + timedelta(days=1)  # the night after
    return {"order_number": order.order_number, "points": points, "on": on}


def pending(user) -> list[dict]:
    """Delivered orders not final yet: the points each will bring, soonest first."""
    from orders.models import Order

    orders = (
        Order.objects.filter(user=user, order_status__in=SOLD)
        .exclude(pk__in=_earned())
        .prefetch_related("shipments")
        .order_by("placed_at")
    )
    return [row for order in orders if (row := on_the_way(order))]


def _add_months(day: date, months: int) -> date:
    year, month = divmod(day.month - 1 + months, 12)
    year += day.year
    return date(year, month + 1, min(day.day, calendar.monthrange(year, month + 1)[1]))


def expires_on(user, have: int | None = None) -> date | None:
    """The day all the shopper's points go: `points_expiry_months` after their last delivered order (or, with none,
    their last points); any new order restarts the clock. None when points never expire or there's nothing to lose."""
    from orders.models import Order
    from shipping.models import Shipment

    months = int(store_settings.get("points_expiry_months"))
    have = balance(user) if have is None else have
    if months <= 0 or have <= 0:
        return None
    delivered = (
        Shipment.objects.filter(order__in=Order.objects.filter(user=user, order_status__in=SOLD))
        .order_by("-delivered_at")
        .values_list("delivered_at", flat=True)
        .first()
    )
    # Points used on an order that was then cancelled or never paid got their points back: not the shopper being
    # active, or placing and cancelling would keep points for ever.
    undone = PointsEntry.objects.filter(user=user, entry_type="restored", order__isnull=False).values("order")
    moved = (  # points earned or used; staff taking points away isn't the shopper being active
        PointsEntry.objects.filter(user=user)
        .exclude(entry_type__in=["expired", "reversed", "restored"])
        .exclude(entry_type="adjusted", points__lt=0)
        .exclude(entry_type="redeemed", order__in=undone)
        .order_by("-created_at")
        .values_list("created_at", flat=True)
        .first()
    )
    last = max((d for d in (delivered, moved) if d), default=None)
    if last is None:
        return None
    on = _add_months(timezone.localdate(last), months)
    # Expiry shortened in Admin: nobody loses points before their reminder could reach them.
    changed = StoreSetting.objects.filter(setting_key="points_expiry_months").values_list("updated_at", flat=True)
    if changed and changed[0]:
        on = max(on, timezone.localdate(changed[0]) + REMIND_BEFORE + timedelta(days=1))
    return on


def _holders():
    """(user id, balance) for everyone with points to lose."""
    return PointsEntry.objects.values_list("user_id").annotate(n=Sum("points")).filter(n__gt=0)


def expire_due() -> int:
    """Nightly: points past their expiry go in one row. ponytail: a pass over every holder; batch it by last
    activity if holders reach the hundreds of thousands."""
    from identity.models import User

    today, count = timezone.localdate(), 0
    for user_id, have in _holders():
        user = User(pk=user_id)
        on = expires_on(user, have)
        if on is not None and on < today:  # no note: the row's type says it, in the shopper's language
            PointsEntry.objects.create(user_id=user_id, points=-have, entry_type="expired")
            count += 1
    return count


def remind_expiring() -> int:
    """Daily: 30 days before the shopper's points expire, one message (the date matches once)."""
    from django.conf import settings

    from engagement.services import message
    from identity.models import User

    soon, count = timezone.localdate() + REMIND_BEFORE, 0
    for user_id, have in _holders():
        user = User.objects.get(pk=user_id)
        if expires_on(user, have) != soon:
            continue
        lang = user.preferred_language if user.preferred_language in ("en", "ar") else "en"
        payload = {
            "points": f"{have:,}",
            "value": f"QAR {have * _setting('point_value'):.2f}",
            "date": soon.isoformat(),
            "url": f"{settings.SITE_URL}/{lang}/account?tab=rewards",
        }
        message(user, user.email or "", "points.expiring", payload)
        count += 1
    return count


def reverse(order, refunded: Decimal) -> None:
    """Returned boxes take back their share of the points earned (the balance may go below zero)."""
    earned = PointsEntry.objects.filter(order=order, entry_type="earned").first()
    base = order.subtotal_amount - order.discount_amount
    if earned is None or base <= 0:
        return
    taken = -(PointsEntry.objects.filter(order=order, entry_type="reversed").aggregate(n=Sum("points"))["n"] or 0)
    share = int((earned.points * refunded / base).to_integral_value(ROUND_FLOOR))
    points = min(share, earned.points - taken)
    if points > 0:
        PointsEntry.objects.create(
            user=earned.user, points=-points, entry_type="reversed", order=order, note=order.order_number
        )


def referral(order) -> None:
    """A new customer's first order, placed with a friend's code, is final: the friend earns points."""
    coupon = order.coupon
    points = int(store_settings.get("referral_points"))
    if coupon is None or coupon.owner_id is None or not enabled() or points <= 0:
        return
    _once(user_id=coupon.owner_id, points=points, entry_type="referral", order=order, note=order.order_number)


def referral_code(user) -> Coupon | None:
    """The shopper's own code (made on first ask), applying the promotion staff marked as the referral offer."""
    offer = Promotion.objects.filter(is_referral=True, is_active=True).first()
    if offer is None:
        return None
    mine = Coupon.objects.filter(owner=user).first()
    if mine:
        return mine
    stem = "".join(c for c in (user.first_name or "").upper() if c.isascii() and c.isalpha())[:6] or "PRIMZEE"
    for _attempt in range(5):
        code = stem + "".join(secrets.choice(_ALPHABET) for _ in range(4))
        try:
            with transaction.atomic():
                return Coupon.objects.create(
                    promotion=offer, coupon_code=code, owner=user, is_first_order_only=True, usage_limit_per_user=1
                )
        except IntegrityError:  # the code was taken (or a parallel request made theirs): try again / read it
            if mine := Coupon.objects.filter(owner=user).first():
                return mine
    return None
