"""Bugs found by the 2026-11-28 admin test campaign (docs/qa/admin-test-report.md), each kept fixed here.

Every one was a value staff can type that was either accepted when it shouldn't be, or crashed the request (500)
because only the database refused it."""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from administration.tests.test_admin_orders import cod_order, staff
from administration.tests.test_admin_returns import ADMIN, card_order
from identity.models import User
from wallet.models import CreditRequest

pytestmark = pytest.mark.django_db


def _packed(admin, order) -> str:
    url = f"{ADMIN}/orders/{order.order_number}"
    line = admin.get(url).json()["items"][0]
    pick = {"order_item_id": line["id"], "lot_id": line["pickable_lots"][0]["id"], "quantity": line["quantity"]}
    assert admin.post(f"{url}/pack", {"picks": [pick]}, format="json").status_code == 200
    return url


def test_a_waybill_already_on_another_order_is_refused_by_name_not_crashed(api: APIClient):
    admin = staff("super_admin")
    first = cod_order()
    second, _ = card_order(api)
    assert admin.post(f"{_packed(admin, first)}/ship", {"tracking_number": "AWB-1"}, format="json").status_code == 200
    url = _packed(admin, second)
    again = admin.post(f"{url}/ship", {"tracking_number": " AWB-1 "}, format="json")  # pasted with spaces
    assert again.status_code == 409 and again.json()["error"]["code"] == "tracking_taken"
    assert first.order_number in again.json()["error"]["message"]
    assert admin.get(url).json()["order_status"] == "packed"  # nothing half-done
    assert admin.post(f"{url}/ship", {"tracking_number": "AWB-2"}, format="json").status_code == 200


def test_delivery_options_refuse_negative_prices_and_days_and_codes_that_cant_be_opened():
    admin = staff("super_admin")
    base = {"method_code": "qa", "method_name": "QA", "carrier_code": "primzee", "base_rate_amount": "10",
            "estimated_days_min": 1, "estimated_days_max": 2}  # fmt: skip
    for bad in (
        {"base_rate_amount": "-10"},
        {"free_shipping_threshold": "-1"},
        {"estimated_days_min": -3, "estimated_days_max": -1},
        {"method_code": "qa test/x"},  # its own address in the admin would break
    ):
        made = admin.post(f"{ADMIN}/shipping-methods", {**base, **bad}, format="json")
        assert made.status_code == 400, (bad, made.json())
    assert (
        admin.post(f"{ADMIN}/shipping-methods", {**base, "method_code": "QA-Fast"}, format="json").json()["method_code"]
        == "qa-fast"
    )
    twice = admin.post(f"{ADMIN}/shipping-methods", {**base, "method_code": "qa-fast"}, format="json")
    assert twice.status_code == 400 and "method_code" in twice.json()["error"]["fields"]
    edit = admin.put(f"{ADMIN}/shipping-methods/qa-fast", {**base, "method_name": "QA fast"}, format="json")
    assert edit.status_code == 200


def test_offers_and_reward_levels_check_their_amounts_instead_of_crashing():
    admin = staff("super_admin")
    level = {"tier_name": "QA", "min_spend_12m": "-100", "earn_multiplier": "1.5"}
    tier = admin.post(f"{ADMIN}/reward-tiers", level, format="json")
    assert tier.status_code == 400 and "min_spend_12m" in tier.json()["error"]["fields"]
    offer = {"promotion_name": "QA", "promotion_type": "percentage", "discount_value": "10", "is_active": False}
    for bad, field in (
        ({"promotion_type": "free_shipping", "discount_value": "-20"}, "discount_value"),
        ({"minimum_order_amount": "-50"}, "minimum_order_amount"),
        ({"maximum_discount_amount": "0"}, "maximum_discount_amount"),
    ):
        refused = admin.post(f"{ADMIN}/promotions", {**offer, **bad}, format="json")
        assert refused.status_code == 400 and field in refused.json()["error"]["fields"], bad
    promotion = admin.post(f"{ADMIN}/promotions", offer, format="json").json()["id"]
    codes = f"{ADMIN}/promotions/{promotion}/coupons"
    for limit in (0, -5):  # a code nobody could ever use, while the list said "Unlimited"
        refused = admin.post(codes, {"coupon_code": f"QA{limit + 10}X", "usage_limit_total": limit}, format="json")
        assert refused.status_code == 400 and "usage_limit_total" in refused.json()["error"]["fields"]
    assert admin.post(codes, {"coupon_code": "QAOPEN", "usage_limit_total": None}, format="json").status_code == 201


def test_points_never_go_below_zero_and_closed_accounts_get_no_credit_or_points():
    admin = staff("super_admin")
    shopper = User.objects.create_user(email="qa-shopper@example.com")
    points = f"{ADMIN}/customers/{shopper.pk}/points"
    too_many = admin.post(points, {"points": -10, "note": "Correction"}, format="json")
    assert too_many.status_code == 400 and too_many.json()["error"]["code"] == "not_enough_points"
    assert admin.post(points, {"points": 50, "note": "Goodwill"}, format="json").status_code == 200
    assert admin.post(points, {"points": -50, "note": "Correction"}, format="json").status_code == 200

    wallet = f"{ADMIN}/customers/{shopper.pk}/wallet"
    today = timezone.localdate()
    gone = admin.post(wallet, {"amount": "5", "note": "Sorry", "expires_on": today.isoformat()}, format="json")
    assert gone.status_code == 400 and "expires_on" in gone.json()["error"]["fields"]
    later = {"amount": "5", "note": "Sorry", "expires_on": (today + timedelta(days=1)).isoformat()}
    assert admin.post(wallet, later, format="json").status_code == 200

    shopper.is_active = False  # erased, or switched off
    shopper.save(update_fields=["is_active"])
    for url, body in ((wallet, {"amount": "5", "note": "Sorry"}), (points, {"points": 10, "note": "Goodwill"})):
        refused = admin.post(url, body, format="json")
        assert refused.status_code == 409 and refused.json()["error"]["code"] == "account_closed"
    assert admin.post(wallet, {"amount": "-5", "note": "Taken back"}, format="json").status_code == 200


def test_a_second_person_cant_approve_credit_whose_expiry_has_passed():
    asker = User.objects.create_user(email="asker@example.com", is_staff=True)
    shopper = User.objects.create_user(email="qa-credit@example.com")
    asked = CreditRequest.objects.create(
        user=shopper, amount=900, note="Big apology", expires_on=timezone.localdate(), requested_by=asker
    )
    approver = staff("super_admin", "approver@example.com")
    decided = approver.post(f"{ADMIN}/wallet-approvals/{asked.pk}", {"approve": True}, format="json")
    assert decided.status_code == 409 and decided.json()["error"]["code"] == "expiry_passed"
    assert approver.post(f"{ADMIN}/wallet-approvals/{asked.pk}", {"approve": False}, format="json").status_code == 200
