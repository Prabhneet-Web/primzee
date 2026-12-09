"""Rewards points: earned once an order can no longer be returned (tiers multiply), on what was kept; spent at
checkout, given back on cancel; referral codes pay the referrer once their friend's first order is final."""

import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from administration.models import StoreSetting
from administration.tests.test_admin_orders import client_for, cod_order, staff
from administration.tests.test_admin_returns import ADMIN, ask_return, delivered
from engagement.models import Notification
from identity.models import User
from orders import services
from orders.models import Order
from orders.tests.test_orders import guest_with_bag, place
from payments.models import Payment
from shipping.models import Shipment
from shopping import rewards
from shopping.models import PointsEntry, Promotion, RewardTier

pytestmark = pytest.mark.django_db


def final(order, days_ago: int = 15) -> int:
    """Delivered `days_ago` (the return window is 14 days), then the nightly job runs."""
    Shipment.objects.filter(order=order).update(delivered_at=timezone.now() - timedelta(days=days_ago))
    return rewards.finalize_due()


def quote(client, token, **body):
    return client.post("/api/v1/store/checkout/quote", body, format="json", HTTP_X_CART_TOKEN=token).json()


def test_points_are_earned_on_delivery_spent_at_checkout_and_given_back_on_cancel():
    order = cod_order()  # 2 boxes x QAR 135
    user, shopper = order.user, client_for(order.user)
    delivered(order)
    assert rewards.balance(user) == 0  # not while the boxes can still come back
    coming = shopper.get(f"/api/v1/store/orders/{order.order_number}").json()["points_on_the_way"]
    delivered_at = Shipment.objects.get(order=order).delivered_at
    assert delivered_at is not None
    window_end = timezone.localdate(delivered_at + timedelta(days=14))
    assert coming == {"points": 270, "on": (window_end + timedelta(days=1)).isoformat()}  # the night after
    assert shopper.get("/api/v1/store/me/rewards").json()["pending_points"] == 270
    assert final(order) == 1
    assert rewards.balance(user) == 270  # 1 point per QAR paid for the goods
    assert final(order) == 0 and rewards.balance(user) == 270  # an order earns once
    assert shopper.get(f"/api/v1/store/orders/{order.order_number}").json()["points_on_the_way"] is None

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
    assert rewards.balance(user) == 0
    assert rewards.pending(user)[0]["points"] == 540  # Gold: double points on QAR 270

    number = ask_return(api, order, placed["order_token"], quantity=1)
    assert final(order) == 0  # the window has passed, but a return is still open
    assert rewards.pending(user)[0]["on"] is None
    manager, finance = staff("order_manager"), staff("finance_manager")
    url = f"{ADMIN}/returns/{number}"
    manager.post(f"{url}/approve")
    item = manager.get(url).json()["items"][0]
    manager.post(f"{url}/receive", {"items": [{"id": item["id"], "item_condition": "unopened"}]}, format="json")
    assert finance.post(f"{url}/refund").json()["return_status"] == "refunded"
    assert final(order) == 1
    assert rewards.balance(user) == 270  # half the boxes kept, half the points: none handed out and taken back
    assert not PointsEntry.objects.filter(order=order, entry_type="reversed").exists()


def test_a_friends_first_order_pays_the_referrer_once():
    Promotion.objects.create(
        promotion_name="Friend 15%", promotion_type="percentage", discount_value=15, is_referral=True
    )
    layla = User.objects.create_user(email="layla@example.com", first_name="Layla")
    code = client_for(layla).get("/api/v1/store/me/rewards").json()["referral"]
    assert code["code"].startswith("LAYLA") and code["offer_value"] == "15.000" and code["friends"] == 0

    own = client_for(layla)
    token = guest_with_bag(own, 1)
    mine = own.post("/api/v1/store/cart/coupon", {"coupon_code": code["code"]}, format="json", HTTP_X_CART_TOKEN=token)
    assert mine.status_code == 400 and "own referral code" in mine.json()["error"]["message"]  # never kept on the bag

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
    assert rewards.balance(layla) == 0  # nor while it can still be returned
    final(order)
    assert rewards.balance(layla) == 500
    rewards.referral(order)
    assert PointsEntry.objects.filter(user=layla, entry_type="referral").count() == 1
    assert client_for(layla).get("/api/v1/store/me/rewards").json()["referral"]["friends"] == 1

    # A second order from the same friend gets no referral discount (first orders only).
    token = guest_with_bag(client, 1)
    again = client.post(
        "/api/v1/store/cart/coupon", {"coupon_code": code["code"]}, format="json", HTTP_X_CART_TOKEN=token
    )
    assert again.status_code == 400 and again.json()["error"]["message"]  # refused, and not kept on the bag


def test_the_nightly_job_never_pays_out_old_orders():
    old = cod_order()
    delivered(old)
    assert final(old, days_ago=60) == 0  # long past: switching rewards back on doesn't pay out history
    assert rewards.pending(old.user) == []


def test_an_order_that_earned_on_delivery_before_is_not_paid_again():
    order = cod_order()
    delivered(order)
    user = order.user
    assert user is not None
    PointsEntry.objects.create(user=user, points=270, entry_type="earned", order=order, note=order.order_number)
    assert final(order) == 0 and rewards.balance(user) == 270


def _points(user, points: int, days_ago: int, entry_type: str = "adjusted") -> None:
    row = PointsEntry.objects.create(user=user, points=points, entry_type=entry_type, note="test")
    PointsEntry.objects.filter(pk=row.pk).update(created_at=timezone.now() - timedelta(days=days_ago))


def test_points_expire_after_12_months_without_an_order():
    idle = User.objects.create_user(email="idle@example.com")
    _points(idle, 500, days_ago=400)  # last moved 13 months ago, never ordered
    negative = User.objects.create_user(email="owes@example.com")
    _points(negative, -50, days_ago=400)  # nothing to lose
    assert rewards.expire_due() == 1
    assert rewards.balance(idle) == 0 and rewards.balance(negative) == -50
    gone = PointsEntry.objects.get(user=idle, entry_type="expired")
    assert gone.points == -500
    assert rewards.expire_due() == 0  # once

    order = cod_order()  # a delivered order restarts the clock
    delivered(order)
    _points(order.user, 300, days_ago=400)
    Shipment.objects.filter(order=order).update(delivered_at=timezone.now() - timedelta(days=60))
    assert rewards.expires_on(order.user) == rewards._add_months(timezone.localdate() - timedelta(days=60), 12)
    assert rewards.expire_due() == 0 and rewards.balance(order.user) == 300


def test_points_never_expire_when_set_to_0():
    StoreSetting.objects.create(setting_key="points_expiry_months", setting_value=0)
    idle = User.objects.create_user(email="idle@example.com")
    _points(idle, 500, days_ago=800)
    assert rewards.expires_on(idle) is None and rewards.expire_due() == 0


def test_a_reminder_goes_30_days_before_points_expire():
    soon = timezone.localdate() + timedelta(days=30)
    last = rewards._add_months(soon, -12)
    mona = User.objects.create_user(email="mona@example.com", first_name="Mona")
    _points(mona, 750, days_ago=(timezone.localdate() - last).days)
    later = User.objects.create_user(email="later@example.com")
    _points(later, 750, days_ago=10)
    assert rewards.expires_on(mona) == soon
    assert rewards.remind_expiring() == 1
    note = Notification.objects.get(template_code="points.expiring")
    assert note.user == mona and note.payload["points"] == "750" and note.payload["value"] == "QAR 15.00"
    response = client_for(mona).get("/api/v1/store/me/rewards").json()
    assert response["expires_on"] == soon.isoformat()


def test_shortening_the_expiry_never_takes_points_before_a_reminder():
    idle = User.objects.create_user(email="idle@example.com")
    _points(idle, 500, days_ago=400)
    setting = StoreSetting.objects.create(setting_key="points_expiry_months", setting_value=3)  # changed today
    assert rewards.expire_due() == 0  # not tonight
    StoreSetting.objects.filter(pk=setting.pk).update(updated_at=timezone.now() - timedelta(days=1))
    assert rewards.remind_expiring() == 1  # a day after the change: 30 days' notice
    StoreSetting.objects.filter(pk=setting.pk).update(updated_at=timezone.now() - timedelta(days=40))
    assert rewards.expire_due() == 1 and rewards.balance(idle) == 0


def test_staff_taking_points_away_does_not_restart_the_clock():
    idle = User.objects.create_user(email="idle@example.com")
    _points(idle, 500, days_ago=400)
    _points(idle, -100, days_ago=5)  # staff took some back recently
    assert rewards.expire_due() == 1 and rewards.balance(idle) == 0
