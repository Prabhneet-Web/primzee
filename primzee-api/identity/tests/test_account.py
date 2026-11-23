from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from identity import services
from identity.models import User, UserAddress
from shipping.models import Return

pytestmark = pytest.mark.django_db


@pytest.fixture
def shopper():
    user = User.objects.create_user(email="layla@example.com", first_name="Layla")
    client = APIClient(HTTP_X_CLIENT="primzee-app/1.0.0 (ios)")
    client.force_authenticate(user)
    return user, client


def test_profile_update_and_marketing_consent_is_timestamped(shopper):
    user, client = shopper
    response = client.patch(
        "/api/v1/store/me", {"last_name": "Haddad", "preferred_language": "ar", "marketing_opt_in": True}, format="json"
    )
    assert response.status_code == 200 and response.json()["marketing_opt_in"] is True
    user.refresh_from_db()
    assert user.marketing_opt_in_at is not None and user.preferred_language == "ar"
    client.patch("/api/v1/store/me", {"marketing_opt_in": False}, format="json")
    user.refresh_from_db()
    assert user.marketing_opt_in_at is None
    bad = client.patch("/api/v1/store/me", {"preferred_language": "fr"}, format="json")
    assert bad.status_code == 400


def test_google_shopper_verifies_a_phone_by_whatsapp(shopper, settings, monkeypatch):
    user, client = shopper
    settings.WHATSAPP_TOKEN = "test"
    sent: list[str] = []
    monkeypatch.setattr(services, "send_whatsapp_code", lambda phone, code: sent.append(code))
    assert client.post("/api/v1/store/me/phone/request", {"phone_number": "55556666"}, format="json").status_code == 202
    response = client.post(
        "/api/v1/store/me/phone/verify", {"phone_number": "55556666", "code": sent[-1]}, format="json"
    )
    assert response.status_code == 200 and response.json()["phone_verified"] is True
    assert User.objects.get(pk=user.pk).phone_number == "+97455556666"
    # A login code can't verify a contact (codes are bound to their purpose).
    services.request_otp("+97455557777")
    login_code = sent[-1]
    wrong = client.post(
        "/api/v1/store/me/phone/verify", {"phone_number": "55557777", "code": login_code}, format="json"
    )
    assert wrong.status_code == 400


def test_phone_owned_by_another_account_is_refused(shopper, settings, monkeypatch):
    _user, client = shopper
    User.objects.create_user(phone_number="+97455558888")
    settings.WHATSAPP_TOKEN = "test"
    sent: list[str] = []
    monkeypatch.setattr(services, "send_whatsapp_code", lambda phone, code: sent.append(code))
    client.post("/api/v1/store/me/phone/request", {"phone_number": "55558888"}, format="json")
    response = client.post(
        "/api/v1/store/me/phone/verify", {"phone_number": "55558888", "code": sent[-1]}, format="json"
    )
    assert response.status_code == 409 and response.json()["error"]["code"] == "phone_in_use"


def test_addresses_keep_one_default(shopper):
    _user, client = shopper
    base = {"recipient_name": "Layla", "phone_number": "55551234", "city": "Doha", "zone_number": "66"}
    first = client.post("/api/v1/store/me/addresses", base, format="json").json()
    assert first["is_default_shipping"] is True and first["phone_number"] == "+97455551234"
    second = client.post("/api/v1/store/me/addresses", {**base, "is_default_shipping": True}, format="json").json()
    assert UserAddress.objects.filter(is_default_shipping=True).get().pk == second["id"]
    other = APIClient()
    other.force_authenticate(User.objects.create_user(email="x@example.com"))
    assert other.delete(f"/api/v1/store/me/addresses/{first['id']}").status_code == 404


def test_wishlist_merges_guest_picks_and_returns_cards(shopper):
    _user, client = shopper
    response = client.post(
        "/api/v1/store/wishlist", {"variant_codes": ["PRZ-OLS-OLIVEGRE", "PRZ-DSM-SILVERGR", "NOPE"]}, format="json"
    )
    assert set(response.json()["variant_codes"]) == {"PRZ-OLS-OLIVEGRE", "PRZ-DSM-SILVERGR"}
    assert len(response.json()["products"]) == 2
    client.delete("/api/v1/store/wishlist/PRZ-DSM-SILVERGR")
    assert client.get("/api/v1/store/wishlist").json()["variant_codes"] == ["PRZ-OLS-OLIVEGRE"]


def test_newsletter_needs_explicit_consent(api):
    assert (
        api.post("/api/v1/store/newsletter", {"email": "a@b.com", "consent": False}, format="json").status_code == 400
    )
    assert api.post("/api/v1/store/newsletter", {"email": "A@B.com", "consent": True}, format="json").status_code == 201


def test_contact_form_emails_support_with_reply_to(api, mailoutbox):
    response = api.post(
        "/api/v1/store/contact",
        {"name": "Layla", "email": "layla@example.com", "topic": "complaint", "message": "My box arrived damaged."},
        format="json",
    )
    assert response.status_code == 202
    assert mailoutbox[-1].to == ["care@primzee.com"] and mailoutbox[-1].reply_to == ["layla@example.com"]


def test_delete_account_erases_personal_data_but_keeps_orders(shopper):
    user, client = shopper
    UserAddress.objects.create(user=user, recipient_name="L", phone_number="+97455551234", city="Doha")
    assert client.delete("/api/v1/store/me").status_code == 204
    user.refresh_from_db()
    assert not user.is_active and user.first_name == "" and user.email.endswith("@primzee.invalid")
    assert not UserAddress.objects.filter(user=user).exists()


def test_returns_only_unopened_within_the_window_and_not_more_than_ordered(api):
    from orders.tests.test_orders import guest_with_bag, place
    from shipping.models import Shipment

    order = place(api, guest_with_bag(api)).json()
    number, token = order["order_number"], order["order_token"]
    url, headers = f"/api/v1/store/orders/{number}/returns", {"HTTP_X_ORDER_TOKEN": token}
    body = {
        "items": [{"sku_code": "PRZ-OLS-OLIVEGRE-M200-2", "quantity": 1}],
        "reason": "Wrong shade",
        "unopened": True,
    }
    assert (
        api.post(url, body, format="json", **headers).json()["error"]["code"] == "return_window_closed"
    )  # not delivered

    from orders.models import Order

    row = Order.objects.get(order_number=number)
    Order.objects.filter(pk=row.pk).update(order_status="delivered")
    Shipment.objects.create(
        order=row,
        shipping_method=row.shipping_method,
        carrier_code="aramex",
        shipment_status="delivered",
        delivered_at=timezone.now() - timedelta(days=2),
    )
    assert api.post(url, {**body, "unopened": False}, format="json", **headers).status_code == 400
    assert (
        api.post(
            url, {**body, "items": [{"sku_code": "PRZ-OLS-OLIVEGRE-M200-2", "quantity": 3}]}, format="json", **headers
        ).json()["error"]["code"]
        == "invalid_return_item"
    )
    done = api.post(url, body, format="json", **headers)
    assert done.status_code == 201 and Return.objects.get().return_number.startswith("RET-")


def test_saved_prescriptions_are_private_and_checked(shopper):
    _user, client = shopper
    url = "/api/v1/store/me/prescriptions"
    mine = client.post(url, {"profile_name": "Mine", "right_sphere": "-2.25", "left_sphere": "-2.50"}, format="json")
    assert mine.status_code == 201 and mine.json()["right_sphere"] == "-2.25"
    # Powers come in quarter steps, at least one eye, and need a name.
    assert client.post(url, {"profile_name": "x", "right_sphere": "-2.10"}, format="json").status_code == 400
    assert client.post(url, {"profile_name": "x"}, format="json").status_code == 400
    assert client.post(url, {"right_sphere": "-1.00"}, format="json").status_code == 400
    one = f"{url}/{mine.json()['id']}"
    assert client.patch(one, {"left_sphere": "-2.75"}, format="json").json()["left_sphere"] == "-2.75"
    # Another shopper can't see or change it.
    other = APIClient()
    other.force_authenticate(User.objects.create_user(email="noor@example.com"))
    assert other.get(url).json() == []
    assert other.patch(one, {"left_sphere": "0"}, format="json").status_code == 404
    assert client.delete(one).status_code == 204 and client.get(url).json() == []
