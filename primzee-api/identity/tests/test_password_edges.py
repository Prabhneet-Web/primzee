"""R2-08: staff password limits, set by an owner and by the staff member: 9 characters, a common one, 10, 128, 129,
and spaces at either end (kept exactly, never trimmed)."""

import pytest
from django.conf import settings
from rest_framework.test import APIClient

from administration.tests.test_admin_orders import staff
from identity.models import User

pytestmark = pytest.mark.django_db
ADD = "/api/v1/admin/staff"


@pytest.mark.parametrize(
    ("password", "status"),
    [
        ("Short-9ch", 400),  # 9 characters
        ("password12", 400),  # 10, but on the common-passwords list
        ("Lens-2026x", 201),  # exactly 10
        ("p" * 120 + "-Lens-26", 201),  # exactly 128
        ("p" * 121 + "-Lens-26", 400),  # 129
    ],
)
def test_an_owner_sets_passwords_within_the_limits(password, status):
    owner = staff("super_admin", f"owner-{len(password)}-{password[:3]}@example.com")
    body = {"email": "new-staff@example.com", "roles": ["customer_support"], "password": password}
    response = owner.post(ADD, body, format="json")
    assert response.status_code == status, response.json()
    if status == 400:
        assert "password" in response.json()["error"]["fields"]


def test_spaces_at_either_end_are_part_of_the_password():
    owner = staff("super_admin", "owner-spaces@example.com")
    spaced = "  Glow-Lens-2026  "
    body = {"email": "spaced@example.com", "roles": ["customer_support"], "password": spaced, "choose_own": False}
    assert owner.post(ADD, body, format="json").status_code == 201
    public = APIClient(HTTP_X_CLIENT="primzee-admin/0.1.0")
    login = "/api/v1/auth/staff/login"
    assert (
        public.post(login, {"email": "spaced@example.com", "password": spaced.strip()}, format="json").status_code
        == 401
    )
    assert public.post(login, {"email": "spaced@example.com", "password": spaced}, format="json").status_code == 200


def test_choosing_your_own_follows_the_same_limits():
    user = User.objects.create_user(email="self@example.com", password="Owner-Set-1234", is_staff=True)
    client = APIClient(HTTP_X_CLIENT="primzee-admin/0.1.0", HTTP_ORIGIN=settings.ADMIN_URL)
    assert (
        client.post(
            "/api/v1/auth/staff/login", {"email": "self@example.com", "password": "Owner-Set-1234"}, format="json"
        ).status_code
        == 200
    )
    change = "/api/v1/admin/me/password"
    short = client.post(change, {"current_password": "Owner-Set-1234", "new_password": "Short-9ch"}, format="json")
    assert short.status_code == 400 and short.json()["error"]["code"] == "weak_password"
    ok = client.post(change, {"current_password": "Owner-Set-1234", "new_password": "Mine-Lens-26"}, format="json")
    assert ok.status_code == 204
    user.refresh_from_db()
    assert user.check_password("Mine-Lens-26")
