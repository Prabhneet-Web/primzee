"""Wallet: store credit (and, once allowed, card top-ups) held as lots, spent at checkout as a payment.

Each credit is a lot from one source with its own balance and expiry; every change is a WalletTransaction made
under a row lock, so a lot's balance always equals the sum of its transactions (a test checks it).
"""

from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Now

from core.models import Timestamped, in_choices


class LotSource(models.TextChoices):
    PROMO = "promo"  # a "wallet credit" promotion code
    GOODWILL = "goodwill"  # added by staff, with a reason
    GIFT_CARD = "gift_card"  # a gift card redeemed into the wallet
    REFUND = "refund"  # a refund the shopper chose to take as credit
    TOP_UP = "top_up"  # the customer's own card payment
    BONUS = "bonus"  # earned by a top-up kept in the wallet (Settings > Wallet bonus)


# Top-ups last: they may have to be paid back.
SPEND_ORDER = ["promo", "goodwill", "bonus", "gift_card", "refund", "top_up"]
PAID_IN = ("refund", "top_up")  # customers' own money: never expires
GIVEN = ("promo", "goodwill", "bonus")  # credit PRIMZEE gave away: the only credit staff can take back


class LotStatus(models.TextChoices):
    PENDING = "pending"  # a top-up waiting for its payment
    ACTIVE = "active"
    CLOSED = "closed"  # expired or paid back


class WalletLot(Timestamped):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="wallet_lots")
    source = models.CharField(max_length=10, choices=LotSource.choices)
    lot_status = models.CharField(max_length=10, choices=LotStatus.choices, default="active", db_default="active")
    initial_amount = models.DecimalField(max_digits=12, decimal_places=3)
    balance_amount = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    currency_code = models.CharField(max_length=3, default="QAR", db_default="QAR")
    expires_on = models.DateField(null=True, blank=True)
    coupon = models.ForeignKey("shopping.Coupon", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    gift_card = models.OneToOneField(
        "payments.GiftCard", null=True, blank=True, on_delete=models.PROTECT, related_name="wallet_lot"
    )
    refund = models.OneToOneField(
        "payments.Refund", null=True, blank=True, on_delete=models.PROTECT, related_name="wallet_lot"
    )  # one refund credits the wallet once
    earned_on = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.PROTECT, related_name="bonuses"
    )  # a bonus: the top-up that earned it
    note = models.CharField(max_length=255, blank=True, default="", db_default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        db_table = "wallet_lots"
        indexes = [
            models.Index(fields=["user", "lot_status"], name="wallet_lots_user_idx"),
            models.Index(fields=["expires_on"], condition=Q(lot_status="active"), name="wallet_lots_expiry_idx"),
        ]
        constraints = [
            in_choices("wallet_lots_source_check", "source", LotSource),
            in_choices("wallet_lots_status_check", "lot_status", LotStatus),
            models.CheckConstraint(condition=Q(initial_amount__gt=0), name="wallet_lots_amount_positive"),
            models.CheckConstraint(
                condition=Q(balance_amount__gte=0) & Q(balance_amount__lte=F("initial_amount")),
                name="wallet_lots_balance_range",
            ),
            models.CheckConstraint(
                condition=~Q(source__in=PAID_IN) | Q(expires_on__isnull=True), name="wallet_lots_paid_in_never_expires"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.source} lot {self.pk}"


class WalletEntry(models.TextChoices):
    CREDITED = "credited"
    SPENT = "spent"
    RESTORED = "restored"  # an order paid from the wallet was cancelled
    REFUNDED = "refunded"  # returned boxes paid from the wallet
    EXPIRED = "expired"
    WITHDRAWN = "withdrawn"  # an unused top-up paid back to the card
    ADJUSTED = "adjusted"  # removed by staff, with a reason


class WalletTransaction(models.Model):
    lot = models.ForeignKey(WalletLot, on_delete=models.PROTECT, related_name="transactions")
    amount = models.DecimalField(max_digits=12, decimal_places=3)
    entry_type = models.CharField(max_length=10, choices=WalletEntry.choices)
    order = models.ForeignKey("orders.Order", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    payment = models.ForeignKey(
        "payments.Payment", null=True, blank=True, on_delete=models.SET_NULL, related_name="wallet_transactions"
    )
    note = models.CharField(max_length=255, blank=True, default="", db_default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "wallet_transactions"
        indexes = [
            models.Index(fields=["lot", "created_at"], name="wallet_tx_lot_idx"),
            models.Index(fields=["created_at"], name="wallet_tx_created_idx"),
        ]
        constraints = [
            in_choices("wallet_transactions_type_check", "entry_type", WalletEntry),
            models.CheckConstraint(condition=~Q(amount=0), name="wallet_transactions_not_zero"),
        ]

    def __str__(self) -> str:
        return f"{self.amount:+} {self.entry_type}"


class CreditRequest(models.Model):
    """Staff credit at or above the second-approval amount (Settings > Staff sign-in): nothing reaches the wallet
    until someone else with wallet access approves it."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="credit_requests")
    amount = models.DecimalField(max_digits=12, decimal_places=3)
    note = models.CharField(max_length=255)
    expires_on = models.DateField(null=True, blank=True)
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    approved = models.BooleanField(null=True, blank=True)  # null: waiting

    class Meta:
        db_table = "wallet_credit_requests"
        indexes = [
            models.Index(fields=["created_at"], condition=Q(decided_at__isnull=True), name="credit_requests_open")
        ]
        constraints = [models.CheckConstraint(condition=Q(amount__gt=0), name="credit_requests_amount_positive")]

    def __str__(self) -> str:
        return f"{self.amount} for {self.user_id}"
