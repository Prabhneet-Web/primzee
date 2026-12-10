"""Analytics > Marketing, Operations and Reorder, and the year-on-year compare, on a few known orders."""

from datetime import date, datetime, timedelta
from decimal import Decimal

import pytest
from django.db.models import F
from django.utils import timezone
from rest_framework.test import APIClient

from accounting.analytics import year_before
from accounting.models import Expense, Supplier
from accounting.tests.test_analytics import ACC, cod, deliver
from administration.tests.test_admin_orders import client_for, staff
from administration.tests.test_admin_returns import BANK
from identity.models import User
from inventory.models import InventoryItem, InventoryLot
from orders import services
from orders.models import Order
from orders.tests.test_orders import SKU, guest_with_bag, place
from shopping.models import Cart, CartItem

pytestmark = pytest.mark.django_db
D = Decimal


def taken(client, token, **extra) -> Order:
    """A card order, paid (so it counts as taken)."""
    placed = place(client, token, **extra)
    assert placed.status_code == 201, placed.json()
    Order.objects.filter(order_number=placed.json()["order_number"]).update(order_status="paid")
    return Order.objects.get(order_number=placed.json()["order_number"])


def test_marketing_splits_orders_by_where_they_came_from_and_counts_the_try_on(django_capture_on_commit_callbacks):
    finance = staff("finance_manager", "mk@example.com")
    web, app = APIClient(HTTP_X_CLIENT="primzee-web/0.1.0"), APIClient(HTTP_X_CLIENT="primzee-app/1.0.0 (ios)")
    one = {"items": [{"sku_code": SKU, "quantity": 1}], "from_tryon": True}
    with django_capture_on_commit_callbacks(execute=True):
        token = web.post("/api/v1/store/cart/items", one, format="json")["X-Cart-Token"]
        bags = guest_with_bag(web, 1), guest_with_bag(app, 2)
        for _ in range(10):
            web.post("/api/v1/store/events", {"event": "visit"}, format="json", HTTP_USER_AGENT="Mozilla/5.0")
        web.post("/api/v1/store/events", {"event": "tryon_open"}, format="json", HTTP_USER_AGENT="Mozilla/5.0")
    insta = taken(web, token, utm_source="instagram", utm_medium="social", utm_campaign="eid")
    plain = taken(web, bags[0], phone_number="5555 7777")
    phone = taken(app, bags[1], phone_number="5555 8888")
    today = str(timezone.localdate())

    m = finance.get(f"{ACC}/analytics/marketing", {"from": today, "to": today}).json()
    assert {s["key"]: s["count"] for s in m["funnel"]} == {
        "visit": 10,
        "product_view": 0,
        "bag_add": 3,  # the try-on add, and one per other bag
        "checkout": 0,
        "order": 3,
    }
    channels = {c["key"]: c for c in m["channels"]}
    assert (channels["web"]["orders"], channels["app"]["orders"]) == (2, 1)
    assert D(channels["web"]["sales"]) == insta.total_amount + plain.total_amount
    assert sum(D(c["sales"]) for c in m["channels"]) == sum(D(s["sales"]) for s in m["sources"])
    assert {s["key"]: s["new_customers"] for s in m["sources"]} == {"instagram / social": 1, "": 2}
    assert [c["key"] for c in m["campaigns"]] == ["eid"]
    lines = sum(o.items.get().line_total_amount for o in (insta, plain, phone))
    tryon = m["tryon"]
    assert (tryon["opens"], tryon["adds"], tryon["orders"]) == (1, 1, 1)
    assert D(tryon["share"]) == (insta.items.get().line_total_amount / lines * 100).quantize(D("0.1"))


def test_operations_time_deliveries_and_count_returns_areas_and_left_bags(api):
    finance = staff("finance_manager", "ops@example.com")
    admin = staff("super_admin", "ops-admin@example.com")
    shopper = User.objects.create_user(phone_number="+97455551999", phone_verified_at=timezone.now())
    client = client_for(shopper)
    order, slow, waiting = cod(client), cod(client), cod(client)
    deliver(admin, order)
    deliver(admin, slow)
    Order.objects.filter(pk=order.pk).update(placed_at=timezone.now() - timedelta(hours=26))
    # Standard delivery promises 5 days: one taken 8 days ago arrived late, one still waiting is late now.
    Order.objects.filter(pk__in=[slow.pk, waiting.pk]).update(
        placed_at=timezone.now() - timedelta(days=8), promised_by=F("promised_by") - timedelta(days=8)
    )
    asked = api.post(
        f"/api/v1/store/orders/{order.order_number}/returns",
        {"items": [{"sku_code": SKU, "quantity": 1}], "reason_code": "comfort", "unopened": True, **BANK},
        format="json",
        HTTP_X_ORDER_TOKEN=services.order_token(order),
    )
    assert asked.status_code == 201, asked.json()
    left = Cart.objects.create()
    CartItem.objects.create(cart=left, sku_id=order.items.get().sku_id, quantity=3)
    two_days = timezone.now() - timedelta(days=2)
    Cart.objects.filter(pk=left.pk).update(updated_at=two_days)
    CartItem.objects.filter(cart=left).update(updated_at=two_days)
    week = {"from": str(timezone.localdate() - timedelta(days=6)), "to": str(timezone.localdate())}

    ops = finance.get(f"{ACC}/analytics/operations", week).json()
    speed = ops["speed"][0]
    assert speed["orders"] == 2 and D(speed["road_hours"]) < 1
    assert (D(speed["on_time"]), speed["late"], D(ops["on_time"]), ops["late"]) == (D(50), 1, D(50), 1)
    assert [r["order_number"] for r in ops["late_now"]] == [waiting.order_number]
    assert ops["reasons"] == [{"reason": "comfort", "returns": 1, "boxes": 1}]
    returned = ops["returned"][0]
    assert (returned["delivered"], returned["returned"], D(returned["rate"]), returned["reason"]) == (
        4,
        1,
        D(25),
        "comfort",
    )
    assert (ops["delivered_boxes"], ops["returned_boxes"], D(ops["return_rate"])) == (4, 1, D(25))
    assert ops["cities"] == [{"key": "Doha", "orders": 2, "sales": str(order.total_amount + slow.total_amount)}]
    assert ops["zones"][0]["key"] == "66"
    bags = ops["bags"]
    assert (bags["left"], bags["left_signed_in"]) == (1, 0)
    assert D(bags["left_value"]) == 3 * order.items.get().unit_price_amount


def test_reorder_suggests_enough_sellable_boxes_for_the_chosen_days():
    finance = staff("finance_manager", "ro@example.com")
    web = APIClient()
    taken(web, guest_with_bag(web, 9))  # 9 boxes in 90 days: 0.1 a day
    InventoryItem.objects.filter(sku__sku_code=SKU).update(quantity_reserved=0)
    lots = InventoryLot.objects.filter(inventory_item__sku__sku_code=SKU).order_by("-expiry_date")
    lots.update(quantity_on_hand=0)
    newest = lots.first()
    assert newest
    InventoryLot.objects.filter(pk=newest.pk).update(quantity_on_hand=3)  # 3 boxes free to sell

    rows = {r["sku_code"]: r for r in finance.get(f"{ACC}/analytics/reorder", {"cover": 60}).json()["rows"]}
    assert {k: rows[SKU][k] for k in ("sold", "available", "days_left", "order")} == {
        "sold": 9,
        "available": 3,
        "days_left": 30,
        "order": 3,  # 60 days at 0.1 a day is 6 boxes; 3 are on the shelf
    }
    assert staff("customer_support", "cs-ro@example.com").get(f"{ACC}/analytics/reorder").status_code == 403


def test_year_on_year_compares_the_same_days_a_year_earlier():
    finance = staff("finance_manager", "yoy@example.com")
    p = finance.get(f"{ACC}/analytics/performance", {"from": "2026-11-01", "to": "2026-11-23", "compare": "year"})
    assert (p.json()["before_start"], p.json()["before_end"]) == ("2025-11-01", "2025-11-23")
    assert all("net_sales_year_before" in m for m in p.json()["months"])
    assert year_before(date(2028, 2, 29)) == date(2027, 2, 28)


def test_promises_follow_the_window_chosen_else_the_methods_last_day():
    from datetime import date, time

    from accounting.insights import promised_by

    placed = timezone.make_aware(datetime(2026, 11, 22, 10, 0))
    assert promised_by(placed, 0, None, None) == timezone.make_aware(datetime(2026, 11, 23))  # same day: by midnight
    assert promised_by(placed, 5, None, None) == timezone.make_aware(datetime(2026, 11, 28))
    window = promised_by(placed, 1, date(2026, 11, 24), time(12, 0))
    assert window == timezone.make_aware(datetime(2026, 11, 24, 12, 0))  # the window they picked


def test_campaigns_set_what_they_cost_against_what_they_brought_in():
    finance = staff("finance_manager", "roas@example.com")
    web = APIClient(HTTP_X_CLIENT="primzee-web/0.1.0")
    eid = taken(web, guest_with_bag(web, 2), utm_source="instagram", utm_medium="social", utm_campaign="Eid")
    today = str(timezone.localdate())
    for body in (
        {"category": "marketing", "description": "Eid reels", "amount": "54", "campaign": " EID "},
        {"category": "marketing", "description": "Brand video", "amount": "40"},
        {"category": "rent", "description": "Rent", "amount": "900", "campaign": "eid"},  # not marketing: no tag
    ):
        made = finance.post(f"{ACC}/expenses", {**body, "spent_on": today, "paid_from": "bank"}, format="json")
        assert made.status_code == 201, made.json()
    supplier = Supplier.objects.create(name="Ad agency")
    bill = {"supplier_id": supplier.pk, "bill_date": today, "category": "marketing", "description": "Winter ads"}
    assert (
        finance.post(f"{ACC}/bills", {**bill, "amount": "30", "campaign": "Winter"}, format="json").status_code == 201
    )
    assert Expense.objects.get(category="rent").campaign == ""

    m = finance.get(f"{ACC}/analytics/marketing", {"from": today, "to": today}).json()
    rows = {c["key"]: c for c in m["campaigns"]}
    assert (rows["eid"]["orders"], D(rows["eid"]["spend"]), rows["eid"]["new_customers"]) == (1, D(54), 1)
    assert D(rows["eid"]["per_qar"]) == (eid.total_amount / 54).quantize(D("0.01"))
    assert D(rows["eid"]["cost_per_new"]) == D(54)
    assert (rows["winter"]["orders"], D(rows["winter"]["spend"]), rows["winter"]["per_qar"]) == (0, D(30), "0.00")
    assert (D(m["spend"]), D(m["untagged_spend"])) == (D(124), D(40))  # the books' marketing, all of it
    assert finance.get(f"{ACC}/campaigns").json() == ["eid", "winter"]


def test_each_table_downloads_and_unknown_ones_are_refused():
    finance = staff("finance_manager", "csv@example.com")
    today = {"from": str(timezone.localdate()), "to": str(timezone.localdate())}
    for path, table, header in (
        ("marketing", "campaigns", "From,Orders,Sales (QAR),New customers,Spend (QAR)"),
        ("operations", "speed", "Delivery,Orders,On time %"),
        ("operations", "late", "Order,Status,Delivery,Promised by"),
        ("reorder", "csv", "SKU,Product,Shade,Power"),
    ):
        got = finance.get(f"{ACC}/analytics/{path}", {**today, "export": table})
        assert got.status_code == 200 and got["Content-Type"].startswith("text/csv"), (path, table)
        assert got.content.decode("utf-8-sig").startswith(header), (path, table)
    refused = finance.get(f"{ACC}/analytics/operations", {**today, "export": "everything"})
    assert refused.status_code == 400 and refused.json()["error"]["code"] == "invalid_export"


def test_the_weekly_summary_goes_to_finance_staff_in_their_language(mailoutbox):
    from accounting.tasks import send_weekly_summary
    from administration.models import StoreSetting

    staff("finance_manager", "week@example.com")
    staff("finance_manager", "week-ar@example.com")
    User.objects.filter(email="week-ar@example.com").update(preferred_language="ar")
    staff("customer_support", "week-support@example.com")  # can't see money: gets nothing
    sent = send_weekly_summary()
    got = {m.to[0] for m in mailoutbox}
    assert sent == len(got) and {"week@example.com", "week-ar@example.com"} <= got
    assert "week-support@example.com" not in got
    english = next(m for m in mailoutbox if m.to == ["week@example.com"])
    assert english.subject.startswith("PRIMZEE week:") and "Sales (delivered): QAR" in english.body
    assert "/reports?tab=analytics&from=" in english.body
    assert next(m for m in mailoutbox if m.to == ["week-ar@example.com"]).subject != english.subject
    StoreSetting.objects.create(setting_key="weekly_summary", setting_value=False)  # Settings > Reports: off
    assert send_weekly_summary() == 0
