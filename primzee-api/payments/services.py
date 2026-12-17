"""Payment flow. An order becomes paid only here, from a verified webhook: never from the app or website."""

import uuid
from decimal import Decimal

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.translation import gettext as _

from administration import store_settings
from core.errors import ApiError
from orders import services as orders
from orders.models import Order
from payments.gateways import Event, fake_refund, gateway
from payments.models import Payment, PaymentEvent, Refund


def safe_return_url(url: str) -> str:
    """Only our own sites: an open redirect through the payment page would be a phishing gift."""
    allowed = [settings.SITE_URL, *settings.CORS_ALLOWED_ORIGINS]
    if not any(url == origin or url.startswith(origin.rstrip("/") + "/") for origin in allowed if origin):
        raise ApiError(
            "invalid_return_url", _("That return address isn't allowed."), fields={"return_url": ["invalid"]}
        )
    return url


def start_payment(order: Order, method: str, return_url: str, api_base: str) -> str:
    if order.order_status != "pending_payment":
        raise ApiError("not_payable", _("This order doesn't need a payment."), 409)
    if method not in store_settings.get("payment_methods"):
        raise ApiError(
            "payment_method_unavailable",
            _("That payment method isn't available right now. Choose another."),
            fields={"payment_method": ["unavailable"]},
        )
    start, _verify = gateway(settings.PAYMENT_PROVIDER)
    paid = sum((p.amount for p in order.payments.filter(payment_status="captured")), Decimal(0))  # a gift card
    payment = Payment.objects.create(
        order=order,
        payment_provider=settings.PAYMENT_PROVIDER,
        payment_method=method,
        amount=order.total_amount - paid,
        currency_code=order.currency_code,
        idempotency_key=uuid.uuid4(),
    )
    session = start(payment, safe_return_url(return_url), api_base)
    payment.provider_payment_reference = session.reference
    payment.save(update_fields=["provider_payment_reference", "updated_at"])
    from engagement.services import count

    count("payment_opened")  # with payment_failed and orders: where card checkouts are lost (Analytics)
    return session.redirect_url


def handle_event(provider: str, event: Event) -> None:
    """Idempotent: a webhook delivered twice (or ten times) changes the order once."""
    with transaction.atomic():
        try:
            with transaction.atomic():
                record = PaymentEvent.objects.create(
                    payment_provider=provider,
                    provider_event_id=event.event_id,
                    event_type=event.event_type,
                    payload=event.payload,
                )
        except IntegrityError:
            return  # seen before
        payment = (
            Payment.objects.select_for_update(of=("self",))  # a gift card's payment has no order to join
            .select_related("order")
            .filter(payment_provider=provider, provider_payment_reference=event.reference)
            .first()
        )
        if payment is None:
            return  # unknown reference: stored for investigation, nothing to change
        record.payment = payment
        if payment.wallet_lot_id:  # a wallet top-up
            if event.event_type == "captured" and payment.payment_status != "captured":
                from wallet.models import WalletLot
                from wallet.services import activate_top_up

                payment.payment_status, payment.captured_at = "captured", timezone.now()
                payment.save(update_fields=["payment_status", "captured_at", "updated_at"])
                activate_top_up(WalletLot.objects.select_for_update().get(pk=payment.wallet_lot_id))
            elif event.event_type == "failed" and payment.payment_status == "initiated":
                payment.payment_status = "failed"
                payment.save(update_fields=["payment_status", "updated_at"])
            record.processed_at = timezone.now()
            record.save(update_fields=["payment", "processed_at"])
            return
        if payment.gift_card_id:  # a gift card bought on its own
            _gift_card_event(payment, event, payment.gift_card_id)
            record.processed_at = timezone.now()
            record.save(update_fields=["payment", "processed_at"])
            return
        if payment.order_id is None:  # the DB check makes it one or the other
            return
        order = Order.objects.select_for_update().get(pk=payment.order_id)
        if event.event_type == "captured" and payment.payment_status != "captured":
            payment.payment_status, payment.captured_at = "captured", timezone.now()
            payment.save(update_fields=["payment_status", "captured_at", "updated_at"])
            if order.order_status == "pending_payment":
                orders.mark_paid(order)
            else:  # paid after the hold expired or the order was cancelled: give the money back
                Refund.objects.create(
                    payment=payment,
                    order=order,
                    refund_amount=payment.amount,
                    refund_reason="payment captured after the order closed",
                )
        elif event.event_type == "failed" and payment.payment_status == "initiated":
            payment.payment_status, payment.failure_code = "failed", str(event.payload.get("reason", ""))[:50]
            payment.save(update_fields=["payment_status", "failure_code", "updated_at"])
            from engagement.services import count

            count("payment_failed", channel=order.channel)  # the gateway calls, not the shopper: the order's channel
            if order.order_status == "pending_payment":
                orders.mark_payment_failed(order)
        record.processed_at = timezone.now()
        record.save(update_fields=["payment", "processed_at"])


def _gift_card_event(payment: Payment, event: Event, card_id: int) -> None:
    from payments import giftcards

    if event.event_type == "captured" and payment.payment_status != "captured":
        payment.payment_status, payment.captured_at = "captured", timezone.now()
        payment.save(update_fields=["payment_status", "captured_at", "updated_at"])
        giftcards.activate(giftcards.GiftCard.objects.select_for_update().get(pk=card_id))
    elif event.event_type == "failed" and payment.payment_status == "initiated":
        payment.payment_status, payment.failure_code = "failed", str(event.payload.get("reason", ""))[:50]
        payment.save(update_fields=["payment_status", "failure_code", "updated_at"])


def _gift_card_refund(payment, amount) -> str:
    from payments.giftcards import refund_to_card

    return refund_to_card(payment, amount)


def _wallet_refund(payment, amount) -> str:
    from wallet.services import refund_wallet_payment

    return refund_wallet_payment(payment, amount)


# Ways to refund at once: provider -> refund(payment, amount) -> a reference. Gift cards and the wallet get the
# money back on them.
REFUNDERS = {"fake": fake_refund, "gift_card": _gift_card_refund, "wallet": _wallet_refund}


def _settle(refund: Refund) -> None:
    """A refund went through: it, its payment and its order say so (partly or fully refunded)."""
    from django.db.models import Sum

    refund.refund_status, refund.completed_at = "succeeded", timezone.now()
    refund.save(update_fields=["refund_status", "completed_at", "provider_refund_reference"])
    payment = refund.payment
    back = (
        Refund.objects.filter(payment=payment, refund_status="succeeded")
        .exclude(paid_back_from__source="refund")  # refund credit moved to the card: refunded once already
        .aggregate(n=Sum("refund_amount"))["n"]
        or 0
    )
    state = "refunded" if back >= payment.amount else "partially_refunded"
    Payment.objects.filter(pk=payment.pk).update(payment_status=state, updated_at=timezone.now())
    if refund.order_id:  # an unused wallet top-up paid back has no order
        Order.objects.filter(pk=refund.order_id).update(payment_status=state, updated_at=timezone.now())
    if refund.return_request_id:
        from shipping.models import Return
        from shopping.rewards import reverse

        Return.objects.filter(pk=refund.return_request_id).update(return_status="refunded", resolved_at=timezone.now())
        if refund.order:
            reverse(refund.order, refund.refund_amount)  # returned boxes give back the points they earned


def _lock(refund: Refund, open_states: tuple[str, ...], done: str) -> None:
    """Two clicks at once: the second waits here, then finds the refund done. Never more back than was paid."""
    from django.db.models import Sum

    refund.refresh_from_db(from_queryset=Refund.objects.select_for_update())
    if refund.refund_status not in open_states:
        raise ApiError("refund_not_open", done, 409)
    payment = Payment.objects.select_for_update().get(pk=refund.payment_id)  # one refund of a payment at a time
    if (lot := refund.paid_back_from) and lot.source == "refund":
        return  # refund credit moving from the wallet to the card: counted when it was first refunded
    back = (
        Refund.objects.filter(payment=payment, refund_status__in=("processing", "succeeded"))
        .exclude(pk=refund.pk)
        .exclude(paid_back_from__source="refund")  # refund credit moved to the card: refunded once already
        .aggregate(n=Sum("refund_amount"))["n"]
        or 0
    )
    if back + refund.refund_amount > payment.amount:
        raise ApiError(
            "refund_too_much",
            _("This would pay back more than was paid (%(left)s left to refund).") % {"left": payment.amount - back},
            409,
        )


def issue_refund(refund: Refund) -> Refund:
    """Card, Apple Pay and Google Pay refunds go back through the gateway at once; cash-on-delivery refunds are
    bank transfers, so they wait (processing) until finance confirms the transfer."""
    with transaction.atomic():
        _lock(refund, ("requested",), _("This refund has already been issued."))
        if refund.refund_to == "wallet":  # the shopper chose instant store credit (cash on delivery included)
            from wallet.services import refund_to_wallet

            refund.provider_refund_reference = refund_to_wallet(refund)
            _settle(refund)
            return refund
        send = REFUNDERS.get(refund.payment.payment_provider)
        if refund.payment.payment_method == "cash_on_delivery" or send is None:
            # ponytail: real gateways (M7) add their refund call to REFUNDERS; until then, their dashboard
            refund.refund_status = "processing"
            refund.save(update_fields=["refund_status"])
        else:
            refund.provider_refund_reference = send(refund.payment, refund.refund_amount)
            _settle(refund)
    return refund


def confirm_refund(refund: Refund, reference: str) -> Refund:
    """Finance confirms a refund made outside the gateway (a bank transfer), with its reference."""
    with transaction.atomic():
        _lock(refund, ("requested", "processing"), _("This refund has already been completed."))
        refund.provider_refund_reference = reference[:100]
        _settle(refund)
    return refund
