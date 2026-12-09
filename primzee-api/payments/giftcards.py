"""Digital gift cards: bought by a signed-in shopper, who always sees the code (to pass on themselves); also emailed
to the recipient on the chosen day when their email was given. Spent at checkout until the balance is used up.

A card is a liability, not revenue: buying one is a Payment for the card (no order); spending it is a Payment of
method "gift_card" on the order. Every balance change is a GiftCardTransaction, made under a row lock.
"""

import secrets
import uuid
from datetime import date, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core import signing
from django.db import transaction
from django.utils import timezone
from django.utils.formats import date_format
from django.utils.translation import gettext as _

from administration import store_settings
from core.errors import ApiError
from engagement.services import message
from payments.models import GiftCard, GiftCardTransaction, Payment

DOHA = ZoneInfo("Asia/Qatar")
_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"  # no 0/O/1/I: typed from an email
SALT = "gift-card-purchase"


def today() -> date:
    return timezone.now().astimezone(DOHA).date()


def normalize(code: str) -> str:
    raw = "".join(c for c in code.upper() if c.isalnum())
    return f"PRZG-{raw[4:8]}-{raw[8:12]}-{raw[12:16]}" if raw.startswith("PRZG") and len(raw) == 16 else code


def new_code() -> str:
    while True:
        groups = ["".join(secrets.choice(_ALPHABET) for _ in range(4)) for _ in range(3)]
        code = "PRZG-" + "-".join(groups)
        if not GiftCard.objects.filter(code=code).exists():
            return code


def purchase_token(card: GiftCard) -> str:
    """Lets the buyer's browser see their card's status after the payment page (no account needed)."""
    return signing.dumps(card.pk, salt=SALT)


def card_from_token(token: str) -> GiftCard | None:
    try:
        return GiftCard.objects.filter(pk=signing.loads(token, salt=SALT, max_age=timedelta(days=30))).first()
    except signing.BadSignature:
        return None


def usable(code: str, *, lock: bool = False) -> tuple[GiftCard | None, str]:
    """(card, why not): an active, unexpired card with money on it."""
    cards = GiftCard.objects.select_for_update() if lock else GiftCard.objects
    card = cards.filter(code=normalize(code.strip())).first()
    if card is None or card.card_status == "pending_payment":
        return None, _("That gift card code isn't valid. Check it and try again.")
    if card.card_status == "void":
        return None, _("This gift card has been cancelled. Contact us if you think that's a mistake.")
    if card.expires_on and card.expires_on < today():
        return None, _("This gift card expired on %(date)s.") % {"date": date_format(card.expires_on, "j F Y")}
    if card.balance_amount <= 0:
        return None, _("This gift card has been used up.")
    return card, ""


def _move(card: GiftCard, amount: Decimal, entry_type: str, order=None) -> None:
    card.balance_amount += amount
    card.save(update_fields=["balance_amount", "updated_at"])
    GiftCardTransaction.objects.create(gift_card=card, amount=amount, entry_type=entry_type, order=order)


def spend(order, code: str, amount: Decimal) -> None:
    """At placement (inside its transaction): take `amount` off the card and record it as a captured payment."""
    card, why = usable(code, lock=True)
    if card is None or card.balance_amount < amount:
        raise ApiError("gift_card_unavailable", why or _("The gift card balance changed. Check it and try again."))
    _move(card, -amount, "redeemed", order)
    Payment.objects.create(
        order=order,
        payment_provider="gift_card",
        payment_method="gift_card",
        provider_payment_reference=f"{card.code}:{order.order_number}",
        amount=amount,
        currency_code=order.currency_code,
        payment_status="captured",
        captured_at=timezone.now(),
        idempotency_key=uuid.uuid4(),
    )


def restore(order) -> None:
    """A cancelled or unpaid order puts its gift card money back on the card (once)."""
    for payment in order.payments.filter(payment_method="gift_card", payment_status="captured"):
        card = GiftCard.objects.select_for_update().get(code=(payment.provider_payment_reference or "").split(":")[0])
        _move(card, payment.amount, "refunded", order)
        payment.payment_status = "refunded"
        payment.save(update_fields=["payment_status", "updated_at"])


def refund_to_card(payment: Payment, amount: Decimal) -> str:
    """REFUNDERS hook: returned boxes paid by gift card go straight back onto it."""
    with transaction.atomic():
        card = GiftCard.objects.select_for_update().get(code=(payment.provider_payment_reference or "").split(":")[0])
        _move(card, amount, "refunded", payment.order)
    return f"gift-card-{card.code[-4:]}"


def buy(
    *,
    amount: Decimal,
    buyer,
    purchaser_name: str,
    purchaser_email: str,
    recipient_name: str,
    recipient_email: str,
    gift_message: str,
    send_on: date,
    language: str,
    method: str,
    return_url: str,
    api_base: str,
) -> tuple[GiftCard, str]:
    """Creates the unpaid card and its payment session; returns (card, the payment page)."""
    from payments.gateways import gateway
    from payments.services import safe_return_url

    start, _verify = gateway(settings.PAYMENT_PROVIDER)
    with transaction.atomic():
        card = GiftCard.objects.create(
            code=new_code(),
            initial_amount=amount,
            balance_amount=0,
            purchaser_user=buyer,
            purchaser_name=purchaser_name,
            purchaser_email=purchaser_email,
            recipient_name=recipient_name,
            recipient_email=recipient_email,
            gift_message=gift_message,
            send_on=send_on,
            language_code=language,
        )
        payment = Payment.objects.create(
            gift_card=card,
            payment_provider=settings.PAYMENT_PROVIDER,
            payment_method=method,
            amount=amount,
            currency_code=card.currency_code,
            idempotency_key=uuid.uuid4(),
        )
        session = start(payment, safe_return_url(return_url), api_base)
        payment.provider_payment_reference = session.reference
        payment.save(update_fields=["provider_payment_reference", "updated_at"])
    return card, session.redirect_url


def activate(card: GiftCard) -> None:
    """The payment webhook confirmed it: the card holds its value from now, and expires after the set months."""
    if card.card_status != "pending_payment":
        return
    months = int(store_settings.get("gift_card_expiry_months"))
    card.card_status = "active"
    card.expires_on = today() + timedelta(days=round(months * 30.44))
    card.save(update_fields=["card_status", "expires_on", "updated_at"])
    _move(card, card.initial_amount, "issued")
    if card.send_on <= today():
        transaction.on_commit(lambda: deliver(card.pk))


def deliver(card_id: int) -> None:
    """Email the code to the recipient, if their email was given, and to the buyer; sent once."""
    with transaction.atomic():
        card = GiftCard.objects.select_for_update().get(pk=card_id)
        if card.sent_at or card.card_status != "active":
            return
        card.sent_at = timezone.now()
        card.save(update_fields=["sent_at", "updated_at"])
    payload = {
        "recipient_name": card.recipient_name,
        "purchaser_name": card.purchaser_name,
        "amount": f"QAR {card.initial_amount:.0f}",
        "code": card.code,
        "gift_message": card.gift_message,
        "expires_on": card.expires_on.isoformat() if card.expires_on else "",
        "url": f"{settings.SITE_URL}/{card.language_code}/shop",
        "account_url": f"{settings.SITE_URL}/{card.language_code}/account?tab=gift-cards",
    }
    lang = card.language_code
    to_buyer = "gift_card.sent" if card.recipient_email else "gift_card.ready"
    transaction.on_commit(lambda: message(None, card.recipient_email, "gift_card.received", payload, lang))
    transaction.on_commit(lambda: message(card.purchaser_user, card.purchaser_email, to_buyer, payload, lang))


def send_due() -> int:
    """Daily (Celery beat): cards whose day has come."""
    due = GiftCard.objects.filter(card_status="active", sent_at__isnull=True, send_on__lte=today())
    ids = list(due.values_list("pk", flat=True))
    for card_id in ids:
        deliver(card_id)
    return len(ids)


def void(card: GiftCard, by=None) -> None:
    """Staff cancel a card (e.g. refunded through the gateway): whatever is left on it can't be spent."""
    with transaction.atomic():
        card = GiftCard.objects.select_for_update().get(pk=card.pk)
        if card.card_status == "void":
            return
        if card.balance_amount:
            _move(card, -card.balance_amount, "voided")
        card.card_status = "void"
        card.save(update_fields=["card_status", "updated_at"])
