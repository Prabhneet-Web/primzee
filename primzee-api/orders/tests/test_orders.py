import json
import threading
import uuid
from datetime import timedelta

import pytest
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient

from administration.models import StoreSetting
from core.errors import ApiError
from identity.models import User
from inventory.models import InventoryItem, InventoryReservation
from orders import services
from orders.models import Order
from payments.gateways import fake_sign
from payments.models import Payment, PaymentEvent, Refund
from shopping.models import Cart

pytestmark = pytest.mark.django_db
SKU = "PRZ-OLS-OLIVEGRE-M200-2"  # QAR 135
ADDRESS = {
    "recipient_name": "Layla H",
    "city": "Doha",
    "zone_number": "66",
    "street_number": "820",
    "building_number": "12",
}


def guest_with_bag(api, quantity=2, sku=SKU) -> str:
    response = api.post("/api/v1/store/cart/items", {"items": [{"sku_code": sku, "quantity": quantity}]}, format="json")
    assert response.status_code == 201, response.json()
    return response["X-Cart-Token"]


def place(api, token, key=None, **extra):
    body = {
        "phone_number": "5555 1234",
        "email": "Layla@Example.com",
        **ADDRESS,
        "shipping_method_code": "standard",
        "payment_method": "card",
        "accept_terms": True,
        **extra,
    }
    return api.post(
        "/api/v1/store/orders",
        body,
        format="json",
        HTTP_X_CART_TOKEN=token,
        HTTP_IDEMPOTENCY_KEY=key or str(uuid.uuid4()),
    )


def reserved(sku=SKU) -> int:
    return InventoryItem.objects.get(sku__sku_code=sku).quantity_reserved


def webhook(api, payment: Payment, kind: str, event_id: str = "evt_1"):
    body = json.dumps({"id": event_id, "type": kind, "reference": payment.provider_payment_reference}).encode()
    return api.post(
        "/api/v1/webhooks/payments/fake", body, content_type="application/json", HTTP_X_FAKE_SIGNATURE=fake_sign(body)
    )


def test_card_order_is_paid_only_by_a_verified_webhook(api):
    token = guest_with_bag(api)
    placed = place(api, token)
    assert placed.status_code == 201, placed.json()
    order = placed.json()
    assert order["order_status"] == "pending_payment" and order["total"] == "270.000" and reserved() == 2
    assert Cart.objects.get(cart_token=token).cart_status == "converted"

    start = api.post(
        f"/api/v1/store/orders/{order['order_number']}/payments",
        {"payment_method": "card", "return_url": "http://localhost:3000/en/order/x"},
        format="json",
        HTTP_X_ORDER_TOKEN=order["order_token"],
    )
    assert "/webhooks/payments/fake/checkout?ref=fake_" in start.json()["redirect_url"]
    payment = Payment.objects.get(order__order_number=order["order_number"])

    forged = api.post(
        "/api/v1/webhooks/payments/fake",
        json.dumps({"id": "x", "type": "captured", "reference": "r"}),
        content_type="application/json",
        HTTP_X_FAKE_SIGNATURE="nope",
    )
    assert forged.status_code == 400

    assert webhook(api, payment, "captured").status_code == 200
    assert webhook(api, payment, "captured").status_code == 200  # replayed: harmless
    row = Order.objects.get(order_number=order["order_number"])
    assert (row.order_status, row.payment_status) == ("processing", "paid")
    assert PaymentEvent.objects.count() == 1
    assert InventoryReservation.objects.get(order=row).reservation_status == "committed"
    assert [h.to_status for h in row.status_history.order_by("pk")] == ["pending_payment", "paid", "processing"]


def test_a_retried_submit_returns_the_same_order(api):
    token = guest_with_bag(api)
    key = str(uuid.uuid4())
    first, again = place(api, token, key), place(api, token, key)
    assert first.status_code == 201 and again.status_code == 200
    assert first.json()["order_number"] == again.json()["order_number"] and Order.objects.count() == 1
    assert place(api, token).status_code == 400  # a new key: the bag is already ordered (empty cart)


def test_failed_payment_releases_stock(api):
    order = place(api, guest_with_bag(api)).json()
    api.post(
        f"/api/v1/store/orders/{order['order_number']}/payments",
        {"payment_method": "card", "return_url": "http://localhost:3000/x"},
        format="json",
        HTTP_X_ORDER_TOKEN=order["order_token"],
    )
    webhook(api, Payment.objects.get(), "failed")
    assert Order.objects.get().order_status == "payment_failed" and reserved() == 0


def test_unpaid_orders_expire_and_give_stock_back(api):
    place(api, guest_with_bag(api))
    InventoryReservation.objects.update(expires_at=timezone.now() - timedelta(minutes=1))
    assert services.expire_unpaid() == 1
    assert Order.objects.get().order_status == "cancelled" and reserved() == 0


def test_payment_after_expiry_is_refunded(api):
    order = place(api, guest_with_bag(api)).json()
    api.post(
        f"/api/v1/store/orders/{order['order_number']}/payments",
        {"payment_method": "card", "return_url": "http://localhost:3000/x"},
        format="json",
        HTTP_X_ORDER_TOKEN=order["order_token"],
    )
    InventoryReservation.objects.update(expires_at=timezone.now() - timedelta(minutes=1))
    services.expire_unpaid()
    webhook(api, Payment.objects.get(), "captured")
    assert (
        Order.objects.get().order_status == "cancelled"
        and Refund.objects.get().refund_amount == Payment.objects.get().amount
    )


def test_cod_needs_a_whatsapp_verified_phone(api):
    response = place(api, guest_with_bag(api), payment_method="cash_on_delivery")
    assert response.status_code == 403 and response.json()["error"]["code"] == "phone_not_verified"
    user = User.objects.create_user(phone_number="+97455551234", phone_verified_at=timezone.now())
    shopper = APIClient(HTTP_X_CLIENT="primzee-app/1.0.0 (ios)")
    shopper.force_authenticate(user)
    order = place(shopper, guest_with_bag(shopper), payment_method="cash_on_delivery").json()
    assert (order["order_status"], order["payment_method"]) == ("processing", "cash_on_delivery")
    assert InventoryReservation.objects.get().reservation_status == "committed"


def test_every_order_needs_a_whatsapp_verified_phone_while_the_setting_is_on(api):
    StoreSetting.objects.create(setting_key="verify_phone_for_orders", setting_value=True)
    # A guest (or a mistyped number) can't place a card order: the number must be confirmed first.
    refused = place(api, guest_with_bag(api))
    error = refused.json()["error"]
    assert (
        refused.status_code == 403
        and error["code"] == "phone_not_verified"
        and "phone_number" in error["field_messages"]
    )
    user = User.objects.create_user(phone_number="+97455551234", phone_verified_at=timezone.now())
    shopper = APIClient(HTTP_X_CLIENT="primzee-app/1.0.0 (ios)")
    shopper.force_authenticate(user)
    # Verified, but the order is for another number: refused too.
    other = place(shopper, guest_with_bag(shopper), phone_number="+97455559999")
    assert other.status_code == 403 and other.json()["error"]["code"] == "phone_not_verified"
    placed = place(shopper, guest_with_bag(shopper))
    assert placed.status_code == 201 and Order.objects.count() == 1
    # Switched off in Admin (WhatsApp down): card orders go through; cash on delivery still asks.
    StoreSetting.objects.filter(setting_key="verify_phone_for_orders").update(setting_value=False)
    assert place(APIClient(), guest_with_bag(APIClient())).status_code == 201
    cod = place(APIClient(), guest_with_bag(APIClient()), payment_method="cash_on_delivery")
    assert cod.status_code == 403


def test_first_order_coupon_cannot_be_reused_by_the_same_phone(api):
    token = guest_with_bag(api)
    api.post("/api/v1/store/cart/coupon", {"coupon_code": "PRIMZEE10"}, format="json", HTTP_X_CART_TOKEN=token)
    assert place(api, token).json()["discount"] == "27.000"
    token = guest_with_bag(APIClient())
    APIClient().post("/api/v1/store/cart/coupon", {"coupon_code": "PRIMZEE10"}, format="json", HTTP_X_CART_TOKEN=token)
    again = place(APIClient(), token)
    assert again.status_code == 400 and again.json()["error"]["code"] == "coupon_invalid"


def test_orders_are_private_lookup_needs_the_phone(api):
    order = place(api, guest_with_bag(api)).json()
    number = order["order_number"]
    assert APIClient().get(f"/api/v1/store/orders/{number}").status_code == 404
    assert APIClient().get(f"/api/v1/store/orders/{number}", HTTP_X_ORDER_TOKEN=order["order_token"]).status_code == 200
    wrong = APIClient().post(
        "/api/v1/store/order-lookup", {"order_number": number, "phone_number": "55550000"}, format="json"
    )
    assert wrong.status_code == 404
    right = APIClient().post(
        "/api/v1/store/order-lookup", {"order_number": number.lower(), "phone_number": "55551234"}, format="json"
    )
    assert right.status_code == 200 and right.json()["order_token"]


def test_shopper_cancels_before_packing_but_not_after(api):
    order = place(api, guest_with_bag(api)).json()
    cancel = api.post(
        f"/api/v1/store/orders/{order['order_number']}/cancel",
        {},
        format="json",
        HTTP_X_ORDER_TOKEN=order["order_token"],
    )
    assert cancel.json()["order_status"] == "cancelled" and reserved() == 0
    with pytest.raises(ApiError) as refused:
        services.transition(Order.objects.get(), "shipped")
    assert refused.value.code == "invalid_transition"


def test_payment_return_url_must_be_ours(api):
    order = place(api, guest_with_bag(api)).json()
    response = api.post(
        f"/api/v1/store/orders/{order['order_number']}/payments",
        {"payment_method": "card", "return_url": "https://evil.example/steal"},
        format="json",
        HTTP_X_ORDER_TOKEN=order["order_token"],
    )
    assert response.status_code == 400 and response.json()["error"]["code"] == "invalid_return_url"


def test_confirmation_email_is_sent_after_commit(api, mailoutbox, django_capture_on_commit_callbacks):
    with django_capture_on_commit_callbacks(execute=True):
        order = place(api, guest_with_bag(api)).json()
    assert mailoutbox[-1].to == ["layla@example.com"] and order["order_number"] in mailoutbox[-1].subject


@pytest.mark.django_db(transaction=True)
def test_two_shoppers_cannot_buy_the_last_box():
    from django.core.management import call_command
    from django.test import override_settings

    with override_settings(DEBUG=True):
        call_command("seed_demo", stdout=open("/dev/null", "w"))  # noqa: SIM115 (transactional tests start empty)
    InventoryItem.objects.filter(sku__sku_code=SKU).update(quantity_on_hand=1)
    tokens = [guest_with_bag(APIClient(), quantity=1) for _ in range(2)]
    results: list[int] = []
    barrier = threading.Barrier(2)

    def buy(token):
        barrier.wait()
        try:
            results.append(place(APIClient(), token).status_code)
        finally:
            connection.close()

    threads = [threading.Thread(target=buy, args=(t,)) for t in tokens]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    item = InventoryItem.objects.get(sku__sku_code=SKU)
    assert sorted(results) == [201, 409] and item.quantity_reserved == 1 <= item.quantity_on_hand
