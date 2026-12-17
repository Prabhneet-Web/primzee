"""A second person for big money moves: large staff wallet credit waits for someone else's approval; a large refund
can't be sent by the person who asked for it."""

from decimal import Decimal

import pytest
from django.utils import timezone

from administration.models import StoreSetting
from administration.tests.test_admin_orders import cod_order, staff
from identity.models import User
from payments.models import Refund
from wallet import services
from wallet.models import CreditRequest

pytestmark = pytest.mark.django_db
D = Decimal


def test_large_credit_waits_for_someone_else_small_credit_goes_straight_in():
    shopper = User.objects.create_user(phone_number="+97455550001", phone_verified_at=timezone.now())
    asker = staff("finance_manager", "asker@example.com")
    other = staff("finance_manager", "approver@example.com")
    url = f"/api/v1/admin/customers/{shopper.pk}/wallet"

    small = asker.post(url, {"amount": "100", "note": "Late delivery"}, format="json")
    assert small.status_code == 200 and services.balance(shopper) == D(100)

    big = asker.post(url, {"amount": "600", "note": "Damaged order"}, format="json")
    assert big.status_code == 202 and services.balance(shopper) == D(100)  # nothing yet
    waiting = big.json()["waiting"]
    assert [D(w["amount"]) for w in waiting] == [D(600)] and waiting[0]["requested_by"] == "asker@example.com"
    request_id = waiting[0]["id"]

    own = asker.post(f"/api/v1/admin/wallet-approvals/{request_id}", {"approve": True}, format="json")
    assert own.status_code == 409 and own.json()["error"]["code"] == "needs_second_person"
    assert "credit_waiting" not in {a["code"] for a in asker.get("/api/v1/admin/alerts").json()}
    assert "credit_waiting" in {a["code"] for a in other.get("/api/v1/admin/alerts").json()}
    assert [r["id"] for r in other.get("/api/v1/admin/wallet-approvals").json()] == [request_id]

    assert (
        other.post(f"/api/v1/admin/wallet-approvals/{request_id}", {"approve": True}, format="json").status_code == 200
    )
    assert services.balance(shopper) == D(700)
    again = other.post(f"/api/v1/admin/wallet-approvals/{request_id}", {"approve": True}, format="json")
    assert again.status_code == 409  # decided once

    asker.post(url, {"amount": "900", "note": "Too much"}, format="json")
    second = CreditRequest.objects.get(amount=D(900))
    assert (
        other.post(f"/api/v1/admin/wallet-approvals/{second.pk}", {"approve": False}, format="json").status_code == 200
    )
    assert services.balance(shopper) == D(700)  # turned down: nothing added


def test_a_large_refund_needs_someone_other_than_who_asked_for_it():
    order = cod_order()
    payment = order.payments.first()
    assert payment
    StoreSetting.objects.create(
        setting_key="second_approval_from", setting_value=1
    )  # a refund can't exceed the payment
    asker = staff("finance_manager", "refund-asker@example.com")
    other = staff("finance_manager", "refund-sender@example.com")
    refund = Refund.objects.create(
        payment=payment,
        order=order,
        refund_amount=payment.amount,
        refund_reason="Wrong shade",
        requested_by_user=User.objects.get(email="refund-asker@example.com"),
    )
    own = asker.post(f"/api/v1/admin/refunds/{refund.pk}/issue")
    assert own.status_code == 409 and own.json()["error"]["code"] == "needs_second_person"
    assert other.post(f"/api/v1/admin/refunds/{refund.pk}/issue").status_code == 200
