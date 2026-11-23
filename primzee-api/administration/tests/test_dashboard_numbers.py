"""The dashboard's sums, checked on a known set of orders around Doha midnight (the shop's day)."""

from datetime import date, datetime, timedelta
from decimal import Decimal
from unittest import mock
from zoneinfo import ZoneInfo

import pytest
from django.utils import timezone as tz

from administration.tests.test_admin_orders import client_for, staff
from identity.models import User
from orders.models import Order
from orders.tests.test_orders import guest_with_bag, place
from payments.models import GiftCard, Payment, Refund
from wallet.models import WalletLot

pytestmark = pytest.mark.django_db
DOHA = ZoneInfo("Asia/Qatar")
NOW = datetime(2026, 11, 21, 10, 0, tzinfo=DOHA)  # Saturday 10:00 in Doha (07:00 UTC)
D = Decimal


def cod_order() -> Order:
    """A cash-on-delivery order from one verified shopper (to pack, payment not collected yet)."""
    user, _ = User.objects.get_or_create(phone_number="+97455551234", defaults={"phone_verified_at": tz.now()})
    shopper = client_for(user)
    placed = place(shopper, guest_with_bag(shopper, 1), payment_method="cash_on_delivery")
    assert placed.status_code == 201, placed.json()
    return Order.objects.get(order_number=placed.json()["order_number"])


def sale(placed: datetime, total: str, phone: str, status: str = "delivered", refunds: tuple = ()) -> Order:
    order = cod_order()
    Order.objects.filter(pk=order.pk).update(
        placed_at=placed,
        order_status=status,
        customer_phone=phone,
        subtotal_amount=D(total),
        discount_amount=0,
        shipping_amount=0,
        tax_amount=0,
        total_amount=D(total),
    )
    payment = Payment.objects.get(order=order)
    Payment.objects.filter(pk=payment.pk).update(amount=D(total), payment_status="captured")
    for amount, refund_status in refunds:
        Refund.objects.create(order=order, payment=payment, refund_amount=D(amount), refund_status=refund_status)
    return order


def doha(day_offset: int, hour: int, minute: int = 0) -> datetime:
    return (NOW + timedelta(days=day_offset)).replace(hour=hour, minute=minute)


def test_dashboard_sums_are_net_like_for_like_and_follow_the_doha_day(api):
    admin = staff("super_admin")
    sale(doha(0, 9), "100", "+97450000001")
    sale(doha(0, 0, 30), "200", "+97450000003", status="paid")  # 21:30 UTC yesterday: still today in Doha
    sale(doha(0, 6), "80", "+97450000004", status="returned", refunds=(("80", "succeeded"),))  # stays, nets to 0
    sale(doha(0, 5), "120", "+97450000005", refunds=(("20", "requested"),))  # approved refund: owed, taken off
    sale(doha(0, 4), "60", "+97450000006", refunds=(("60", "failed"),))  # a failed refund gave nothing back
    sale(doha(0, 8), "999", "+97450000007", status="cancelled")
    sale(doha(0, 7), "500", "+97450000008", status="pending_payment")
    sale(doha(-1, 8), "50", "+97450000001")  # yesterday before 10:00: the like-for-like comparison
    sale(doha(-1, 15), "70", "+97450000002")  # yesterday after 10:00: in yesterday's bars, not the comparison

    with mock.patch("django.utils.timezone.now", return_value=NOW):
        today = admin.get("/api/v1/admin/dashboard", {"days": 1}).json()
        week = admin.get("/api/v1/admin/dashboard", {"days": 7}).json()

    c, p = today["current"], today["previous"]
    assert c["orders"] == 5 and c["cancelled"] == 1  # the unpaid and cancelled orders aren't sales
    assert D(c["revenue"]) == D("460") and D(c["refunded"]) == D("100")  # 560 of orders less 80 + 20 refunded
    assert D(c["average_order"]) == D("112")  # basket value before refunds: 560 / 5
    assert c["new_customers"] == 4  # +97450000001 first bought yesterday
    assert D(c["on_the_way"]) == D("200")  # the paid order isn't delivered yet: Accounts books it on delivery
    assert (p["orders"], D(p["revenue"]), p["new_customers"]) == (1, D("50"), 1)  # yesterday up to 10:00 only

    hours = {h["at"]: h for h in today["series"]}
    assert D(hours["00:00"]["revenue"]) == D("200") and D(hours["06:00"]["revenue"]) == D("0")
    assert sum(D(h["revenue"]) for h in today["series"]) == D(c["revenue"])  # the bars add up to Sales
    assert sum(h["orders"] for h in today["series"]) == c["orders"]
    assert D(hours["15:00"]["previous_revenue"]) == D("70")  # yesterday's chart line is the whole day

    assert sum(D(x["revenue"]) for x in week["series"]) == D(week["current"]["revenue"]) == D("580")
    paid = sum(D(x["amount"]) for x in week["payments"])
    assert paid == D(week["current"]["revenue"]) + D(week["current"]["refunded"])  # how the orders were paid
    assert sum(D(x["amount"]) for x in week["delivery"]) == D(week["current"]["revenue"])


def test_money_owed_leaves_out_expired_credit_and_counts_cash_still_to_collect(api):
    admin = staff("super_admin")
    buyer = User.objects.create_user(email="buyer@example.com")
    card = {"purchaser_name": "A", "purchaser_email": "a@example.com", "recipient_name": "B"}
    for code, balance, expires in [("PRZG-1", "30", date(2027, 1, 1)), ("PRZG-2", "40", date(2026, 11, 20))]:
        GiftCard.objects.create(
            code=code,
            initial_amount=D(balance),
            balance_amount=D(balance),
            card_status="active",
            recipient_email="b@example.com",
            send_on=date(2026, 11, 1),
            expires_on=expires,
            **card,
        )
    for balance, expires in [("25", date(2026, 12, 31)), ("15", date(2026, 11, 20))]:
        WalletLot.objects.create(
            user=buyer, source="promo", initial_amount=D(balance), balance_amount=D(balance), expires_on=expires
        )
    waiting = cod_order()  # cash on delivery, not delivered yet
    delivered = cod_order()
    Order.objects.filter(pk=delivered.pk).update(order_status="delivered")
    Payment.objects.filter(order=delivered).update(payment_status="captured")

    with mock.patch("django.utils.timezone.now", return_value=NOW):
        held = admin.get("/api/v1/admin/dashboard", {"days": 7}).json()["money_held"]
    assert D(held["gift_cards"]) == D("30") and D(held["wallets"]) == D("25")  # expired yesterday: not owed
    assert D(held["cash_to_collect"]) == waiting.total_amount
