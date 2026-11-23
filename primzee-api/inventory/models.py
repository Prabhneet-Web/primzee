"""Inventory domain. Stock per SKU per warehouse; available = on_hand - reserved, and the DB forbids overselling.

Lots (B2 addition): every receipt records lot number and expiry so a recall can be traced to the boxes shipped.
Invariant kept by inventory.services: sum(lots.quantity_on_hand) == inventory_items.quantity_on_hand.
"""

from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Now

from core.models import in_choices


class Warehouse(models.Model):
    """Stock locations. One (Doha) at launch; the model already supports more."""

    warehouse_code = models.CharField(max_length=20, unique=True)
    warehouse_name = models.CharField(max_length=80)
    country_code = models.CharField(max_length=2, default="QA", db_default="QA")
    city = models.CharField(max_length=80, blank=True, default="", db_default="")
    is_active = models.BooleanField(default=True, db_default=True)

    class Meta:
        db_table = "warehouses"

    def __str__(self) -> str:
        return self.warehouse_code


class InventoryItem(models.Model):
    sku = models.ForeignKey("catalog.Sku", on_delete=models.PROTECT, related_name="inventory_items")
    warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT, related_name="inventory_items")
    quantity_on_hand = models.IntegerField(default=0, db_default=0)
    quantity_reserved = models.IntegerField(default=0, db_default=0)
    reorder_level = models.IntegerField(default=0, db_default=0)
    updated_at = models.DateTimeField(auto_now=True, db_default=Now())

    class Meta:
        db_table = "inventory_items"
        constraints = [
            models.UniqueConstraint(fields=["sku", "warehouse"], name="inventory_items_sku_warehouse_unique"),
            models.CheckConstraint(condition=Q(quantity_on_hand__gte=0), name="inventory_items_on_hand_non_negative"),
            models.CheckConstraint(condition=Q(quantity_reserved__gte=0), name="inventory_items_reserved_non_negative"),
            models.CheckConstraint(
                condition=Q(quantity_reserved__lte=F("quantity_on_hand")),
                name="inventory_items_reserved_within_on_hand",
            ),
        ]

    def __str__(self) -> str:
        return f"sku {self.sku_id} @ {self.warehouse_id}"


class InventoryLot(models.Model):
    inventory_item = models.ForeignKey(InventoryItem, on_delete=models.PROTECT, related_name="lots")
    lot_number = models.CharField(max_length=40)
    expiry_date = models.DateField()
    quantity_on_hand = models.IntegerField(default=0, db_default=0)
    # What one box from this delivery cost (QAR); null until known. Stock value and cost of sales use it.
    unit_cost = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "inventory_lots"
        constraints = [
            models.UniqueConstraint(fields=["inventory_item", "lot_number"], name="inventory_lots_item_lot_unique"),
            models.CheckConstraint(condition=Q(quantity_on_hand__gte=0), name="inventory_lots_on_hand_non_negative"),
            models.CheckConstraint(
                condition=Q(unit_cost__isnull=True) | Q(unit_cost__gte=0), name="inventory_lots_unit_cost_non_negative"
            ),
        ]
        indexes = [models.Index(fields=["expiry_date"], name="inventory_lots_expiry_idx")]

    def __str__(self) -> str:
        return f"lot {self.lot_number} (exp {self.expiry_date})"


class MovementType(models.TextChoices):
    RECEIPT = "receipt"
    ADJUSTMENT = "adjustment"
    RESERVATION = "reservation"
    RELEASE = "release"
    SHIPMENT = "shipment"
    RETURN = "return"


class InventoryMovement(models.Model):
    """Append-only stock ledger: every change to on_hand or reserved, with its reason."""

    inventory_item = models.ForeignKey(InventoryItem, on_delete=models.PROTECT, related_name="movements")
    inventory_lot = models.ForeignKey(InventoryLot, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    movement_type = models.CharField(max_length=12, choices=MovementType.choices)
    quantity_delta = models.IntegerField()
    # One box's cost when this happened (receipts: as delivered; shipments, returns, adjustments: the lot's cost).
    # Kept on the movement so a later cost correction never rewrites past months. Null: not valued.
    unit_cost = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    # The cost was entered after the fact (stock owned before costs were recorded): its delivery is opening stock
    # (owner's money), not a debt to a supplier.
    cost_added_later = models.BooleanField(default=False, db_default=False)
    # When a cost reached the books for a movement in a month already closed: its entry is dated here instead,
    # so the closed month never changes.
    cost_booked_on = models.DateField(null=True, blank=True)
    # Receipts: who delivered the stock (its cost is owed to them until paid).
    supplier = models.ForeignKey(
        "accounting.Supplier", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    reference_type = models.CharField(max_length=20, blank=True, default="", db_default="")
    reference_id = models.BigIntegerField(null=True, blank=True)
    note = models.CharField(max_length=255, blank=True, default="", db_default="")
    created_by_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "inventory_movements"
        indexes = [
            models.Index(fields=["inventory_item", "-created_at"], name="inventory_movements_item_idx"),
            # The books: valued movements by day; analytics: a shipped order's boxes.
            models.Index(
                fields=["created_at"], condition=Q(unit_cost__isnull=False), name="inventory_movements_cost_idx"
            ),
            models.Index(fields=["reference_type", "reference_id"], name="inventory_movements_ref_idx"),
        ]
        constraints = [in_choices("inventory_movements_type_check", "movement_type", MovementType)]

    def __str__(self) -> str:
        return f"{self.movement_type} {self.quantity_delta:+d}"


class ReservationStatus(models.TextChoices):
    ACTIVE = "active"
    COMMITTED = "committed"
    RELEASED = "released"
    EXPIRED = "expired"


class InventoryReservation(models.Model):
    """Stock held for an order. Committed on payment (or at once for COD), released on failure or expiry."""

    inventory_item = models.ForeignKey(InventoryItem, on_delete=models.PROTECT, related_name="reservations")
    order = models.ForeignKey("orders.Order", on_delete=models.CASCADE, related_name="reservations")
    quantity = models.IntegerField()
    reservation_status = models.CharField(
        max_length=10, choices=ReservationStatus.choices, default=ReservationStatus.ACTIVE, db_default="active"
    )
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "inventory_reservations"
        indexes = [
            models.Index(fields=["order"], name="inv_reservations_order_idx"),
            models.Index(
                fields=["expires_at"], condition=Q(reservation_status="active"), name="inv_reservations_expiry_idx"
            ),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gt=0), name="inventory_reservations_quantity_positive"),
            in_choices("inventory_reservations_status_check", "reservation_status", ReservationStatus),
        ]

    def __str__(self) -> str:
        return f"{self.quantity} for order {self.order_id} ({self.reservation_status})"
