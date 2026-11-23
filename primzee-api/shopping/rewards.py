"""Rewards: points per QAR on delivered orders (tiers raise the rate), spent as money off at checkout; referrals.

Every change is a PointsEntry row; the balance is their sum. An order earns, spends, gets back and pays a referral
at most once (a DB constraint), so repeated events (a webhook twice, a retried task) can't double-count.
"""

import secrets
from dataclasses import dataclass
from datetime import timedelta
from decimal import ROUND_FLOOR, Decimal

from django.db import IntegrityError, transaction
from django.db.models import F, Sum
from django.utils import timezone
from django.utils.translation import gettext as _

from administration import store_settings
from shopping.models import Coupon, PointsEntry, Promotion, RewardTier

SOLD = ["delivered", "partially_returned"]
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


def earn(order) -> None:
    """On delivery: points per QAR paid for the goods (after discounts; delivery doesn't earn), times the tier."""
    if order.user is None or not enabled():
        return
    tier = standing(order.user).tier
    rate = _setting("points_per_qar") * (tier.earn_multiplier if tier else 1)
    points = int(((order.subtotal_amount - order.discount_amount) * rate).to_integral_value(ROUND_FLOOR))
    if points > 0:
        _once(user=order.user, points=points, entry_type="earned", order=order, note=order.order_number)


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
    """A new customer's first order, placed with a friend's code, was delivered: the friend earns points."""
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
