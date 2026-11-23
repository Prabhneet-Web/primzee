from datetime import timedelta

import pytest
from django.db.models import F, Sum
from django.utils import timezone
from rest_framework.test import APIClient

from administration.models import AuditLog
from identity.models import Role, User
from inventory.models import InventoryItem, InventoryLot
from orders import services
from orders.models import Order
from orders.tests.test_orders import SKU, guest_with_bag, place
from payments.models import Payment, Refund

pytestmark = pytest.mark.django_db


def client_for(user) -> APIClient:
    client = APIClient(HTTP_X_CLIENT="primzee-admin/1.0.0")
    client.force_authenticate(user)
    return client


def staff(role_code: str, email: str | None = None) -> APIClient:
    user = User.objects.create_user(email=email or f"{role_code}@example.com", password="x" * 12, is_staff=True)
    user.roles.add(Role.objects.get(role_code=role_code))
    return client_for(user)


def cod_order(quantity=2) -> Order:
    shopper = client_for(User.objects.create_user(phone_number="+97455551234", phone_verified_at=timezone.now()))
    placed = place(shopper, guest_with_bag(shopper, quantity), payment_method="cash_on_delivery")
    assert placed.status_code == 201, placed.json()
    return Order.objects.get(order_number=placed.json()["order_number"])


def stock() -> tuple[int, int, int]:
    item = InventoryItem.objects.get(sku__sku_code=SKU)
    return item.quantity_on_hand, item.quantity_reserved, item.lots.aggregate(n=Sum("quantity_on_hand"))["n"]


def test_admin_needs_staff_and_the_right_permission(api):
    order = cod_order()
    assert api.get("/api/v1/admin/orders").status_code == 401
    shopper = client_for(order.user)
    assert shopper.get("/api/v1/admin/orders").status_code == 403
    support = staff("customer_support")
    assert support.get("/api/v1/admin/orders").json()["count"] == 1
    assert "orders.update" not in support.get("/api/v1/admin/me").json()["permissions"]
    assert support.get(f"/api/v1/admin/orders/{order.order_number}").json()["actions"] == []
    denied = support.post(f"/api/v1/admin/orders/{order.order_number}/deliver")
    assert denied.status_code == 403 and denied.json()["error"]["code"] == "permission_denied"


def test_pack_ship_deliver_cash_on_delivery_keeps_lots_and_stock_in_step():
    order = cod_order()
    admin = staff("super_admin")
    url = f"/api/v1/admin/orders/{order.order_number}"
    on_hand, reserved, lots = stock()
    assert reserved == 2 and lots == on_hand

    # A lot too close to expiry is never offered, and can't be forced.
    item = InventoryItem.objects.get(sku__sku_code=SKU)
    near = InventoryLot.objects.create(
        inventory_item=item,
        lot_number="NEAR1",
        expiry_date=timezone.localdate() + timedelta(days=30),
        quantity_on_hand=5,
    )
    InventoryItem.objects.filter(pk=item.pk).update(quantity_on_hand=F("quantity_on_hand") + 5)
    detail = admin.get(url).json()
    assert detail["actions"] == ["pack", "cancel"]
    line = detail["items"][0]
    offered = [lot["lot_number"] for lot in line["pickable_lots"]]
    assert offered and "NEAR1" not in offered
    refused = admin.post(
        f"{url}/pack", {"picks": [{"order_item_id": line["id"], "lot_id": near.pk, "quantity": 2}]}, format="json"
    )
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "lot_not_pickable"

    # Every box must be picked.
    good = line["pickable_lots"][0]["id"]
    short = admin.post(
        f"{url}/pack", {"picks": [{"order_item_id": line["id"], "lot_id": good, "quantity": 1}]}, format="json"
    )
    assert short.status_code == 400 and short.json()["error"]["code"] == "pick_incomplete"
    assert stock() == (on_hand + 5, 2, lots + 5)  # nothing moved

    packed = admin.post(
        f"{url}/pack", {"picks": [{"order_item_id": line["id"], "lot_id": good, "quantity": 2}]}, format="json"
    )
    assert packed.status_code == 200, packed.json()
    body = packed.json()
    assert body["order_status"] == "packed" and body["actions"] == ["ship", "cancel"]
    (shipment,) = body["shipments"]
    assert shipment["cod_amount"] == body["total"] and shipment["items"][0]["quantity"] == 2
    assert shipment["items"][0]["lot_number"] == line["pickable_lots"][0]["lot_number"]
    assert stock() == (on_hand + 3, 0, lots + 3)  # boxes left the shelf and their lot; the hold ended

    shipped = admin.post(f"{url}/ship", {"tracking_number": "AWB123"}, format="json").json()
    assert shipped["order_status"] == "shipped" and shipped["shipments"][0]["tracking_number"] == "AWB123"
    delivered = admin.post(f"{url}/deliver").json()
    assert (delivered["order_status"], delivered["payment_status"]) == ("delivered", "paid")
    assert Payment.objects.get(order=order).payment_status == "captured"
    assert list(AuditLog.objects.values_list("action_code", flat=True).order_by("pk")) == [
        "order.pack",
        "order.ship",
        "order.deliver",
    ]


def test_cancelling_a_packed_paid_order_puts_boxes_back_and_requests_a_refund(api):
    placed = place(api, guest_with_bag(api)).json()
    order = Order.objects.get(order_number=placed["order_number"])
    Payment.objects.create(
        order=order,
        payment_provider="fake",
        payment_method="card",
        amount=order.total_amount,
        currency_code="QAR",
        payment_status="captured",
        idempotency_key="00000000-0000-0000-0000-000000000001",
    )
    services.mark_paid(order)
    before = stock()
    admin = staff("order_manager")
    url = f"/api/v1/admin/orders/{order.order_number}"
    line = admin.get(url).json()["items"][0]
    pick = {"order_item_id": line["id"], "lot_id": line["pickable_lots"][0]["id"], "quantity": 2}
    assert admin.post(f"{url}/pack", {"picks": [pick]}, format="json").status_code == 200
    assert admin.post(f"{url}/cancel", {}, format="json").json()["error"]["fields"] == {"reason": ["required"]}

    cancelled = admin.post(f"{url}/cancel", {"reason": "Customer refused"}, format="json").json()
    assert cancelled["order_status"] == "cancelled" and cancelled["shipments"][0]["status"] == "returned_to_sender"
    assert stock() == (before[0], 0, before[2])  # same boxes, same lot, nothing reserved
    assert Refund.objects.get(order=order).refund_amount == order.total_amount


def test_order_list_filters_counts_and_dashboard_numbers():
    order = cod_order()
    admin, support = staff("super_admin"), staff("customer_support")
    rows = admin.get("/api/v1/admin/orders", {"status": "processing,packed", "q": order.order_number[-4:]}).json()
    assert [r["order_number"] for r in rows["results"]] == [order.order_number]
    assert rows["results"][0]["item_count"] == 2 and rows["results"][0]["payment_method"] == "cash_on_delivery"
    assert admin.get("/api/v1/admin/orders", {"status": "delivered"}).json()["count"] == 0
    assert admin.get("/api/v1/admin/orders/counts").json()["processing"] == 1

    board = admin.get("/api/v1/admin/dashboard", {"days": "7"}).json()
    now = board["current"]
    assert (board["days"], now["orders"], now["boxes"], board["todo"]["to_pack"]) == (7, 1, 2, 1)
    assert now["revenue"] == str(order.total_amount) and now["new_customers"] == 1
    assert board["previous"]["orders"] == 0 and len(board["series"]) == 7
    assert board["series"][-1]["orders"] == 1 and board["series"][-1]["previous_orders"] == 0
    assert board["top_shades"][0]["boxes"] == 2 and board["top_shades"][0]["color_hex"].startswith("#")
    assert [p["key"] for p in board["payments"]] == ["cash_on_delivery"]
    assert board["recent_orders"][0]["order_number"] == order.order_number
    assert board["money_held"] is not None
    assert len(admin.get("/api/v1/admin/dashboard", {"days": "1"}).json()["series"]) == 24  # today: by hour
    hidden = support.get("/api/v1/admin/dashboard").json()
    assert hidden["current"]["revenue"] is None and hidden["series"][-1]["revenue"] is None
    assert hidden["money_held"] is None and hidden["payments"][0]["amount"] is None
    assert support.get("/api/v1/admin/badges").json()["to_pack"] == 1
