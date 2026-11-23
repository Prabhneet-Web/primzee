"""Gift cards: bought by card (active only once the gateway confirms), emailed, spent at checkout in part or in
full, given back on cancel, refunded onto the card for returns, and voided by finance."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from administration.tests.test_admin_orders import client_for, staff
from administration.tests.test_admin_returns import ADMIN, ask_return, delivered
from identity.models import User
from orders import services
from orders.models import Order
from orders.tests.test_orders import guest_with_bag, place, webhook
from payments.giftcards import today
from payments.models import GiftCard, Payment

pytestmark = pytest.mark.django_db


def active_card(amount=500) -> GiftCard:
    card = GiftCard.objects.create(
        code="PRZG-TEST-CARD-0001",
        initial_amount=amount,
        balance_amount=amount,
        card_status="active",
        purchaser_name="Sara",
        purchaser_email="sara@example.com",
        recipient_name="Huda",
        recipient_email="huda@example.com",
        send_on=today(),
        expires_on=today() + timedelta(days=365),
    )
    return card


def test_a_card_is_bought_activated_by_the_webhook_and_emailed(api, mailoutbox, django_capture_on_commit_callbacks):
    body = {
        "amount": 200,
        "recipient_name": "Huda",
        "recipient_email": "Huda@Example.com",
        "gift_message": "Happy birthday!",
        "send_on": str(today()),
        "purchaser_name": "Sara",
        "purchaser_email": "sara@example.com",
        "payment_method": "card",
        "return_url": "http://localhost:3000/en/gift-cards/thanks",
    }
    assert api.post("/api/v1/store/gift-cards", {**body, "amount": 150}, format="json").status_code == 400
    bought = api.post("/api/v1/store/gift-cards", body, format="json")
    assert bought.status_code == 201, bought.json()
    status = lambda: api.get(f"/api/v1/store/gift-cards/purchases/{bought.json()['purchase_token']}").json()  # noqa: E731
    assert status()["card_status"] == "pending_payment"
    card = GiftCard.objects.get()
    assert (
        card.balance_amount == 0
        and api.post("/api/v1/store/gift-cards/balance", {"code": card.code}, format="json").status_code == 400
    )

    with django_capture_on_commit_callbacks(execute=True):
        assert webhook(api, card.purchase_payments.get(), "captured").status_code == 200
    assert status()["card_status"] == "active" and status()["sent"] is True
    card.refresh_from_db()
    assert card.balance_amount == 200 and card.expires_on is not None and card.expires_on > today()
    assert {m.to[0] for m in mailoutbox} == {"huda@example.com", "sara@example.com"}
    gift = next(m for m in mailoutbox if m.to == ["huda@example.com"])
    assert card.code in gift.body and "Happy birthday!" in gift.body
    checked = api.post("/api/v1/store/gift-cards/balance", {"code": card.code.lower().replace("-", " ")}, format="json")
    assert checked.status_code == 200 and checked.json()["balance"] == "200.000"


def test_part_paid_by_gift_card_the_rest_by_card(api):
    card = active_card(100)
    token = guest_with_bag(api)  # QAR 270
    quote = api.post(
        "/api/v1/store/checkout/quote", {"gift_card_code": card.code}, format="json", HTTP_X_CART_TOKEN=token
    ).json()
    assert quote["gift_card_amount"] == "100.000" and quote["amount_due"] == "170.000" and quote["total"] == "270.000"
    placed = place(api, token, gift_card_code=card.code)
    assert placed.status_code == 201, placed.json()
    order = placed.json()
    assert order["order_status"] == "pending_payment" and order["gift_card_amount"] == "100.000"
    card.refresh_from_db()
    assert card.balance_amount == 0
    session = api.post(
        f"/api/v1/store/orders/{order['order_number']}/payments",
        {"payment_method": "card", "return_url": "http://localhost:3000/en/order/x"},
        format="json",
        HTTP_X_ORDER_TOKEN=order["order_token"],
    )
    assert session.status_code == 200
    assert Payment.objects.get(order__order_number=order["order_number"], payment_method="card").amount == 170

    # It didn't get paid in time: the gift card gets its money back.
    services.cancel(Order.objects.get(order_number=order["order_number"]), reason="not paid")
    card.refresh_from_db()
    assert card.balance_amount == 100
    empty = place(api, guest_with_bag(api), gift_card_code="PRZG-NOPE-NOPE-NOPE")
    assert empty.status_code == 400 and empty.json()["error"]["code"] == "gift_card_unavailable"


def test_a_gift_card_can_pay_it_all_and_returns_go_back_on_it(api):
    card = active_card(500)
    user = User.objects.create_user(email="huda@example.com")
    shopper = client_for(user)
    placed = place(shopper, guest_with_bag(shopper), gift_card_code=card.code)
    assert placed.status_code == 201, placed.json()
    assert placed.json()["order_status"] == "processing" and placed.json()["payment_status"] == "paid"
    card.refresh_from_db()
    assert card.balance_amount == 230
    order = Order.objects.get(order_number=placed.json()["order_number"])
    delivered(order)

    number = ask_return(api, order, placed.json()["order_token"], quantity=1)
    manager, finance = staff("order_manager"), staff("finance_manager")
    url = f"{ADMIN}/returns/{number}"
    manager.post(f"{url}/approve")
    item = manager.get(url).json()["items"][0]
    manager.post(f"{url}/receive", {"items": [{"id": item["id"], "item_condition": "unopened"}]}, format="json")
    refunded = finance.post(f"{url}/refund").json()
    assert refunded["return_status"] == "refunded"
    card.refresh_from_db()
    assert card.balance_amount == 365  # QAR 135 back on the card


def test_cash_on_delivery_collects_only_what_the_card_left(api):
    card = active_card(100)
    shopper = client_for(User.objects.create_user(phone_number="+97455551234", phone_verified_at=timezone.now()))
    placed = place(shopper, guest_with_bag(shopper), payment_method="cash_on_delivery", gift_card_code=card.code)
    assert placed.status_code == 201, placed.json()
    cod = Payment.objects.get(order__order_number=placed.json()["order_number"], payment_method="cash_on_delivery")
    assert cod.amount == Decimal("170")


def test_finance_voids_a_card(api):
    card = active_card(300)
    assert staff("operations_manager").post(f"/api/v1/admin/gift-cards/{card.pk}/void").status_code == 403
    finance = staff("finance_manager")
    voided = finance.post(f"/api/v1/admin/gift-cards/{card.pk}/void").json()
    assert voided["card_status"] == "void" and voided["balance_amount"] == "0.000"
    assert [t["entry_type"] for t in voided["transactions"]] == ["voided"]
    listed = finance.get("/api/v1/admin/gift-cards")
    assert listed.status_code == 403 or listed.json()["outstanding"] == "0.000"
    gone = api.post("/api/v1/store/gift-cards/balance", {"code": card.code}, format="json")
    assert gone.status_code == 400 and "cancelled" in gone.json()["error"]["message"]
