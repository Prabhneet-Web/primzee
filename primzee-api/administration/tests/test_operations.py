"""Running the shop day to day: stock counts (blind, saved as you go, applied allowing for what moved since), the
dashboard's alerts (each only for who can act on it), saved list views, and the orders list grouped."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from administration.tests.test_admin_orders import cod_order, staff
from administration.tests.test_admin_returns import card_order
from engagement.models import ContactMessage
from inventory.models import InventoryLot, InventoryMovement
from orders.models import Order
from payments.models import Refund

pytestmark = pytest.mark.django_db
ADMIN = "/api/v1/admin"


def test_a_count_books_only_real_differences_even_when_boxes_are_packed_meanwhile():
    lot = InventoryLot.objects.filter(quantity_on_hand__gte=5, inventory_item__quantity_reserved=0).first()
    assert lot
    product = lot.inventory_item.sku.variant.product_id
    keeper = staff("inventory_manager", "counter@example.com")
    started = keeper.post(f"{ADMIN}/stock-counts", {"product_ids": [product], "note": "Shelf A"}, format="json")
    assert started.status_code == 201, started.json()
    count = started.json()
    line = next(x for x in count["lines"] if x["lot_id"] == lot.pk)
    others = [x for x in count["lines"] if x["lot_id"] != lot.pk]
    on_shelf = lot.quantity_on_hand

    # Counted 1 short at 10:00; then one box is packed for an order (it leaves the shelf and the system)
    saved = keeper.patch(
        f"{ADMIN}/stock-counts/{count['id']}",
        {"lines": [{"line_id": line["id"], "counted": on_shelf - 1}]},
        format="json",
    ).json()
    assert next(x for x in saved["lines"] if x["id"] == line["id"])["difference"] == -1
    assert saved["lines_counted"] == 1 and saved["lines_total"] == len(count["lines"])
    InventoryLot.objects.filter(pk=lot.pk).update(quantity_on_hand=on_shelf - 1)
    InventoryMovement.objects.create(
        inventory_item=lot.inventory_item, inventory_lot=lot, movement_type="shipment", quantity_delta=-1
    )
    lot.inventory_item.__class__.objects.filter(pk=lot.inventory_item_id).update(
        quantity_on_hand=lot.inventory_item.quantity_on_hand - 1
    )

    applied = keeper.post(f"{ADMIN}/stock-counts/{count['id']}/apply").json()
    assert applied["count_status"] == "applied"
    lot.refresh_from_db()
    assert lot.quantity_on_hand == on_shelf - 2  # the packed box, and the one really missing
    booked = InventoryMovement.objects.filter(inventory_lot=lot, movement_type="adjustment").get()
    assert booked.quantity_delta == -1 and booked.note.startswith("Count correction: COUNT-")
    assert all(x["difference"] is None for x in applied["lines"] if x["id"] in {o["id"] for o in others})
    again = keeper.post(f"{ADMIN}/stock-counts/{count['id']}/apply")
    assert again.status_code == 409 and again.json()["error"]["code"] == "count_closed"
    assert staff("customer_support", "count-support@example.com").get(f"{ADMIN}/stock-counts").status_code == 403


def test_alerts_name_the_problem_and_the_fix_for_whoever_can_act():
    order = cod_order()
    Order.objects.filter(pk=order.pk).update(order_status="processing", placed_at=timezone.now() - timedelta(days=2))
    ContactMessage.objects.create(
        name="Late", email="late@example.com", topic="order", topic_label="An order", message="?"
    )
    ContactMessage.objects.update(created_at=timezone.now() - timedelta(days=2))
    payment = order.payments.first()
    assert payment
    refund = Refund.objects.create(payment=payment, order=order, refund_amount=Decimal("10"), refund_reason="test")
    Refund.objects.filter(pk=refund.pk).update(created_at=timezone.now() - timedelta(days=3))

    owner = {a["code"]: a for a in staff("super_admin", "alerts-owner@example.com").get(f"{ADMIN}/alerts").json()}
    assert {"orders_waiting", "messages_waiting", "refunds_waiting"} <= set(owner)
    waiting = owner["orders_waiting"]
    assert waiting["level"] == "critical" and waiting["href"].startswith("/orders?status=processing")
    assert order.order_number in waiting["detail"] and waiting["action"]
    assert list(owner).index("orders_waiting") < list(owner).index("messages_waiting")  # critical first

    support = {a["code"] for a in staff("customer_support", "alerts-cs@example.com").get(f"{ADMIN}/alerts").json()}
    assert "messages_waiting" in support and "refunds_waiting" not in support and "running_out" not in support


def test_saved_views_are_personal_unless_shared_and_never_keep_a_page_or_open_drawer():
    ann = staff("order_manager", "ann@example.com")
    bob = staff("order_manager", "bob@example.com")
    body = {"screen": "/orders", "view_name": "COD to pack", "query": "status=processing&page=3&open=1&q=cod"}
    mine = ann.post(f"{ADMIN}/saved-views", body, format="json").json()
    assert mine["query"] == "status=processing&q=cod" and mine["mine"] is True
    assert ann.post(f"{ADMIN}/saved-views", body, format="json").status_code == 409  # same name, same screen
    team = ann.post(f"{ADMIN}/saved-views", {**body, "view_name": "Team", "shared": True}, format="json").json()

    seen = bob.get(f"{ADMIN}/saved-views", {"screen": "/orders"}).json()
    assert [(v["view_name"], v["mine"]) for v in seen] == [("Team", False)]
    assert bob.delete(f"{ADMIN}/saved-views/{team['id']}").status_code == 404  # only its owner deletes it
    assert ann.delete(f"{ADMIN}/saved-views/{mine['id']}").status_code == 204
    assert ann.get(f"{ADMIN}/saved-views", {"screen": "/customers"}).json() == []


def test_the_orders_list_groups_every_matching_order_and_filters_by_a_group(api):
    first, (second, _token) = cod_order(), card_order(api)
    manager = staff("order_manager", "grouper@example.com")
    page = manager.get(f"{ADMIN}/orders", {"group": "payment", "page_size": "1"}).json()
    assert sum(g["count"] for g in page["groups"]) == page["count"] >= 2  # every page, not just this one
    paid = {g["key"]: Decimal(g["total"]) for g in page["groups"]}
    assert paid["cash_on_delivery"] >= first.total_amount and paid["card"] >= second.total_amount
    days = manager.get(f"{ADMIN}/orders", {"group": "day"}).json()["groups"]
    assert days[0]["name"] == str(timezone.localdate())
    city = first.addresses.get(address_type="shipping").city
    towns = manager.get(f"{ADMIN}/orders", {"group": "city", "city": city.upper()}).json()
    assert [g["key"] for g in towns["groups"]] == [city]
    method = manager.get(f"{ADMIN}/orders", {"group": "delivery"}).json()["groups"][0]
    assert (
        method["name"]
        and manager.get(f"{ADMIN}/orders", {"shipping_method": method["key"]}).json()["count"] == method["count"]
    )
