"""Speed with a real-sized history: two years of delivered orders (each with its line, payment, delivery and the
boxes it shipped). Run on its own (`pytest -m speed -s`) to print timings; the suite runs it as a guard."""

import io
import time
import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from django.core.management import call_command
from django.db import connection
from django.test import override_settings
from django.utils import timezone

from administration.tests.test_admin_orders import staff
from catalog.models import Sku
from inventory.models import InventoryLot, InventoryMovement
from orders.models import Order, OrderItem, OrderStatusHistory
from payments.models import Payment
from shipping.models import ShippingMethod

pytestmark = [pytest.mark.django_db, pytest.mark.speed]
ORDERS = 8000
ACC = "/api/v1/admin/accounts"


def history(n: int = ORDERS) -> None:
    """n delivered card orders spread over the last 730 days, written in bulk."""
    method = ShippingMethod.objects.first()
    sku = Sku.objects.filter(inventory_items__lots__quantity_on_hand__gt=0).first()
    lot = InventoryLot.objects.filter(inventory_item__sku=sku).first()
    assert method and sku and lot
    InventoryLot.objects.filter(pk=lot.pk).update(unit_cost=Decimal("40"))
    # Consistent stock: the batch's own receipt costed, and the boxes about to ship received two years ago.
    InventoryMovement.objects.filter(inventory_lot=lot, unit_cost__isnull=True).update(
        unit_cost=Decimal("40"), cost_added_later=True
    )
    old = InventoryMovement.objects.create(
        inventory_item_id=lot.inventory_item_id,
        inventory_lot=lot,
        movement_type="receipt",
        quantity_delta=n,
        unit_cost=Decimal("40"),
    )
    InventoryMovement.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=735))
    orders = Order.objects.bulk_create(
        [
            Order(
                order_number=f"SPD-{i:06d}",
                customer_phone=f"+9745{i % 900:03d}0000"[:12],
                order_status="delivered",
                payment_status="paid",
                subtotal_amount=Decimal("135"),
                shipping_amount=Decimal("0"),
                total_amount=Decimal("135"),
                shipping_method=method,
            )
            for i in range(n)
        ]
    )
    OrderItem.objects.bulk_create(
        [
            OrderItem(
                order=o,
                sku=sku,
                product_name="Speed",
                variant_name="Test",
                sku_code=sku.sku_code,
                unit_price_amount=Decimal("135"),
                quantity=1,
                line_total_amount=Decimal("135"),
            )
            for o in orders
        ]
    )
    now = timezone.now()
    Payment.objects.bulk_create(
        [
            Payment(
                order=o,
                payment_provider="fake",
                payment_method="card",
                amount=Decimal("135"),
                currency_code="QAR",
                payment_status="captured",
                idempotency_key=uuid.uuid4(),
                captured_at=now - timedelta(days=i % 730, hours=2),
            )
            for i, o in enumerate(orders)
        ]
    )
    OrderStatusHistory.objects.bulk_create(
        [OrderStatusHistory(order=o, from_status="shipped", to_status="delivered") for o in orders]
    )
    InventoryMovement.objects.bulk_create(
        [
            InventoryMovement(
                inventory_item_id=lot.inventory_item_id,
                inventory_lot=lot,
                movement_type="shipment",
                quantity_delta=-1,
                unit_cost=Decimal("40"),
                reference_type="order",
                reference_id=o.pk,
            )
            for o in orders
        ]
    )
    with connection.cursor() as c:  # spread the history over two years (bulk_create stamps "now")
        c.execute(
            "UPDATE orders SET placed_at = now() - ((id % 730) || ' days')::interval - interval '1 day' "
            "WHERE order_number LIKE 'SPD-%%'"
        )
        c.execute(
            "UPDATE order_status_history h SET created_at = o.placed_at + interval '1 day' FROM orders o "
            "WHERE h.order_id = o.id AND o.order_number LIKE 'SPD-%%'"
        )
        c.execute(
            "UPDATE inventory_movements m SET created_at = o.placed_at + interval '20 hours' FROM orders o "
            "WHERE m.reference_type = 'order' AND m.reference_id = o.id AND o.order_number LIKE 'SPD-%%'"
        )
        c.execute(
            "UPDATE payments p SET captured_at = o.placed_at FROM orders o "
            "WHERE p.order_id = o.id AND o.order_number LIKE 'SPD-%%'"
        )


def timed(client, path: str, **query) -> float:
    start = time.perf_counter()
    response = client.get(path, query)
    took = time.perf_counter() - start
    assert response.status_code == 200, (path, response.status_code)
    return took


@pytest.mark.django_db(transaction=True)
def test_accounts_and_analytics_stay_quick_with_two_years_of_history():
    """The history is committed and analysed, as a live database's would be. Left uncommitted, it is invisible to
    autovacuum's ANALYZE (its own connection): when that ran mid-test (CI, 2026-11-24) it recorded the tables as
    empty, the planner chose plans for empty tables, and every report took 15-65 seconds."""
    with override_settings(DEBUG=True):
        call_command("seed_demo", stdout=io.StringIO())  # transactional tests start from an empty database
    history()
    with connection.cursor() as c:
        c.execute("ANALYZE")
    finance = staff("finance_manager", "speed@example.com")
    paths = [
        f"{ACC}/overview",
        f"{ACC}/analytics/performance",
        f"{ACC}/analytics/profit",
        f"{ACC}/analytics/customers",
        f"{ACC}/analytics/health",
        f"{ACC}/analytics/performance?compare=year",
        f"{ACC}/analytics/marketing",
        f"{ACC}/analytics/operations",
        f"{ACC}/analytics/reorder",
        f"{ACC}/trial-balance",
        f"{ACC}/bank",
        f"{ACC}/month-end",
        "/api/v1/admin/dashboard",
    ]
    took = {p: timed(finance, p) for p in paths}
    for p, s in took.items():
        print(f"{s * 1000:8.0f} ms  {p}  (nothing closed)")
    # Nothing closed means one pass over all of history for the opening balances: still well under a second.
    assert max(took.values()) < 1.5, took

    # Closing last month (as the shop does each month) bounds the work to the entries since: the normal case.
    last = timezone.localdate().replace(day=1) - timedelta(days=1)
    assert finance.post(f"{ACC}/close", {"through": str(last)}, format="json").status_code == 201
    closed = {p: timed(finance, p) for p in paths}
    for p, s in closed.items():
        print(f"{s * 1000:8.0f} ms  {p}  (closed through {last})")
    assert max(closed.values()) < 0.8, closed
