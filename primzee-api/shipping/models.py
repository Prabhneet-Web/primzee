"""Shipping domain: methods, shipments (carrier or own same-day delivery), tracking events, returns."""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Now

from core.models import Timestamped, in_choices


class ShippingMethod(models.Model):
    method_code = models.CharField(max_length=20, unique=True)
    method_name = models.CharField(max_length=80)
    method_name_ar = models.CharField(max_length=80, blank=True, default="", db_default="")
    carrier_code = models.CharField(max_length=20)
    base_rate_amount = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    free_shipping_threshold = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    currency_code = models.CharField(max_length=3, default="QAR", db_default="QAR")
    estimated_days_min = models.SmallIntegerField()
    estimated_days_max = models.SmallIntegerField()
    is_active = models.BooleanField(default=True, db_default=True)

    class Meta:
        db_table = "shipping_methods"

    def __str__(self) -> str:
        return self.method_code


class PickupPoint(models.Model):
    """Where shoppers collect orders (a shipping method with carrier_code "pickup")."""

    point_name = models.CharField(max_length=120)
    point_name_ar = models.CharField(max_length=120, blank=True, default="", db_default="")
    address_text = models.CharField(max_length=255)
    address_text_ar = models.CharField(max_length=255, blank=True, default="", db_default="")
    city = models.CharField(max_length=80, default="Doha", db_default="Doha")
    opening_hours = models.CharField(max_length=120, blank=True, default="", db_default="")
    opening_hours_ar = models.CharField(max_length=120, blank=True, default="", db_default="")
    map_url = models.CharField(max_length=500, blank=True, default="", db_default="")
    is_active = models.BooleanField(default=True, db_default=True)
    sort_order = models.IntegerField(default=0, db_default=0)

    class Meta:
        db_table = "pickup_points"

    def __str__(self) -> str:
        return self.point_name


class DeliverySlot(models.Model):
    """A delivery time window shoppers pick for PRIMZEE's own deliveries (carrier_code "primzee")."""

    slot_label = models.CharField(max_length=60)  # "Morning, 9 am to 12 pm"
    slot_label_ar = models.CharField(max_length=60, blank=True, default="", db_default="")
    start_time = models.TimeField()
    end_time = models.TimeField()
    capacity_per_day = models.PositiveSmallIntegerField(null=True, blank=True)  # empty: no limit
    is_active = models.BooleanField(default=True, db_default=True)
    sort_order = models.IntegerField(default=0, db_default=0)

    class Meta:
        db_table = "delivery_slots"
        constraints = [
            models.CheckConstraint(condition=Q(end_time__gt=models.F("start_time")), name="delivery_slots_ends_after")
        ]

    def __str__(self) -> str:
        return self.slot_label


class ShipmentStatus(models.TextChoices):
    LABEL_CREATED = "label_created"
    PICKED_UP = "picked_up"
    IN_TRANSIT = "in_transit"
    OUT_FOR_DELIVERY = "out_for_delivery"
    DELIVERED = "delivered"
    DELIVERY_FAILED = "delivery_failed"
    RETURNED_TO_SENDER = "returned_to_sender"


class Shipment(Timestamped):
    order = models.ForeignKey("orders.Order", on_delete=models.PROTECT, related_name="shipments")
    shipping_method = models.ForeignKey(ShippingMethod, on_delete=models.PROTECT, related_name="+")
    carrier_code = models.CharField(max_length=20)
    tracking_number = models.CharField(max_length=60, null=True, blank=True)  # noqa: DJ001 (partial unique, so NULL)
    shipment_status = models.CharField(
        max_length=20, choices=ShipmentStatus.choices, default=ShipmentStatus.LABEL_CREATED, db_default="label_created"
    )
    label_url = models.CharField(max_length=500, blank=True, default="", db_default="")
    cod_amount = models.DecimalField(
        max_digits=12, decimal_places=3, null=True, blank=True
    )  # cash to collect, printed on the carrier label
    shipped_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "shipments"
        indexes = [models.Index(fields=["order"], name="shipments_order_id_idx")]
        constraints = [
            models.UniqueConstraint(
                fields=["carrier_code", "tracking_number"],
                condition=Q(tracking_number__isnull=False),
                name="shipments_tracking_unique",
            ),
            in_choices("shipments_status_check", "shipment_status", ShipmentStatus),
        ]

    def __str__(self) -> str:
        return f"{self.carrier_code} {self.tracking_number or '(no tracking)'}"


class ShipmentItem(models.Model):
    shipment = models.ForeignKey(Shipment, on_delete=models.CASCADE, related_name="items")
    order_item = models.ForeignKey("orders.OrderItem", on_delete=models.PROTECT, related_name="+")
    inventory_lot = models.ForeignKey(
        "inventory.InventoryLot", null=True, blank=True, on_delete=models.PROTECT, related_name="shipment_items"
    )  # recall traceability: which lot went in this box
    quantity = models.IntegerField()

    class Meta:
        db_table = "shipment_items"
        constraints = [models.CheckConstraint(condition=Q(quantity__gt=0), name="shipment_items_quantity_positive")]

    def __str__(self) -> str:
        return f"{self.quantity} of order item {self.order_item_id}"


class ShipmentEvent(models.Model):
    shipment = models.ForeignKey(Shipment, on_delete=models.CASCADE, related_name="events")
    event_status = models.CharField(max_length=20)
    event_description = models.CharField(max_length=255, blank=True, default="", db_default="")
    event_location = models.CharField(max_length=120, blank=True, default="", db_default="")
    provider_event_id = models.CharField(max_length=100, null=True, blank=True)  # noqa: DJ001 (unique with NULLs)
    occurred_at = models.DateTimeField()

    class Meta:
        db_table = "shipment_events"
        indexes = [models.Index(fields=["shipment", "occurred_at"], name="shipment_events_shipment_idx")]
        constraints = [
            models.UniqueConstraint(fields=["shipment", "provider_event_id"], name="shipment_events_provider_unique")
        ]

    def __str__(self) -> str:
        return f"{self.event_status} at {self.occurred_at:%Y-%m-%d %H:%M}"


class ReturnStatus(models.TextChoices):
    REQUESTED = "requested"
    APPROVED = "approved"
    REJECTED = "rejected"
    RECEIVED = "received"
    REFUNDED = "refunded"
    CLOSED = "closed"


class ReturnReason(models.TextChoices):
    """Why boxes come back, picked by the shopper (fixed, so Analytics can count them; the words are site text)."""

    COLOUR = "colour"  # the colour isn't what they expected
    COMFORT = "comfort"
    WRONG_POWER = "wrong_power"  # they ordered the wrong power
    DAMAGED = "damaged"
    WRONG_ITEM = "wrong_item"  # we sent the wrong item
    CHANGED_MIND = "changed_mind"
    OTHER = "other"


class Return(models.Model):
    """Return requests. Lens policy: unopened boxes only, within store_settings.return_window_days."""

    return_number = models.CharField(max_length=20, unique=True)
    order = models.ForeignKey("orders.Order", on_delete=models.PROTECT, related_name="returns")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    return_status = models.CharField(
        max_length=10, choices=ReturnStatus.choices, default=ReturnStatus.REQUESTED, db_default="requested"
    )
    reason_code = models.CharField(
        max_length=20, choices=ReturnReason.choices, default=ReturnReason.OTHER, db_default="other"
    )
    return_reason = models.CharField(max_length=255, blank=True)  # the shopper's own words, optional
    refund_to = models.CharField(max_length=10, default="original", db_default="original")  # or "wallet"
    collect_on = models.DateField(null=True, blank=True)  # the day staff collect the boxes; the shopper sees it
    # A cash order refunded "the way I paid" goes by bank transfer: where to. Erased once the transfer is confirmed.
    refund_account_name = models.CharField(max_length=120, blank=True, default="", db_default="")
    refund_iban = models.CharField(max_length=34, blank=True, default="", db_default="")
    requested_at = models.DateTimeField(auto_now_add=True, db_default=Now())
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "returns"
        indexes = [models.Index(fields=["order"], name="returns_order_id_idx")]
        constraints = [
            in_choices("returns_status_check", "return_status", ReturnStatus),
            in_choices("returns_reason_code_check", "reason_code", ReturnReason),
        ]

    def __str__(self) -> str:
        return self.return_number


class ItemCondition(models.TextChoices):
    UNOPENED = "unopened"
    OPENED = "opened"
    DAMAGED = "damaged"


class ReturnItem(models.Model):
    return_request = models.ForeignKey(Return, on_delete=models.CASCADE, related_name="items", db_column="return_id")
    order_item = models.ForeignKey("orders.OrderItem", on_delete=models.PROTECT, related_name="+")
    quantity = models.IntegerField()
    item_condition = models.CharField(
        max_length=10, choices=ItemCondition.choices, blank=True, default="", db_default=""
    )

    class Meta:
        db_table = "return_items"
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gt=0), name="return_items_quantity_positive"),
            models.CheckConstraint(
                condition=Q(item_condition="") | Q(item_condition__in=ItemCondition.values),
                name="return_items_condition_check",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.quantity} of order item {self.order_item_id}"
