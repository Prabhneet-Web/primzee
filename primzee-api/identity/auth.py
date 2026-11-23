from django.conf import settings
from django.utils.translation import gettext as _
from drf_spectacular.contrib.rest_framework_simplejwt import SimpleJWTScheme
from rest_framework import exceptions
from rest_framework_simplejwt.authentication import JWTAuthentication

ACCESS_COOKIE = "primzee_access"
REFRESH_COOKIE = "primzee_refresh"
ADMIN_COOKIES = ("primzee_admin_access", "primzee_admin_refresh")
# Readable by the site (not secret): "a session may exist", so a signed-out visitor never calls /me or refresh.
SESSION_HINT = {"web": "primzee_session", "admin": "primzee_admin_session"}
_SAFE_METHODS = ("GET", "HEAD", "OPTIONS")


def client_platform(request) -> str:
    """From X-Client (e.g. "primzee-app/1.4.2 (ios)") to a user_sessions.client_platform value."""
    client = request.headers.get("X-Client", "").lower()
    if client.startswith("primzee-admin"):
        return "admin"
    if client.startswith("primzee-app"):
        return "ios" if "(ios)" in client else "android"
    return "web"


def cookie_names(request) -> tuple[str, str]:
    """(access, refresh). Shop and admin keep separate cookies, so one browser can hold both sessions and a
    staff token is never sent with shop requests."""
    return ADMIN_COOKIES if client_platform(request) == "admin" else (ACCESS_COOKIE, REFRESH_COOKIE)


def uses_cookies(request) -> bool:
    """Browsers (web, admin) keep tokens in httpOnly cookies; the native app keeps them in the keychain."""
    return client_platform(request) in ("web", "admin")


class TokenAuthentication(JWTAuthentication):
    """Bearer header (app) or the httpOnly access cookie (web, admin)."""

    def authenticate(self, request):
        if self.get_header(request) is not None:
            found = super().authenticate(request)
        else:
            raw = request.COOKIES.get(cookie_names(request)[0])
            if not raw:
                return None
            # Cookies ride along on cross-site requests, so writes must come from our own origins (CSRF guard).
            if (
                request.method not in _SAFE_METHODS
                and request.headers.get("Origin") not in settings.CORS_ALLOWED_ORIGINS
            ):
                raise exceptions.PermissionDenied()
            token = self.get_validated_token(raw.encode())
            found = (self.get_user(token), token)
        if found is not None:
            _session_open(found[1])
        return found


def _session_open(token) -> None:
    """Signing out (this device or every device), a password reset or a password change ends access at once, not
    when the 15-minute access token runs out: the session it was issued for must still be open (one indexed read)."""
    from identity.models import UserSession

    if not UserSession.objects.filter(pk=token.get("sid"), revoked_at__isnull=True).exists():
        raise exceptions.AuthenticationFailed(_("You've been signed out. Sign in again."), code="session_ended")


class TokenAuthenticationScheme(SimpleJWTScheme):
    """OpenAPI: document TokenAuthentication as Bearer JWT (cookies are a browser detail)."""

    target_class = "identity.auth.TokenAuthentication"
