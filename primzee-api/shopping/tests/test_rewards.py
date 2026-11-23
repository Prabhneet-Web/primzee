"""Rewards points: earned on delivery (tiers multiply), spent at checkout, given back on cancel, taken back on
return; referral codes pay the referrer once their friend's first order is delivered."""

import uuid
from decimal import Decimal

import pytest
from django.utils import timezone

from administration.tests.test_admin_orders import client_for, cod_order, staff
from administration.tests.test_admin_returns import ADMIN, ask_return, delivered
from identity.models import User
from orders import services
from orders.models import Order
from orders.tests.test_orders import guest_with_bag, place
from payments.models import Payment
from shopping import rewards
from shopping.models import PointsEntry, Promotion, RewardTier

pytestmark = pytest.mark.django_db


def quote(client, token, **body):
    return client.post("/api/v1/store/checkout/quote", body, format="json", HTTP_X_CART_TOKEN=token).json()


def test_points_are_earned_on_delivery_spent_at_checkout_and_given_back_on_cancel():
    order = cod_order()  # 2 boxes x QAR 135
    user, shopper = order.user, client_for(order.user)
    delivered(order)
    assert rewards.balance(user) == 270  # 1 point per QAR paid for the goods
    rewards.earn(order)
    assert rewards.balance(user) == 270  # an order earns once

    token = guest_with_bag(shopper, 1)
    assert quote(shopper, token, use_points=100)["points_error"] == "Use at least 250 points at a time."
    offered = quote(shopper, token, use_points=270)
    assert offered["rewards"]["balance"] == 270
    assert offered["points_used"] == 270 and offered["points_discount"] == "5.400"  # 270 x QAR 0.02
    assert offered["total"] == "129.600"

    placed = place(shopper, token, payment_method="cash_on_delivery", use_points=270)
    assert placed.status_code == 201, placed.json()
    assert placed.json()["points_redeemed"] == 270 and placed.json()["discount"] == "5.400"
    assert rewards.balance(user) == 0
    again = place(shopper, guest_with_bag(shopper, 1), payment_method="cash_on_delivery", use_points=270)
    assert again.status_code == 400 and again.json()["error"]["code"] == "points_unavailable"  # already spent

    services.cancel(Order.objects.get(order_number=placed.json()["order_number"]), reason="changed my mind")
    assert rewards.balance(user) == 270  # the points come back


def test_tiers_multiply_and_returns_take_points_back(api):
    RewardTier.objects.create(tier_name="Gold", min_spend_12m=100, earn_multiplier=Decimal("2"))
    user = User.objects.create_user(email="noor@example.com", first_name="Noor")
    shopper = client_for(user)
    placed = place(shopper, guest_with_bag(shopper)).json()
    order = Order.objects.get(order_number=placed["order_number"])
    Payment.objects.create(
        order=order,
        payment_provider="fake",
        payment_method="card",
        amount=order.total_amount,
        currency_code="QAR",
        payment_status="captured",
        idempotency_key=uuid.uuid4(),
        captured_at=timezone.now(),
    )
    services.mark_paid(order)
    delivered(order)
    assert rewards.balance(user) == 540  # Gold: double points on QAR 270

    number = ask_return(api, order, placed["order_token"], quantity=1)
    manager, finance = staff("order_manager"), staff("finance_manager")
    url = f"{ADMIN}/returns/{number}"
    manager.post(f"{url}/approve")
    item = manager.get(url).json()["items"][0]
    manager.post(f"{url}/receive", {"items": [{"id": item["id"], "item_condition": "unopened"}]}, format="json")
    assert finance.post(f"{url}/refund").json()["return_status"] == "refunded"
    assert rewards.balance(user) == 270  # half the boxes back, half the points


def test_a_friends_first_order_pays_the_referrer_once():
    Promotion.objects.create(
        promotion_name="Friend 15%", promotion_type="percentage", discount_value=15, is_referral=True
    )
    layla = User.objects.create_user(email="layla@example.com", first_name="Layla")
    code = client_for(layla).get("/api/v1/store/me/rewards").json()["referral"]
    assert code["code"].startswith("LAYLA") and code["offer_value"] == "15.000" and code["friends"] == 0

    own = client_for(layla)
    token = guest_with_bag(own, 1)
    own.post("/api/v1/store/cart/coupon", {"coupon_code": code["code"]}, format="json", HTTP_X_CART_TOKEN=token)
    assert "own referral code" in quote(own, token)["coupon_error"]

    buyer = User.objects.create_user(phone_number="+97455559999", phone_verified_at=timezone.now())
    client = client_for(buyer)
    token = guest_with_bag(client, 2)
    client.post("/api/v1/store/cart/coupon", {"coupon_code": code["code"]}, format="json", HTTP_X_CART_TOKEN=token)
    placed = place(client, token, payment_method="cash_on_delivery", phone_number="5555 9999")
    assert placed.status_code == 201, placed.json()
    assert placed.json()["discount"] == "40.500"  # 15% of QAR 270
    order = Order.objects.get(order_number=placed.json()["order_number"])
    assert rewards.balance(layla) == 0  # not until it's delivered
    delivered(order)
    assert rewards.balance(layla) == 500
    rewards.referral(order)
    assert PointsEntry.objects.filter(user=layla, entry_type="referral").count() == 1
    assert client_for(layla).get("/api/v1/store/me/rewards").json()["referral"]["friends"] == 1

    # A second order from the same friend gets no referral discount (first orders only).
    token = guest_with_bag(client, 1)
    client.post("/api/v1/store/cart/coupon", {"coupon_code": code["code"]}, format="json", HTTP_X_CART_TOKEN=token)
    assert quote(client, token)["coupon_error"]
