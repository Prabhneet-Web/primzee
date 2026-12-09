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
from orders.tests.test_checkout_edges import member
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


BODY = {
    "amount": 200,
    "recipient_name": "Huda",
    "recipient_email": "",
    "send_on": str(today()),
    "purchaser_name": "Sara",
    "payment_method": "card",
    "return_url": "http://localhost:3000/en/gift-cards/thanks",
}


def test_a_card_is_bought_activated_by_the_webhook_and_emailed(api, mailoutbox, django_capture_on_commit_callbacks):
    _, buyer = member("+97455571001")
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
    assert buyer.post("/api/v1/store/gift-cards", {**body, "amount": 150}, format="json").status_code == 400
    bought = buyer.post("/api/v1/store/gift-cards", body, format="json")
    assert bought.status_code == 201, bought.json()
    status = lambda: buyer.get(f"/api/v1/store/gift-cards/purchases/{bought.json()['purchase_token']}").json()  # noqa: E731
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
    assert status()["code"] == card.code  # the buyer sees it too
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


def test_only_a_signed_in_shopper_buys_a_card(api):
    refused = api.post("/api/v1/store/gift-cards", BODY, format="json")
    assert refused.status_code == 401 and not GiftCard.objects.exists()


def test_without_their_email_the_buyer_gets_the_code_to_pass_on(api, mailoutbox, django_capture_on_commit_callbacks):
    user, buyer = member("+97455571002")
    user.email = "sara@example.com"
    user.save(update_fields=["email"])
    later = str(today() + timedelta(days=30))
    token = buyer.post("/api/v1/store/gift-cards", {**BODY, "send_on": later}, format="json").json()["purchase_token"]
    card = GiftCard.objects.get()
    assert card.send_on == today() and card.purchaser_email == "sara@example.com"  # nothing waits for a day
    with django_capture_on_commit_callbacks(execute=True):
        webhook(api, card.purchase_payments.get(), "captured")
    assert buyer.get(f"/api/v1/store/gift-cards/purchases/{token}").json()["code"] == card.code
    _, other = member("+97455571003")
    for stranger in (api, other):  # the token alone never shows the code
        assert stranger.get(f"/api/v1/store/gift-cards/purchases/{token}").json()["code"] is None
    [ready] = mailoutbox
    assert ready.to == ["sara@example.com"] and card.code in ready.body and "tab=gift-cards" in ready.body
    [mine] = buyer.get("/api/v1/store/me/gift-cards").json()
    assert mine["code"] == card.code and mine["state"] == "active" and mine["balance_amount"] == "200.000"
    assert other.get("/api/v1/store/me/gift-cards").json() == []
    assert api.get("/api/v1/store/me/gift-cards").status_code == 401
    card.balance_amount = 0
    card.save(update_fields=["balance_amount"])
    assert buyer.get("/api/v1/store/me/gift-cards").json()[0]["state"] == "used_up"


def test_staff_cant_email_a_card_that_has_no_recipient_email():
    card = active_card()
    GiftCard.objects.filter(pk=card.pk).update(recipient_email="")
    refused = staff("super_admin").post(f"/api/v1/admin/gift-cards/{card.pk}/resend")
    assert refused.status_code == 400 and refused.json()["error"]["code"] == "no_recipient_email"
