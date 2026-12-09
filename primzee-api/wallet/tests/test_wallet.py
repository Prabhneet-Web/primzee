"""Wallet: lots spent in order (promo, goodwill, gift card, refund, top-up; soonest expiry first), paying at
checkout in part or in full, money back on cancel and returns, refunds the shopper sends to the wallet, codes,
the step-up check, card top-ups behind their switch, and the books always balancing."""

import threading
import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from django.db import connection
from django.db.models import Sum
from django.utils import timezone

from administration.models import StoreSetting
from administration.tests.test_admin_orders import client_for, staff
from administration.tests.test_admin_returns import ADMIN, ask_return, delivered
from core.errors import ApiError
from identity.account import erase
from identity.models import User
from orders import services as orders
from orders.models import Order
from orders.tests.test_orders import guest_with_bag, place, webhook
from payments.models import GiftCard, Payment, Refund
from shopping.models import Coupon, Promotion
from wallet import services as wallet
from wallet.models import WalletLot, WalletTransaction

pytestmark = pytest.mark.django_db


def shopper(phone="+97455550202"):
    user = User.objects.create_user(phone_number=phone, first_name="Mona", phone_verified_at=timezone.now())
    return user, client_for(user)


def books_balance():
    """Every lot's balance equals the sum of its transactions."""
    for lot in WalletLot.objects.all():
        total = lot.transactions.aggregate(n=Sum("amount"))["n"] or Decimal(0)
        assert lot.balance_amount == total, lot


def test_lots_are_spent_in_order_and_the_books_balance():
    user, _client = shopper()
    wallet.credit(user, "top_up", Decimal(100))
    wallet.credit(user, "refund", Decimal(40))
    later = wallet.credit(user, "promo", Decimal(10), expires_on=wallet.today() + timedelta(days=20))
    sooner = wallet.credit(user, "promo", Decimal(10), expires_on=wallet.today() + timedelta(days=5))
    wallet.credit(user, "goodwill", Decimal(25))
    assert wallet.balance(user) == 185

    used = wallet.take(user, Decimal(60), "spent")
    assert [(t.lot.source, t.amount) for t in used] == [
        ("promo", -10),  # the soonest-expiring promo first
        ("promo", -10),
        ("goodwill", -25),
        ("refund", -15),  # top-ups untouched: they're spent last
    ]
    assert used[0].lot == sooner and used[1].lot == later
    with pytest.raises(ApiError):
        wallet.take(user, Decimal(126), "spent")
    books_balance()


def test_part_by_wallet_rest_by_card_and_cancel_gives_it_back(api):
    user, client = shopper()
    promo = wallet.credit(user, "promo", Decimal(30), expires_on=wallet.today() + timedelta(days=3))
    wallet.credit(user, "refund", Decimal(70))
    token = guest_with_bag(client)  # QAR 270
    quote = client.post(
        "/api/v1/store/checkout/quote", {"use_wallet": "80"}, format="json", HTTP_X_CART_TOKEN=token
    ).json()
    assert quote["wallet_amount"] == "80.000" and quote["amount_due"] == "190.000"
    assert quote["wallet"]["balance"] == "100.000"
    placed = place(client, token, use_wallet="80", phone_number="5555 0202")
    assert placed.status_code == 201, placed.json()
    assert placed.json()["wallet_amount"] == "80.000" and placed.json()["order_status"] == "pending_payment"
    assert wallet.balance(user) == 20

    # Unpaid by card in time: the 80 goes back to the very lots it came from, with their dates.
    WalletLot.objects.filter(pk=promo.pk).update(expires_on=wallet.today() - timedelta(days=1))  # expired meanwhile
    orders.cancel(Order.objects.get(order_number=placed.json()["order_number"]), reason="not paid")
    assert wallet.balance(user) == 100
    regained = WalletLot.objects.get(user=user, source="goodwill")  # the expired promo's 30 came back as goodwill
    assert regained.balance_amount == 30 and regained.expires_on == wallet.today() + timedelta(days=7)
    books_balance()


def test_the_wallet_can_pay_it_all_and_returns_go_back_to_it(api):
    user, client = shopper()
    wallet.credit(user, "top_up", Decimal(300))
    placed = place(client, guest_with_bag(client), use_wallet="270", phone_number="5555 0202")
    assert placed.status_code == 201, placed.json()
    assert placed.json()["payment_status"] == "paid" and placed.json()["order_status"] == "processing"
    order = Order.objects.get(order_number=placed.json()["order_number"])
    delivered(order)
    number = ask_return(api, order, placed.json()["order_token"], quantity=1)
    manager, finance = staff("order_manager"), staff("finance_manager")
    url = f"{ADMIN}/returns/{number}"
    manager.post(f"{url}/approve")
    item = manager.get(url).json()["items"][0]
    manager.post(f"{url}/receive", {"items": [{"id": item["id"], "item_condition": "unopened"}]}, format="json")
    assert finance.post(f"{url}/refund").json()["return_status"] == "refunded"
    assert wallet.balance(user) == 30 + 135  # back on the top-up it came from
    books_balance()


def test_a_card_refund_can_go_to_the_wallet_instantly(api):
    user, client = shopper()
    placed = place(client, guest_with_bag(client), phone_number="5555 0202").json()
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
    orders.mark_paid(order)
    cancelled = client.post(f"/api/v1/store/orders/{order.order_number}/cancel", {"refund_to": "wallet"}, format="json")
    assert cancelled.status_code == 200, cancelled.json()
    assert wallet.balance(user) == 270  # no waiting for the bank
    (refund,) = cancelled.json()["refunds"]
    assert refund["refund_to"] == "wallet" and refund["refund_status"] == "succeeded"
    assert WalletLot.objects.get(user=user).source == "refund"


def test_gift_cards_and_promo_codes_become_credit(api):
    user, client = shopper()
    card = GiftCard.objects.create(
        code="PRZG-WALL-ETTE-ST01",
        initial_amount=200,
        balance_amount=200,
        card_status="active",
        purchaser_name="Sara",
        purchaser_email="sara@example.com",
        recipient_name="Mona",
        recipient_email="mona@example.com",
        send_on=wallet.today(),
        expires_on=wallet.today() + timedelta(days=200),
    )
    added = client.post("/api/v1/store/me/wallet/redeem", {"code": card.code.lower()}, format="json")
    assert added.status_code == 200 and added.json()["balance"] == "200.000"
    again = client.post("/api/v1/store/me/wallet/redeem", {"code": card.code}, format="json")
    assert again.status_code == 400  # used up: moved into the wallet once
    lot = WalletLot.objects.get(user=user, source="gift_card")
    assert lot.expires_on == card.expires_on

    promo = Promotion.objects.create(
        promotion_name="Ramadan credit", promotion_type="wallet_credit", discount_value=25, credit_expiry_days=14
    )
    Coupon.objects.create(promotion=promo, coupon_code="RAMADAN25", usage_limit_total=1)
    assert client.post("/api/v1/store/me/wallet/redeem", {"code": "ramadan25"}, format="json").status_code == 200
    assert WalletLot.objects.get(user=user, source="promo").expires_on == wallet.today() + timedelta(days=14)
    _other, other = shopper("+97455550303")
    assert other.post("/api/v1/store/me/wallet/redeem", {"code": "RAMADAN25"}, format="json").status_code == 400
    # A wallet-credit code isn't a checkout discount.
    token = guest_with_bag(client, 1)
    added = client.post(
        "/api/v1/store/cart/coupon", {"coupon_code": "RAMADAN25"}, format="json", HTTP_X_CART_TOKEN=token
    )
    assert added.status_code == 400 and "wallet" in added.json()["error"]["message"]  # never kept on the bag
    quote = client.post("/api/v1/store/checkout/quote", {}, format="json", HTTP_X_CART_TOKEN=token).json()
    assert quote["coupon_code"] is None and quote["discount"] == "0.000"
    statement = client.get("/api/v1/store/me/wallet/statement.csv")
    assert statement.status_code == 200 and b"RAMADAN" not in statement.content and b"gift_card" in statement.content


def test_big_wallet_payments_need_a_fresh_whatsapp_code(api):
    user, client = shopper()
    wallet.credit(user, "top_up", Decimal(1000))
    User.objects.filter(pk=user.pk).update(phone_verified_at=timezone.now() - timedelta(hours=1))
    client.force_authenticate(User.objects.get(pk=user.pk))
    token = guest_with_bag(client, 5)  # QAR 675, over the QAR 500 threshold
    quote = client.post(
        "/api/v1/store/checkout/quote", {"use_wallet": "675"}, format="json", HTTP_X_CART_TOKEN=token
    ).json()
    assert quote["wallet"]["step_up_needed"] is True
    refused = place(client, token, use_wallet="675", phone_number="5555 0202")
    assert refused.status_code == 403 and refused.json()["error"]["code"] == "wallet_verification_required"
    User.objects.filter(pk=user.pk).update(phone_verified_at=timezone.now())  # just verified by WhatsApp
    client.force_authenticate(User.objects.get(pk=user.pk))
    assert place(client, token, use_wallet="675", phone_number="5555 0202").status_code == 201


def test_top_ups_stay_off_until_switched_on_then_respect_their_limits(api):
    user, client = shopper()
    body = {"amount": "200", "payment_method": "card", "return_url": "http://localhost:3000/en/account"}
    off = client.post("/api/v1/store/me/wallet/top-ups", body, format="json")
    assert off.status_code == 400 and off.json()["error"]["code"] == "top_up_unavailable"

    StoreSetting.objects.create(setting_key="wallet_top_ups_enabled", setting_value=True)
    started = client.post("/api/v1/store/me/wallet/top-ups", body, format="json")
    assert started.status_code == 201, started.json()
    lot = WalletLot.objects.get(user=user, source="top_up")
    assert lot.lot_status == "pending" and wallet.balance(user) == 0
    payment = lot.top_up_payments.get()
    assert webhook(api, payment, "captured", "evt_top_1").status_code == 200
    assert webhook(api, payment, "captured", "evt_top_2").status_code == 200  # a repeat changes nothing
    assert wallet.balance(user) == 200
    status = client.get(f"/api/v1/store/me/wallet/top-ups/{started.json()['top_up_token']}").json()
    assert status["lot_status"] == "active"

    too_much = client.post("/api/v1/store/me/wallet/top-ups", {**body, "amount": "900"}, format="json")
    assert too_much.status_code == 400  # over today's QAR 1,000 limit

    # Finance pays back what's left; the account can then be erased.
    with pytest.raises(ApiError):
        erase(user)
    finance = staff("finance_manager")
    paid_back = finance.post(f"/api/v1/admin/wallet-lots/{lot.pk}/withdraw")
    assert paid_back.status_code == 200 and wallet.balance(user) == 0
    erase(user)
    books_balance()


def test_staff_add_and_remove_credit_with_a_reason(api):
    user, _client = shopper()
    finance = staff("finance_manager")
    url = f"/api/v1/admin/customers/{user.pk}/wallet"
    assert staff("customer_support").post(url, {"amount": "50", "note": "x"}, format="json").status_code == 403
    added = finance.post(url, {"amount": "50", "note": "Late delivery, sorry"}, format="json").json()
    assert added["balance"] == "50.000" and added["transactions"][0]["note"] == "Late delivery, sorry"
    removed = finance.post(url, {"amount": "-20", "note": "Added twice"}, format="json").json()
    assert removed["balance"] == "30.000"
    report = finance.get("/api/v1/admin/reports/wallet").json()
    assert next(r for r in report["rows"] if r["lot_source"] == "goodwill")["held"] == "30.000"
    books_balance()


@pytest.mark.django_db(transaction=True)
def test_two_spends_at_once_cannot_overdraw():
    user = User.objects.create_user(phone_number="+97455550404")
    wallet.credit(user, "refund", Decimal(150))
    results: list[str] = []
    barrier = threading.Barrier(2)

    def spend():
        from django.db import transaction

        barrier.wait()
        try:
            with transaction.atomic():
                wallet.take(user, Decimal(100), "spent")
            results.append("ok")
        except ApiError:
            results.append("refused")
        finally:
            connection.close()

    threads = [threading.Thread(target=spend) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(results) == ["ok", "refused"] and wallet.balance(user) == 50
    assert WalletTransaction.objects.filter(entry_type="spent").count() == 1


def _card_order_refunded_to_wallet(phone: str, local: str):
    """A signed-in shopper's card order, cancelled with the refund sent to the wallet: one refund lot of 270."""
    user, client = shopper(phone)
    placed = place(client, guest_with_bag(client), phone_number=local).json()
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
    orders.mark_paid(order)
    cancelled = client.post(f"/api/v1/store/orders/{order.order_number}/cancel", {"refund_to": "wallet"}, format="json")
    assert cancelled.status_code == 200, cancelled.json()
    return user, client, order, WalletLot.objects.get(user=user, source="refund")


def test_staff_take_back_only_what_primzee_gave():
    """Removing credit never touches the customer's own money (refunds, top-ups), and says how much can go."""
    user, _client = shopper("+97455550213")
    finance = staff("finance_manager", "take-back@example.com")
    url = f"/api/v1/admin/customers/{user.pk}/wallet"
    wallet.credit(user, "goodwill", Decimal(20))
    wallet.credit(user, "promo", Decimal(10), expires_on=wallet.today() + timedelta(days=30))
    wallet.credit(user, "refund", Decimal(100))
    wallet.credit(user, "top_up", Decimal(50))
    assert finance.get(url).json()["removable"] == "30.000"

    refused = finance.post(url, {"amount": "-31", "note": "Too much"}, format="json")
    error = refused.json()["error"]
    assert refused.status_code == 400 and error["code"] == "more_than_removable" and "amount" in error["fields"]
    assert "QAR 30.00" in error["message"]
    taken = finance.post(url, {"amount": "-30", "note": "Given twice"}, format="json").json()
    assert taken["balance"] == "150.000" and taken["removable"] == "0.000"
    left = dict(WalletLot.objects.filter(user=user).values_list("source", "balance_amount"))
    assert (left["refund"], left["top_up"], left["promo"], left["goodwill"]) == (100, 50, 0, 0)
    books_balance()


def test_refund_credit_is_paid_back_to_the_card_once_and_never_counts_as_a_second_refund(api):
    user, client, order, lot = _card_order_refunded_to_wallet("+97455550214", "5555 0214")
    finance = staff("finance_manager", "pay-back@example.com")
    seen = finance.get(f"/api/v1/admin/customers/{user.pk}/wallet").json()
    assert next(x for x in seen["lots"] if x["id"] == lot.pk)["can_pay_back"] is True
    payment_status = Payment.objects.get(order=order, payment_method="card").payment_status

    assert finance.post(f"{ADMIN}/wallet-lots/{lot.pk}/withdraw").status_code == 200
    assert wallet.balance(user) == 0
    back = Refund.objects.get(paid_back_from=lot)
    assert (back.payment.payment_method, back.order, back.refund_amount, back.refund_status) == (
        "card",
        order,
        270,
        "requested",
    )
    listed = next(r for r in finance.get(f"{ADMIN}/refunds").json() if r["id"] == back.pk)
    assert listed["paid_back"] is True and listed["order_number"] == order.order_number
    from accounting import ledger

    assert next(r for r in ledger.reconcile({"2200": Decimal(0)}) if r["account"] == "2200")["records"] == 270
    assert finance.post(f"{ADMIN}/refunds/{back.pk}/issue").status_code == 200  # finance sends it
    back.refresh_from_db()
    assert back.refund_status == "succeeded"

    again = finance.post(f"{ADMIN}/wallet-lots/{lot.pk}/withdraw")
    assert again.status_code == 409 and again.json()["error"]["code"] == "nothing_to_pay_back"
    # Not a second refund: the order shows one refund, the card payment's state is unchanged, and the books move the
    # money once from the wallet to the card.
    shown = client.get(f"/api/v1/store/orders/{order.order_number}").json()["refunds"]
    assert [r["refund_to"] for r in shown] == ["wallet"]
    assert Payment.objects.get(order=order, payment_method="card").payment_status == payment_status
    (entry,) = [e for e in ledger.journal(None, timezone.localdate()) if e.key == f"rf:{back.pk}"]
    assert sorted(entry.lines) == sorted([("2200", Decimal(270), Decimal(0)), ("1100", Decimal(0), Decimal(270))])
    books_balance()


def test_credit_primzee_gave_is_never_paid_out_as_money():
    user, _client = shopper("+97455550215")
    finance = staff("finance_manager", "no-cash-out@example.com")
    for source in ("goodwill", "promo"):
        lot = wallet.credit(user, source, Decimal(20), expires_on=wallet.today() + timedelta(days=30))
        refused = finance.post(f"{ADMIN}/wallet-lots/{lot.pk}/withdraw")
        assert refused.status_code == 409 and refused.json()["error"]["code"] == "cannot_pay_back"
    lots = finance.get(f"/api/v1/admin/customers/{user.pk}/wallet").json()["lots"]
    assert not any(x["can_pay_back"] for x in lots) and wallet.balance(user) == 40


def test_a_wallet_below_the_minimum_cannot_pay_until_it_reaches_it(api):
    StoreSetting.objects.create(setting_key="wallet_min_use", setting_value=20)
    user, client = shopper()
    wallet.credit(user, "refund", Decimal(10))
    token = guest_with_bag(client)  # QAR 270
    quote = client.post(
        "/api/v1/store/checkout/quote", {"use_wallet": "10"}, format="json", HTTP_X_CART_TOKEN=token
    ).json()
    assert quote["wallet"]["min_use"] == "20.000" and quote["wallet_amount"] == "0.000"
    assert "QAR 20.00" in quote["wallet_error"] and "QAR 10.00" in quote["wallet_error"]
    refused = place(client, token, use_wallet="10", phone_number="5555 0202")
    assert refused.status_code == 400 and refused.json()["error"]["code"] == "wallet_unavailable"
    assert client.get("/api/v1/store/me/wallet").json()["min_use"] == "20.000"

    wallet.credit(user, "goodwill", Decimal(10))  # now exactly the minimum: all of it can pay
    quote = client.post(
        "/api/v1/store/checkout/quote", {"use_wallet": "20"}, format="json", HTTP_X_CART_TOKEN=token
    ).json()
    assert quote["wallet_amount"] == "20.000" and quote["wallet_error"] == ""


def test_top_ups_kept_long_enough_earn_the_wallet_bonus_and_again_each_period():
    from accounting.ledger import journal

    user, _client = shopper()
    top_up = wallet.credit(user, "top_up", Decimal(200))
    wallet.credit(user, "refund", Decimal(100))  # only money added by card earns the bonus
    wallet.credit(user, "promo", Decimal(50), expires_on=wallet.today() + timedelta(days=90))
    assert wallet.pay_bonuses() == 0  # off (0%) by default

    StoreSetting.objects.create(setting_key="wallet_bonus_percent", setting_value=1.5)
    StoreSetting.objects.create(setting_key="wallet_bonus_days", setting_value=30)

    def held(days: int) -> None:
        WalletTransaction.objects.filter(lot=top_up).update(created_at=timezone.now() - timedelta(days=days))

    held(29)
    assert wallet.pay_bonuses() == 0  # not 30 days yet
    held(30)
    assert wallet.pay_bonuses() == 1
    bonus = WalletLot.objects.get(user=user, source="bonus")
    assert bonus.balance_amount == Decimal("3.00") and bonus.earned_on == top_up and bonus.expires_on is None
    assert wallet.pay_bonuses() == 0  # once per period, however often the job runs

    # A month later, again on what's still there; the bonus itself earns nothing.
    wallet.take(user, Decimal("306.33"), "spent")  # promo, bonus, refund first: 46.67 left on the top-up
    assert not bonus.bonuses.exists()
    WalletLot.objects.filter(pk=bonus.pk).update(created_at=timezone.now() - timedelta(days=30))
    assert wallet.pay_bonuses() == 1
    second = WalletLot.objects.filter(user=user, source="bonus").latest("pk")
    assert second.balance_amount == Decimal("0.70")  # 1.5% of 46.67, rounded down to the dirham
    assert "1.5%" in second.note

    memos = [e.memo for e in journal(None, wallet.today()) if e.kind == "store_credit"]
    assert memos.count("Store credit given (wallet bonus)") == 2
    books_balance()
