"""Shopping domain: promotions and coupons, carts, wishlists (schema.sql @domain promotions + shopping)."""

import uuid
from decimal import Decimal

from django.conf import settings
from django.contrib.postgres.functions import RandomUUID
from django.db import models
from django.db.models import Q
from django.db.models.functions import Now, Upper

from core.models import Timestamped, in_choices
from optical.models import LensUse


class PromotionType(models.TextChoices):
    PERCENTAGE = "percentage"
    FIXED_AMOUNT = "fixed_amount"
    FREE_SHIPPING = "free_shipping"
    WALLET_CREDIT = "wallet_credit"  # a code redeemed in the account: discount_value QAR goes into the wallet


class Promotion(models.Model):
    promotion_name = models.CharField(max_length=120)
    promotion_type = models.CharField(max_length=15, choices=PromotionType.choices)
    discount_value = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    minimum_order_amount = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    maximum_discount_amount = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True, db_default=True)
    is_referral = models.BooleanField(default=False, db_default=False)
    credit_expiry_days = models.PositiveSmallIntegerField(
        null=True, blank=True
    )  # wallet credit; empty = setting  # what a friend's referral code gives
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "promotions"
        constraints = [
            in_choices("promotions_type_check", "promotion_type", PromotionType),
            models.CheckConstraint(condition=Q(discount_value__gte=0), name="promotions_discount_non_negative"),
            models.CheckConstraint(
                condition=~Q(promotion_type="percentage") | Q(discount_value__lte=100),
                name="promotions_percentage_range",
            ),
            models.UniqueConstraint(
                fields=["is_referral"], condition=Q(is_referral=True), name="promotions_one_referral"
            ),
        ]

    def __str__(self) -> str:
        return self.promotion_name


class Coupon(models.Model):
    """A code that applies a promotion, e.g. PRIMZEE10 (10%, first order only)."""

    promotion = models.ForeignKey(Promotion, on_delete=models.CASCADE, related_name="coupons")
    coupon_code = models.CharField(max_length=30, unique=True)
    usage_limit_total = models.IntegerField(null=True, blank=True)
    usage_limit_per_user = models.IntegerField(default=1, db_default=1)
    is_first_order_only = models.BooleanField(default=False, db_default=False)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True, db_default=True)
    owner = models.OneToOneField(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE, related_name="referral_coupon"
    )  # a shopper's own referral code

    class Meta:
        db_table = "coupons"
        constraints = [models.CheckConstraint(condition=Q(coupon_code=Upper("coupon_code")), name="coupons_code_upper")]

    def __str__(self) -> str:
        return self.coupon_code


class CartStatus(models.TextChoices):
    ACTIVE = "active"
    CONVERTED = "converted"
    ABANDONED = "abandoned"


class Cart(Timestamped):
    """Guest carts are found by cart_token (X-Cart-Token) and merged into the user's cart at sign-in."""

    cart_token = models.UUIDField(unique=True, default=uuid.uuid4, db_default=RandomUUID())
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE, related_name="carts"
    )
    coupon = models.ForeignKey(Coupon, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    currency_code = models.CharField(max_length=3, default="QAR", db_default="QAR")
    cart_status = models.CharField(
        max_length=10, choices=CartStatus.choices, default=CartStatus.ACTIVE, db_default=CartStatus.ACTIVE
    )
    expires_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "carts"
        constraints = [
            models.UniqueConstraint(
                fields=["user"], condition=Q(cart_status="active", user__isnull=False), name="carts_one_active_per_user"
            ),
            in_choices("carts_status_check", "cart_status", CartStatus),
        ]

    def __str__(self) -> str:
        return str(self.cart_token)


class CartItem(Timestamped):
    """Prices are not stored here: they are read from skus (and lens packages) at quote time.

    With a lens package it is a frame made up with prescription lenses: a line of its own, as the same frame can be
    in the bag twice, for two people or two uses."""

    cart = models.ForeignKey(Cart, on_delete=models.CASCADE, related_name="items")
    sku = models.ForeignKey("catalog.Sku", on_delete=models.CASCADE, related_name="+")
    quantity = models.IntegerField()
    reorder_every_days = models.PositiveSmallIntegerField(null=True, blank=True)  # "subscribe & reorder"
    from_tryon = models.BooleanField(default=False, db_default=False)  # added from the virtual try-on
    lens_package = models.ForeignKey(
        "optical.LensPackage", null=True, blank=True, on_delete=models.CASCADE, related_name="+"
    )
    lens_use = models.CharField(max_length=12, choices=LensUse.choices, blank=True, default="", db_default="")
    lens_extras = models.ManyToManyField(
        "optical.LensExtra", blank=True, related_name="+", db_table="cart_item_lens_extras"
    )
    prescription = models.ForeignKey(
        "identity.Prescription", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )  # gone when they delete it: the bag asks for another

    class Meta:
        db_table = "cart_items"
        constraints = [
            models.UniqueConstraint(
                fields=["cart", "sku"], condition=Q(lens_package=None), name="cart_items_cart_sku_unique"
            ),
            models.CheckConstraint(condition=Q(quantity__gte=1, quantity__lte=20), name="cart_items_quantity_range"),
            models.CheckConstraint(
                # The offered intervals are a store setting; the database only keeps them sane.
                condition=Q(reorder_every_days__isnull=True)
                | Q(reorder_every_days__gte=1, reorder_every_days__lte=365),
                name="cart_items_reorder_interval",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.quantity} x sku {self.sku_id}"

    @property
    def line_key(self) -> str:
        """How the bag names a line: its SKU code, and for glasses with lenses the line too."""
        return f"{self.sku.sku_code}~{self.pk}" if self.lens_package_id else self.sku.sku_code

    @property
    def lens_price(self) -> Decimal:
        """Per pair: the package, plus the extras it doesn't already include."""
        if self.lens_package is None:
            return Decimal(0)
        included = {extra.pk for extra in self.lens_package.included.all()}
        added = (extra.price_amount for extra in self.lens_extras.all() if extra.pk not in included)
        return self.lens_package.price_amount + sum(added, Decimal(0))

    @property
    def unit_price(self) -> Decimal:
        return self.sku.price_amount + self.lens_price


class Wishlist(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="wishlist")
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "wishlists"

    def __str__(self) -> str:
        return f"wishlist of user {self.user_id}"


class WishlistItem(models.Model):
    """Wishlists hold colours (variants); power and pack are chosen at purchase."""

    wishlist = models.ForeignKey(Wishlist, on_delete=models.CASCADE, related_name="items")
    variant = models.ForeignKey("catalog.ProductVariant", on_delete=models.CASCADE, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "wishlist_items"
        constraints = [models.UniqueConstraint(fields=["wishlist", "variant"], name="wishlist_items_unique")]

    def __str__(self) -> str:
        return f"variant {self.variant_id}"


class PlanStatus(models.TextChoices):
    ACTIVE = "active"
    PAUSED = "paused"
    CANCELLED = "cancelled"


class ReorderPlan(Timestamped):
    """Subscribe & reorder: a reminder with the bag ready every interval_days. The shopper pays each time
    (no stored cards until the gateway supports them)."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reorder_plans")
    interval_days = models.PositiveSmallIntegerField()
    next_due_on = models.DateField()
    plan_status = models.CharField(
        max_length=10, choices=PlanStatus.choices, default=PlanStatus.ACTIVE, db_default=PlanStatus.ACTIVE
    )
    source_order = models.ForeignKey("orders.Order", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table = "reorder_plans"
        indexes = [
            models.Index(fields=["next_due_on"], condition=Q(plan_status="active"), name="reorder_plans_due_idx")
        ]
        constraints = [
            in_choices("reorder_plans_status_check", "plan_status", PlanStatus),
            models.CheckConstraint(
                condition=Q(interval_days__gte=1, interval_days__lte=365), name="reorder_plans_interval"
            ),
        ]

    def __str__(self) -> str:
        return f"reorder plan {self.pk} every {self.interval_days} days"


class ReorderPlanItem(models.Model):
    plan = models.ForeignKey(ReorderPlan, on_delete=models.CASCADE, related_name="items")
    sku = models.ForeignKey("catalog.Sku", on_delete=models.CASCADE, related_name="+")
    quantity = models.IntegerField()

    class Meta:
        db_table = "reorder_plan_items"
        constraints = [
            models.UniqueConstraint(fields=["plan", "sku"], name="reorder_plan_items_unique"),
            models.CheckConstraint(condition=Q(quantity__gte=1, quantity__lte=20), name="reorder_plan_items_quantity"),
        ]

    def __str__(self) -> str:
        return f"{self.quantity} x sku {self.sku_id}"


class RewardTier(models.Model):
    """A rewards level reached by 12-month spend on delivered orders; it multiplies the points earned."""

    tier_name = models.CharField(max_length=60)
    tier_name_ar = models.CharField(max_length=60, blank=True, default="", db_default="")
    min_spend_12m = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    earn_multiplier = models.DecimalField(max_digits=4, decimal_places=2, default=1, db_default=1)
    benefits = models.TextField(blank=True, default="", db_default="")  # one per line
    benefits_ar = models.TextField(blank=True, default="", db_default="")

    class Meta:
        db_table = "reward_tiers"
        constraints = [
            models.CheckConstraint(condition=Q(min_spend_12m__gte=0), name="reward_tiers_spend_non_negative"),
            models.CheckConstraint(
                condition=Q(earn_multiplier__gte=1, earn_multiplier__lte=10), name="reward_tiers_multiplier_range"
            ),
        ]

    def __str__(self) -> str:
        return self.tier_name


class PointsType(models.TextChoices):
    EARNED = "earned"  # a delivered order
    REDEEMED = "redeemed"  # spent at checkout
    RESTORED = "restored"  # spent on an order that was then cancelled
    REVERSED = "reversed"  # earned on boxes that were returned
    REFERRAL = "referral"  # a friend's first order was delivered
    ADJUSTED = "adjusted"  # by staff, with a note
    EXPIRED = "expired"  # no delivered order for points_expiry_months


class PointsEntry(models.Model):
    """The points ledger: the balance is the sum. Rows are never edited; a correction is a new row."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="points_entries")
    points = models.IntegerField()
    entry_type = models.CharField(max_length=10, choices=PointsType.choices)
    order = models.ForeignKey("orders.Order", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    note = models.CharField(max_length=255, blank=True, default="", db_default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "points_entries"
        indexes = [models.Index(fields=["user", "-created_at"], name="points_entries_user_idx")]
        constraints = [
            in_choices("points_entries_type_check", "entry_type", PointsType),
            models.CheckConstraint(condition=~Q(points=0), name="points_entries_not_zero"),
            # An order earns, spends, gets back or pays a referral once, however often its event fires.
            models.UniqueConstraint(
                fields=["order", "entry_type"],
                condition=Q(entry_type__in=["earned", "redeemed", "restored", "referral"]),
                name="points_entries_once_per_order",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.points:+} {self.entry_type}"
