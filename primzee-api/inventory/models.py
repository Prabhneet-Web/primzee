"""Inventory domain. Stock per SKU per warehouse; available = on_hand - reserved, and the DB forbids overselling.

Lots (B2 addition): every receipt records lot number and expiry so a recall can be traced to the boxes shipped.
A lot row is one batch on one shelf of one warehouse: the same batch on two shelves is two rows (a "batch" is every
row with the same SKU and lot number; expiry, cost and recall are kept the same on all of them).
Invariant kept by inventory.services: sum(lots.quantity_on_hand) == inventory_items.quantity_on_hand.
"""

from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Now

from core.models import in_choices


class Warehouse(models.Model):
    """A place stock is kept. Staff choose which one packs each order; the shop sells from all of them."""

    warehouse_code = models.CharField(max_length=20, unique=True)
    warehouse_name = models.CharField(max_length=80)
    country_code = models.CharField(max_length=2, default="QA", db_default="QA")
    city = models.CharField(max_length=80, blank=True, default="", db_default="")
    address = models.CharField(max_length=255, blank=True, default="", db_default="")
    is_active = models.BooleanField(default=True, db_default=True)

    class Meta:
        db_table = "warehouses"

    def __str__(self) -> str:
        return self.warehouse_code


class Shelf(models.Model):
    """A position in a warehouse: aisle A, rack 3, shelf 2 reads A-03-2. Sorted aisle, rack, level: walking order."""

    warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT, related_name="shelves")
    aisle = models.CharField(max_length=2)
    rack = models.PositiveSmallIntegerField()
    level = models.PositiveSmallIntegerField()
    is_active = models.BooleanField(default=True, db_default=True)

    class Meta:
        db_table = "shelves"
        constraints = [
            models.UniqueConstraint(fields=["warehouse", "aisle", "rack", "level"], name="shelves_position_unique"),
            models.CheckConstraint(condition=Q(aisle__regex=r"^[A-Z]{1,2}$"), name="shelves_aisle_letters"),
            models.CheckConstraint(condition=Q(rack__gte=1, rack__lte=99), name="shelves_rack_range"),
            models.CheckConstraint(condition=Q(level__gte=1, level__lte=20), name="shelves_level_range"),
        ]

    def __str__(self) -> str:
        return self.code

    @property
    def code(self) -> str:
        return f"{self.aisle}-{self.rack:02d}-{self.level}"


WALK = ("shelf__aisle", "shelf__rack", "shelf__level")  # order_by(*WALK) on lots: shelf order, no shelf last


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
    # Where these boxes sit in the item's warehouse; empty until they're put away.
    shelf = models.ForeignKey(Shelf, null=True, blank=True, on_delete=models.PROTECT, related_name="lots")
    expiry_date = models.DateField()
    quantity_on_hand = models.IntegerField(default=0, db_default=0)
    # What one box from this delivery cost (QAR); null until known. Stock value and cost of sales use it.
    unit_cost = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    # A recall: the batch is off sale. Boxes not held for orders were taken off stock (recalled_quantity of them),
    # and none can be packed, received into it or put back on the shelf until it's lifted.
    recalled_at = models.DateTimeField(null=True, blank=True)
    recall_note = models.CharField(max_length=255, blank=True, default="", db_default="")
    recalled_quantity = models.IntegerField(default=0, db_default=0)
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "inventory_lots"
        constraints = [
            models.UniqueConstraint(
                fields=["inventory_item", "lot_number", "shelf"],
                name="inventory_lots_item_lot_shelf_unique",
                nulls_distinct=False,  # one "no shelf yet" row per batch
            ),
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
    TRANSFER = "transfer"  # between shelves or warehouses: not valued, the boxes are still ours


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
    # Receipts: one box's share of the delivery's shipping and customs (landed cost). The batch's cost includes it;
    # the supplier is owed `unit_cost` only, and the share comes out of "Stock costs to spread" (1250).
    landed_cost = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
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


class PriceMarkdown(models.Model):
    """A temporary lower price on one item (shade x power x pack), usually to sell boxes before they pass their
    sell-by date. The regular prices are kept here and put back when it ends (on `ends_on`, or by staff)."""

    sku = models.ForeignKey("catalog.Sku", on_delete=models.CASCADE, related_name="markdowns")
    regular_price = models.DecimalField(max_digits=12, decimal_places=3)
    regular_compare_at = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    sale_price = models.DecimalField(max_digits=12, decimal_places=3)
    percent_off = models.PositiveSmallIntegerField()
    ends_on = models.DateField()
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "price_markdowns"
        constraints = [
            # One live markdown per item: a second one would lose the regular price.
            models.UniqueConstraint(
                fields=["sku"], condition=Q(ended_at__isnull=True), name="price_markdowns_one_live"
            ),
            models.CheckConstraint(condition=Q(sale_price__lt=F("regular_price")), name="price_markdowns_lower"),
            models.CheckConstraint(
                condition=Q(percent_off__gte=1) & Q(percent_off__lte=90), name="price_markdowns_percent_range"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.sku_id}: {self.percent_off}% off until {self.ends_on}"


class SupplierPrice(models.Model):
    """What a supplier charges for one box of a product (every shade and power of it), how many days they take to
    deliver, and the fewest boxes of one item (shade x power) they take on an order."""

    supplier = models.ForeignKey("accounting.Supplier", on_delete=models.CASCADE, related_name="prices")
    product = models.ForeignKey("catalog.Product", on_delete=models.CASCADE, related_name="supplier_prices")
    unit_cost = models.DecimalField(max_digits=12, decimal_places=3)
    lead_time_days = models.PositiveSmallIntegerField(default=14, db_default=14)
    min_boxes = models.PositiveIntegerField(default=1, db_default=1)
    supplier_code = models.CharField(max_length=60, blank=True, default="", db_default="")
    updated_at = models.DateTimeField(auto_now=True, db_default=Now())

    class Meta:
        db_table = "supplier_prices"
        constraints = [
            models.UniqueConstraint(fields=["supplier", "product"], name="supplier_prices_one_per_product"),
            models.CheckConstraint(condition=Q(unit_cost__gte=0), name="supplier_prices_cost_not_negative"),
            models.CheckConstraint(condition=Q(min_boxes__gte=1), name="supplier_prices_min_boxes_positive"),
        ]

    def __str__(self) -> str:
        return f"{self.supplier_id}/{self.product_id}: {self.unit_cost}"


class PurchaseOrderStatus(models.TextChoices):
    DRAFT = "draft"
    SENT = "sent"
    PARTLY_RECEIVED = "partly_received"
    RECEIVED = "received"
    CANCELLED = "cancelled"


OPEN_ORDER = ("draft", "sent", "partly_received")  # boxes still coming (drafts too: no second draft for them)


class PurchaseOrder(models.Model):
    """Boxes ordered from a supplier: a draft until sent, then received in one or more deliveries."""

    supplier = models.ForeignKey("accounting.Supplier", on_delete=models.PROTECT, related_name="purchase_orders")
    po_status = models.CharField(
        max_length=16, choices=PurchaseOrderStatus.choices, default="draft", db_default="draft"
    )
    expected_on = models.DateField(null=True, blank=True)
    note = models.CharField(max_length=255, blank=True, default="", db_default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())
    sent_at = models.DateTimeField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    # The supplier's currency, and QAR for one unit of it (1 for QAR; needed before sending in any other).
    currency_code = models.CharField(max_length=3, default="QAR", db_default="QAR")
    exchange_rate = models.DecimalField(max_digits=12, decimal_places=6, null=True, blank=True)
    # The supplier's invoice for it, checked against what arrived (in the order's currency).
    invoice_number = models.CharField(max_length=60, blank=True, default="", db_default="")
    invoice_date = models.DateField(null=True, blank=True)
    invoice_amount = models.DecimalField(max_digits=14, decimal_places=3, null=True, blank=True)

    class Meta:
        db_table = "purchase_orders"
        indexes = [models.Index(fields=["po_status", "-created_at"], name="purchase_orders_status_idx")]
        constraints = [
            in_choices("purchase_orders_status_check", "po_status", PurchaseOrderStatus),
            models.CheckConstraint(
                condition=Q(exchange_rate__isnull=True) | Q(exchange_rate__gt=0), name="purchase_orders_rate_positive"
            ),
        ]

    def __str__(self) -> str:
        return self.number

    @property
    def number(self) -> str:
        return f"PO-{self.pk:05d}"

    @property
    def rate(self) -> Decimal | None:
        """QAR for one unit of the order's currency; None while a foreign rate isn't set."""
        return Decimal(1) if self.currency_code == "QAR" else self.exchange_rate


class PurchaseOrderLine(models.Model):
    purchase_order = models.ForeignKey(PurchaseOrder, on_delete=models.CASCADE, related_name="lines")
    sku = models.ForeignKey("catalog.Sku", on_delete=models.PROTECT, related_name="+")
    quantity = models.PositiveIntegerField()
    unit_cost = models.DecimalField(max_digits=12, decimal_places=3)
    received_quantity = models.PositiveIntegerField(default=0, db_default=0)

    class Meta:
        db_table = "purchase_order_lines"
        constraints = [
            models.UniqueConstraint(fields=["purchase_order", "sku"], name="purchase_order_lines_one_per_item"),
            models.CheckConstraint(condition=Q(quantity__gte=1), name="purchase_order_lines_quantity_positive"),
            models.CheckConstraint(condition=Q(unit_cost__gte=0), name="purchase_order_lines_cost_not_negative"),
        ]

    def __str__(self) -> str:
        return f"{self.purchase_order_id}: {self.quantity} x {self.sku_id}"


class StockCountStatus(models.TextChoices):
    COUNTING = "counting"
    APPLIED = "applied"
    CANCELLED = "cancelled"


class StockCount(models.Model):
    """Boxes counted on the shelf, batch by batch, for some products or one warehouse. Applying it books each
    difference as a count correction, allowing for whatever was packed or received after each line was counted."""

    count_status = models.CharField(
        max_length=10, choices=StockCountStatus.choices, default="counting", db_default="counting"
    )
    # Counting one warehouse (and maybe one aisle of it) shelf by shelf; empty: the products' batches everywhere.
    warehouse = models.ForeignKey(Warehouse, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    aisle = models.CharField(max_length=2, blank=True, default="", db_default="")
    note = models.CharField(max_length=255, blank=True, default="", db_default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())
    applied_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "stock_counts"
        constraints = [in_choices("stock_counts_status_check", "count_status", StockCountStatus)]

    def __str__(self) -> str:
        return self.number

    @property
    def number(self) -> str:
        return f"COUNT-{self.pk:05d}"


class StockCountLine(models.Model):
    stock_count = models.ForeignKey(StockCount, on_delete=models.CASCADE, related_name="lines")
    inventory_lot = models.ForeignKey(InventoryLot, on_delete=models.CASCADE, related_name="+")
    expected = models.IntegerField(help_text="Boxes in the system when the count started")
    counted = models.PositiveIntegerField(null=True, blank=True)
    counted_at = models.DateTimeField(null=True, blank=True)
    difference = models.IntegerField(null=True, blank=True, help_text="Booked when the count was applied")

    class Meta:
        db_table = "stock_count_lines"
        constraints = [
            models.UniqueConstraint(fields=["stock_count", "inventory_lot"], name="stock_count_lines_one_per_lot")
        ]

    def __str__(self) -> str:
        return f"{self.stock_count_id}: {self.inventory_lot_id}"


class TransferStatus(models.TextChoices):
    ON_THE_WAY = "on_the_way"
    RECEIVED = "received"
    CANCELLED = "cancelled"


class StockTransfer(models.Model):
    """Boxes sent from one warehouse to another: off the sending shelves when sent, onto the receiving shelves when
    they arrive. Boxes on the way still count as stock (at their batch's cost)."""

    from_warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT, related_name="+")
    to_warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT, related_name="+")
    transfer_status = models.CharField(
        max_length=12, choices=TransferStatus.choices, default="on_the_way", db_default="on_the_way"
    )
    note = models.CharField(max_length=255, blank=True, default="", db_default="")
    sent_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    sent_at = models.DateTimeField(auto_now_add=True, db_default=Now())
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    closed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "stock_transfers"
        indexes = [models.Index(fields=["transfer_status", "-sent_at"], name="stock_transfers_status_idx")]
        constraints = [
            in_choices("stock_transfers_status_check", "transfer_status", TransferStatus),
            models.CheckConstraint(
                condition=~Q(from_warehouse=F("to_warehouse")), name="stock_transfers_two_warehouses"
            ),
        ]

    def __str__(self) -> str:
        return self.number

    @property
    def number(self) -> str:
        return f"TR-{self.pk:05d}"


class StockTransferLine(models.Model):
    transfer = models.ForeignKey(StockTransfer, on_delete=models.CASCADE, related_name="lines")
    from_lot = models.ForeignKey(InventoryLot, on_delete=models.PROTECT, related_name="+")
    quantity = models.PositiveIntegerField()
    to_lot = models.ForeignKey(InventoryLot, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    received_quantity = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        db_table = "stock_transfer_lines"
        constraints = [
            models.UniqueConstraint(fields=["transfer", "from_lot"], name="stock_transfer_lines_one_per_lot"),
            models.CheckConstraint(condition=Q(quantity__gte=1), name="stock_transfer_lines_quantity_positive"),
            models.CheckConstraint(
                condition=Q(received_quantity__isnull=True) | Q(received_quantity__lte=F("quantity")),
                name="stock_transfer_lines_received_within_sent",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.transfer_id}: {self.quantity} from lot {self.from_lot_id}"
