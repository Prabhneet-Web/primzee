"""Customers > Wallets: who holds credit (biggest first), what expires this week, every movement across wallets. The
shop's totals and the CSV are for finance only; support sees the customers."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from administration.tests.test_admin_orders import staff
from identity.models import User
from wallet import services as wallet

pytestmark = pytest.mark.django_db
D = Decimal
WALLETS = "/api/v1/admin/wallets"


def holder(phone: str, name: str) -> User:
    return User.objects.create_user(phone_number=phone, first_name=name, phone_verified_at=timezone.now())


def test_holders_biggest_first_with_filters_and_totals_for_finance_only(django_assert_max_num_queries):
    amal, badr = holder("+97455550401", "Amal"), holder("+97455550402", "Badr")
    holder("+97455550403", "Carim")  # no credit: not listed
    wallet.credit(amal, "goodwill", D(30), expires_on=wallet.today() + timedelta(days=3))
    wallet.credit(amal, "refund", D(100))
    wallet.credit(badr, "promo", D(10), expires_on=wallet.today() + timedelta(days=20))
    wallet.credit(badr, "top_up", D(40))
    finance, support = staff("finance_manager", "w-fin@example.com"), staff("customer_support", "w-sup@example.com")

    with django_assert_max_num_queries(8):  # a fixed number however many customers hold credit
        page = finance.get(WALLETS).json()
    assert [r["first_name"] for r in page["results"]] == ["Amal", "Badr"]
    a = page["results"][0]
    assert (a["balance"], a["given"], a["own"], a["expiring"]) == ("130.000", "30.000", "100.000", "30.000")
    assert a["expiring_on"] == str(wallet.today() + timedelta(days=3)) and a["last_activity_at"]
    s = page["summary"]
    assert (s["held"], s["given"], s["own"], s["customers"]) == ("180.000", "40.000", "140.000", 2)
    assert (s["expiring"], s["expiring_customers"]) == ("30.000", 1)

    def names(**query):
        return [r["first_name"] for r in finance.get(WALLETS, query).json()["results"]]

    assert names(expiring="1") == ["Amal"]
    assert names(source="top_up") == ["Badr"]
    assert names(q="bad") == ["Badr"]
    assert names(sort="expiring") == ["Amal", "Badr"]

    seen = support.get(WALLETS).json()
    assert len(seen["results"]) == 2 and seen["summary"] is None  # the customers, not the shop's totals
    assert support.get(WALLETS, {"export": "csv"}).status_code == 403
    sheet = finance.get(WALLETS, {"export": "csv"})
    assert sheet.status_code == 200 and "Amal" in sheet.content.decode("utf-8-sig")


def test_activity_shows_every_movement_newest_first_and_filters():
    amal = holder("+97455550404", "Amal")
    finance = staff("finance_manager", "w-act@example.com")
    url = f"/api/v1/admin/customers/{amal.pk}/wallet"
    assert finance.post(url, {"amount": "25", "note": "Late delivery"}, format="json").status_code == 200
    assert finance.post(url, {"amount": "-5", "note": "Too much"}, format="json").status_code == 200
    wallet.credit(amal, "promo", D(10), expires_on=wallet.today() + timedelta(days=30))  # a code, not staff

    def rows(**query):
        return staff("customer_support", f"w-sup-{len(query)}-{query.get('kind', '')}@example.com").get(
            f"{WALLETS}/activity", {"customer": amal.pk, **query}
        )

    every = rows().json()["results"]
    assert [(r["entry_type"], r["amount"]) for r in every] == [
        ("credited", "10.000"),
        ("adjusted", "-5.000"),
        ("credited", "25.000"),
    ]
    assert every[1]["customer"] == "Amal" and every[1]["by"] == "w-act@example.com" and every[1]["note"] == "Too much"
    assert [r["amount"] for r in rows(kind="staff").json()["results"]] == ["-5.000", "25.000"]
    assert [r["amount"] for r in rows(kind="added").json()["results"]] == ["10.000", "25.000"]


def test_the_customer_list_shows_each_wallet_balance():
    amal = holder("+97455550405", "Amal")
    wallet.credit(amal, "refund", D(70))
    wallet.credit(amal, "promo", D(5), expires_on=wallet.today() - timedelta(days=1))  # expired: not counted
    rows = staff("customer_support", "w-list@example.com").get("/api/v1/admin/customers", {"q": "Amal"}).json()
    assert [r["wallet_balance"] for r in rows["results"] if r["id"] == amal.pk] == ["70.000"]
