"""Purchase orders: what to order (pace, boxes that sell in time, on order, delivery time), supplier prices, drafts
from the plan, sending, receiving in parts with shipping and customs spread over the boxes, and the books."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounting import ledger
from accounting.models import Bill, Supplier
from accounting.suppliers import _received
from accounting.tests.test_insights import taken
from accounting.views import integrity_checks
from administration.tests.test_admin_orders import staff
from catalog.models import Sku
from inventory.models import InventoryItem, InventoryLot, SupplierPrice
from orders.tests.test_orders import SKU, guest_with_bag

pytestmark = pytest.mark.django_db
D = Decimal
PO = "/api/v1/admin/purchase-orders"
PRICES = "/api/v1/admin/supplier-prices"


def _three_on_the_shelf() -> Sku:
    """SKU sold 9 boxes in 90 days (0.1 a day) and has 3 boxes that sell in time, none held."""
    web = APIClient()
    taken(web, guest_with_bag(web, 9))
    InventoryItem.objects.filter(sku__sku_code=SKU).update(quantity_reserved=0)
    lots = InventoryLot.objects.filter(inventory_item__sku__sku_code=SKU).order_by("-expiry_date")
    lots.update(quantity_on_hand=0)
    newest = lots.first()
    assert newest
    InventoryLot.objects.filter(pk=newest.pk).update(quantity_on_hand=3)
    InventoryItem.objects.filter(sku__sku_code=SKU).update(quantity_on_hand=3)
    return Sku.objects.select_related("variant").get(sku_code=SKU)


def test_the_plan_counts_delivery_time_and_minimum_boxes_and_a_draft_stops_it_asking_twice():
    sku = _three_on_the_shelf()
    keeper = staff("inventory_manager", "buyer@example.com")
    lens = Supplier.objects.create(name="PuraLenses")
    priced = keeper.post(
        PRICES,
        {
            "supplier_id": lens.pk,
            "product_id": sku.variant.product_id,
            "unit_cost": "40",
            "lead_time_days": 10,
            "min_boxes": 5,
        },
        format="json",
    )
    assert priced.status_code == 201, priced.json()
    assert keeper.get(PRICES).json()["products"]  # what can be priced

    rows = {r["sku_code"]: r for r in keeper.get(f"{PO}/plan", {"cover": 60}).json()["rows"]}
    row = rows[SKU]
    # 0.1 a day for 10 days' delivery + 60 days = 7 boxes; 3 on the shelf: 4, but they take 5 at least
    assert (row["available"], row["lead_time_days"], row["order"], row["supplier"]) == (3, 10, 5, "PuraLenses")
    assert D(row["unit_cost"]) == 40 and row["on_order"] == 0

    made = keeper.post(f"{PO}/from-plan", {"lines": [{"sku_id": sku.pk, "quantity": 5}]}, format="json")
    assert made.status_code == 201, made.json()
    (draft,) = made.json()
    assert (draft["po_status"], draft["boxes"], D(draft["value"]), draft["supplier"]) == ("draft", 5, 200, "PuraLenses")
    assert draft["expected_on"] == str(timezone.localdate() + timedelta(days=10))
    again = {r["sku_code"] for r in keeper.get(f"{PO}/plan", {"cover": 60}).json()["rows"]}
    assert SKU not in again  # 5 on order cover it

    other = Sku.objects.exclude(variant__product=sku.variant.product).first()
    assert other
    unpriced = keeper.post(f"{PO}/from-plan", {"lines": [{"sku_id": other.pk, "quantity": 1}]}, format="json")
    assert unpriced.status_code == 400 and unpriced.json()["error"]["code"] == "no_supplier_price"


def test_an_order_is_sent_received_in_two_deliveries_with_shipping_spread_and_the_books_tie():
    keeper = staff("inventory_manager", "receiver@example.com")
    lens = Supplier.objects.create(name="Lens Co")
    a, b = Sku.objects.select_related("variant").order_by("pk")[:2]
    for sku in (a, b):
        SupplierPrice.objects.update_or_create(
            supplier=lens, product=sku.variant.product, defaults={"unit_cost": D("40"), "lead_time_days": 7}
        )
    body = {
        "supplier_id": lens.pk,
        "lines": [
            {"sku_code": a.sku_code, "quantity": 10},
            {"sku_code": b.sku_code, "quantity": 10, "unit_cost": "60"},
        ],
        "note": "Monthly order",
    }
    created = keeper.post(PO, body, format="json")
    assert created.status_code == 201, created.json()
    po = created.json()
    url = f"{PO}/{po['id']}"
    assert {x["sku_code"]: D(x["unit_cost"]) for x in po["lines"]} == {a.sku_code: 40, b.sku_code: 60}
    lines = {x["sku_code"]: x["id"] for x in po["lines"]}
    expiry = str(timezone.localdate() + timedelta(days=700))

    def delivery(code, boxes, lot):
        return {"line_id": lines[code], "quantity": boxes, "lot_number": lot, "expiry_date": expiry}

    early = keeper.post(f"{url}/receipts", {"lines": [delivery(a.sku_code, 1, "X")]}, format="json")
    assert early.status_code == 409 and early.json()["error"]["code"] == "order_not_open"  # a draft isn't sent

    sent = keeper.post(f"{url}/send").json()
    assert sent["po_status"] == "sent" and sent["sent_at"]
    edit = {"lines": [{"sku_code": a.sku_code, "quantity": 1}], "expected_on": None, "note": ""}
    assert keeper.put(url, edit, format="json").status_code == 409  # sent: final

    first = keeper.post(
        f"{url}/receipts",
        {"lines": [delivery(a.sku_code, 10, "PO-A1"), delivery(b.sku_code, 4, "PO-B1")], "extra_costs": "64"},
        format="json",
    )
    assert first.status_code == 201, first.json()
    assert first.json()["po_status"] == "partly_received" and len(first.json()["deliveries"]) == 2
    # 400 + 240 of boxes: shipping 64 spread by value, 40/640 and 60/640 of it a box
    lot_a = InventoryLot.objects.get(inventory_item__sku=a, lot_number="PO-A1")
    lot_b = InventoryLot.objects.get(inventory_item__sku=b, lot_number="PO-B1")
    assert (lot_a.unit_cost, lot_b.unit_cost) == (D("44.000"), D("66.000"))

    rest = keeper.post(f"{url}/receipts", {"lines": [delivery(b.sku_code, 6, "PO-B2")]}, format="json").json()
    assert rest["po_status"] == "received" and rest["received"] == 20 and rest["closed_at"]
    assert keeper.post(f"{url}/close").status_code == 409  # already closed

    # The supplier is owed the boxes only; shipping spread with no bill yet is flagged until the bill is in
    assert _received([lens.pk])[lens.pk] == D(1000)
    flagged = integrity_checks(ledger.balances(timezone.localdate()), [], [])
    assert {c["code"]: D(c["amount"]) for c in flagged if c["code"].startswith("landed")} == {"landed_unbilled": 64}
    shipper = Supplier.objects.create(name="Gulf Freight")
    Bill.objects.create(
        supplier=shipper, bill_date=timezone.localdate(), category="landed", description="Freight", amount=D("64")
    )
    today = ledger.balances(timezone.localdate())
    assert today.get("1250", D(0)) == 0
    assert not [c for c in integrity_checks(today, [], []) if c["code"].startswith("landed")]
    assert all(row["ok"] for row in ledger.reconcile(today) if row["account"] == "1200")

    logged = (
        staff("super_admin", "po-owner@example.com")
        .get("/api/v1/admin/audit", {"action": "purchase_order."})
        .json()["results"]
    )
    assert {r["link_kind"] for r in logged} == {"purchase_order"} and logged[0]["target"].endswith("· Lens Co")


def test_a_draft_is_edited_or_deleted_closing_a_sent_order_cancels_it_and_support_only_reads():
    keeper = staff("inventory_manager", "editor@example.com")
    lens = Supplier.objects.create(name="Edit Lens")
    sku = Sku.objects.select_related("variant").first()
    assert sku
    SupplierPrice.objects.create(supplier=lens, product=sku.variant.product, unit_cost=D("30"))
    po = keeper.post(PO, {"supplier_id": lens.pk}, format="json").json()  # empty draft, filled in later
    url = f"{PO}/{po['id']}"
    assert keeper.post(f"{url}/send").status_code == 409  # nothing to send
    twice = {"lines": [{"sku_code": sku.sku_code, "quantity": 1}] * 2, "expected_on": None, "note": ""}
    assert keeper.put(url, twice, format="json").status_code == 400
    edited = keeper.put(
        url, {"lines": [{"sku_code": sku.sku_code, "quantity": 12}], "expected_on": None, "note": "x"}, format="json"
    ).json()
    assert (edited["boxes"], D(edited["lines"][0]["unit_cost"])) == (12, D(30))
    sent = keeper.post(f"{url}/send").json()
    assert sent["expected_on"] == str(timezone.localdate() + timedelta(days=14))  # their delivery time, once sent
    assert keeper.post(f"{url}/close").json()["po_status"] == "cancelled"  # nothing arrived

    other = keeper.post(PO, {"supplier_id": lens.pk}, format="json").json()
    assert keeper.delete(f"{PO}/{other['id']}").status_code == 204

    support = staff("customer_support", "po-support@example.com")  # no stock access at all
    assert support.get(PO).status_code == 403
    assert support.post(PO, {"supplier_id": lens.pk}, format="json").status_code == 403
    finance = staff("finance_manager", "po-finance@example.com")  # sees stock, doesn't buy it
    assert finance.get(PO).status_code == 200
    assert finance.post(f"{PO}/{other['id']}/send").status_code in (403, 404)
    assert support.post(PRICES, {}, format="json").status_code == 403
    page = keeper.get(PO, {"q": po["number"]}).json()
    assert page["count"] == 1 and page["counts"]["cancelled"] == 1


def test_a_supplier_billing_in_euros_is_valued_in_riyals_and_its_invoice_is_checked():
    keeper = staff("inventory_manager", "fx-buyer@example.com")
    euro = Supplier.objects.create(name="Lens Europe", currency_code="EUR")
    sku = Sku.objects.select_related("variant").order_by("pk").first()
    assert sku
    SupplierPrice.objects.create(supplier=euro, product=sku.variant.product, unit_cost=D("10"))
    po = keeper.post(PO, {"supplier_id": euro.pk, "lines": [{"sku_code": sku.sku_code, "quantity": 6}]}, format="json")
    po = po.json()
    url = f"{PO}/{po['id']}"
    assert (po["currency_code"], po["exchange_rate"], D(po["value"])) == ("EUR", None, 60)
    refused = keeper.post(f"{url}/send")
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "exchange_rate_needed"
    edit = {"lines": [{"sku_code": sku.sku_code, "quantity": 6}], "expected_on": None, "note": "", "exchange_rate": "4"}
    assert D(keeper.put(url, edit, format="json").json()["exchange_rate"]) == 4
    assert keeper.post(f"{url}/send").status_code == 200

    expiry = str(timezone.localdate() + timedelta(days=700))
    line = {"line_id": po["lines"][0]["id"], "quantity": 5, "lot_number": "EU-1", "expiry_date": expiry}
    got = keeper.post(f"{url}/receipts", {"lines": [line], "exchange_rate": "4.1"}, format="json")
    assert got.status_code == 201, got.json()
    lot = InventoryLot.objects.get(inventory_item__sku=sku, lot_number="EU-1")
    assert lot.unit_cost == D("41.000")  # EUR 10 at the day's 4.10
    assert _received([euro.pk])[euro.pk] == D("205")  # owed in riyals
    nxt = keeper.post(PO, {"supplier_id": euro.pk}, format="json").json()
    assert D(nxt["exchange_rate"]) == D("4.1")  # the last rate used, ready to check
    dollars = Supplier.objects.create(name="Lens USA", currency_code="USD")
    assert D(keeper.post(PO, {"supplier_id": dollars.pk}, format="json").json()["exchange_rate"]) == D("3.64")

    billed = keeper.put(
        f"{url}/invoice",
        {"invoice_number": "INV-77", "invoice_date": str(timezone.localdate()), "invoice_amount": "60"},
        format="json",
    ).json()
    assert D(billed["received_value"]) == 50 and D(billed["invoice_difference"]) == 10  # billed 6, 5 came
    assert [r["id"] for r in keeper.get(PO, {"status": "mismatch"}).json()["results"]] == [po["id"]]
    codes = {a["code"] for a in keeper.get("/api/v1/admin/alerts").json()}
    assert "invoices_differ" in codes
    keeper.put(
        f"{url}/invoice", {"invoice_number": "INV-77", "invoice_date": None, "invoice_amount": "50"}, format="json"
    )
    assert keeper.get(PO, {"status": "mismatch"}).json()["count"] == 0
