import pytest
from django.conf import settings
from django.core import mail
from rest_framework.test import APIClient

from administration.models import AuditLog
from administration.tests.test_admin_orders import client_for, cod_order, staff
from identity.models import Role, User, UserSession
from identity.services import start_session
from orders.models import Order

pytestmark = pytest.mark.django_db
ADMIN = "/api/v1/admin"


def test_customers_are_found_and_data_requests_are_answered():
    order = cod_order()
    shopper = User.objects.get(orders=order)  # COD orders always have an account
    support, admin = staff("customer_support"), staff("super_admin")
    row = support.get(f"{ADMIN}/customers", {"q": "55551234"}).json()["results"][0]
    assert (row["id"], row["order_count"]) == (shopper.pk, 1) and row["spent"] == str(order.total_amount)
    assert support.put(f"{ADMIN}/customers/{shopper.pk}", {}, format="json").status_code == 403

    start_session(shopper, "web", "", None)
    edit = {"first_name": "Layla", "last_name": "H", "preferred_language": "ar", "is_active": False}
    assert admin.put(f"{ADMIN}/customers/{shopper.pk}", edit, format="json").json()["is_active"] is False
    assert not UserSession.objects.filter(user=shopper, revoked_at__isnull=True).exists()  # signed out everywhere

    data = admin.post(f"{ADMIN}/customers/{shopper.pk}/export").json()
    assert (
        data["profile"]["phone_number"] == shopper.phone_number
        and data["orders"][0]["order_number"] == order.order_number
    )
    Order.objects.filter(pk=order.pk).update(order_status="delivered")  # not while it's on its way (QA BUG-API-13)
    assert admin.post(f"{ADMIN}/customers/{shopper.pk}/erase").status_code == 204
    shopper.refresh_from_db()
    assert shopper.phone_number is None and shopper.first_name == ""
    assert Order.objects.get(pk=order.pk).user_id == shopper.pk  # the order stays, anonymous


def test_owners_add_staff_with_a_password_and_staff_choose_their_own_at_first_sign_in():
    admin = staff("super_admin", "owner@example.com")
    body = {"email": "Packer@Example.com", "first_name": "Sam", "roles": ["order_manager"]}
    missing = admin.post(f"{ADMIN}/staff", body, format="json")
    assert missing.status_code == 400 and missing.json()["error"]["fields"] == {"password": ["required"]}
    weak = admin.post(f"{ADMIN}/staff", {**body, "password": "password1234"}, format="json")
    assert weak.status_code == 400 and weak.json()["error"]["code"] == "weak_password"
    added = admin.post(f"{ADMIN}/staff", {**body, "password": "Temp-Glow-4417-Qa"}, format="json")
    assert added.status_code == 201 and added.json()["must_change_password"] is True
    assert "password" not in added.json() and not mail.outbox  # nothing is emailed
    assert "Temp-Glow" not in str(AuditLog.objects.get(action_code="staff.add").change_set)  # never logged

    sam = APIClient(HTTP_X_CLIENT="primzee-admin/0.1.0", HTTP_ORIGIN=settings.ADMIN_URL)  # as the admin sends
    signed_in = sam.post(
        "/api/v1/auth/staff/login", {"email": "packer@example.com", "password": "Temp-Glow-4417-Qa"}, format="json"
    )
    assert signed_in.status_code == 200
    assert sam.get(f"{ADMIN}/me").json()["must_change_password"] is True
    blocked = sam.get(f"{ADMIN}/orders")  # the password an owner knows opens nothing else
    assert blocked.status_code == 403 and blocked.json()["error"]["code"] == "password_change_required"

    change = f"{ADMIN}/me/password"
    wrong = sam.post(change, {"current_password": "nope", "new_password": "Sams-Own-Phrase-2026"}, format="json")
    assert wrong.json()["error"]["fields"] == {"current_password": ["wrong"]}
    same = {"current_password": "Temp-Glow-4417-Qa", "new_password": "Temp-Glow-4417-Qa"}
    assert sam.post(change, same, format="json").json()["error"]["code"] == "same_password"
    mine = {"current_password": "Temp-Glow-4417-Qa", "new_password": "Sams-Own-Phrase-2026"}
    assert sam.post(change, mine, format="json").status_code == 204
    assert sam.get(f"{ADMIN}/orders").status_code == 200  # this device stays signed in, and in

    me = User.objects.get(email="owner@example.com")
    locked_out = admin.put(f"{ADMIN}/staff/{me.pk}", {"roles": ["order_manager"], "is_active": True}, format="json")
    assert locked_out.status_code == 409 and locked_out.json()["error"]["code"] == "locks_you_out"
    assert staff("order_manager", "om@example.com").get(f"{ADMIN}/staff").status_code == 403


def test_a_forgotten_password_is_reset_by_an_owner_and_signs_out_every_device():
    admin = staff("super_admin", "owner2@example.com")
    sam_user = User.objects.create_user(email="sam2@example.com", password="Sams-Own-Phrase-2026", is_staff=True)
    sam_user.roles.add(Role.objects.get(role_code="order_manager"))
    start_session(sam_user, "web", "", None)
    url = f"{ADMIN}/staff/{sam_user.pk}/password"
    assert staff("order_manager", "om2@example.com").post(url, {"password": "x"}, format="json").status_code == 403
    assert admin.post(url, {"password": "New-Temp-Lens-8812"}, format="json").status_code == 204
    sam_user.refresh_from_db()
    assert sam_user.check_password("New-Temp-Lens-8812") and sam_user.must_change_password
    assert not UserSession.objects.filter(user=sam_user, revoked_at__isnull=True).exists()
    assert AuditLog.objects.filter(action_code="staff.password_set", entity_id=sam_user.pk).exists()
    me = User.objects.get(email="owner2@example.com")
    own = admin.post(f"{ADMIN}/staff/{me.pk}/password", {"password": "Owner-Phrase-2026-x"}, format="json")
    assert own.status_code == 409 and own.json()["error"]["code"] == "use_change_password"
    # There is no email reset any more: the old links answer "not found".
    public = APIClient()
    assert public.post("/api/v1/auth/staff/password-reset", {"email": "sam2@example.com"}).status_code == 404
    assert public.post("/api/v1/auth/staff/password-set", {}).status_code == 404


def test_every_admin_change_is_in_the_audit_log():
    admin = staff("super_admin")
    new = {"email": "new@example.com", "roles": ["customer_support"], "password": "Support-Desk-2026"}
    admin.post(f"{ADMIN}/staff", new, format="json")
    rows = admin.get(f"{ADMIN}/audit", {"action": "staff."}).json()["results"]
    assert [(r["action_code"], r["actor"]) for r in rows] == [("staff.add", "super_admin@example.com")]
    assert staff("customer_support").get(f"{ADMIN}/audit").status_code == 403
    assert client_for(User.objects.create_user(phone_number="+97455550999")).get(f"{ADMIN}/audit").status_code == 403
