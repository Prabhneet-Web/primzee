import pytest

pytestmark = pytest.mark.django_db


def test_health(api):
    response = api.get("/api/v1/health")
    assert response.status_code == 200 and response.json() == {"status": "ok"}
    assert response["X-Request-ID"].startswith("req_")


def test_error_envelope_on_validation_failure(api):
    response = api.post("/api/v1/auth/staff/login", {"email": "nope"}, format="json", HTTP_X_REQUEST_ID="req_test123")
    error = response.json()["error"]
    assert response.status_code == 400
    assert error["code"] == "validation_failed"
    assert error["fields"] == {"email": ["invalid"], "password": ["required"]}
    assert error["request_id"] == "req_test123" and error["message"]
    # One readable sentence per field for people, next to the stable codes for programs.
    assert error["field_messages"] == {"email": "Enter a valid email address.", "password": "This field is required."}


def test_nested_field_errors_get_dotted_names(api):
    from administration.tests.test_admin_orders import staff

    page = {"slug": "x-page", "title": "X", "sections": [{"heading": "ok", "body": "ok"}, {"heading": "", "body": "b"}]}
    error = staff("operations_manager").post("/api/v1/admin/pages", page, format="json").json()["error"]
    assert error["fields"] == {"sections.1.heading": ["blank"]}
    assert error["field_messages"] == {"sections.1.heading": "This field may not be blank."}


def test_protected_endpoint_fails_closed(api):
    response = api.post("/api/v1/auth/logout")
    assert response.status_code == 401 and response.json()["error"]["code"] == "not_authenticated"


def test_arabic_error_messages_follow_accept_language(api):
    english = api.post("/api/v1/auth/logout").json()["error"]["message"]
    arabic = api.post("/api/v1/auth/logout", HTTP_ACCEPT_LANGUAGE="ar").json()["error"]["message"]
    assert english == "Please sign in to continue."
    assert arabic  # translated once ar .po files land (M7); must never be empty


def test_cors_preflight_allows_the_headers_web_sends(client, settings):
    """Guests pay with X-Order-Token and place orders with Idempotency-Key; a missing one silently breaks checkout."""
    origin = settings.CORS_ALLOWED_ORIGINS[0]
    r = client.options(
        "/api/v1/store/orders/PRZ-26-AAAAAA/payments",
        HTTP_ORIGIN=origin,
        HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
        HTTP_ACCESS_CONTROL_REQUEST_HEADERS="content-type,idempotency-key,x-cart-token,x-client,x-order-token",
    )
    allowed = r.headers["Access-Control-Allow-Headers"].lower()
    assert all(h in allowed for h in ("idempotency-key", "x-cart-token", "x-client", "x-order-token"))


def test_arabic_shoppers_get_arabic_messages(api):
    """Every shopper-facing API message ships in Arabic: the catalogue is complete and actually loaded."""
    from pathlib import Path

    po = (Path(__file__).resolve().parents[2] / "locale/ar/LC_MESSAGES/django.po").read_text()
    assert 'msgstr ""\n\n' not in po.split("\n\n", 1)[1] + "\n\n", "untranslated strings: run makemessages -l ar"
    body = {"order_number": "PRZ-26-ZZZZZZ", "phone_number": "55551234"}
    r = api.post("/api/v1/store/order-lookup", body, format="json", HTTP_ACCEPT_LANGUAGE="ar")
    assert r.status_code == 404 and "لم نجد" in r.json()["error"]["message"]


def test_a_body_that_is_not_an_object_is_a_clear_400_not_a_crash(api):
    from administration.tests.test_admin_orders import staff

    admin = staff("super_admin")
    bodies: list[object] = [[], "text", 5]
    for body in bodies:
        response = admin.put("/api/v1/admin/shipping-methods/standard", body, format="json")
        assert response.status_code == 400 and response.json()["error"]["code"] == "parse_error", body
        assert api.post("/api/v1/store/order-lookup", body, format="json").status_code == 400


def test_unknown_addresses_and_crashes_answer_in_the_error_envelope(api, rf):
    """Found 2026-11-22 (security sweep): /api/v1/<typo> returned Django's HTML 404, which apps can't read."""
    from core.errors import server_error

    r = api.get("/api/v1/no-such-endpoint")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"
    crash = server_error(rf.get("/api/v1/store/products"))
    assert crash.status_code == 500
    assert b"server_error" in crash.content and b"Traceback" not in crash.content


def test_dev_shopper_makes_a_signed_in_shopper_only_in_development(settings):
    import io
    import json

    from django.core.management import CommandError, call_command
    from rest_framework.test import APIClient

    from identity.models import User
    from wallet import services as wallet

    settings.DEBUG = False
    with pytest.raises(CommandError):
        call_command("dev_shopper", stdout=io.StringIO())
    settings.DEBUG = True
    out = io.StringIO()
    call_command("dev_shopper", "--phone", "+97455550998", "--wallet", "50", "--expiring", "20", stdout=out)
    made = json.loads(out.getvalue())
    me = APIClient(HTTP_AUTHORIZATION=f"Bearer {made['access']}").get("/api/v1/store/me/wallet").json()
    assert me["balance"] == "70.000" and me["expiring_amount"] == "20.000"
    assert wallet.balance(User.objects.get(pk=made["user_id"])) == 70


def test_only_public_answers_may_be_kept_by_a_cache(api):
    """2026-12-25: signed out, the browser's Back showed the last person's order again, from its cache."""
    assert api.get("/api/v1/store/cart")["Cache-Control"] == "private, no-store"
    assert api.get("/api/v1/store/me")["Cache-Control"] == "private, no-store"
    assert "public" in api.get("/api/v1/store/app-config")["Cache-Control"]
