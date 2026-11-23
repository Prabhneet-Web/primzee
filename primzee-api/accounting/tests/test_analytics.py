"""Analytics: the profit table, grouped any way, adds up to the profit and loss to the dirham; what each order earns
and the break-even point; first and returning customers; and cash, debts and stock by age."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from accounting import analytics, ledger
from accounting.models import Bill, Supplier
from administration.tests.test_admin_orders import client_for, staff
from administration.tests.test_admin_returns import ADMIN, ask_return
from identity.models import User
from inventory.models import InventoryLot
from orders import services
from orders.models import Order
from orders.tests.test_orders import guest_with_bag, place

pytestmark = pytest.mark.django_db
D = Decimal
ACC = f"{ADMIN}/accounts"


def cod(client, quantity=2) -> Order:
    placed = place(
        client, guest_with_bag(client, quantity), payment_method="cash_on_delivery", phone_number="5555 1999"
    )
    assert placed.status_code == 201, placed.json()
    return Order.objects.get(order_number=placed.json()["order_number"])


def deliver(admin, order: Order) -> int:
    """Pack (first batch), ship and deliver; returns the batch."""
    url = f"{ADMIN}/orders/{order.order_number}"
    line = admin.get(url).json()["items"][0]
    lot = line["pickable_lots"][0]["id"]
    pick = {"order_item_id": line["id"], "lot_id": lot, "quantity": line["quantity"]}
    assert admin.post(f"{url}/pack", {"picks": [pick]}, format="json").status_code == 200
    admin.post(f"{url}/ship", {"tracking_number": f"AWB-{order.pk}"}, format="json")
    assert admin.post(f"{url}/deliver").json()["order_status"] == "delivered"
    return lot


def test_profit_ties_to_the_profit_and_loss_whichever_way_it_is_grouped(api):
    finance = staff("finance_manager", "an@example.com")
    manager = staff("order_manager", "om2@example.com")
    today = timezone.localdate()
    shopper = User.objects.create_user(phone_number="+97455551999", phone_verified_at=timezone.now(), first_name="Noor")
    client = client_for(shopper)
    first = cod(client)
    admin = staff("super_admin", "deliver@example.com")
    lot = deliver(admin, first)
    assert finance.put(f"{ADMIN}/inventory/lots/{lot}/cost", {"unit_cost": "40"}, format="json").status_code == 200
    second = cod(client, quantity=3)
    deliver(admin, second)
    # One box of the second order comes back unopened and is refunded by bank transfer.
    number = ask_return(api, second, services.order_token(second), quantity=1)
    url = f"{ADMIN}/returns/{number}"
    manager.post(f"{url}/approve")
    item = manager.get(url).json()["items"][0]
    manager.post(f"{url}/receive", {"items": [{"id": item["id"], "item_condition": "unopened"}]}, format="json")
    refund = finance.post(f"{url}/refund").json()["refunds"][0]
    finance.post(f"{ADMIN}/refunds/{refund['id']}/confirm", {"provider_refund_reference": "R-1"}, format="json")

    pnl = ledger.profit_and_loss(today, today)
    period = {"from": str(today), "to": str(today)}
    for by in analytics.DIMENSIONS:
        table = finance.get(f"{ACC}/analytics/profit", {**period, "by": by}).json()
        totals = table["totals"]
        assert D(totals["net_sales"]) == pnl["net_sales"], by
        assert (
            D(totals["gross_profit"]) - D(table["written_off"]) == pnl["gross_profit"] == D(table["pnl_gross_profit"])
        ), by
        assert sum(D(r["gross_profit"]) for r in table["rows"]) == D(totals["gross_profit"]), by
    by_customer = {
        r["key"]: r for r in finance.get(f"{ACC}/analytics/profit", {**period, "by": "customer"}).json()["rows"]
    }
    assert by_customer["new"]["orders"] == 1 and by_customer["returning"]["orders"] == 1
    product = finance.get(f"{ACC}/analytics/profit", {**period, "by": "product"}).json()["rows"][0]
    assert product["units"] == 5 and D(product["returns"]) > 0
    assert finance.get(f"{ACC}/analytics/profit", {**period, "by": "colour"}).status_code == 400
    csv = finance.get(f"{ACC}/analytics/profit", {**period, "by": "shade", "export": "csv"})
    assert csv["Content-Type"].startswith("text/csv")

    # What each order earns, and how many orders a month cover the fixed costs.
    rent = {"spent_on": str(today), "category": "rent", "description": "Rent", "amount": "3000"}
    assert finance.post(f"{ACC}/expenses", rent, format="json").status_code == 201
    perf = finance.get(f"{ACC}/analytics/performance", period).json()
    assert perf["now"]["orders_delivered"] == 2 and perf["now"]["new_customers"] == 1
    assert D(perf["now"]["average_order"]) == (first.total_amount + second.total_amount) / 2
    each = perf["per_order"]
    assert D(each["contribution"]) == D(each["revenue"]) - D(each["cost_of_goods"]) - D(each["delivery"]) - D(
        each["payment_fees"]
    ) - D(each["packaging"])
    be = perf["break_even"]
    assert D(be["fixed_per_month"]) == (D("3000") / (D(1) / analytics.MONTH)).quantize(D("0.001"))
    assert be["needed_per_month"] is not None and len(perf["months"]) == 12

    who = finance.get(f"{ACC}/analytics/customers", period).json()
    assert who["customers"] == 1 and who["new"] == 1 and who["repeat_rate"] == "100.0"
    assert who["top"][0]["name"] == "Noor" and "•" in who["top"][0]["phone"]
    assert who["cohorts"][-1]["customers"] == 1


def test_cash_debts_and_stock_by_age():
    finance = staff("finance_manager", "health@example.com")
    today = timezone.localdate()
    landlord = Supplier.objects.create(name="Landlord")
    Bill.objects.create(
        supplier=landlord,
        bill_date=today - timedelta(days=45),
        due_date=today - timedelta(days=40),
        category="rent",
        description="Old rent",
        amount=D("2000"),
    )
    lot = InventoryLot.objects.filter(quantity_on_hand__gt=0).order_by("pk").first()
    assert lot is not None
    InventoryLot.objects.filter(pk=lot.pk).update(
        created_at=timezone.now() - timedelta(days=200), expiry_date=today + timedelta(days=30), unit_cost=D("10")
    )
    health = finance.get(f"{ACC}/analytics/health").json()
    bills = {b["band"]: b for b in health["bills"]}
    assert D(bills["31-60"]["amount"]) == D("2000") and bills["not_due"]["count"] == 0
    assert D(health["expiring_value"]) >= D("10") * lot.quantity_on_hand
    assert any(s["sku_code"] == lot.inventory_item.sku.sku_code for s in health["slow"])
    assert len(health["cash_months"]) == 6 and health["runway_months"] is None
    assert staff("customer_support", "cs9@example.com").get(f"{ACC}/analytics/health").status_code == 403
