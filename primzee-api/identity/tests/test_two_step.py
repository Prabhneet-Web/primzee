"""Staff two-step sign-in: the RFC 6238 codes, setting it up, signing in with a code or a recovery code (each once),
the shop requiring it, and an owner switching it off for a lost phone."""

import base64
import time

import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from administration import store_settings
from administration.models import StoreSetting
from administration.tests.test_admin_orders import client_for, staff
from identity import twostep
from identity.models import Role, User

pytestmark = pytest.mark.django_db
LOGIN = "/api/v1/auth/staff/login"


def test_codes_match_the_rfc_6238_test_vector_and_are_never_accepted_twice():
    rfc = base64.b32encode(b"12345678901234567890").decode()
    assert twostep._code(rfc, 59 // twostep.STEP) == "287082"  # 94287082, last six digits
    assert twostep.matching_step(rfc, "287082", None, now=59) == 1
    assert twostep.matching_step(rfc, "287082", 1, now=59) is None  # that step is spent
    assert twostep.matching_step(rfc, "287082", None, now=59 + 3 * twostep.STEP) is None  # too old


def _member(email: str) -> User:
    user = User.objects.create_user(email=email, password="correct horse 1", is_staff=True)
    user.roles.add(Role.objects.get(role_code="order_manager"))
    return user


def _login(code: str = ""):
    body = {"email": "two@example.com", "password": "correct horse 1", "code": code}  # as the admin sends it
    return APIClient(HTTP_X_CLIENT="primzee-admin/1.0.0").post(LOGIN, body, format="json")


def test_setting_it_up_then_signing_in_needs_a_fresh_code_or_a_recovery_code():
    user = _member("two@example.com")
    me = client_for(user)
    setup = me.post("/api/v1/admin/me/two-step").json()
    assert setup["uri"].startswith("otpauth://totp/") and setup["secret"] in setup["uri"]
    wrong = me.put("/api/v1/admin/me/two-step", {"code": "000000"}, format="json")
    assert wrong.status_code == 400 and wrong.json()["error"]["code"] == "invalid_code"
    now_code = twostep._code(setup["secret"], int(time.time() // twostep.STEP))
    codes = me.put("/api/v1/admin/me/two-step", {"code": now_code}, format="json").json()["recovery_codes"]
    assert len(codes) == 10 and me.get("/api/v1/admin/me").json()["two_step_on"] is True

    needs = _login()
    assert needs.status_code == 401 and needs.json()["error"]["code"] == "two_step_needed"
    assert _login(now_code).json()["error"]["code"] == "invalid_code"  # used to set it up: spent
    nxt = twostep._code(setup["secret"], int(time.time() // twostep.STEP) + 1)
    assert _login(nxt).status_code == 200
    cache.clear()  # (the lockout counts failures; start clean)
    assert _login(codes[0]).status_code == 200
    assert _login(codes[0]).status_code == 401  # a recovery code works once
    assert client_for(User.objects.get(pk=user.pk)).get("/api/v1/admin/me/two-step").json()["recovery_left"] == 9


def _turn_on(client) -> str:
    secret = client.post("/api/v1/admin/me/two-step").json()["secret"]
    code = twostep._code(secret, int(time.time() // twostep.STEP))
    assert client.put("/api/v1/admin/me/two-step", {"code": code}, format="json").status_code == 200
    return secret


def test_the_shop_can_require_it_and_an_owner_switches_it_off_for_a_lost_phone():
    user = _member("two@example.com")
    StoreSetting.objects.create(setting_key="staff_two_step_required", setting_value=True)
    assert store_settings.get("staff_two_step_required") is True
    me = client_for(user)
    blocked = me.get("/api/v1/admin/orders")
    assert blocked.status_code == 403 and blocked.json()["error"]["code"] == "two_step_setup_required"
    assert me.get("/api/v1/admin/me").json()["must_set_up_two_step"] is True
    secret = _turn_on(me)
    assert me.get("/api/v1/admin/orders").status_code == 200
    off = me.post(
        "/api/v1/admin/me/two-step/off",
        {"code": twostep._code(secret, int(time.time() // twostep.STEP) + 1)},
        format="json",
    )
    assert off.status_code == 409  # required: stays on

    owner = staff("super_admin", "two-owner@example.com")
    _turn_on(owner)  # the requirement covers owners too
    row = next(s for s in owner.get("/api/v1/admin/staff").json() if s["email"] == "two@example.com")
    assert row["two_step_on"] is True
    assert owner.delete(f"/api/v1/admin/staff/{user.pk}/two-step").status_code == 204
    user.refresh_from_db()
    assert user.totp_enabled_at is None and user.totp_recovery == []
    assert _login().status_code == 200  # password alone again, then set up anew (the shop requires it)


def test_a_locked_email_still_opens_for_its_owner_with_the_password_and_a_fresh_code():
    """QA 2026-12-17 BUG-API-08: ten wrong guesses from anyone locked a staff member out of Admin. Without two-step
    sign-in the lockout stays; with it, the password and a fresh code get through, and wrong codes soon stop."""
    user = _member("two@example.com")
    user.totp_secret, user.totp_enabled_at = twostep.new_secret(), timezone.now()
    user.save()
    for _ in range(10):
        APIClient(HTTP_X_CLIENT="primzee-admin/1.0.0").post(
            LOGIN, {"email": "two@example.com", "password": "guess", "code": ""}, format="json"
        )
    assert _login().status_code == 429  # the password alone: still locked
    assert _login("000000").status_code == 429
    now_code = twostep._code(user.totp_secret, int(time.time() // twostep.STEP))
    assert _login(now_code).status_code == 200
