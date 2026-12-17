"""Sign-in and the session/token lifecycle. Views stay thin; all rules live here.

Shoppers (web, app): a phone number verified by a WhatsApp code, or Google / Apple.
Staff (PRIMZEE Admin): email and password, staff accounts only.
"""

import functools
import hashlib
import hmac
import json
import logging
import re
import secrets
import urllib.error
import urllib.request
import uuid
from datetime import timedelta
from typing import NamedTuple

import jwt
from django.conf import settings
from django.contrib.auth import authenticate
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone
from django.utils.translation import get_language, gettext_lazy
from django.utils.translation import gettext as _
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from core.errors import ApiError
from identity.models import IdentityProvider, OtpChallenge, User, UserIdentity, UserSession

log = logging.getLogger(__name__)
_E164 = re.compile(r"^\+[1-9][0-9]{7,14}$")  # [0-9], not \d: Python's \d also matches Arabic-Indic digits
_LATIN = str.maketrans(
    "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669"  # Arabic-Indic
    "\u06f0\u06f1\u06f2\u06f3\u06f4\u06f5\u06f6\u06f7\u06f8\u06f9",  # Persian
    "01234567890123456789",
)


def latin_digits(text: str) -> str:
    """Arabic-Indic and Persian digits as 0-9: a phone set to Arabic types them on its number pad."""
    return text.translate(_LATIN)


def normalize_phone(phone_number: str) -> str:
    """To E.164 in Latin digits; an 8-digit local number is taken as Qatar (+974)."""
    phone = re.sub(r"[\s()-]", "", latin_digits(phone_number.strip()))
    if re.fullmatch(r"[0-9]{8}", phone):
        phone = "+974" + phone
    elif phone.startswith("00"):
        phone = "+" + phone[2:]
    if not _E164.match(phone):
        raise ApiError(
            "invalid_phone_number",
            _("Enter a valid mobile number, for example +974 5555 1234."),
            fields={"phone_number": ["invalid"]},
        )
    return phone


def _code_hash(phone: str, code: str) -> str:
    # Keyed hash: a leaked table can't be brute-forced without the secret key.
    return hmac.new(settings.SECRET_KEY.encode(), f"{phone}:{code}".encode(), hashlib.sha256).hexdigest()


def request_otp(phone: str, purpose: str = OtpChallenge.Purpose.LOGIN) -> None:
    hour_ago = timezone.now() - timedelta(hours=1)
    sent_last_hour = OtpChallenge.objects.filter(destination=phone, created_at__gte=hour_ago).count()
    if sent_last_hour >= settings.OTP_MAX_PER_HOUR:
        raise ApiError("otp_rate_limited", _("Too many codes requested. Please try again in an hour."), 429)
    code = f"{secrets.randbelow(10**6):06d}"
    if settings.DEBUG and not settings.WHATSAPP_TOKEN and settings.DEV_OTP_CODE:
        code = settings.DEV_OTP_CODE
    OtpChallenge.objects.create(
        destination=phone,
        channel=OtpChallenge.Channel.WHATSAPP,
        purpose=purpose,
        code_hash=_code_hash(phone, code),
        expires_at=timezone.now() + settings.OTP_TTL,
    )
    from engagement.services import count

    count("otp_sent")  # with otp_verified: how many shoppers the WhatsApp step loses (Analytics)
    if settings.WHATSAPP_TOKEN:
        send_whatsapp_code(phone, code)
    elif settings.DEBUG:
        log.info("dev otp for %s: %s", phone, code)  # no WhatsApp credentials locally
    else:
        raise ApiError(
            "otp_channel_unavailable", _("WhatsApp codes are unavailable right now. Please try again soon."), 503
        )


def _whatsapp(phone: str, template: dict) -> None:
    """One template message by the WhatsApp Cloud API (Meta). Raises OSError when Meta can't be reached."""
    url = f"https://graph.facebook.com/{settings.WHATSAPP_API_VERSION}/{settings.WHATSAPP_PHONE_NUMBER_ID}/messages"
    payload = {"messaging_product": "whatsapp", "to": phone.lstrip("+"), "type": "template", "template": template}
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode(),
        headers={"Authorization": f"Bearer {settings.WHATSAPP_TOKEN}", "Content-Type": "application/json"},
    )
    urllib.request.urlopen(request, timeout=10).close()  # noqa: S310 (fixed https URL)


def send_whatsapp_code(phone: str, code: str) -> None:
    """WhatsApp Cloud API authentication template with a copy-code button (the code goes in body and button)."""
    template = {
        "name": settings.WHATSAPP_OTP_TEMPLATE,
        "language": {"code": "ar" if get_language() == "ar" else "en"},
        "components": [
            {"type": "body", "parameters": [{"type": "text", "text": code}]},
            {"type": "button", "sub_type": "url", "index": "0", "parameters": [{"type": "text", "text": code}]},
        ],
    }
    try:
        _whatsapp(phone, template)
    except (urllib.error.URLError, TimeoutError):
        log.exception("whatsapp otp send failed")
        raise ApiError(
            "otp_send_failed",
            _("We couldn't send the WhatsApp code. Check the number has WhatsApp and try again."),
            502,
        ) from None


def send_whatsapp_template(phone: str, name: str, language: str, params: dict[str, str]) -> None:
    """A message (order step, reminder...) as its Meta-approved utility template, by named variables. Meta refusing
    it (not approved yet, no WhatsApp on the number) raises ValueError: retrying can't help. Unreachable: OSError."""
    text = {k: " ".join(str(v).split()) or "-" for k, v in params.items()}  # no new lines or empty values in a variable
    template = {
        "name": name,
        "language": {"code": "ar" if language == "ar" else "en"},
        "components": [
            {
                "type": "body",
                "parameters": [{"type": "text", "parameter_name": k, "text": v} for k, v in text.items()],
            }
        ]
        if text
        else [],
    }
    try:
        _whatsapp(phone, template)
    except urllib.error.HTTPError as e:
        if e.code < 500:
            raise ValueError(f"whatsapp refused {name}: {e.code}") from None
        raise


_VERIFY_ERRORS = {  # lazy: translated per request, not frozen at import
    "code_expired": (gettext_lazy("This code has expired. Request a new one."), 400),
    "too_many_attempts": (gettext_lazy("Too many wrong codes. Request a new one."), 429),
    "invalid_code": (gettext_lazy("That code isn't right. Check it and try again."), 400),
}


def _consume_code(phone: str, code: str, purpose: str) -> None:
    """Checks a code for this phone and purpose; wrong guesses are counted (and committed) before the error."""
    now = timezone.now()
    with transaction.atomic():
        challenge = (
            OtpChallenge.objects.select_for_update()
            .filter(destination=phone, purpose=purpose, consumed_at__isnull=True, expires_at__gt=now)
            .order_by("-created_at")
            .first()
        )
        if challenge is None:
            error = "code_expired"
        elif challenge.attempt_count >= settings.OTP_MAX_ATTEMPTS:
            error = "too_many_attempts"
        elif hmac.compare_digest(challenge.code_hash, _code_hash(phone, latin_digits(code))):
            challenge.consumed_at = now
            challenge.save(update_fields=["consumed_at"])
            from engagement.services import count

            count("otp_verified")
            return
        else:
            challenge.attempt_count += 1  # committed: the raise below is outside the transaction
            challenge.save(update_fields=["attempt_count"])
            error = "invalid_code"
    message, http_status = _VERIFY_ERRORS[error]
    raise ApiError(error, message, http_status, fields={"code": [error]})


def _site_language() -> str:
    """A new account's message language: the site's language it signed up on (WhatsApp and email follow it)."""
    return "ar" if get_language() == "ar" else "en"


def verify_otp(phone: str, code: str) -> User:
    """Phone sign-in: the account is found or created by the verified number."""
    _consume_code(phone, code, OtpChallenge.Purpose.LOGIN)
    now = timezone.now()
    user = User.objects.filter(phone_number=phone).first() or User.objects.create_user(
        phone_number=phone, preferred_language=_site_language()
    )
    _check_active(user)
    if user.is_staff:  # staff sign in to PRIMZEE Admin with email, password and two-step, never by a shopper code
        raise ApiError("staff_account", _("This number belongs to a PRIMZEE staff account. Use a personal number."))
    user.phone_verified_at = user.phone_verified_at or now
    user.stepped_up_at = user.last_login = now
    user.save(update_fields=["phone_verified_at", "stepped_up_at", "last_login", "updated_at"])
    return user


def confirmed_recently(user: User) -> bool:
    """A WhatsApp code from the account's own number in the last 10 minutes."""
    return bool(user.stepped_up_at and user.stepped_up_at >= timezone.now() - timedelta(minutes=10))


ORDER_PHONES_TTL = 3600  # ponytail: kept in the cache for an hour, a table if orders need it longer


def order_phones(user: User) -> list[str]:
    """Mobiles this shopper confirmed at checkout for someone else (a sister's, a friend's): an order may use them."""
    return cache.get(f"order-phones:{user.pk}") or []


def verify_phone_for(user: User, phone: str, code: str, *, for_order: bool = False) -> User:
    """A signed-in shopper proves a mobile number. From checkout (`for_order`) a number that isn't the account's own
    is confirmed for orders only: the account never takes another person's number, or that person's sign-in would
    open this account. From Profile it becomes the account's number."""
    if user.is_staff:  # a staff account never takes a shopper's phone sign-in
        raise ApiError("staff_account", _("This is a PRIMZEE staff account. Use a personal account in the shop."))
    _consume_code(phone, code, OtpChallenge.Purpose.VERIFY_CONTACT)
    now = timezone.now()
    if phone == user.phone_number:  # the account's own number proved again: it's her (the wallet asks for this)
        user.phone_verified_at = user.stepped_up_at = now
        user.save(update_fields=["phone_verified_at", "stepped_up_at", "updated_at"])
        return user
    if for_order:
        cache.set(f"order-phones:{user.pk}", [*order_phones(user), phone][-5:], ORDER_PHONES_TTL)
        return user
    if user.phone_number and not confirmed_recently(user):
        # Changing the number moves the sign-in: whoever holds an open session mustn't take the account with theirs.
        raise ApiError(
            "confirm_current_number",
            _(
                "To change your mobile, first confirm your current number %(phone)s: get a code for it here, "
                "then change it."
            )
            % {"phone": user.phone_number},
            403,
            fields={"phone_number": ["confirm_current_number"]},
        )
    if User.objects.filter(phone_number=phone).exclude(pk=user.pk).exists():
        raise ApiError(
            "phone_in_use",
            _(
                "This number already has a PRIMZEE account. Sign in with it, then connect Google or Apple in "
                "your account, under Profile, so you keep one account."
            ),
            409,
        )
    if not user.phone_number:  # a first number: the only one she has, so it counts as her
        user.stepped_up_at = now
    user.phone_number, user.phone_verified_at = phone, now
    user.save(update_fields=["phone_number", "phone_verified_at", "stepped_up_at", "updated_at"])
    return user


def staff_login(email: str, password: str, code: str = "") -> User:
    """PRIMZEE Admin. authenticate() hashes even for unknown emails, so timing reveals nothing. With two-step sign-in
    on, the password alone opens nothing: `code` (from the authenticator app, or a recovery code) must match too, and
    a wrong code counts towards the lockout like a wrong password."""
    email = email.strip().lower()
    failures_key = f"staff-login-failures:{email}"
    locked = cache.get(failures_key, 0) >= settings.STAFF_LOGIN_MAX_FAILURES
    user = authenticate(username=email, password=password)
    if locked:
        # Anyone's wrong guesses lock the email, but not its owner: with two-step sign-in on, the right password and a
        # fresh code still open it. Wrong codes here have a small limit of their own, so codes can't be guessed.
        codes_key = f"staff-login-locked-codes:{email}"
        tries = cache.get(codes_key, 0)
        if not (user and user.is_staff and user.totp_enabled_at and code.strip() and tries < 5):
            raise ApiError("too_many_attempts", _("Too many failed sign-ins. Try again in 15 minutes."), 429)
        if not use_two_step_code(user, code):
            cache.set(codes_key, tries + 1, timeout=int(settings.STAFF_LOGIN_LOCKOUT.total_seconds()))
            raise ApiError("too_many_attempts", _("Too many failed sign-ins. Try again in 15 minutes."), 429)
    elif user is None or not user.is_staff:
        cache.set(
            failures_key, cache.get(failures_key, 0) + 1, timeout=int(settings.STAFF_LOGIN_LOCKOUT.total_seconds())
        )
        raise ApiError("invalid_credentials", _("Email or password is incorrect."), 401)
    elif user.totp_enabled_at:
        if not code.strip():
            raise ApiError("two_step_needed", _("Enter the 6-digit code from your authenticator app."), 401)
        if not use_two_step_code(user, code):
            cache.set(
                failures_key,
                cache.get(failures_key, 0) + 1,
                timeout=int(settings.STAFF_LOGIN_LOCKOUT.total_seconds()),
            )
            raise ApiError(
                "invalid_code",
                _("That code isn't right. Use the newest code in your app, or a recovery code."),
                401,
                fields={"code": ["invalid"]},
            )
    cache.delete(failures_key)
    user.last_login = timezone.now()
    user.save(update_fields=["last_login", "updated_at"])
    return user


def use_two_step_code(user: User, code: str) -> bool:
    """An authenticator code not used before, or one of the recovery codes (then it's spent)."""
    from identity import twostep

    code = latin_digits(code.strip().replace(" ", ""))
    if code.isdigit():
        step = twostep.matching_step(user.totp_secret, code, user.totp_last_step)
        if step is None:
            return False
        User.objects.filter(pk=user.pk).update(totp_last_step=step)
        return True
    spent = twostep.hashed(code)
    if spent not in user.totp_recovery:
        return False
    user.totp_recovery = [c for c in user.totp_recovery if c != spent]
    user.save(update_fields=["totp_recovery"])
    return True


def _check_active(user: User) -> None:
    if not user.is_active:
        raise ApiError("account_disabled", _("This account is disabled. Contact PRIMZEE support."), 403)


class _Provider(NamedTuple):
    jwks_url: str
    issuers: list[str]
    audiences_setting: str  # our client ids: the token's `aud` must be one of them


_PROVIDERS = {
    IdentityProvider.GOOGLE: _Provider(
        "https://www.googleapis.com/oauth2/v3/certs",
        ["https://accounts.google.com", "accounts.google.com"],
        "GOOGLE_CLIENT_IDS",
    ),
    IdentityProvider.APPLE: _Provider(
        "https://appleid.apple.com/auth/keys", ["https://appleid.apple.com"], "APPLE_CLIENT_IDS"
    ),
}


@functools.cache
def _jwks_client(url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(url, cache_keys=True, lifespan=3600)


def verify_id_token(provider: str, id_token: str, nonce: str | None = None) -> dict:
    """Checks a Google / Apple ID token: signature (provider JWKS), issuer, audience (our client ids), expiry, nonce."""
    config = _PROVIDERS[IdentityProvider(provider)]
    audiences: list[str] = getattr(settings, config.audiences_setting)
    if not audiences:
        raise ApiError(
            "provider_unavailable", _("This sign-in option isn't available yet. Use your phone number."), 503
        )
    rejected = ApiError("invalid_id_token", _("We couldn't confirm that sign-in. Please try again."), 401)
    try:
        signing_key = _jwks_client(config.jwks_url).get_signing_key_from_jwt(id_token)
        claims = jwt.decode(
            id_token,
            signing_key.key,
            algorithms=["RS256"],
            audience=audiences,
            issuer=config.issuers,
            options={"require": ["exp", "iat", "iss", "aud", "sub"]},
        )
    except jwt.PyJWKClientConnectionError:
        raise ApiError(
            "provider_unavailable", _("Sign-in is busy right now. Please try again in a moment."), 503
        ) from None
    except jwt.PyJWTError:
        raise rejected from None
    if nonce is not None and claims.get("nonce") not in (nonce, hashlib.sha256(nonce.encode()).hexdigest()):
        raise rejected
    return claims


def social_user(provider: str, claims: dict, first_name: str = "", last_name: str = "") -> User:
    """Finds the user for a provider account, linking by verified email the first time."""
    email_verified = str(claims.get("email_verified", "")).lower() == "true"
    email = (claims.get("email") or "").lower() if email_verified else ""
    with transaction.atomic():
        identity = (
            UserIdentity.objects.select_related("user")
            .filter(provider=provider, provider_subject=claims["sub"])
            .first()
        )
        if identity:
            user = identity.user
        else:
            if not email:
                raise ApiError(
                    "email_required",
                    _("Allow PRIMZEE to see your email when you sign in, or sign in with your phone number."),
                )
            if User.objects.filter(email=email, is_staff=True).exists():
                raise ApiError(
                    "staff_account", _("This email belongs to a PRIMZEE staff account. Use a personal account.")
                )
            # Only a proved email joins the sign-in to an account: anyone can type someone else's email in Profile,
            # and that person's Google sign-in would then open the typist's account. An unproved one is freed.
            proved = User.objects.filter(email=email, email_verified_at__isnull=False).first()
            if proved is None:
                User.objects.filter(email=email, email_verified_at__isnull=True).update(email=None)
            user = proved or User.objects.create_user(
                email=email,
                first_name=first_name[:80],
                last_name=last_name[:80],
                preferred_language=_site_language(),
            )
            if user.is_staff:  # staff sign in to PRIMZEE Admin with email and password, never via a shopper login
                raise ApiError(
                    "staff_account", _("This email belongs to a PRIMZEE staff account. Use a personal account.")
                )
            UserIdentity.objects.create(user=user, provider=provider, provider_subject=claims["sub"], email=email)
        _check_active(user)
        now = timezone.now()
        if email and user.email == email and user.email_verified_at is None:
            user.email_verified_at = now
        if not user.first_name and first_name:  # Apple sends the name to the client only on first sign-in
            user.first_name, user.last_name = first_name[:80], last_name[:80]
        user.last_login = now
        user.save(update_fields=["email_verified_at", "first_name", "last_name", "last_login", "updated_at"])
    return user


def _has_history(user: User) -> bool:
    """Orders, wallet credit or points: an account its owner would miss."""
    from orders.models import Order
    from shopping.models import PointsEntry
    from wallet.models import WalletLot

    return (
        Order.objects.filter(user=user).exists()
        or WalletLot.objects.filter(user=user).exists()
        or PointsEntry.objects.filter(user=user).exists()
    )


def link_identity(user: User, provider: str, claims: dict) -> None:
    """Connects a Google / Apple account to the signed-in shopper, so one person keeps one account. A second, empty
    account that the Google / Apple account made by mistake hands it over (and is closed if nothing else signs in to
    it); one with orders, credit or points is never taken over."""
    name = IdentityProvider(provider).label
    if user.is_staff:
        raise ApiError("staff_account", _("This email belongs to a PRIMZEE staff account. Use a personal account."))
    email_verified = str(claims.get("email_verified", "")).lower() == "true"
    email = (claims.get("email") or "").lower() if email_verified else ""
    with transaction.atomic():
        identity = (
            UserIdentity.objects.select_for_update()
            .select_related("user")
            .filter(provider=provider, provider_subject=claims["sub"])
            .first()
        )
        if identity and identity.user_id == user.pk:
            return
        if UserIdentity.objects.filter(user=user, provider=provider).exists():
            raise ApiError(
                "provider_connected",
                _("You've already connected a %(provider)s account. Disconnect it first.") % {"provider": name},
                409,
            )
        if identity is None:
            UserIdentity.objects.create(user=user, provider=provider, provider_subject=claims["sub"], email=email)
        else:
            other = identity.user
            if other.is_staff or _has_history(other):
                raise ApiError(
                    "identity_in_use",
                    _(
                        "This %(provider)s account already has its own PRIMZEE account with orders. Contact us to "
                        "combine the two accounts."
                    )
                    % {"provider": name},
                    409,
                )
            identity.user = user
            identity.save(update_fields=["user"])
            if other.phone_verified_at is None and not other.identities.exists():  # nothing signs in to it now
                from identity.account import erase  # closed like a deleted account; its email is free again

                erase(other)
        if email and not user.email and not User.objects.filter(email=email).exclude(pk=user.pk).exists():
            user.email, user.email_verified_at = email, timezone.now()
            user.save(update_fields=["email", "email_verified_at", "updated_at"])


def unlink_identity(user: User, provider: str) -> None:
    """Disconnects Google / Apple, never the last way in (a verified phone or another connected account must stay)."""
    with transaction.atomic():
        mine = UserIdentity.objects.select_for_update().filter(user=user, provider=provider)
        if not mine.exists():
            return
        if user.phone_verified_at is None and not UserIdentity.objects.filter(user=user).exclude(provider=provider):
            raise ApiError(
                "last_sign_in",
                _("This is your only way to sign in. Verify a mobile number or connect another account first."),
                409,
            )
        mine.delete()


def start_session(user: User, platform: str, device_name: str = "", ip_address: str | None = None) -> tuple[str, str]:
    session = UserSession.objects.create(
        user=user,
        client_platform=platform,
        device_name=device_name[:120],
        ip_address=ip_address,
        refresh_token_jti=uuid.uuid4(),
        expires_at=timezone.now() + settings.REFRESH_TOKEN_LIFETIME,
    )
    return _issue_tokens(session)


def _issue_tokens(session: UserSession) -> tuple[str, str]:
    refresh = RefreshToken.for_user(session.user)
    refresh["sid"] = session.pk  # copied into the access token too, so logout knows its session
    session.refresh_token_jti = uuid.UUID(refresh["jti"])
    session.save(update_fields=["refresh_token_jti"])
    return str(refresh.access_token), str(refresh)


def rotate_refresh_token(raw_refresh: str) -> tuple[str, str]:
    """Refresh tokens are single-use. Presenting an old one revokes the session (it was copied)."""
    expired = ApiError("session_expired", _("Your session has expired. Please sign in again."), 401)
    try:
        token = RefreshToken(raw_refresh)  # type: ignore[arg-type]
    except TokenError:
        raise expired from None
    now = timezone.now()
    with transaction.atomic():
        session = UserSession.objects.select_for_update().select_related("user").filter(pk=token.get("sid")).first()
        if session is None or session.revoked_at or session.expires_at <= now or not session.user.is_active:
            raise expired
        if session.refresh_token_jti != uuid.UUID(token["jti"]):
            session.revoked_at = now  # committed: the raise below is outside the transaction
            session.save(update_fields=["revoked_at"])
        else:
            return _issue_tokens(session)
    log.warning("refresh token reuse; session %s revoked", session.pk)
    raise expired


def revoke_sessions(user: User, session_id: int | None = None, keep: int | None = None) -> None:
    """Signs out one session, or every one (but `keep`, the device making the change)."""
    sessions = UserSession.objects.filter(user=user, revoked_at__isnull=True)
    if session_id is not None:
        sessions = sessions.filter(pk=session_id)
    if keep is not None:
        sessions = sessions.exclude(pk=keep)
    sessions.update(revoked_at=timezone.now())


def set_staff_password(user: User, password: str, *, must_change: bool, keep_session: int | None = None) -> None:
    """Staff passwords are set in PRIMZEE Admin, never by email: by an owner (adding someone, or a reset: they choose
    their own at next sign-in when `must_change`) or by the staff member themselves. Every other session ends."""
    from django.contrib.auth.password_validation import validate_password
    from django.core.exceptions import ValidationError

    try:
        validate_password(password, user)
    except ValidationError as error:
        raise ApiError("weak_password", " ".join(error.messages), fields={"password": ["weak"]}) from None
    user.set_password(password)
    user.must_change_password = must_change
    user.save(update_fields=["password", "must_change_password", "updated_at"])
    revoke_sessions(user, keep=keep_session)
