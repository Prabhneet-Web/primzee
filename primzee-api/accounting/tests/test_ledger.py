"""The books are derived, so the test walks a real story through the shop and checks the books at each step:
every entry balances, the balance sheet balances, and profit matches what a person would work out by hand."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from accounting import ledger
from administration.tests.test_admin_orders import client_for, cod_order, staff
from identity.models import Role, User
from inventory.models import InventoryLot, InventoryMovement
from orders.tests.test_orders import SKU
from payments.models import Payment

pytestmark = pytest.mark.django_db
ADMIN = "/api/v1/admin"
D = Decimal


def books_now() -> dict[str, Decimal]:
    entries = ledger.journal(None, timezone.localdate())
    for e in entries:  # every single entry is double-sided
        assert sum(d for _a, d, _c in e.lines) == sum(c for _a, _d, c in e.lines), (e.kind, e.ref, e.lines)
    return ledger.totals(entries)


def moved(before: dict, after: dict, account: str) -> Decimal:
    return after.get(account, D(0)) - before.get(account, D(0))


def reconciled() -> None:
    """The books agree with the shop's own records: stock at cost, gift cards, wallets, courier cash."""
    off = [r for r in ledger.reconcile(books_now()) if not r["ok"]]
    assert off == [], off


def test_a_sale_from_costed_stock_to_cash_in_the_bank_keeps_the_books_balanced():
    admin, finance = staff("super_admin"), staff("finance_manager")
    today = timezone.localdate()
    start = books_now()

    # Stock received before costs existed is listed for finance, who give it a cost; a new delivery comes with its own.
    lot = InventoryLot.objects.filter(inventory_item__sku__sku_code=SKU, quantity_on_hand__gt=0).order_by("pk").first()
    assert lot is not None
    missing = f"{ADMIN}/accounts/lot-costs"
    assert lot.pk in [x["id"] for x in finance.get(missing).json()]
    assert finance.put(f"{ADMIN}/inventory/lots/{lot.pk}/cost", {"unit_cost": "40"}, format="json").status_code == 200
    assert lot.pk not in [x["id"] for x in finance.get(missing).json()]
    shown = next(x for x in finance.get(missing, {"show": "all"}).json() if x["id"] == lot.pk)
    assert D(shown["unit_cost"]) == D("40")
    supplier = finance.post(f"{ADMIN}/accounts/suppliers", {"name": "PuraLenses"}, format="json").json()
    line = {"code": SKU, "quantity": 10, "lot_number": "ACC-1", "expiry_date": str(today + timedelta(days=400))}
    delivery = {"lines": [{**line, "unit_cost": "40"}], "note": "INV-1", "supplier_id": supplier["id"]}
    received = admin.post(f"{ADMIN}/inventory/receipts", delivery, format="json")
    assert received.status_code == 201, received.json()
    more = admin.post(
        f"{ADMIN}/inventory/receipts",
        {"lines": [{**line, "unit_cost": "50"}], "supplier_id": supplier["id"]},
        format="json",
    )
    assert more.status_code == 201
    assert InventoryLot.objects.get(lot_number="ACC-1").unit_cost == D("45.000")  # averaged by quantity
    # Five more boxes of the same batch without a cost take the batch's cost (same batch, same price).
    admin.post(f"{ADMIN}/inventory/receipts", {"lines": [{**line, "quantity": 5}]}, format="json")
    assert InventoryMovement.objects.filter(movement_type="receipt").latest("pk").unit_cost == D("45.000")
    after_stock = books_now()
    assert moved(start, after_stock, "2500") == D("-1125")  # owed: 10 x 40 + 10 x 50 + 5 x 45 (credit)
    owed = finance.get(f"{ADMIN}/accounts/suppliers").json()[0]
    assert D(owed["owed"]) == D("900")  # the five without a supplier aren't PuraLenses'
    reconciled()

    # A cash-on-delivery sale of 2 boxes, picked from the costed lot, packed, shipped and delivered.
    order = cod_order()
    url = f"{ADMIN}/orders/{order.order_number}"
    detail = admin.get(url).json()
    item = detail["items"][0]
    pick = next(p for p in item["pickable_lots"] if p["id"] == lot.pk)
    assert (
        admin.post(
            f"{url}/pack",
            {"picks": [{"order_item_id": item["id"], "lot_id": pick["id"], "quantity": 2}]},
            format="json",
        ).status_code
        == 200
    )
    admin.post(f"{url}/ship", {"tracking_number": "AWB9"}, format="json")
    assert admin.post(f"{url}/deliver").json()["order_status"] == "delivered"
    order.refresh_from_db()
    sold = books_now()
    assert moved(after_stock, sold, "5000") == D("80")  # cost of goods: 2 boxes x 40
    assert moved(after_stock, sold, "1110") == order.total_amount  # the courier holds the cash
    assert moved(after_stock, sold, "4000") == -order.subtotal_amount  # sales recognised on delivery (credit)
    assert moved(after_stock, sold, "2000") == 0  # paid and delivered the same day: nothing left in advance
    pnl = ledger.profit_and_loss(today, today)
    assert pnl["gross_profit"] == pnl["net_sales"] - pnl["cost_of_goods_sold"] - pnl["stock_written_off"]

    # The courier pays the cash over, keeping a QAR 5 fee; the same collection can't be paid over twice.
    outstanding = finance.get(f"{ADMIN}/accounts/cod-outstanding").json()
    payment = Payment.objects.get(order=order, payment_method="cash_on_delivery")
    assert payment.pk in [c["payment_id"] for c in outstanding]
    payout = {
        "kind": "cod_payout",
        "occurred_on": str(today),
        "amount": str(order.total_amount - 5),
        "payment_ids": [payment.pk],
        "reference": "ARX-1",
    }
    made = finance.post(f"{ADMIN}/accounts/transfers", payout, format="json")
    assert made.status_code == 201, made.json()
    assert D(made.json()["fee"]) == D("5")
    again = finance.post(f"{ADMIN}/accounts/transfers", payout, format="json")
    assert again.status_code == 400 and again.json()["error"]["code"] == "collections_unavailable"
    too_much = finance.post(f"{ADMIN}/accounts/transfers", {**payout, "amount": "999999"}, format="json")
    assert too_much.status_code == 400
    paid_over = books_now()
    assert moved(sold, paid_over, "1110") == -order.total_amount
    assert moved(sold, paid_over, "1000") == order.total_amount - 5
    assert moved(sold, paid_over, "6030") == D("5")

    # Rent, paying the supplier, and owner money.
    rent = {
        "spent_on": str(today),
        "category": "rent",
        "description": "Shop rent",
        "amount": "1000",
        "paid_from": "bank",
    }
    assert finance.post(f"{ADMIN}/accounts/expenses", rent, format="json").status_code == 201
    future = finance.post(
        f"{ADMIN}/accounts/expenses", {**rent, "spent_on": str(today + timedelta(days=1))}, format="json"
    )
    assert future.status_code == 400
    pay = {"supplier_id": supplier["id"], "paid_on": str(today), "amount": "900", "reference": "INV-1"}
    assert finance.post(f"{ADMIN}/accounts/supplier-payments", pay, format="json").status_code == 201
    owner = {"kind": "owner_in", "occurred_on": str(today), "amount": "5000"}
    assert finance.post(f"{ADMIN}/accounts/transfers", owner, format="json").status_code == 201
    end = books_now()
    assert moved(paid_over, end, "6000") == D("1000")
    assert moved(start, end, "2500") == D("-225")  # PuraLenses paid in full; the five unassigned boxes still owed
    assert D(finance.get(f"{ADMIN}/accounts/suppliers").json()[0]["owed"]) == 0
    assert moved(paid_over, end, "1000") == D("5000") - D("1000") - D("900")
    reconciled()
    sheet = ledger.balance_sheet(today)
    assert sheet["balanced"], sheet

    # The overview and the journal agree with the ledger, and the accountant's CSV carries every line.
    overview = finance.get(f"{ADMIN}/accounts/overview", {"from": str(today), "to": str(today)}).json()
    assert overview["balance"]["balanced"] and len(overview["months"]) == 12
    assert D(overview["pnl"]["net_profit"]) == ledger.profit_and_loss(today, today)["net_profit"]
    assert next(c for c in overview["checks"] if c["code"] == "books_balance")["level"] == "ok"
    assert next(c for c in overview["checks"] if c["code"] == "records_match")["level"] == "ok"
    assert "cod_with_couriers" not in [c["code"] for c in overview["checks"]]
    csv = finance.get(f"{ADMIN}/accounts/journal", {"from": str(today), "to": str(today), "export": "csv"})
    assert csv["Content-Type"].startswith("text/csv") and "Shop rent" in csv.content.decode()
    rents = finance.get(f"{ADMIN}/accounts/journal", {"from": str(today), "to": str(today), "account": "6000"}).json()
    assert [e["memo"] for e in rents] == ["Shop rent"]


def test_only_finance_reads_the_books_and_only_accounts_managers_record_money():
    support, inventory = staff("customer_support"), staff("inventory_manager")
    operations = staff("operations_manager")
    for client in (support, inventory, operations):
        assert client.get(f"{ADMIN}/accounts/overview").status_code == 403
        assert client.get(f"{ADMIN}/accounts/journal").status_code == 403
        assert client.get(f"{ADMIN}/accounts/lot-costs").status_code == 403
    lot = InventoryLot.objects.first()
    assert lot is not None
    cost = {"unit_cost": "1"}
    assert support.put(f"{ADMIN}/inventory/lots/{lot.pk}/cost", cost, format="json").status_code == 403
    assert inventory.put(f"{ADMIN}/inventory/lots/{lot.pk}/cost", cost, format="json").status_code == 200
    # One cost for many batches; an unknown batch stops the whole change.
    two = list(InventoryLot.objects.values_list("pk", flat=True)[:2])
    many = {"lot_ids": two, "unit_cost": "12.5"}
    assert support.post(f"{ADMIN}/inventory/lots/cost", many, format="json").status_code == 403
    assert (
        inventory.post(f"{ADMIN}/inventory/lots/cost", {**many, "lot_ids": [*two, 999999]}, format="json").status_code
        == 400
    )
    assert inventory.post(f"{ADMIN}/inventory/lots/cost", many, format="json").status_code == 200
    assert set(InventoryLot.objects.filter(pk__in=two).values_list("unit_cost", flat=True)) == {D("12.5")}
    finance_viewer = User.objects.create_user(email="viewer@example.com", password="x" * 12, is_staff=True)
    finance_viewer.roles.add(Role.objects.get(role_code="finance_manager"))
    viewer = client_for(finance_viewer)
    assert viewer.get(f"{ADMIN}/accounts/overview").status_code == 200
    rent = {"spent_on": str(timezone.localdate()), "category": "rent", "description": "x", "amount": "1"}
    assert inventory.post(f"{ADMIN}/accounts/expenses", rent, format="json").status_code == 403
    assert viewer.post(f"{ADMIN}/accounts/expenses", rent, format="json").status_code == 201
    # Invalid input is a clear 400, never a crash.
    assert viewer.post(f"{ADMIN}/accounts/expenses", {**rent, "amount": "-5"}, format="json").status_code == 400
    assert viewer.post(f"{ADMIN}/accounts/expenses", {**rent, "category": "yacht"}, format="json").status_code == 400
    assert viewer.get(f"{ADMIN}/accounts/journal", {"account": "9999"}).status_code == 400
    assert viewer.get(f"{ADMIN}/accounts/overview", {"from": "2026-12-01", "to": "2026-01-01"}).status_code == 400
