"""Accounts: the only money records staff enter by hand (expenses, transfers, suppliers' bills and payments,
adjustments), the bank statement lines they reconcile against, and the months they close.

Everything else in the books is derived from what the shop already records (orders, payments, refunds, stock
movements, gift cards, the wallet), see accounting/ledger.py, so the books can never drift from the shop.
"""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Now

from core.models import Timestamped, in_choices


class ExpenseCategory(models.TextChoices):
    RENT = "rent"
    SALARIES = "salaries"
    MARKETING = "marketing"
    COURIER = "courier"
    PAYMENT_FEES = "payment_fees"
    PACKAGING = "packaging"
    SOFTWARE = "software"
    UTILITIES = "utilities"
    PROFESSIONAL = "professional"
    OTHER = "other"
    LAB = "lab"  # prescription lenses the lab made: cost of goods sold, like the boxes shipped
    # Shipping and customs on stock deliveries: an asset (1250) until spread over the boxes they brought in.
    LANDED = "landed"


class PaidFrom(models.TextChoices):
    BANK = "bank"
    CASH = "cash"


class Expense(Timestamped):
    spent_on = models.DateField()
    category = models.CharField(max_length=20, choices=ExpenseCategory.choices)
    description = models.CharField(max_length=200)
    vendor = models.CharField(max_length=120, blank=True, default="", db_default="")
    amount = models.DecimalField(max_digits=12, decimal_places=3)
    paid_from = models.CharField(max_length=10, choices=PaidFrom.choices, default="bank", db_default="bank")
    receipt_url = models.URLField(max_length=500, blank=True, default="", db_default="")
    campaign = models.CharField(max_length=80, blank=True, default="", db_default="")  # marketing: its utm_campaign
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        db_table = "expenses"
        indexes = [models.Index(fields=["spent_on"], name="expenses_spent_on_idx")]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gt=0), name="expenses_amount_positive"),
            in_choices("expenses_category_check", "category", ExpenseCategory),
            in_choices("expenses_paid_from_check", "paid_from", PaidFrom),
        ]


class TransferKind(models.TextChoices):
    COD_PAYOUT = "cod_payout"  # a courier pays over cash it collected on delivery (minus its fee)
    GATEWAY_PAYOUT = "gateway_payout"  # the card gateway pays card money into the bank (minus its fee)
    OWNER_IN = "owner_in"  # the owners put money into the business
    OWNER_OUT = "owner_out"  # the owners take money out


class Transfer(Timestamped):
    """Money moving between the bank and couriers, the card gateway or the owners. `amount` is what reached (or
    left) the bank; `fee` is what the courier or gateway kept."""

    kind = models.CharField(max_length=20, choices=TransferKind.choices)
    occurred_on = models.DateField()
    amount = models.DecimalField(max_digits=12, decimal_places=3)
    fee = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    carrier_code = models.CharField(max_length=30, blank=True, default="", db_default="")
    reference = models.CharField(max_length=120, blank=True, default="", db_default="")
    note = models.CharField(max_length=255, blank=True, default="", db_default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        db_table = "transfers"
        indexes = [models.Index(fields=["occurred_on"], name="transfers_occurred_on_idx")]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gt=0), name="transfers_amount_positive"),
            models.CheckConstraint(condition=Q(fee__gte=0), name="transfers_fee_non_negative"),
            in_choices("transfers_kind_check", "kind", TransferKind),
        ]


class TransferPayment(models.Model):
    """Which cash-on-delivery collections a courier payout covers. A collection is paid over once."""

    transfer = models.ForeignKey(Transfer, on_delete=models.CASCADE, related_name="lines")
    payment = models.OneToOneField("payments.Payment", on_delete=models.PROTECT, related_name="courier_payout")

    class Meta:
        db_table = "transfer_payments"

    def __str__(self) -> str:
        return f"{self.transfer_id}:{self.payment_id}"


class Supplier(Timestamped):
    """Who the shop buys from: lens suppliers (stock deliveries) and everyone who sends a bill (rent, ads, ...)."""

    name = models.CharField(max_length=120, unique=True)
    contact = models.CharField(max_length=200, blank=True, default="", db_default="", help_text="Phone or email")
    # What they bill stock in. The books stay in QAR: a delivery is valued at the order's exchange rate.
    currency_code = models.CharField(max_length=3, default="QAR", db_default="QAR")
    note = models.CharField(max_length=255, blank=True, default="", db_default="")
    is_active = models.BooleanField(default=True, db_default=True)

    class Meta:
        db_table = "suppliers"

    def __str__(self) -> str:
        return self.name


class Bill(Timestamped):
    """A bill to pay later: a cost on its date, owed to the supplier until paid (see SupplierPayment).
    Stock invoices aren't bills: receiving stock with its cost already records what's owed for it."""

    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="bills")
    bill_number = models.CharField(max_length=60, blank=True, default="", db_default="")
    bill_date = models.DateField()
    due_date = models.DateField(null=True, blank=True)
    category = models.CharField(max_length=20, choices=ExpenseCategory.choices)
    description = models.CharField(max_length=200)
    amount = models.DecimalField(max_digits=12, decimal_places=3)
    receipt_url = models.URLField(max_length=500, blank=True, default="", db_default="")
    campaign = models.CharField(max_length=80, blank=True, default="", db_default="")  # marketing: its utm_campaign
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        db_table = "bills"
        indexes = [models.Index(fields=["bill_date"], name="bills_bill_date_idx")]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gt=0), name="bills_amount_positive"),
            in_choices("bills_category_check", "category", ExpenseCategory),
        ]


class SupplierPayment(Timestamped):
    """Money paid to a supplier: against one bill, or on account (e.g. for stock deliveries)."""

    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="payments")
    bill = models.ForeignKey(Bill, null=True, blank=True, on_delete=models.PROTECT, related_name="payments")
    paid_on = models.DateField()
    amount = models.DecimalField(max_digits=12, decimal_places=3)
    paid_from = models.CharField(max_length=10, choices=PaidFrom.choices, default="bank", db_default="bank")
    reference = models.CharField(max_length=120, blank=True, default="", db_default="")
    note = models.CharField(max_length=255, blank=True, default="", db_default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        db_table = "supplier_payments"
        indexes = [models.Index(fields=["paid_on"], name="supplier_payments_paid_on_idx")]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gt=0), name="supplier_payments_amount_positive"),
            in_choices("supplier_payments_paid_from_check", "paid_from", PaidFrom),
        ]


class Adjustment(Timestamped):
    """A journal entry written by hand (the accountant's corrections, accruals, depreciation, other income).
    Its lines must balance; they're checked on the way in."""

    on = models.DateField()
    memo = models.CharField(max_length=200)
    reference = models.CharField(max_length=60, blank=True, default="", db_default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        db_table = "adjustments"
        indexes = [models.Index(fields=["on"], name="adjustments_on_idx")]


class AdjustmentLine(models.Model):
    adjustment = models.ForeignKey(Adjustment, on_delete=models.CASCADE, related_name="lines")
    account = models.CharField(max_length=4)
    debit = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    credit = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)

    class Meta:
        db_table = "adjustment_lines"
        constraints = [
            models.CheckConstraint(
                condition=(Q(debit__gt=0) & Q(credit=0)) | (Q(credit__gt=0) & Q(debit=0)),
                name="adjustment_lines_one_side",
            )
        ]

    def __str__(self) -> str:
        return f"{self.account} {self.debit}/{self.credit}"


class PeriodClose(models.Model):
    """The books are closed through `closed_through`: nothing dated on or before it may change. Append-only: the
    latest row is the lock (a reopen is a row with an earlier date, or none). `totals` keeps every account's balance
    at the lock date, so a change to closed months that slipped past the locks still shows up."""

    closed_through = models.DateField(null=True, blank=True)
    totals = models.JSONField(default=dict)
    reason = models.CharField(max_length=255, blank=True, default="", db_default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "period_closes"

    def __str__(self) -> str:
        return f"closed through {self.closed_through}"


class BankLine(models.Model):
    """One line of the bank statement, imported to check the books against the bank. `amount`: + money in,
    - money out. `matched_key` is the books entry it's matched to (see ledger.Entry.key); each entry matches once."""

    on = models.DateField()
    description = models.CharField(max_length=255)
    amount = models.DecimalField(max_digits=12, decimal_places=3)
    balance = models.DecimalField(max_digits=14, decimal_places=3, null=True, blank=True)
    reference = models.CharField(max_length=120, blank=True, default="", db_default="")
    fingerprint = models.CharField(max_length=64, unique=True, help_text="Re-importing the same statement is harmless")
    matched_key = models.CharField(max_length=40, blank=True, default="", db_default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "bank_lines"
        indexes = [models.Index(fields=["on"], name="bank_lines_on_idx")]
        constraints = [
            models.CheckConstraint(condition=~Q(amount=0), name="bank_lines_amount_not_zero"),
            models.UniqueConstraint(
                fields=["matched_key"], condition=~Q(matched_key=""), name="bank_lines_one_match_per_entry"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.on} {self.amount} {self.description}"
