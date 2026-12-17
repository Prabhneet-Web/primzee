from decimal import Decimal

import pytest
from django.utils import timezone

from administration.tests.test_admin_orders import cod_order, staff
from inventory.models import InventoryLot
from orders import services
from orders.models import Order
from orders.tests.test_orders import guest_with_bag, place
from payments.models import Payment, Refund

pytestmark = pytest.mark.django_db
ADMIN = "/api/v1/admin"
# Where a cash order's refund goes (asked of every cash return; ignored for card ones).
BANK = {"refund_account_name": "Layla H", "refund_iban": "QA58 DOHB 0000 1234 5678 90AB CDEF G"}


def delivered(order: Order) -> int:
    """Pack (first lot), ship and deliver through the admin API; returns the lot the boxes came from."""
    admin = staff("super_admin", "fulfil@example.com")
    url = f"{ADMIN}/orders/{order.order_number}"
    line = admin.get(url).json()["items"][0]
    lot = line["pickable_lots"][0]["id"]
    pick = {"order_item_id": line["id"], "lot_id": lot, "quantity": line["quantity"]}
    assert admin.post(f"{url}/pack", {"picks": [pick]}, format="json").status_code == 200
    admin.post(f"{url}/ship", {"tracking_number": f"AWB-{order.pk}"}, format="json")
    assert admin.post(f"{url}/deliver").json()["order_status"] == "delivered"
    return lot


def card_order(api) -> tuple[Order, str]:
    placed = place(api, guest_with_bag(api)).json()
    order = Order.objects.get(order_number=placed["order_number"])
    Payment.objects.create(
        order=order,
        payment_provider="fake",
        payment_method="card",
        amount=order.total_amount,
        currency_code="QAR",
        payment_status="captured",
        idempotency_key="00000000-0000-0000-0000-0000000000aa",
        captured_at=timezone.now(),
    )
    services.mark_paid(order)
    return order, placed["order_token"]


def ask_return(api, order: Order, token: str, quantity: int = 1) -> str:
    sku = order.items.get().sku_code
    response = api.post(
        f"/api/v1/store/orders/{order.order_number}/returns",
        {"items": [{"sku_code": sku, "quantity": quantity}], "reason": "Wrong shade", "unopened": True, **BANK},
        format="json",
        HTTP_X_ORDER_TOKEN=token,
    )
    assert response.status_code == 201, response.json()
    return response.json()["return_number"]


def test_card_return_restocks_the_shipped_lot_and_refunds_through_the_gateway(api):
    order, token = card_order(api)
    lot_id = delivered(order)
    number = ask_return(api, order, token, quantity=1)  # 1 of the 2 boxes
    url = f"{ADMIN}/returns/{number}"
    assert staff("customer_support").post(f"{url}/approve").status_code == 403
    manager, finance = staff("order_manager"), staff("finance_manager")
    early = manager.post(f"{url}/receive", {"items": [{"id": 0, "item_condition": "unopened"}]}, format="json")
    assert early.status_code == 409  # not approved yet

    assert manager.post(f"{url}/approve").json()["return_status"] == "approved"
    item = manager.get(url).json()["items"][0]
    before = InventoryLot.objects.get(pk=lot_id).quantity_on_hand
    received = manager.post(
        f"{url}/receive", {"items": [{"id": item["id"], "item_condition": "unopened"}]}, format="json"
    )
    assert received.json()["return_status"] == "received"
    assert InventoryLot.objects.get(pk=lot_id).quantity_on_hand == before + 1  # back in the lot it left from
    order.refresh_from_db()
    assert order.order_status == "partially_returned"

    assert manager.post(f"{url}/refund").status_code == 403  # money is finance's
    refunded = finance.post(f"{url}/refund").json()
    assert refunded["return_status"] == "refunded"
    (refund,) = refunded["refunds"]
    line = order.items.get()
    assert Decimal(refund["refund_amount"]) == line.line_total_amount / 2 and refund["refund_status"] == "succeeded"
    order.refresh_from_db()
    assert order.payment_status == "partially_refunded"
    assert finance.post(f"{url}/refund").status_code == 409  # never twice


def test_cash_return_keeps_opened_boxes_out_and_waits_for_the_transfer(api):
    order = cod_order()
    delivered(order)
    shopper_token = services.order_token(order)
    number = ask_return(api, order, shopper_token, quantity=2)
    url = f"{ADMIN}/returns/{number}"
    manager, finance = staff("order_manager"), staff("finance_manager")
    manager.post(f"{url}/approve")
    item = manager.get(url).json()["items"][0]
    lots_before = sum(InventoryLot.objects.values_list("quantity_on_hand", flat=True))
    manager.post(f"{url}/receive", {"items": [{"id": item["id"], "item_condition": "opened"}]}, format="json")
    assert sum(InventoryLot.objects.values_list("quantity_on_hand", flat=True)) == lots_before  # opened: not resold
    order.refresh_from_db()
    assert order.order_status == "returned"

    pending = finance.post(f"{url}/refund").json()["refunds"][0]
    assert pending["refund_status"] == "processing" and pending["payment_method"] == "cash_on_delivery"
    assert [r["id"] for r in finance.get(f"{ADMIN}/refunds", {"status": "processing"}).json()] == [pending["id"]]
    confirmed = finance.post(
        f"{ADMIN}/refunds/{pending['id']}/confirm", {"provider_refund_reference": "QNB-TRX-88"}, format="json"
    )
    assert confirmed.json()["refund_status"] == "succeeded"
    assert manager.get(url).json()["return_status"] == "refunded"
    order.refresh_from_db()
    assert order.payment_status == "refunded" and Refund.objects.get().provider_refund_reference == "QNB-TRX-88"


def test_rejected_returns_end_there(api):
    order, token = card_order(api)
    delivered(order)
    url = f"{ADMIN}/returns/{ask_return(api, order, token)}"
    manager = staff("order_manager")
    assert manager.post(f"{url}/reject", {}, format="json").json()["error"]["fields"] == {"reason": ["required"]}
    assert (
        manager.post(f"{url}/reject", {"reason": "Boxes were opened"}, format="json").json()["return_status"]
        == "rejected"
    )
    assert manager.post(f"{url}/approve").status_code == 409
    assert staff("customer_support").get(f"{ADMIN}/returns", {"status": "rejected"}).json()["count"] == 1
