"""Account, Profile: connect Google / Apple to the account a shopper already has, so one person keeps one account."""

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from identity.models import User, UserIdentity
from identity.tests.test_auth import _id_token, _social, providers  # noqa: F401 (the fixture)
from shopping.models import PointsEntry

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("providers")]
URL = "/api/v1/store/me/identities"


def signed_in(user: User) -> APIClient:
    client = APIClient(HTTP_X_CLIENT="primzee-app/1.0.0 (ios)")
    client.force_authenticate(user)
    return client


@pytest.fixture
def phone_shopper():
    return User.objects.create_user(phone_number="+97455550001", phone_verified_at=timezone.now())


def connect(user: User, provider: str = "google", **claims):
    return signed_in(user).post(URL, {"provider": provider, "id_token": _id_token(provider, **claims)}, format="json")


def test_a_whatsapp_shopper_connects_google_and_then_signs_in_with_it(api, phone_shopper):
    response = connect(phone_shopper)
    assert response.status_code == 200, response.json()
    assert response.json()["identities"] == [{"provider": "google", "email": "layla@example.com"}]
    assert response.json()["email"] == "layla@example.com"  # their verified email, as they had none
    assert connect(phone_shopper).status_code == 200  # connecting it again changes nothing
    signed = _social(api, id_token=_id_token())
    assert signed.status_code == 200 and signed.json()["user"]["phone_number"] == "+97455550001"  # the same account
    assert User.objects.filter(email="layla@example.com").count() == 1


def test_an_empty_account_made_by_google_hands_it_over(api, phone_shopper):
    assert _social(api, id_token=_id_token()).status_code == 200  # tapped Google: a second, empty account
    empty = User.objects.get(email="layla@example.com")
    assert connect(phone_shopper).status_code == 200
    assert UserIdentity.objects.get().user == phone_shopper
    empty.refresh_from_db()
    assert empty.is_active is False and empty.email == f"deleted-{empty.pk}@primzee.invalid"  # closed
    phone_shopper.refresh_from_db()
    assert phone_shopper.email == "layla@example.com"


def test_an_account_with_history_is_never_taken_over(api, phone_shopper):
    _social(api, id_token=_id_token())
    other = User.objects.get(email="layla@example.com")
    PointsEntry.objects.create(user=other, points=100, entry_type="adjusted", note="goodwill")
    response = connect(phone_shopper)
    assert response.status_code == 409 and response.json()["error"]["code"] == "identity_in_use"
    assert UserIdentity.objects.get().user == other


def test_one_google_account_at_a_time_and_never_a_staff_account(phone_shopper):
    assert connect(phone_shopper).status_code == 200
    second = connect(phone_shopper, sub="sub-2", email="other@example.com")
    assert second.status_code == 409 and second.json()["error"]["code"] == "provider_connected"
    assert connect(phone_shopper, "apple", sub="apple-1").status_code == 200  # Apple is separate
    staff = User.objects.create_user(email="ops@example.com", is_staff=True)
    assert connect(staff, sub="sub-3").json()["error"]["code"] == "staff_account"


def test_the_email_is_only_filled_when_no_one_else_has_it(phone_shopper):
    User.objects.create_user(email="layla@example.com")
    assert connect(phone_shopper).status_code == 200
    phone_shopper.refresh_from_db()
    assert phone_shopper.email is None


def test_disconnecting_never_removes_the_last_way_in(phone_shopper):
    google_only = User.objects.create_user(email="noor@example.com")
    connect(google_only, sub="sub-7", email="noor@example.com")
    last = signed_in(google_only).delete(f"{URL}/google")
    assert last.status_code == 409 and last.json()["error"]["code"] == "last_sign_in"

    connect(phone_shopper)  # this one also has a verified phone
    response = signed_in(phone_shopper).delete(f"{URL}/google")
    assert response.status_code == 200 and response.json()["identities"] == []
