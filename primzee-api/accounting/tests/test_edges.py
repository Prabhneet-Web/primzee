"""Accounting edges (R3) and two money edges elsewhere: a delivery one second either side of Doha midnight at month
end, a period with nothing in it, a one-day period, bad date ranges, a spreadsheet formula hidden in a campaign name
(R10-02), and wallet credit on the day it expires (R11-03)."""

from datetime import date, datetime, timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from accounting import ledger
from accounting.tests.test_analytics import ACC, cod, deliver
from administration.tests.test_admin_orders import client_for, staff
from identity.models import User
from orders.models import OrderStatusHistory
from orders.tests.test_orders import guest_with_bag, place
from payments.models import Payment
from wallet import services as wallet

pytestmark = pytest.mark.django_db
D = Decimal


def doha(year: int, month: int, day: int, hour: int, minute: int, second: int) -> datetime:
    return timezone.make_aware(datetime(year, month, day, hour, minute, second))  # TIME_ZONE is Asia/Qatar


def delivered_at(order, when: datetime) -> None:
    """Moves the delivery (and the cash collected at the door) to `when`."""
    OrderStatusHistory.objects.filter(order=order, to_status="delivered").update(created_at=when)
    Payment.objects.filter(order=order).update(captured_at=when)


def test_r3_03_a_delivery_a_second_either_side_of_doha_midnight_lands_in_the_right_month():
    admin = staff("super_admin", "midnight@example.com")
    shopper = User.objects.create_user(phone_number="+97455551999", phone_verified_at=timezone.now())
    client = client_for(shopper)
    late, early = cod(client), cod(client)
    deliver(admin, late)
    deliver(admin, early)
    delivered_at(late, doha(2026, 10, 31, 23, 59, 59))
    delivered_at(early, doha(2026, 11, 1, 0, 0, 0))
    october = {e.key for e in ledger.journal(date(2026, 10, 1), date(2026, 10, 31))}
    november = {e.key for e in ledger.journal(date(2026, 11, 1), date(2026, 11, 30))}
    assert f"sale:{late.pk}" in october and f"sale:{late.pk}" not in november
    assert f"sale:{early.pk}" in november and f"sale:{early.pk}" not in october


REPORTS = [
    "overview",
    "trial-balance",
    "analytics/performance",
    "analytics/profit",
    "analytics/customers",
    "analytics/marketing",
    "analytics/operations",
]


def test_r3_04_a_period_with_nothing_in_it_and_a_single_day_answer_calmly():
    finance = staff("finance_manager", "empty@example.com")
    for day in ("2020-02-29", str(timezone.localdate())):  # nothing then; and just today
        for report in REPORTS:
            response = finance.get(f"{ACC}/{report}", {"from": day, "to": day})
            assert response.status_code == 200, (report, day, response.content[:200])
    quiet = finance.get(f"{ACC}/analytics/performance", {"from": "2020-02-29", "to": "2020-02-29"}).json()
    assert D(quiet["now"]["net_sales"]) == 0 and quiet["now"]["gross_margin"] is None
    assert quiet["now"]["average_order"] is None and quiet["per_order"] is None


@pytest.mark.parametrize(
    ("start", "end", "field"),
    [
        ("2026-11-10", "2026-11-01", "from"),  # backwards
        ("2024-01-01", "2026-01-03", "from"),  # over two years
        ("2026-02-30", "2026-03-01", "from"),  # no such day
        ("yesterday", "2026-03-01", "from"),  # not a date
    ],
)
def test_r3_05_bad_periods_are_refused_with_a_reason(start, end, field):
    finance = staff("finance_manager", f"dates-{start}@example.com")
    for report in ("overview", "analytics/marketing"):
        response = finance.get(f"{ACC}/{report}", {"from": start, "to": end})
        assert response.status_code == 400, (report, start, end)
        assert field in response.json()["error"]["fields"] and response.json()["error"]["message"]


def test_r10_02_a_formula_in_a_campaign_name_is_text_in_the_download(api):
    placed = place(api, guest_with_bag(api), utm_source="ads", utm_campaign='=HYPERLINK("http://evil.example")')
    assert placed.status_code == 201, placed.json()
    from orders.models import Order

    Order.objects.filter(order_number=placed.json()["order_number"]).update(order_status="paid")
    finance = staff("finance_manager", "csv-formula@example.com")
    today = str(timezone.localdate())
    sheet = finance.get(f"{ACC}/analytics/marketing", {"from": today, "to": today, "export": "campaigns"})
    rows = sheet.content.decode("utf-8-sig").splitlines()
    assert any(r.startswith("'=hyperlink") or r.startswith("\"'=hyperlink") for r in rows), rows


def test_r11_03_credit_is_spendable_on_the_day_it_expires_and_not_after():
    user = User.objects.create_user(phone_number="+97455551888", phone_verified_at=timezone.now())
    wallet.credit(user, "promo", D(15), expires_on=wallet.today())
    wallet.credit(user, "promo", D(25), expires_on=wallet.today() - timedelta(days=1))
    assert wallet.balance(user) == 15  # today's still counts; yesterday's is gone
