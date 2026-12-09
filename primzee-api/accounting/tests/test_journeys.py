"""Real shop journeys, start to finish through the API, and after each the books agree with the shop's own records:
gift cards bought and voided, wallet credit given and spent, cash on delivery returned and refunded by bank, stock
costed, sold and written off."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from accounting import ledger
from accounting.tests.test_ledger import books_now, moved, reconciled
from administration.tests.test_admin_orders import cod_order, staff
from administration.tests.test_admin_returns import ADMIN, ask_return, delivered
from inventory.models import InventoryLot
from orders import services
from orders.models import Order
from orders.tests.test_checkout_edges import member
from orders.tests.test_orders import SKU, guest_with_bag, place, webhook
from payments.models import GiftCard, Payment
from wallet.tests.test_wallet import shopper

pytestmark = pytest.mark.django_db
D = Decimal


def test_gift_card_bought_spent_and_voided(api):
    reconciled()
    today = timezone.localdate()
    body = {
        "amount": 200,
        "recipient_name": "Huda",
        "recipient_email": "huda@example.com",
        "send_on": str(today),
        "purchaser_name": "Sara",
        "purchaser_email": "sara@example.com",
        "payment_method": "card",
        "return_url": "http://localhost:3000/en/gift-cards/thanks",
    }
    _, buyer = member("+97455571004")  # only a signed-in shopper buys one
    assert buyer.post("/api/v1/store/gift-cards", body, format="json").status_code == 201
    card = GiftCard.objects.get(recipient_email="huda@example.com")
    before = books_now()
    assert webhook(api, card.purchase_payments.get(), "captured").status_code == 200
    after = books_now()
    assert moved(before, after, "2100") == D("-200") and moved(before, after, "1100") == D("200")
    reconciled()

    # Half of it pays an order; the rest is cancelled by finance and kept (breakage).
    card.refresh_from_db()
    token = guest_with_bag(api, quantity=1)  # QAR 135 + delivery
    placed = place(api, token, gift_card_code=card.code, payment_method="card")
    assert placed.status_code == 201, placed.json()
    reconciled()
    voided = staff("finance_manager", "void@example.com").post(f"{ADMIN}/gift-cards/{card.pk}/void")
    assert voided.status_code == 200
    reconciled()
    assert books_now().get("4200", D(0)) < 0  # the balance kept is income


def test_wallet_credit_given_spent_and_given_back(api):
    user, client = shopper("+97455550303")
    finance = staff("finance_manager", "credit@example.com")
    added = finance.post(f"{ADMIN}/customers/{user.pk}/wallet", {"amount": "300", "note": "Sorry"}, format="json")
    assert added.status_code == 200, added.json()
    assert books_now().get("6025") == D("300")  # store credit given is a cost
    reconciled()
    placed = place(client, guest_with_bag(client), use_wallet="100", phone_number="5555 0303")
    assert placed.status_code == 201, placed.json()
    reconciled()
    order = Order.objects.get(order_number=placed.json()["order_number"])
    services.cancel(order, reason="changed mind")
    reconciled()


def test_cash_on_delivery_returned_and_refunded_by_bank_leaves_the_cash_with_the_courier(api):
    order = cod_order()
    delivered(order)
    number = ask_return(api, order, services.order_token(order), quantity=2)
    url = f"{ADMIN}/returns/{number}"
    manager, finance = staff("order_manager", "om@example.com"), staff("finance_manager", "fm@example.com")
    manager.post(f"{url}/approve")
    item = manager.get(url).json()["items"][0]
    manager.post(f"{url}/receive", {"items": [{"id": item["id"], "item_condition": "unopened"}]}, format="json")
    refund = finance.post(f"{url}/refund").json()["refunds"][0]
    finance.post(f"{ADMIN}/refunds/{refund['id']}/confirm", {"provider_refund_reference": "QNB-1"}, format="json")
    payment = Payment.objects.get(order=order, payment_method="cash_on_delivery")
    # The customer was paid from the bank; the courier still has the cash and must still pay it over.
    held = [c["payment_id"] for c in finance.get(f"{ADMIN}/accounts/cod-outstanding").json()]
    assert payment.pk in held
    t = books_now()
    assert t["1110"] == order.total_amount and t["4020"] == order.total_amount
    reconciled()


def test_stock_costed_sold_and_written_off():
    admin = staff("super_admin", "stock@example.com")
    today = timezone.localdate()
    line = {"code": SKU, "quantity": 12, "lot_number": "JRN-1", "expiry_date": str(today + timedelta(days=500))}
    assert (
        admin.post(
            f"{ADMIN}/inventory/receipts", {"lines": [{**line, "unit_cost": "33.333"}]}, format="json"
        ).status_code
        == 201
    )
    assert (
        admin.post(f"{ADMIN}/inventory/receipts", {"lines": [{**line, "unit_cost": "41"}]}, format="json").status_code
        == 201
    )
    lot = InventoryLot.objects.get(lot_number="JRN-1")
    reasons = admin.get(f"{ADMIN}/inventory/{SKU}").json()["adjust_reasons"]
    down = {"lot_id": lot.pk, "quantity_delta": -3, "reason": reasons[0]["value"], "note": "Damaged"}
    assert admin.post(f"{ADMIN}/inventory/adjustments", down, format="json").status_code == 200
    assert books_now().get("5100", D(0)) > 0
    order = cod_order(quantity=2)
    delivered(order)
    reconciled()  # averaged costs still agree with batches x cost, to the dirham
    # Correcting the batch's cost re-values everything that came from it.
    assert admin.put(f"{ADMIN}/inventory/lots/{lot.pk}/cost", {"unit_cost": "30"}, format="json").status_code == 200
    reconciled()
    assert ledger.unsettled_orders(ledger.journal(None, today)) == []
