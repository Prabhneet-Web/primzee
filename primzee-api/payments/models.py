"""Payments domain. Card data never reaches PRIMZEE: the gateway's hosted page tokenises it (PCI DSS SAQ A)."""

from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Now

from core.models import Timestamped, in_choices


class PaymentMethod(models.TextChoices):
    CARD = "card"
    APPLE_PAY = "apple_pay"
    GOOGLE_PAY = "google_pay"
    CASH_ON_DELIVERY = "cash_on_delivery"
    GIFT_CARD = "gift_card"  # part or all of an order paid from a gift card's balance
    WALLET = "wallet"  # part or all of an order paid from the customer's wallet


class PaymentStatus(models.TextChoices):
    INITIATED = "initiated"
    AUTHORIZED = "authorized"
    CAPTURED = "captured"
    FAILED = "failed"
    CANCELLED = "cancelled"
    REFUNDED = "refunded"
    PARTIALLY_REFUNDED = "partially_refunded"


class Payment(Timestamped):
    """Money for an order, or for a gift card bought on its own (exactly one of the two)."""

    order = models.ForeignKey("orders.Order", null=True, blank=True, on_delete=models.PROTECT, related_name="payments")
    gift_card = models.ForeignKey(
        "payments.GiftCard", null=True, blank=True, on_delete=models.PROTECT, related_name="purchase_payments"
    )
    wallet_lot = models.ForeignKey(
        "wallet.WalletLot", null=True, blank=True, on_delete=models.PROTECT, related_name="top_up_payments"
    )  # a wallet top-up being paid for
    payment_provider = models.CharField(max_length=20)
    provider_payment_reference = models.CharField(max_length=100, null=True, blank=True)  # noqa: DJ001 (unique w/ NULL)
    payment_method = models.CharField(max_length=20, choices=PaymentMethod.choices)
    amount = models.DecimalField(max_digits=12, decimal_places=3)
    currency_code = models.CharField(max_length=3)
    payment_status = models.CharField(
        max_length=20, choices=PaymentStatus.choices, default=PaymentStatus.INITIATED, db_default="initiated"
    )
    idempotency_key = models.UUIDField(unique=True)
    failure_code = models.CharField(max_length=50, blank=True, default="", db_default="")
    failure_message = models.CharField(max_length=255, blank=True, default="", db_default="")
    captured_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "payments"
        indexes = [
            models.Index(fields=["order"], name="payments_order_id_idx"),
            # The books read payments by the day money was taken.
            models.Index(fields=["captured_at"], condition=Q(captured_at__isnull=False), name="payments_captured_idx"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["payment_provider", "provider_payment_reference"], name="payments_provider_reference_unique"
            ),
            models.CheckConstraint(condition=Q(amount__gt=0), name="payments_amount_positive"),
            models.CheckConstraint(
                condition=Q(order__isnull=False, gift_card__isnull=True, wallet_lot__isnull=True)
                | Q(order__isnull=True, gift_card__isnull=False, wallet_lot__isnull=True)
                | Q(order__isnull=True, gift_card__isnull=True, wallet_lot__isnull=False),
                name="payments_for_one_thing",
            ),
            models.UniqueConstraint(
                fields=["order"], condition=Q(payment_method="wallet"), name="payments_one_wallet_per_order"
            ),
            in_choices("payments_method_check", "payment_method", PaymentMethod),
            in_choices("payments_status_check", "payment_status", PaymentStatus),
        ]

    def __str__(self) -> str:
        return f"{self.payment_method} {self.amount} {self.currency_code} ({self.payment_status})"


class PaymentEvent(models.Model):
    """Raw provider webhooks. The unique key makes repeated deliveries harmless."""

    payment = models.ForeignKey(Payment, null=True, blank=True, on_delete=models.SET_NULL, related_name="events")
    payment_provider = models.CharField(max_length=20)
    provider_event_id = models.CharField(max_length=100)
    event_type = models.CharField(max_length=60)
    payload = models.JSONField()
    received_at = models.DateTimeField(auto_now_add=True, db_default=Now())
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "payment_events"
        constraints = [
            models.UniqueConstraint(fields=["payment_provider", "provider_event_id"], name="payment_events_unique")
        ]

    def __str__(self) -> str:
        return f"{self.payment_provider} {self.event_type}"


class RefundStatus(models.TextChoices):
    REQUESTED = "requested"
    PROCESSING = "processing"
    SUCCEEDED = "succeeded"
    FAILED = "failed"


class RefundTo(models.TextChoices):
    ORIGINAL = "original"  # back to the card, or a bank transfer for cash on delivery
    WALLET = "wallet"  # instant store credit (the shopper's choice)


class Refund(models.Model):
    payment = models.ForeignKey(Payment, on_delete=models.PROTECT, related_name="refunds")
    order = models.ForeignKey(
        "orders.Order", null=True, blank=True, on_delete=models.PROTECT, related_name="refunds"
    )  # none for an unused wallet top-up paid back
    refund_to = models.CharField(
        max_length=10, choices=RefundTo.choices, default=RefundTo.ORIGINAL, db_default="original"
    )
    return_request = models.ForeignKey(
        "shipping.Return",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="refunds",
        db_column="return_id",
    )
    paid_back_from = models.ForeignKey(
        "wallet.WalletLot", null=True, blank=True, on_delete=models.PROTECT, related_name="paid_back"
    )  # wallet credit moved back to the card or bank: money leaving the wallet, never a second refund of the order
    # Credit from a cash order paid back by bank transfer: where to (a return's own refund uses the return's).
    # Erased once the transfer is confirmed.
    refund_account_name = models.CharField(max_length=120, blank=True, default="", db_default="")
    refund_iban = models.CharField(max_length=34, blank=True, default="", db_default="")
    refund_amount = models.DecimalField(max_digits=12, decimal_places=3)
    refund_status = models.CharField(
        max_length=12, choices=RefundStatus.choices, default=RefundStatus.REQUESTED, db_default="requested"
    )
    provider_refund_reference = models.CharField(max_length=100, blank=True, default="", db_default="")
    refund_reason = models.CharField(max_length=255, blank=True, default="", db_default="")
    requested_by_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "refunds"
        indexes = [
            models.Index(fields=["order"], name="refunds_order_id_idx"),
            models.Index(fields=["completed_at"], condition=Q(refund_status="succeeded"), name="refunds_done_idx"),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(refund_amount__gt=0), name="refunds_amount_positive"),
            in_choices("refunds_status_check", "refund_status", RefundStatus),
            in_choices("refunds_to_check", "refund_to", RefundTo),
        ]

    def __str__(self) -> str:
        return f"refund {self.refund_amount} on order {self.order_id}"


class GiftCardStatus(models.TextChoices):
    PENDING_PAYMENT = "pending_payment"
    ACTIVE = "active"
    VOID = "void"


class GiftCard(Timestamped):
    """A digital gift card: bought by card, the code shown to the buyer, emailed to the recipient on send_on when
    their email was given; spent at checkout until empty."""

    code = models.CharField(max_length=24, unique=True)  # PRZG-XXXX-XXXX-XXXX
    initial_amount = models.DecimalField(max_digits=12, decimal_places=3)
    balance_amount = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    currency_code = models.CharField(max_length=3, default="QAR", db_default="QAR")
    card_status = models.CharField(
        max_length=16,
        choices=GiftCardStatus.choices,
        default=GiftCardStatus.PENDING_PAYMENT,
        db_default="pending_payment",
    )
    purchaser_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    purchaser_name = models.CharField(max_length=120)
    purchaser_email = models.EmailField(max_length=254)
    recipient_name = models.CharField(max_length=120)
    recipient_email = models.EmailField(max_length=254)  # "" when the buyer passes the code on themselves
    gift_message = models.CharField(max_length=300, blank=True, default="", db_default="")
    language_code = models.CharField(max_length=5, default="en", db_default="en")  # of the email to the recipient
    send_on = models.DateField()
    sent_at = models.DateTimeField(null=True, blank=True)
    redeemed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )  # moved into this customer's wallet
    redeemed_at = models.DateTimeField(null=True, blank=True)
    expires_on = models.DateField(null=True, blank=True)  # set when paid

    class Meta:
        db_table = "gift_cards"
        indexes = [models.Index(fields=["send_on"], condition=Q(sent_at__isnull=True), name="gift_cards_to_send_idx")]
        constraints = [
            in_choices("gift_cards_status_check", "card_status", GiftCardStatus),
            models.CheckConstraint(condition=Q(initial_amount__gt=0), name="gift_cards_amount_positive"),
            models.CheckConstraint(
                condition=Q(balance_amount__gte=0) & Q(balance_amount__lte=F("initial_amount")),
                name="gift_cards_balance_range",
            ),
        ]

    def __str__(self) -> str:
        return f"gift card ...{self.code[-4:]}"


class GiftCardEntry(models.TextChoices):
    ISSUED = "issued"
    REDEEMED = "redeemed"
    REFUNDED = "refunded"  # back onto the card: a cancelled order, or returned boxes
    VOIDED = "voided"
    TO_WALLET = "to_wallet"  # the whole balance moved into the redeemer's wallet


class GiftCardTransaction(models.Model):
    """Every change to a card's balance (the balance column is kept in step, under a row lock)."""

    gift_card = models.ForeignKey(GiftCard, on_delete=models.PROTECT, related_name="transactions")
    amount = models.DecimalField(max_digits=12, decimal_places=3)
    entry_type = models.CharField(max_length=10, choices=GiftCardEntry.choices)
    order = models.ForeignKey("orders.Order", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "gift_card_transactions"
        indexes = [
            models.Index(fields=["gift_card", "created_at"], name="gift_card_tx_card_idx"),
            models.Index(fields=["created_at"], name="gift_card_tx_created_idx"),
        ]
        constraints = [
            in_choices("gift_card_transactions_type_check", "entry_type", GiftCardEntry),
            models.CheckConstraint(condition=~Q(amount=0), name="gift_card_transactions_not_zero"),
        ]

    def __str__(self) -> str:
        return f"{self.amount:+} {self.entry_type}"
