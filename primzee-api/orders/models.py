"""Orders domain. Totals are frozen at placement and the DB CHECKs keep them consistent."""

from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Now

from core.models import Timestamped, in_choices


class OrderStatus(models.TextChoices):
    PENDING_PAYMENT = "pending_payment"
    PAID = "paid"
    PROCESSING = "processing"
    PACKED = "packed"
    SHIPPED = "shipped"
    DELIVERED = "delivered"
    CANCELLED = "cancelled"
    PAYMENT_FAILED = "payment_failed"
    RETURNED = "returned"
    PARTIALLY_RETURNED = "partially_returned"


class PaymentState(models.TextChoices):
    UNPAID = "unpaid"
    AUTHORIZED = "authorized"
    PAID = "paid"
    PARTIALLY_REFUNDED = "partially_refunded"
    REFUNDED = "refunded"


class OrderChannel(models.TextChoices):
    WEB = "web"
    APP = "app"


class Order(Timestamped):
    order_number = models.CharField(max_length=20, unique=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="orders"
    )
    customer_email = models.EmailField(max_length=254, blank=True, default="", db_default="")
    customer_phone = models.CharField(max_length=20)
    order_status = models.CharField(
        max_length=20, choices=OrderStatus.choices, default=OrderStatus.PENDING_PAYMENT, db_default="pending_payment"
    )
    payment_status = models.CharField(
        max_length=20, choices=PaymentState.choices, default=PaymentState.UNPAID, db_default="unpaid"
    )
    currency_code = models.CharField(max_length=3, default="QAR", db_default="QAR")
    subtotal_amount = models.DecimalField(max_digits=12, decimal_places=3)
    discount_amount = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    shipping_amount = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    # Part of shipping_amount, named on its own line: the fee for paying the courier (0 when nothing is collected).
    cod_fee_amount = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    tax_amount = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    total_amount = models.DecimalField(max_digits=12, decimal_places=3)
    coupon = models.ForeignKey("shopping.Coupon", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    points_redeemed = models.IntegerField(default=0, db_default=0)  # its value is part of discount_amount
    points_discount_amount = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    shipping_method = models.ForeignKey("shipping.ShippingMethod", on_delete=models.PROTECT, related_name="+")
    customer_note = models.CharField(max_length=500, blank=True, default="", db_default="")
    pickup_point = models.ForeignKey(
        "shipping.PickupPoint", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )  # collected in person instead of delivered
    delivery_date = models.DateField(null=True, blank=True)  # with delivery_slot: the window the shopper chose
    promised_by = models.DateField(null=True, blank=True)  # the day it should arrive, promised when it was placed
    delivery_slot = models.ForeignKey(
        "shipping.DeliverySlot", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    placed_at = models.DateTimeField(auto_now_add=True, db_default=Now())
    paid_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancellation_reason = models.CharField(max_length=255, blank=True, default="", db_default="")
    # Admin > Refills: someone contacted the customer about more lenses (off the list until they order again).
    refill_contacted_at = models.DateTimeField(null=True, blank=True)
    # Own same-day / booked delivery: who takes it out (Admin > Deliveries). A name: drivers needn't have accounts.
    driver_name = models.CharField(max_length=60, blank=True, default="", db_default="")
    # Where the order came from, for Analytics > Marketing. channel: from the X-Client header ("" = not known).
    # utm_*: the shopper's landing link (or the site that sent them), only sent when they allowed analytics cookies.
    channel = models.CharField(max_length=10, choices=OrderChannel.choices, blank=True, default="", db_default="")
    utm_source = models.CharField(max_length=80, blank=True, default="", db_default="")
    utm_medium = models.CharField(max_length=80, blank=True, default="", db_default="")
    utm_campaign = models.CharField(max_length=80, blank=True, default="", db_default="")

    class Meta:
        db_table = "orders"
        indexes = [
            models.Index(fields=["user", "-placed_at"], name="orders_user_id_idx"),
            models.Index(fields=["order_status", "-placed_at"], name="orders_status_idx"),
            models.Index(fields=["delivery_date", "delivery_slot"], name="orders_delivery_slot_idx"),
        ]
        constraints = [
            in_choices("orders_status_check", "order_status", OrderStatus),
            in_choices("orders_payment_status_check", "payment_status", PaymentState),
            *[
                models.CheckConstraint(condition=Q(**{f"{f}__gte": 0}), name=f"orders_{f}_non_negative")
                for f in ("subtotal_amount", "discount_amount", "shipping_amount", "tax_amount", "total_amount")
            ],
            models.CheckConstraint(
                condition=Q(
                    total_amount=F("subtotal_amount") - F("discount_amount") + F("shipping_amount") + F("tax_amount")
                ),
                name="orders_total_matches",
            ),
            models.CheckConstraint(
                condition=Q(points_redeemed__gte=0, points_discount_amount__gte=0)
                & Q(points_discount_amount__lte=F("discount_amount")),
                name="orders_points_within_discount",
            ),
            models.CheckConstraint(
                condition=Q(delivery_date__isnull=True, delivery_slot__isnull=True)
                | Q(delivery_date__isnull=False, delivery_slot__isnull=False),
                name="orders_delivery_window_whole",
            ),
        ]

    def __str__(self) -> str:
        return self.order_number


class AddressType(models.TextChoices):
    SHIPPING = "shipping"
    BILLING = "billing"


class OrderAddress(models.Model):
    """Address snapshot at placement, so later edits to user_addresses never change an order."""

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="addresses")
    address_type = models.CharField(max_length=10, choices=AddressType.choices)
    recipient_name = models.CharField(max_length=120)
    phone_number = models.CharField(max_length=20)
    country_code = models.CharField(max_length=2)
    city = models.CharField(max_length=80)
    zone_number = models.CharField(max_length=10, blank=True, default="", db_default="")
    street_number = models.CharField(max_length=10, blank=True, default="", db_default="")
    building_number = models.CharField(max_length=10, blank=True, default="", db_default="")
    unit_number = models.CharField(max_length=20, blank=True, default="", db_default="")
    address_line = models.CharField(max_length=255, blank=True, default="", db_default="")
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)  # map pin for own delivery
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)

    class Meta:
        db_table = "order_addresses"
        constraints = [
            models.UniqueConstraint(fields=["order", "address_type"], name="order_addresses_type_unique"),
            in_choices("order_addresses_type_check", "address_type", AddressType),
        ]

    def __str__(self) -> str:
        return f"{self.address_type} address of order {self.order_id}"


class OrderItem(models.Model):
    """Line snapshot (names, SKU code, price at purchase) plus the live sku_id for stock and reports."""

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    sku = models.ForeignKey("catalog.Sku", on_delete=models.PROTECT, related_name="+")
    product_name = models.CharField(max_length=150)
    variant_name = models.CharField(max_length=120)
    sku_code = models.CharField(max_length=60)
    unit_price_amount = models.DecimalField(max_digits=12, decimal_places=3)
    quantity = models.IntegerField()
    discount_amount = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    line_total_amount = models.DecimalField(max_digits=12, decimal_places=3)
    from_tryon = models.BooleanField(default=False, db_default=False)  # added to the bag from the virtual try-on
    prescription = models.ForeignKey(
        "identity.Prescription", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        db_table = "order_items"
        indexes = [
            models.Index(fields=["order"], name="order_items_order_id_idx"),
            models.Index(fields=["sku"], name="order_items_sku_id_idx"),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gt=0), name="order_items_quantity_positive"),
            models.CheckConstraint(
                condition=Q(line_total_amount=F("unit_price_amount") * F("quantity") - F("discount_amount")),
                name="order_items_line_total_matches",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.quantity} x {self.sku_code}"

    @property
    def line_key(self) -> str:
        """Names the line like the bag does: its SKU code, and for glasses with lenses the line too."""
        return f"{self.sku_code}~{self.pk}" if hasattr(self, "lab_job") else self.sku_code


class OrderStatusHistory(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="status_history")
    from_status = models.CharField(max_length=20, blank=True, default="", db_default="")
    to_status = models.CharField(max_length=20)
    changed_by_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    note = models.CharField(max_length=255, blank=True, default="", db_default="")
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "order_status_history"
        verbose_name_plural = "order status history"
        indexes = [
            models.Index(fields=["order", "created_at"], name="order_status_history_order_idx"),
            # The books recognise a sale on its first "delivered" row.
            models.Index(
                fields=["order", "created_at"], condition=Q(to_status="delivered"), name="order_history_delivered_idx"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.from_status or '-'} -> {self.to_status}"


class CouponRedemption(models.Model):
    coupon = models.ForeignKey("shopping.Coupon", on_delete=models.PROTECT, related_name="redemptions")
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="coupon_redemptions")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    discount_amount = models.DecimalField(max_digits=12, decimal_places=3)
    redeemed_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "coupon_redemptions"
        indexes = [models.Index(fields=["coupon", "user"], name="coupon_redemptions_user_idx")]
        constraints = [models.UniqueConstraint(fields=["coupon", "order"], name="coupon_redemptions_unique")]

    def __str__(self) -> str:
        return f"coupon {self.coupon_id} on order {self.order_id}"
