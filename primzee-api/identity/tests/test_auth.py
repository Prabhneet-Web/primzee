import json
import time
from datetime import timedelta
from functools import partial
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from django.conf import settings
from django.utils import timezone
from rest_framework.test import APIClient

from identity import services
from identity.models import OtpChallenge, User, UserIdentity, UserSession

pytestmark = pytest.mark.django_db
PHONE = {"phone_number": "+974 5555 1234"}


@pytest.fixture
def whatsapp(settings, monkeypatch):
    """Captures WhatsApp codes instead of calling Meta."""
    settings.WHATSAPP_TOKEN = "test-token"
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(services, "send_whatsapp_code", lambda phone, code: sent.append((phone, code)))
    return sent


def _login(client, whatsapp) -> dict:
    assert client.post("/api/v1/auth/otp/request", PHONE, format="json").status_code == 202
    response = client.post("/api/v1/auth/otp/verify", {**PHONE, "code": whatsapp[-1][1]}, format="json")
    assert response.status_code == 200, response.json()
    return response.json()


# --- shoppers: phone number + WhatsApp code -------------------------------------------------------------------


def test_phone_number_is_required(api):
    response = api.post("/api/v1/auth/otp/request", {}, format="json")
    assert response.status_code == 400 and response.json()["error"]["fields"] == {"phone_number": ["required"]}


def test_whatsapp_login_creates_verified_phone_user_with_app_tokens(api, whatsapp):
    body = _login(api, whatsapp)
    assert whatsapp[0][0] == "+97455551234"  # normalised to E.164
    assert body["user"]["phone_number"] == "+97455551234" and body["access"] and body["refresh"]
    user = User.objects.get(phone_number="+97455551234")
    assert user.phone_verified_at is not None and not user.has_usable_password()
    assert UserSession.objects.get(user=user).client_platform == "ios"


def test_whatsapp_cloud_api_payload(settings, monkeypatch):
    settings.WHATSAPP_TOKEN, settings.WHATSAPP_PHONE_NUMBER_ID = "tkn", "123"
    captured: dict = {}

    def fake_urlopen(request, timeout):
        captured.update(url=request.full_url, body=json.loads(request.data), auth=request.headers["Authorization"])
        return SimpleNamespace(close=lambda: None)

    monkeypatch.setattr(services.urllib.request, "urlopen", fake_urlopen)
    services.send_whatsapp_code("+97455551234", "654321")
    template = captured["body"]["template"]
    assert captured["url"].endswith("/123/messages") and captured["auth"] == "Bearer tkn"
    assert captured["body"]["to"] == "97455551234" and template["name"] == "primzee_login_code"
    assert template["components"][0]["parameters"][0]["text"] == "654321"  # body
    assert template["components"][1] == {
        "type": "button",
        "sub_type": "url",
        "index": "0",
        "parameters": [{"type": "text", "text": "654321"}],
    }  # copy-code button


def test_web_client_gets_httponly_cookies_not_body_tokens(whatsapp):
    web = APIClient(HTTP_X_CLIENT="primzee-web/1.0.0")
    web.post("/api/v1/auth/otp/request", PHONE, format="json")
    response = web.post("/api/v1/auth/otp/verify", {**PHONE, "code": whatsapp[-1][1]}, format="json")
    assert "access" not in response.json()
    assert response.cookies["primzee_access"]["httponly"] and response.cookies["primzee_refresh"]["httponly"]
    assert response.cookies["primzee_refresh"]["path"] == "/api/v1/auth/"
    # The hint the site reads to skip /me and refresh for signed-out visitors: not secret, not httpOnly.
    assert response.cookies["primzee_session"].value == "1" and not response.cookies["primzee_session"]["httponly"]

    # A failed refresh (here: the session was signed out elsewhere) clears every session cookie, hint included.
    origin = settings.CORS_ALLOWED_ORIGINS[0]  # cookie-authenticated writes must come from our own sites
    assert web.post("/api/v1/auth/logout-all", HTTP_ORIGIN=origin).status_code == 204
    web.cookies.load({"primzee_refresh": response.cookies["primzee_refresh"].value})  # an old tab still holds it
    failed = web.post("/api/v1/auth/token/refresh", {}, format="json")
    assert failed.status_code == 401 and failed.json()["error"]["code"] == "session_expired"
    assert failed.cookies["primzee_session"]["max-age"] == 0 and failed.cookies["primzee_refresh"]["max-age"] == 0


def test_tokens_stay_on_the_api_host_and_only_the_hint_is_shared(settings, whatsapp):
    # Live, the sites are on primzee.com and admin.primzee.com, images on cdn. and the try-on on tryon.: the tokens must
    # reach only api.primzee.com, while the readable hint goes on .primzee.com for the sites to read.
    settings.AUTH_COOKIE_DOMAIN = ".primzee.com"
    web = APIClient(HTTP_X_CLIENT="primzee-web/1.0.0")
    web.post("/api/v1/auth/otp/request", PHONE, format="json")
    response = web.post("/api/v1/auth/otp/verify", {**PHONE, "code": whatsapp[-1][1]}, format="json")
    assert response.cookies["primzee_access"]["domain"] == "" and response.cookies["primzee_refresh"]["domain"] == ""
    assert response.cookies["primzee_session"]["domain"] == ".primzee.com"

    origin = settings.CORS_ALLOWED_ORIGINS[0]
    out = web.post("/api/v1/auth/logout", HTTP_ORIGIN=origin)
    assert out.cookies["primzee_access"]["domain"] == "" and out.cookies["primzee_session"]["domain"] == ".primzee.com"


def test_arabic_indic_digits_in_the_number_and_the_code_work_and_are_stored_latin(api, whatsapp):
    # A phone set to Arabic types Arabic-Indic digits on its number pad: the number and the code must still work.
    arabic = str.maketrans("0123456789", "".join(chr(0x0660 + n) for n in range(10)))
    sent = api.post("/api/v1/auth/otp/request", {"phone_number": "5555 1234".translate(arabic)}, format="json")
    assert sent.status_code == 202 and sent.json()["phone_number"] == "+97455551234"
    code = whatsapp[-1][1]
    verified = api.post(
        "/api/v1/auth/otp/verify", {"phone_number": "+97455551234", "code": code.translate(arabic)}, format="json"
    )
    assert verified.status_code == 200
    assert User.objects.filter(phone_number="+97455551234").exists()  # stored in Latin digits


def test_wrong_code_counts_attempts_then_locks(api, whatsapp):
    api.post("/api/v1/auth/otp/request", PHONE, format="json")
    for _ in range(5):
        response = api.post("/api/v1/auth/otp/verify", {**PHONE, "code": "000000"}, format="json")
        assert response.json()["error"]["code"] == "invalid_code"
    assert OtpChallenge.objects.get().attempt_count == 5  # attempts survive the error response
    response = api.post("/api/v1/auth/otp/verify", {**PHONE, "code": whatsapp[-1][1]}, format="json")
    assert response.status_code == 429 and response.json()["error"]["code"] == "too_many_attempts"


def test_expired_code_is_rejected(api, whatsapp):
    api.post("/api/v1/auth/otp/request", PHONE, format="json")
    OtpChallenge.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    response = api.post("/api/v1/auth/otp/verify", {**PHONE, "code": whatsapp[-1][1]}, format="json")
    assert response.json()["error"]["code"] == "code_expired"


def test_codes_are_capped_per_number(api, whatsapp):
    for _ in range(5):
        assert api.post("/api/v1/auth/otp/request", PHONE, format="json").status_code == 202
    response = api.post("/api/v1/auth/otp/request", PHONE, format="json")
    assert response.status_code == 429 and response.json()["error"]["code"] == "otp_rate_limited"


def test_whatsapp_without_credentials_is_refused_in_production(api):
    response = api.post("/api/v1/auth/otp/request", PHONE, format="json")
    assert response.status_code == 503 and response.json()["error"]["code"] == "otp_channel_unavailable"


# --- staff: email and password (PRIMZEE Admin) ----------------------------------------------------------------

STAFF_PASSWORD = "plum-noir-lens-2026"


@pytest.fixture
def admin_client():
    User.objects.create_user(email="ops@primzee.com", password=STAFF_PASSWORD, is_staff=True)
    return APIClient(HTTP_X_CLIENT="primzee-admin/1.0.0")


def test_staff_password_login_sets_admin_session_cookies(admin_client):
    response = admin_client.post(
        "/api/v1/auth/staff/login", {"email": "OPS@primzee.com", "password": STAFF_PASSWORD}, format="json"
    )
    assert response.status_code == 200 and response.json()["user"]["is_staff"] is True
    assert "access" not in response.json() and response.cookies["primzee_admin_access"]["httponly"]
    assert "primzee_access" not in response.cookies  # the shop session in the same browser is left alone
    assert UserSession.objects.get().client_platform == "admin"

    # The staff cookie only works for admin requests: the shop never receives a staff identity.
    assert admin_client.get("/api/v1/admin/me").json()["email"] == "ops@primzee.com"
    shop = APIClient(HTTP_X_CLIENT="primzee-web/0.1.0")
    shop.cookies = admin_client.cookies
    assert shop.get("/api/v1/store/me").status_code == 401


def test_wrong_password_and_non_staff_get_the_same_error(admin_client):
    User.objects.create_user(email="shopper@example.com", password=STAFF_PASSWORD)
    wrong = admin_client.post(
        "/api/v1/auth/staff/login", {"email": "ops@primzee.com", "password": "nope"}, format="json"
    )
    shopper = admin_client.post(
        "/api/v1/auth/staff/login", {"email": "shopper@example.com", "password": STAFF_PASSWORD}, format="json"
    )
    assert wrong.status_code == shopper.status_code == 401
    assert wrong.json()["error"]["code"] == shopper.json()["error"]["code"] == "invalid_credentials"


def test_staff_login_locks_after_repeated_failures(admin_client):
    for _ in range(10):
        admin_client.post("/api/v1/auth/staff/login", {"email": "ops@primzee.com", "password": "nope"}, format="json")
    locked = admin_client.post(
        "/api/v1/auth/staff/login", {"email": "ops@primzee.com", "password": STAFF_PASSWORD}, format="json"
    )
    assert locked.status_code == 429 and locked.json()["error"]["code"] == "too_many_attempts"


def test_a_good_sign_in_clears_the_count_of_wrong_ones(admin_client):
    """R2-06: a few typos spread over a week never add up to a lockout."""
    login = partial(admin_client.post, "/api/v1/auth/staff/login", format="json")
    for _ in range(2):
        for _ in range(settings.STAFF_LOGIN_MAX_FAILURES - 1):
            assert login({"email": "ops@primzee.com", "password": "nope"}).status_code == 401
        assert login({"email": "ops@primzee.com", "password": STAFF_PASSWORD}).status_code == 200


# --- shoppers: Google and Apple --------------------------------------------------------------------------------

_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


@pytest.fixture
def providers(settings, monkeypatch):
    settings.GOOGLE_CLIENT_IDS = ["web.apps.googleusercontent.com"]
    settings.APPLE_CLIENT_IDS = ["com.primzee.web", "com.primzee.app"]
    signing_key = SimpleNamespace(key=_KEY.public_key())
    monkeypatch.setattr(
        services, "_jwks_client", lambda url: SimpleNamespace(get_signing_key_from_jwt=lambda t: signing_key)
    )


def _id_token(provider="google", **claims) -> str:
    now = int(time.time())
    base = {
        "google": {"iss": "https://accounts.google.com", "aud": "web.apps.googleusercontent.com"},
        "apple": {"iss": "https://appleid.apple.com", "aud": "com.primzee.app"},
    }[provider]
    body = {**base, "sub": "sub-1", "email": "Layla@Example.com", "email_verified": True, "iat": now, "exp": now + 600}
    return jwt.encode({**body, **claims}, _KEY, algorithm="RS256", headers={"kid": "k1"})


def _social(client, provider="google", **fields):
    return client.post("/api/v1/auth/social", {"provider": provider, **fields}, format="json")


def test_google_sign_in_creates_user_and_identity_once(api, providers):
    first = _social(api, id_token=_id_token())
    assert first.status_code == 200, first.json()
    assert first.json()["user"]["email"] == "layla@example.com"
    again = _social(api, id_token=_id_token())
    assert again.status_code == 200
    assert User.objects.filter(email="layla@example.com").count() == 1
    assert UserIdentity.objects.get().provider == "google"
    assert User.objects.get(email="layla@example.com").email_verified_at is not None


def test_apple_with_same_verified_email_links_to_existing_user(api, providers):
    _social(api, id_token=_id_token())
    apple = _id_token("apple", sub="apple-sub", email_verified="true")  # Apple sends a string
    response = _social(api, "apple", id_token=apple, first_name="Layla", last_name="Haddad")
    assert response.status_code == 200
    assert User.objects.filter(email="layla@example.com").count() == 1 and UserIdentity.objects.count() == 2
    assert User.objects.get(email="layla@example.com").first_name == "Layla"


@pytest.mark.parametrize(
    ("claims", "code"),
    [
        ({"aud": "someone-else"}, "invalid_id_token"),
        ({"iss": "https://evil.example"}, "invalid_id_token"),
        ({"exp": int(time.time()) - 10}, "invalid_id_token"),
        ({"email_verified": False}, "email_required"),
    ],
)
def test_bad_id_tokens_are_rejected(api, providers, claims, code):
    response = _social(api, id_token=_id_token(**claims))
    assert response.json()["error"]["code"] == code and not User.objects.filter(email="layla@example.com").exists()


def test_nonce_must_match(api, providers):
    response = _social(api, id_token=_id_token(nonce="abc"), nonce="different")
    assert response.status_code == 401
    assert _social(api, id_token=_id_token(nonce="abc"), nonce="abc").status_code == 200


def test_social_login_never_links_to_staff(api, providers):
    User.objects.create_user(email="layla@example.com", is_staff=True)
    response = _social(api, id_token=_id_token())
    assert response.json()["error"]["code"] == "staff_account" and not UserIdentity.objects.exists()


def test_unconfigured_provider_is_unavailable(api):
    response = _social(api, id_token=_id_token())
    assert response.status_code == 503 and response.json()["error"]["code"] == "provider_unavailable"


# --- sessions ---------------------------------------------------------------------------------------------------


def test_refresh_rotates_and_reuse_revokes_session(api, whatsapp):
    first = _login(api, whatsapp)["refresh"]
    rotated = api.post("/api/v1/auth/token/refresh", {"refresh": first}, format="json")
    assert rotated.status_code == 200 and rotated.json()["refresh"] != first
    # Replaying the old token means it was copied: the whole session is revoked.
    assert api.post("/api/v1/auth/token/refresh", {"refresh": first}, format="json").status_code == 401
    assert UserSession.objects.get().revoked_at is not None
    replay = api.post("/api/v1/auth/token/refresh", {"refresh": rotated.json()["refresh"]}, format="json")
    assert replay.status_code == 401


def test_logout_everywhere_revokes_all_sessions(api, whatsapp):
    tokens = _login(api, whatsapp)
    _login(api, whatsapp)
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    assert api.post("/api/v1/auth/logout-all").status_code == 204
    assert not UserSession.objects.filter(revoked_at__isnull=True).exists()


def test_cookie_writes_from_foreign_origin_are_blocked(whatsapp):
    web = APIClient(HTTP_X_CLIENT="primzee-web/1.0.0")
    web.post("/api/v1/auth/otp/request", PHONE, format="json")
    web.post("/api/v1/auth/otp/verify", {**PHONE, "code": whatsapp[-1][1]}, format="json")
    assert web.post("/api/v1/auth/logout", HTTP_ORIGIN="https://evil.example").status_code == 403
    assert web.post("/api/v1/auth/logout", HTTP_ORIGIN="http://localhost:3000").status_code == 204


def test_forged_expired_and_unsigned_tokens_are_refused():
    from identity.services import revoke_sessions, start_session

    staff = User.objects.create_user(email="ops@primzee.com", password=STAFF_PASSWORD, is_staff=True)
    good, _refresh = start_session(staff, "admin")
    claims = jwt.decode(good, options={"verify_signature": False})
    forged = [
        jwt.encode(claims, "a-guessed-key-" * 4, algorithm="HS256"),  # signed with the wrong key
        jwt.encode(claims, "", algorithm="none"),  # "alg: none"
        jwt.encode({**claims, "exp": int(time.time()) - 1}, str(settings.SIMPLE_JWT["SIGNING_KEY"]), algorithm="HS256"),
        good[:-2] + ("AA" if not good.endswith("AA") else "BB"),  # tampered signature
    ]
    for token in [*forged, good]:
        for client in (APIClient(HTTP_AUTHORIZATION=f"Bearer {token}"), APIClient(HTTP_X_CLIENT="primzee-admin/1")):
            client.cookies["primzee_admin_access"] = token
            status = client.get("/api/v1/admin/me").status_code
            assert status == (200 if token == good else 401), (token[:20], status)
    revoke_sessions(staff)  # signed out everywhere (or a password reset): a token they still hold stops at once
    assert APIClient(HTTP_AUTHORIZATION=f"Bearer {good}").get("/api/v1/admin/me").status_code == 401
    good, _refresh = start_session(staff, "admin")
    staff.is_active = False  # removed staff: likewise
    staff.save()
    assert APIClient(HTTP_AUTHORIZATION=f"Bearer {good}").get("/api/v1/admin/me").status_code == 401


def test_a_fixed_dev_code_works_only_locally(settings):
    settings.DEV_OTP_CODE = "123456"
    settings.WHATSAPP_TOKEN = ""
    api = APIClient()

    settings.DEBUG = True
    api.post("/api/v1/auth/otp/request", PHONE, format="json")
    signed_in = api.post("/api/v1/auth/otp/verify", {**PHONE, "code": "123456"}, format="json")
    assert signed_in.status_code == 200

    settings.DEBUG = False  # a live server never takes it (nor with WhatsApp connected)
    assert api.post("/api/v1/auth/otp/request", {"phone_number": "+974 5555 0000"}, format="json").status_code == 503
    challenge = OtpChallenge.objects.filter(destination="+97455550000").get()
    assert challenge.code_hash != services._code_hash("+97455550000", "123456")


def test_an_account_made_on_the_arabic_site_gets_its_messages_in_arabic(api, whatsapp):
    """BUG-WEB-20: everyone started with English, so WhatsApp reminders went to Arabic shoppers in English."""
    assert api.post("/api/v1/auth/otp/request", PHONE, format="json", HTTP_ACCEPT_LANGUAGE="ar").status_code == 202
    code = {**PHONE, "code": whatsapp[-1][1]}
    assert api.post("/api/v1/auth/otp/verify", code, format="json", HTTP_ACCEPT_LANGUAGE="ar").status_code == 200
    assert User.objects.get(phone_number="+97455551234").preferred_language == "ar"
