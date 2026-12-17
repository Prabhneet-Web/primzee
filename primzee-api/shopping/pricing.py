"""The one totals function. Checkout quote and order placement both call quote(), so they can never disagree."""

import uuid
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime, time
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal
from zoneinfo import ZoneInfo

from django.db.models import Q
from django.utils import timezone
from django.utils.formats import date_format
from django.utils.translation import get_language
from django.utils.translation import gettext as _

from administration import store_settings
from administration.store_settings import WEEKDAYS
from identity.services import latin_digits
from optical.services import days_to_make
from shipping.models import PickupPoint, ShippingMethod
from shopping.models import Cart, CartItem, Coupon

DOHA = ZoneInfo("Asia/Qatar")
MINOR_UNITS = {"QAR": 2, "KWD": 3, "BHD": 3, "OMR": 3}  # shoppers are charged in whole fils/dirham
ZERO = Decimal("0")


def money(amount: Decimal, currency: str = "QAR", rounding: str = ROUND_HALF_UP) -> Decimal:
    return amount.quantize(Decimal(1).scaleb(-MINOR_UNITS.get(currency, 2)), rounding=rounding)


@dataclass
class Line:
    item: CartItem
    unit_price: Decimal
    quantity: int
    discount: Decimal = ZERO

    @property
    def gross(self) -> Decimal:
        return self.unit_price * self.quantity

    @property
    def total(self) -> Decimal:
        return self.gross - self.discount


@dataclass
class ShippingOption:
    method: ShippingMethod
    amount: Decimal
    available: bool
    note: str = ""
    making_days: int = 0  # prescription glasses are made first: the delivery times shown include it


@dataclass
class Quote:
    currency: str
    lines: list[Line]
    subtotal: Decimal
    discount: Decimal
    shipping: Decimal
    total: Decimal
    options: list[ShippingOption]
    method: ShippingMethod | None
    coupon: Coupon | None
    coupon_error: str = ""
    points_used: int = 0  # their value is inside `discount`
    points_discount: Decimal = ZERO
    points_error: str = ""
    gift_card_code: str = ""  # the card paying part or all of `total` (a payment, not a discount)
    gift_card_amount: Decimal = ZERO
    gift_card_error: str = ""
    wallet_amount: Decimal = ZERO  # paid from the shopper's wallet (a payment, like the gift card)
    wallet_error: str = ""
    cod_fee: Decimal = ZERO  # inside `shipping`; named on its own line so the shopper sees what it is
    cod_available: bool = False
    cod_unavailable_reason: str = ""  # why not, in the shopper's words ("" when it is offered or switched off)
    payment_methods: list[str] = field(default_factory=list)
    free_shipping_from: Decimal | None = None
    making_days: int = 0  # working days before prescription glasses in the bag can leave
    cart_token: uuid.UUID | None = None
    errors: list[str] = field(default_factory=list)


def _active(q_prefix: str = "") -> Q:
    now = timezone.now()
    p = q_prefix
    return (
        Q(**{f"{p}is_active": True})
        & (Q(**{f"{p}starts_at__isnull": True}) | Q(**{f"{p}starts_at__lte": now}))
        & (Q(**{f"{p}ends_at__isnull": True}) | Q(**{f"{p}ends_at__gt": now}))
    )


def cod_refusals(phone: str) -> int:
    """Cash-on-delivery orders to this phone that came back unpaid (refused or returned to sender)."""
    from orders.models import Order

    if not phone:
        return 0
    return (
        Order.objects.filter(
            customer_phone=phone,
            shipments__shipment_status="returned_to_sender",
            payments__payment_method="cash_on_delivery",
        )
        .distinct()
        .count()
    )


def cod_refused_too_often(phone: str) -> bool:
    limit = int(store_settings.get("cod_max_refusals"))
    return bool(limit) and cod_refusals(phone) >= limit


def coupon_problem(coupon: Coupon, subtotal: Decimal, user, phone: str) -> str:
    """'' if the coupon applies, else a message that says why (shown to the shopper as-is)."""
    from orders.models import CouponRedemption, Order

    if not Coupon.objects.filter(_active() & _active("promotion__"), pk=coupon.pk).exists():
        start = max((s for s in (coupon.starts_at, coupon.promotion.starts_at) if s), default=None)
        if coupon.is_active and coupon.promotion.is_active and start and start > timezone.now():
            return _("This code works from %(date)s.") % {"date": date_format(timezone.localtime(start), "j F")}
        return _("This code has expired.")
    if coupon.owner_id and (
        (user and coupon.owner_id == user.pk) or (phone and coupon.owner and coupon.owner.phone_number == phone)
    ):
        return _("That's your own referral code: share it with friends instead.")
    promotion = coupon.promotion
    if promotion.minimum_order_amount and subtotal < promotion.minimum_order_amount:
        return _("Spend %(amount)s or more to use this code.") % {"amount": f"QAR {promotion.minimum_order_amount:.0f}"}
    # An order never paid (cancelled, card declined, hold expired) gives its use of the code back.
    redemptions = CouponRedemption.objects.filter(coupon=coupon).exclude(
        order__order_status__in=["cancelled", "payment_failed"]
    )
    if coupon.usage_limit_total is not None and redemptions.count() >= coupon.usage_limit_total:
        return _("This code has been fully used.")
    who = Q(user=user) if user else Q(order__customer_phone=phone) if phone else None
    if who is not None and redemptions.filter(who).count() >= coupon.usage_limit_per_user:
        return _("You've already used this code.")
    if coupon.is_first_order_only:
        placed = Order.objects.exclude(order_status__in=["cancelled", "payment_failed"])
        mine = Q(user=user) if user else Q(customer_phone=phone) if phone else None
        if mine is not None and placed.filter(mine).exists():
            return _("This code is for your first order only.")
    return ""


def _discount(coupon: Coupon, subtotal: Decimal) -> Decimal:
    promotion = coupon.promotion
    if promotion.promotion_type == "percentage":
        amount = subtotal * promotion.discount_value / 100
    elif promotion.promotion_type == "fixed_amount":
        amount = promotion.discount_value
    else:
        amount = ZERO  # free_shipping: applied to shipping instead
    if promotion.maximum_discount_amount is not None:
        amount = min(amount, promotion.maximum_discount_amount)
    return min(amount, subtotal)


def _allocate(lines: list[Line], discount: Decimal, currency: str) -> None:
    """Spread the order discount over lines by value (needed for partial refunds); rounding goes to the last line."""
    gross = sum((line.gross for line in lines), ZERO)
    left = discount
    for i, line in enumerate(lines):
        share = left if i == len(lines) - 1 else money(discount * line.gross / gross, currency) if gross else ZERO
        line.discount = min(share, line.gross)
        left -= line.discount


def same_day_open(now: datetime | None = None) -> bool:
    cutoff = time.fromisoformat(store_settings.get("same_day_cutoff"))
    return (now or timezone.now()).astimezone(DOHA).time() < cutoff


def quote(
    cart: Cart,
    *,
    method_code: str | None = None,
    coupon_code: str | None = None,
    payment_method: str | None = None,
    user=None,
    phone: str = "",
    items: Iterable[CartItem] | None = None,
    points: int = 0,
    gift_card: str = "",
    use_wallet: Decimal = ZERO,
) -> Quote:
    currency = cart.currency_code
    rows = list(items if items is not None else cart.items.select_related("sku", "lens_package").order_by("pk"))
    lines = [Line(item=row, unit_price=row.unit_price, quantity=row.quantity) for row in rows]
    making = days_to_make(rows)
    made_to_order = any(row.lens_package_id for row in rows)
    subtotal = sum((line.gross for line in lines), ZERO)

    coupon, coupon_error = None, ""
    code = latin_digits(coupon_code or (cart.coupon.coupon_code if cart.coupon else "")).strip().upper()
    if code:
        found = Coupon.objects.select_related("promotion").filter(coupon_code=code).first()
        coupon_error = _("That code isn't valid. Check the spelling and try again.") if not found else ""
        if found and found.promotion.promotion_type == "wallet_credit":
            coupon_error = _("This code adds credit to your wallet: add it in your account, under Wallet.")
            found = None
        if found:
            coupon_error = coupon_problem(found, subtotal, user, phone)
            coupon = None if coupon_error else found
    coupon_discount = money(_discount(coupon, subtotal), currency) if coupon else ZERO
    points_used, points_discount, points_error = 0, ZERO, ""
    if points and user:
        from shopping.rewards import redeemable

        points_used, points_discount, points_error = redeemable(user, subtotal - coupon_discount, points)
    discount = coupon_discount + points_discount  # points are money off, spread over the lines like a coupon
    _allocate(lines, discount, currency)
    free_shipping = bool(coupon and coupon.promotion.promotion_type == "free_shipping")

    holidays, closed, areas = store_settings.many("delivery_holidays", "delivery_closed_days", "same_day_areas")
    today = timezone.now().astimezone(DOHA).date()
    day_off = today.isoformat() in holidays or WEEKDAYS[today.weekday()] in closed  # a holiday or the drivers' day off
    open_today = same_day_open() and not day_off
    lang = "ar" if (get_language() or "").startswith("ar") else "en"
    reaches = (
        _("Reaches %(areas)s.") % {"areas": "، ".join(a[lang] or a["en"] for a in areas)}
        if areas and lang == "ar"
        else _("Reaches %(areas)s.") % {"areas": ", ".join(a["en"] for a in areas)}
        if areas
        else ""
    )
    methods = ShippingMethod.objects.filter(is_active=True, currency_code=currency).order_by("base_rate_amount", "pk")
    if not PickupPoint.objects.filter(is_active=True).exists():
        methods = methods.exclude(carrier_code="pickup")  # nowhere to collect from: don't offer it
    options = []
    for method in methods:
        # Free delivery is earned by what the goods cost after coupons; paying with points doesn't lose it.
        over = (
            method.free_shipping_threshold is not None and subtotal - coupon_discount >= method.free_shipping_threshold
        )
        same_day = method.estimated_days_max == 0
        options.append(
            ShippingOption(
                method=method,
                amount=ZERO if free_shipping or over else method.base_rate_amount,
                available=not same_day or (open_today and not making),
                making_days=making,
                note=(reaches if same_day else "")
                if not same_day or (open_today and not making)
                else _("Not for prescription glasses: they're made for you first.")
                if making
                else _("No same-day delivery today. Choose another option.")
                if day_off
                else _("Same-day delivery is closed for today. Order before %(time)s.")
                % {"time": store_settings.get("same_day_cutoff")},
            )
        )
    chosen = next((o for o in options if o.method.method_code == method_code and o.available), None)
    if chosen is None:
        chosen = next((o for o in options if o.available), None)
    shipping = chosen.amount if chosen else ZERO

    # The limit is on what the courier would carry, so its fee counts too.
    fee = Decimal(str(store_settings.get("cod_fee_amount")))
    pre_cod_total = subtotal - discount + shipping + fee
    payment_methods = store_settings.get("payment_methods")
    limit = Decimal(str(store_settings.get("cod_max_order_amount")))
    over_limit = pre_cod_total > limit
    refused = not over_limit and cod_refused_too_often(phone or (user.phone_number if user else ""))
    prepaid = made_to_order and not store_settings.get("cod_prescription_glasses")
    cod_available = "cash_on_delivery" in payment_methods and not (over_limit or refused or prepaid)
    cod_unavailable_reason = (
        ""
        if cod_available or "cash_on_delivery" not in payment_methods
        else _("Prescription glasses are made just for you, so they're paid for online.")
        if prepaid
        else (
            _(
                "Cash on delivery is for orders up to QAR %(limit)s, delivery and its QAR %(fee)s fee included. "
                "Pay by card instead."
            )
            if fee
            else _("Cash on delivery is for orders up to QAR %(limit)s, delivery included. Pay by card instead.")
        )
        % {"limit": f"{limit:,.0f}", "fee": f"{fee:,.0f}"}
        if over_limit
        else _("Cash on delivery isn't offered to this mobile after earlier refused deliveries. Pay by card instead.")
    )
    shipping = money(shipping, currency)

    # No "spend more for free delivery" while a delivery option already costs nothing.
    already_free = any(o.available and o.amount == 0 for o in options)
    thresholds = [
        m.free_shipping_threshold
        for m in ShippingMethod.objects.filter(is_active=True)
        if m.free_shipping_threshold and not already_free
    ]
    total = subtotal - discount + shipping
    card, card_code, card_error = None, "", ""
    if gift_card.strip():
        from payments.giftcards import usable

        card, card_error = usable(gift_card)
        card_code = card.code if card else ""
    wallet_error, wallet_balance = "", ZERO
    if use_wallet > 0:
        from wallet.services import balance, min_use
        from wallet.services import enabled as wallet_enabled

        if user is None or not wallet_enabled():
            wallet_error = _("Sign in to pay with your wallet.")
        elif (held := balance(user)) < (least := min_use()):
            wallet_error = _("Your wallet can pay once it holds %(least)s. It holds %(held)s.") % {
                "least": f"QAR {least:,.2f}",
                "held": f"QAR {held:,.2f}",
            }
        else:
            wallet_balance = min(use_wallet, held)

    def paid_before_delivery(total: Decimal) -> tuple[Decimal, Decimal]:
        """The gift card and wallet parts, in whole dirhams (a card gateway takes nothing smaller), never above what
        the card or wallet holds: rounded down."""
        on_card = money(min(card.balance_amount, total), currency, ROUND_DOWN) if card else ZERO
        return on_card, money(min(wallet_balance, total - on_card), currency, ROUND_DOWN)

    card_amount, wallet_amount = paid_before_delivery(total)
    cod_fee = ZERO
    if payment_method == "cash_on_delivery" and total - card_amount - wallet_amount > 0:
        # Only when the courier has something to collect: no fee on an order the wallet or a gift card pays.
        cod_fee = money(Decimal(str(store_settings.get("cod_fee_amount"))), currency)
        shipping, total = shipping + cod_fee, total + cod_fee
        card_amount, wallet_amount = paid_before_delivery(total)
    return Quote(
        currency=currency,
        lines=lines,
        # The DB CHECK is total = subtotal - discount + shipping + tax, exactly: subtotal stays exact (prices are
        # stored at 3 decimals), discount and shipping are already rounded, and total is built from those parts.
        subtotal=subtotal,
        discount=discount,
        shipping=shipping,
        total=total,
        options=options,
        method=chosen.method if chosen else None,
        coupon=coupon,
        coupon_error=coupon_error,
        points_used=points_used,
        points_discount=points_discount,
        points_error=points_error,
        gift_card_code=card_code,
        gift_card_amount=card_amount,
        gift_card_error=card_error,
        wallet_amount=wallet_amount,
        wallet_error=wallet_error,
        cod_fee=cod_fee,
        cod_available=cod_available,
        cod_unavailable_reason=cod_unavailable_reason,
        payment_methods=payment_methods,
        free_shipping_from=min(thresholds) if thresholds else None,
        making_days=making,
    )
