"""The only place wallet money moves. Every change locks the lots it touches and writes a WalletTransaction.

Spend order: promo, goodwill, gift card, refund, top-up; within a source the soonest expiry first. Paying with the
wallet is a Payment (method "wallet") on the order, like a gift card: never a discount.
"""

import uuid
from datetime import date, datetime, time, timedelta
from decimal import ROUND_DOWN, Decimal
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core import signing
from django.db import transaction
from django.db.models import Max, Min, Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from django.utils.translation import gettext as _

from administration import store_settings
from core.errors import ApiError
from engagement.services import message
from identity.services import latin_digits
from payments.models import Payment, Refund
from wallet.models import GIVEN, PAID_IN, SPEND_ORDER, WalletLot, WalletTransaction

DOHA = ZoneInfo("Asia/Qatar")
ZERO = Decimal(0)
TOP_UP_SALT = "wallet-top-up"


def today() -> date:
    return timezone.now().astimezone(DOHA).date()


def enabled() -> bool:
    return bool(store_settings.get("wallet_enabled"))


def _money(key: str) -> Decimal:
    return Decimal(str(store_settings.get(key)))


def usable():
    """Lots that can be spent today."""
    return WalletLot.objects.filter(lot_status="active", balance_amount__gt=0).filter(
        Q(expires_on__isnull=True) | Q(expires_on__gte=today())
    )


def balance(user) -> Decimal:
    if user is None:
        return ZERO
    return usable().filter(user=user).aggregate(n=Sum("balance_amount"))["n"] or ZERO


def breakdown(user) -> dict:
    """Balance by source, and what expires within a week (amount and the first date)."""
    lots = list(usable().filter(user=user))
    by_source = {s: sum((lot.balance_amount for lot in lots if lot.source == s), ZERO) for s in SPEND_ORDER}
    soon = [lot for lot in lots if lot.expires_on and lot.expires_on <= today() + timedelta(days=7)]
    return {
        "balance": sum(by_source.values(), ZERO),
        "by_source": by_source,
        "expiring_amount": sum((lot.balance_amount for lot in soon), ZERO),
        "expiring_on": min((lot.expires_on for lot in soon), default=None),
    }


def _move(lot: WalletLot, amount: Decimal, entry_type: str, **links) -> WalletTransaction:
    lot.balance_amount += amount
    lot.save(update_fields=["balance_amount", "updated_at"])
    return WalletTransaction.objects.create(lot=lot, amount=amount, entry_type=entry_type, **links)


def _tell(user, amount: Decimal, why: str) -> None:
    payload = {
        "amount": f"QAR {amount:.2f}",
        "why": why,
        "url": f"{settings.SITE_URL}/{_lang(user)}/account?tab=wallet",
    }
    transaction.on_commit(lambda: message(user, user.email or "", "wallet.credited", payload))


def _lang(user) -> str:
    return user.preferred_language if getattr(user, "preferred_language", "en") in ("en", "ar") else "en"


def credit(user, source: str, amount: Decimal, *, expires_on=None, note: str = "", by=None, **links) -> WalletLot:
    """A new lot, credited now (the customer is emailed)."""
    if amount <= 0:
        raise ApiError("validation_failed", _("Enter an amount above zero."), fields={"amount": ["invalid"]})
    lot = WalletLot.objects.create(
        user=user,
        source=source,
        initial_amount=amount,
        balance_amount=ZERO,
        expires_on=None if source in PAID_IN else expires_on,
        note=note[:255],
        created_by=by,
        **links,
    )
    _move(lot, amount, "credited", created_by=by, note=note[:255])
    _tell(user, amount, note)
    return lot


def _in_spend_order(lots: list[WalletLot]) -> list[WalletLot]:
    return sorted(lots, key=lambda lot: (SPEND_ORDER.index(lot.source), lot.expires_on or date.max, lot.pk))


def take(user, amount: Decimal, entry_type: str, sources=SPEND_ORDER, **links) -> list[WalletTransaction]:
    """Draws `amount` from the user's lots (of `sources`) in spend order, under row locks; refuses if short."""
    lots = _in_spend_order(list(usable().filter(user=user, source__in=sources).select_for_update()))
    if sum((lot.balance_amount for lot in lots), ZERO) < amount:
        raise ApiError(
            "wallet_insufficient",
            _("Your wallet balance changed. Check the amount and try again."),
            fields={"use_wallet": ["insufficient"]},
        )
    made, left = [], amount
    for lot in lots:
        share = min(left, lot.balance_amount)
        if share > 0:
            made.append(_move(lot, -share, entry_type, **links))
            left -= share
        if left <= 0:
            break
    return made


def min_use() -> Decimal:
    """A wallet holding less than this can't pay at checkout yet (Settings > Wallet); 0: any balance."""
    return _money("wallet_min_use")


def step_up_amount() -> Decimal:
    """Wallet payments above this need a WhatsApp code first; 0: never."""
    return _money("wallet_step_up_amount")


def needs_step_up(user, amount: Decimal) -> bool:
    """Above the threshold, a WhatsApp code from the last 10 minutes is needed (the wallet's answer to a PIN)."""
    from identity.services import confirmed_recently

    limit = step_up_amount()
    return limit > 0 and amount > limit and not confirmed_recently(user)


def spend(order, user, amount: Decimal) -> Payment:
    """At placement, inside its transaction: take the money and record it as a captured payment on the order."""
    if needs_step_up(user, amount):
        raise ApiError(
            "wallet_verification_required",
            _("To pay %(amount)s from your wallet, confirm it's you with a WhatsApp code.")
            % {"amount": f"QAR {amount:.2f}"},
            403,
        )
    payment = Payment.objects.create(
        order=order,
        payment_provider="wallet",
        payment_method="wallet",
        provider_payment_reference=f"wallet:{order.order_number}",
        amount=amount,
        currency_code=order.currency_code,
        payment_status="captured",
        captured_at=timezone.now(),
        idempotency_key=uuid.uuid4(),
    )
    take(user, amount, "spent", order=order, payment=payment)
    return payment


def _give_back(spent: WalletTransaction, amount: Decimal, entry_type: str) -> None:
    """Back onto the lot it came from; if that lot has expired meanwhile, a week's grace as new credit."""
    lot = WalletLot.objects.select_for_update().get(pk=spent.lot_id)
    if lot.lot_status == "active" and (lot.expires_on is None or lot.expires_on >= today()):
        _move(lot, amount, entry_type, order=spent.order, payment=spent.payment)
    else:
        credit(lot.user, "goodwill", amount, expires_on=today() + timedelta(days=7), note=_("Returned to your wallet"))


def restore(order) -> None:
    """A cancelled or unpaid order puts its wallet money back (once: the payment is marked refunded)."""
    for payment in order.payments.filter(payment_method="wallet", payment_status="captured"):
        for spent in payment.wallet_transactions.filter(entry_type="spent").select_related("order", "payment"):
            _give_back(spent, -spent.amount, "restored")
        payment.payment_status = "refunded"
        payment.save(update_fields=["payment_status", "updated_at"])


def refund_wallet_payment(payment: Payment, amount: Decimal) -> str:
    """REFUNDERS hook: returned boxes paid from the wallet go back onto the lots used, top-ups first."""
    with transaction.atomic():
        spent = list(payment.wallet_transactions.filter(entry_type="spent").select_related("lot", "order", "payment"))
        back = {
            row["lot"]: row["n"]
            for row in payment.wallet_transactions.filter(entry_type="refunded").values("lot").annotate(n=Sum("amount"))
        }
        left = amount
        for row in reversed(_in_spend_order([s.lot for s in spent])):
            tx = next(s for s in spent if s.lot_id == row.pk)
            room = -tx.amount - back.get(row.pk, ZERO)
            share = min(left, room)
            if share > 0:
                _give_back(tx, share, "refunded")
                left -= share
    return f"wallet:{payment.provider_payment_reference}"


def refund_to_wallet(refund: Refund) -> str:
    """The shopper chose wallet credit for a refund: instant, never expires."""
    user = refund.order.user if refund.order else None
    if user is None:
        raise ApiError("wallet_needs_account", _("Only customers with an account can be refunded to a wallet."))
    reference = refund.order.order_number if refund.order else ""
    credit(user, "refund", refund.refund_amount, refund=refund, note=_("Refund for order %(n)s") % {"n": reference})
    return f"wallet-refund-{refund.pk}"


def redeem_gift_card(user, code: str) -> WalletLot:
    """Moves a gift card's whole balance into the wallet; the code can't be used again."""
    from payments import giftcards

    with transaction.atomic():
        card, why = giftcards.usable(code, lock=True)
        if card is None:
            raise ApiError("gift_card_unavailable", why, fields={"code": ["unavailable"]})
        amount = card.balance_amount
        giftcards._move(card, -amount, "to_wallet")
        card.redeemed_by, card.redeemed_at = user, timezone.now()
        card.save(update_fields=["redeemed_by", "redeemed_at", "updated_at"])
        return credit(user, "gift_card", amount, expires_on=card.expires_on, gift_card=card, note=_("Gift card added"))


def redeem_promo(user, code: str) -> WalletLot:
    """A "wallet credit" promotion code: its value becomes credit that expires after the promotion's days."""
    from shopping.models import Coupon
    from shopping.pricing import coupon_problem

    with transaction.atomic():
        coupon = (
            Coupon.objects.select_for_update()
            .select_related("promotion")
            .filter(coupon_code=latin_digits(code).strip().upper(), promotion__promotion_type="wallet_credit")
            .first()
        )
        if coupon is None:
            raise ApiError(
                "invalid_code", _("That code isn't valid. Check it and try again."), fields={"code": ["invalid"]}
            )
        why = coupon_problem(coupon, Decimal("Infinity"), user, user.phone_number or "")
        used = WalletLot.objects.filter(coupon=coupon)
        if not why and coupon.usage_limit_total is not None and used.count() >= coupon.usage_limit_total:
            why = _("This code has been fully used.")
        if not why and used.filter(user=user).count() >= coupon.usage_limit_per_user:
            why = _("You've already used this code.")
        if not why and balance(user) + coupon.promotion.discount_value > _money("wallet_max_balance"):
            why = _("Your wallet can hold up to QAR %(n)s, so this code can't be added now.") % {
                "n": f"{_money('wallet_max_balance'):,.0f}"
            }
        if why:
            raise ApiError("code_unavailable", why, fields={"code": ["unavailable"]})
        days = coupon.promotion.credit_expiry_days or int(store_settings.get("wallet_promo_expiry_days"))
        return credit(
            user,
            "promo",
            coupon.promotion.discount_value,
            expires_on=today() + timedelta(days=days),
            coupon=coupon,
            note=coupon.promotion.promotion_name,
        )


# --- Card top-ups: stored value. Off until legal / Qatar Central Bank confirm (setting wallet_top_ups_enabled).


def _top_up_problem(user, amount: Decimal) -> str:
    if not store_settings.get("wallet_top_ups_enabled"):
        return _("Adding money to the wallet isn't available yet.")
    if not user.phone_verified_at:
        return _("Verify your mobile number by WhatsApp before adding money to your wallet.")
    low, high = _money("wallet_top_up_min"), _money("wallet_top_up_max")
    if not low <= amount <= high:
        return _("Add between QAR %(a)s and QAR %(b)s at a time.") % {"a": f"{low:,.0f}", "b": f"{high:,.0f}"}
    # Top-ups still being paid count too, or several started at once would each pass.
    # ponytail: "still being paid" = started within the card hold; a payment confirmed later isn't counted.
    since = timezone.now() - timedelta(minutes=int(store_settings.get("reservation_minutes")))
    paying = Payment.objects.filter(wallet_lot__user=user, payment_status="initiated", created_at__gte=since)
    paid = WalletLot.objects.filter(user=user, source="top_up").filter(
        ~Q(lot_status="pending") | Q(pk__in=paying.values("wallet_lot"))
    )
    on_the_way = paid.filter(lot_status="pending").aggregate(n=Sum("initial_amount"))["n"] or ZERO
    if balance(user) + on_the_way + amount > _money("wallet_max_balance"):
        return _("A wallet can hold up to QAR %(n)s.") % {"n": f"{_money('wallet_max_balance'):,.0f}"}
    day = paid.filter(created_at__gte=timezone.now() - timedelta(days=1)).aggregate(n=Sum("initial_amount"))["n"]
    month = paid.filter(created_at__gte=timezone.now() - timedelta(days=30)).aggregate(n=Sum("initial_amount"))["n"]
    if (day or ZERO) + amount > _money("wallet_top_up_daily_limit"):
        return _("That's over today's top-up limit. Try a smaller amount or tomorrow.")
    if (month or ZERO) + amount > _money("wallet_top_up_monthly_limit"):
        return _("That's over the 30-day top-up limit.")
    return ""


def top_up_start(user, amount: Decimal, method: str, return_url: str, api_base: str) -> tuple[WalletLot, str]:
    """A pending lot and its payment session; the gateway's webhook makes it spendable (activate_top_up)."""
    from payments.gateways import gateway
    from payments.services import safe_return_url

    start, _verify = gateway(settings.PAYMENT_PROVIDER)
    with transaction.atomic():
        type(user).objects.select_for_update().filter(pk=user.pk).first()  # one start at a time per shopper
        why = _top_up_problem(user, amount)
        if why:
            raise ApiError("top_up_unavailable", why, fields={"amount": ["unavailable"]})
        lot = WalletLot.objects.create(
            user=user, source="top_up", lot_status="pending", initial_amount=amount, balance_amount=ZERO
        )
        payment = Payment.objects.create(
            wallet_lot=lot,
            payment_provider=settings.PAYMENT_PROVIDER,
            payment_method=method,
            amount=amount,
            currency_code=lot.currency_code,
            idempotency_key=uuid.uuid4(),
        )
        session = start(payment, safe_return_url(return_url), api_base)
        payment.provider_payment_reference = session.reference
        payment.save(update_fields=["provider_payment_reference", "updated_at"])
    return lot, session.redirect_url


def top_up_token(lot: WalletLot) -> str:
    return signing.dumps(lot.pk, salt=TOP_UP_SALT)


def lot_from_token(token: str, user) -> WalletLot | None:
    try:
        lot_id = signing.loads(token, salt=TOP_UP_SALT, max_age=timedelta(days=7))
    except signing.BadSignature:
        return None
    return WalletLot.objects.filter(pk=lot_id, user=user).first()


def activate_top_up(lot: WalletLot) -> None:
    """The webhook confirmed the card payment (called under its lock). The limits are checked again here: a page
    left open past the card hold no longer counts at the start, so several could each be paid. Over a limit, the lot
    closes and the payment goes back to the card (finance sends it from Refunds)."""
    if lot.lot_status != "pending":
        return
    if _top_up_problem(lot.user, lot.initial_amount):
        lot.lot_status = "closed"
        lot.save(update_fields=["lot_status", "updated_at"])
        payment = lot.top_up_payments.get(payment_status="captured")
        Refund.objects.create(
            payment=payment, refund_amount=payment.amount, refund_reason="wallet top-up over the limit"
        )
        return
    lot.lot_status = "active"
    lot.save(update_fields=["lot_status", "updated_at"])
    _move(lot, lot.initial_amount, "credited", note=_("Added by card"))
    _tell(lot.user, lot.initial_amount, _("Added by card"))


REAL_MONEY = ("card", "apple_pay", "google_pay", "cash_on_delivery")


def paid_with(lot: WalletLot) -> Payment | None:
    """The card or cash payment a lot's money came from, if it can go back there: a top-up's own payment, or the
    order payment a refund came from. Gift cards, promo and goodwill credit never leave the wallet as money."""
    if lot.source == "top_up":
        return next((p for p in lot.top_up_payments.all() if p.payment_status == "captured"), None)
    if lot.source == "refund" and lot.refund and lot.refund.payment.payment_method in REAL_MONEY:
        return lot.refund.payment
    return None


def pay_back(lot: WalletLot, by, bank: tuple[str, str] = ("", "")) -> Refund:
    """Staff pay what's left of a top-up or a refund back to how the customer paid. It leaves the wallet now;
    finance sends it from Refunds (card at once, cash orders by bank transfer to `bank`: name and checked IBAN)."""
    with transaction.atomic():
        lot = WalletLot.objects.select_related("refund__payment").select_for_update(of=("self",)).get(pk=lot.pk)
        payment = paid_with(lot)
        if payment is None:
            raise ApiError(
                "cannot_pay_back",
                _("Only credit from a card or cash refund, or from a top-up, can be paid back."),
                409,
            )
        if lot.lot_status != "active" or lot.balance_amount <= 0:
            raise ApiError("nothing_to_pay_back", _("Nothing is left on this credit to pay back."), 409)
        amount = lot.balance_amount
        by_bank = payment.payment_method == "cash_on_delivery"
        if by_bank and not all(bank):
            raise ApiError(
                "bank_details_needed",
                _("Cash is paid back by bank transfer: add the name and IBAN of the customer's bank account."),
                fields={"refund_iban": ["required"]},
            )
        note = _("Paid back by bank transfer") if by_bank else _("Paid back to the card")
        _move(lot, -amount, "withdrawn", payment=payment, created_by=by, note=note)
        lot.lot_status = "closed"
        lot.save(update_fields=["lot_status", "updated_at"])
        return Refund.objects.create(
            payment=payment,
            order=payment.order,
            paid_back_from=lot,
            refund_amount=amount,
            refund_reason="unused wallet top-up" if lot.source == "top_up" else "wallet credit paid back",
            requested_by_user=by,
            refund_account_name=bank[0][:120] if by_bank else "",
            refund_iban=bank[1] if by_bank else "",
        )


def removable(user) -> Decimal:
    """What staff can take back: promo and goodwill credit left today."""
    return usable().filter(user=user, source__in=GIVEN).aggregate(n=Sum("balance_amount"))["n"] or ZERO


def adjust(user, amount: Decimal, note: str, by) -> None:
    """Staff take back credit PRIMZEE gave (promo first, then goodwill), with a reason. The customer's own money
    (refunds, top-ups, gift cards) is never removed: refunds and top-ups are paid back instead."""
    with transaction.atomic():
        lots = list(usable().filter(user=user, source__in=GIVEN).select_for_update())
        left = sum((lot.balance_amount for lot in lots), ZERO)
        if amount > left:
            raise ApiError(
                "more_than_removable",
                _(
                    "Only %(amount)s can be removed: that's the promo and goodwill credit left. The rest is the "
                    "customer's own money."
                )
                % {"amount": f"QAR {left:,.2f}"},
                fields={"amount": ["too_much"]},
            )
        take(user, amount, "adjusted", GIVEN, created_by=by, note=note[:255])


def expire_due() -> int:
    """Nightly: what's left on lots past their date is gone (a transaction says so)."""
    n = 0
    for lot_id in WalletLot.objects.filter(lot_status="active", expires_on__lt=today()).values_list("pk", flat=True):
        with transaction.atomic():
            lot = WalletLot.objects.select_for_update().get(pk=lot_id)
            if lot.balance_amount > 0:
                _move(lot, -lot.balance_amount, "expired")
            lot.lot_status = "closed"
            lot.save(update_fields=["lot_status", "updated_at"])
            n += 1
    return n


def remind_expiring() -> int:
    """Daily: a week before credit expires, one email (the date matches once)."""
    soon = today() + timedelta(days=7)
    lots = WalletLot.objects.filter(lot_status="active", expires_on=soon, balance_amount__gt=0).select_related("user")
    for lot in lots:
        payload = {
            "amount": f"QAR {lot.balance_amount:.2f}",
            "date": soon.isoformat(),
            "url": f"{settings.SITE_URL}/{_lang(lot.user)}/account?tab=wallet",
        }
        message(lot.user, lot.user.email or "", "wallet.expiring", payload)
    return len(lots)


def pay_bonuses() -> int:
    """Nightly: a card top-up kept `wallet_bonus_days` earns `wallet_bonus_percent` of what's left on it, as bonus
    credit, and again every further period it stays. The bonus itself earns nothing."""
    rate, days = Decimal(str(store_settings.get("wallet_bonus_percent"))), int(store_settings.get("wallet_bonus_days"))
    if rate <= 0 or not enabled():
        return 0
    # Held since the last bonus, or since the card payment landed; due once that day is `days` days back.
    cutoff = datetime.combine(today() - timedelta(days=days - 1), time.min, tzinfo=DOHA)
    due = (
        usable()
        .filter(source="top_up")
        .annotate(since=Coalesce(Max("bonuses__created_at"), Min("transactions__created_at")))
        .filter(since__lt=cutoff)
        .values_list("pk", flat=True)
    )
    n = 0
    for lot_id in due:
        with transaction.atomic():
            lot = WalletLot.objects.select_related("user").select_for_update(of=("self",)).get(pk=lot_id)
            if lot.lot_status != "active" or lot.bonuses.filter(created_at__gte=cutoff).exists():
                continue  # paid back meanwhile, or another run got here first
            bonus = (lot.balance_amount * rate / 100).quantize(Decimal("0.01"), ROUND_DOWN)
            # Never past the wallet's maximum, as top-ups aren't (round 4).
            bonus = min(bonus, _money("wallet_max_balance") - balance(lot.user))
            if bonus <= 0:
                continue
            note = _("Wallet bonus: %(rate)s%% on %(amount)s kept %(days)s days") % {
                "rate": f"{rate.normalize():f}",
                "amount": f"QAR {lot.balance_amount:,.2f}",
                "days": days,
            }
            credit(lot.user, "bonus", bonus, note=note, earned_on=lot)
            n += 1
    return n
