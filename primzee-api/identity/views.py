from django.conf import settings
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from core.errors import ApiError, exception_handler
from identity import services
from identity.auth import SESSION_HINT, client_platform, cookie_names, uses_cookies
from identity.models import IdentityProvider, User


class OtpRequestSerializer(serializers.Serializer):
    phone_number = serializers.CharField(max_length=20, help_text="The code is sent by WhatsApp.")


class OtpVerifySerializer(OtpRequestSerializer):
    code = serializers.RegexField(r"^\d{6}$")


class StaffLoginSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(max_length=128, trim_whitespace=False, style={"input_type": "password"})
    code = serializers.CharField(
        max_length=20,
        required=False,
        allow_blank=True,  # the admin sends "" until the code is asked for
        default="",
        help_text="Two-step sign-in: authenticator code or recovery code",
    )


class SocialSignInSerializer(serializers.Serializer):
    provider = serializers.ChoiceField(choices=IdentityProvider.choices)
    id_token = serializers.CharField(max_length=4096)
    nonce = serializers.CharField(max_length=255, required=False)
    first_name = serializers.CharField(
        max_length=80, required=False, default="", help_text="Apple: first sign-in only."
    )
    last_name = serializers.CharField(max_length=80, required=False, default="")


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["email", "phone_number", "first_name", "last_name", "preferred_language", "is_staff"]


SessionSerializer = inline_serializer(
    "Session",
    {
        "user": UserSerializer(),
        "access": serializers.CharField(required=False, help_text="App only. Web and admin get httpOnly cookies."),
        "refresh": serializers.CharField(required=False, help_text="App only."),
    },
)


def _set_cookie(
    response: Response, name: str, value: str, max_age: int, path: str = "/", httponly=True, domain=None
) -> None:
    response.set_cookie(
        name,
        value,
        max_age=max_age,
        path=path,
        domain=domain,  # tokens: this host only; the hint: the parent domain (settings.AUTH_COOKIE_DOMAIN)
        secure=settings.AUTH_COOKIE_SECURE,
        httponly=httponly,
        samesite="Lax",
    )


def _forget(request, response: Response) -> Response:
    """Signed out or the refresh failed: drop the session cookies and the hint (browsers only)."""
    if not uses_cookies(request):
        return response
    access_cookie, refresh_cookie = cookie_names(request)
    response.delete_cookie(access_cookie)
    response.delete_cookie(refresh_cookie, path="/api/v1/auth/")
    response.delete_cookie(SESSION_HINT[client_platform(request)], domain=settings.AUTH_COOKIE_DOMAIN)
    return response


def _session_response(request, access: str, refresh: str, body: dict, status_code=status.HTTP_200_OK) -> Response:
    if not uses_cookies(request):
        return Response({**body, "access": access, "refresh": refresh}, status=status_code)
    response = Response(body, status=status_code)
    access_cookie, refresh_cookie = cookie_names(request)
    lifetime = int(settings.REFRESH_TOKEN_LIFETIME.total_seconds())
    # The access cookie outlives its 15-minute token on purpose: an expired token is still sent, gets a 401 and is
    # renewed. A cookie that vanished at 15 minutes made bag and checkout calls look like a guest's (an empty bag).
    _set_cookie(response, access_cookie, access, lifetime)
    _set_cookie(response, refresh_cookie, refresh, lifetime, "/api/v1/auth/")
    _set_cookie(
        response,
        SESSION_HINT[client_platform(request)],
        "1",
        lifetime,
        httponly=False,
        domain=settings.AUTH_COOKIE_DOMAIN,
    )
    return response


def _start(request, user: User) -> Response:
    access, refresh = services.start_session(
        user, client_platform(request), request.headers.get("User-Agent", ""), request.META.get("REMOTE_ADDR")
    )
    return _session_response(request, access, refresh, {"user": UserSerializer(user).data})


class OtpRequestView(APIView):
    """Shoppers: sends a 6-digit code to the phone number by WhatsApp."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_request"

    def throttled(self, request, wait):
        from engagement.services import count

        count("otp_throttled")  # beside otp_sent: shoppers the limit per address turned away (Analytics)
        super().throttled(request, wait)

    @extend_schema(
        request=OtpRequestSerializer,
        tags=["auth"],
        responses={
            202: inline_serializer(
                "OtpSent", {"phone_number": serializers.CharField(), "expires_in": serializers.IntegerField()}
            )
        },
    )
    def post(self, request):
        data = OtpRequestSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        phone = services.normalize_phone(data.validated_data["phone_number"])
        services.request_otp(phone)
        return Response(
            {"phone_number": phone, "expires_in": int(settings.OTP_TTL.total_seconds())},
            status=status.HTTP_202_ACCEPTED,
        )


class OtpVerifyView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_verify"

    @extend_schema(request=OtpVerifySerializer, responses={200: SessionSerializer}, tags=["auth"])
    def post(self, request):
        data = OtpVerifySerializer(data=request.data)
        data.is_valid(raise_exception=True)
        phone = services.normalize_phone(data.validated_data["phone_number"])
        return _start(request, services.verify_otp(phone, data.validated_data["code"]))


class StaffLoginView(APIView):
    """PRIMZEE Admin: email and password, staff accounts only."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "staff_login"

    @extend_schema(request=StaffLoginSerializer, responses={200: SessionSerializer}, tags=["auth"])
    def post(self, request):
        data = StaffLoginSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        return _start(request, services.staff_login(v["email"], v["password"], v["code"]))


class SocialSignInView(APIView):
    """Google or Apple: the client gets an ID token from the provider SDK and sends it here."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @extend_schema(request=SocialSignInSerializer, responses={200: SessionSerializer}, tags=["auth"])
    def post(self, request):
        data = SocialSignInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        fields = data.validated_data
        claims = services.verify_id_token(fields["provider"], fields["id_token"], fields.get("nonce"))
        return _start(
            request, services.social_user(fields["provider"], claims, fields["first_name"], fields["last_name"])
        )


class TokenRefreshView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "token_refresh"  # its own budget: many shoppers share one carrier IP and refresh every 15 min

    @extend_schema(
        request=inline_serializer("RefreshRequest", {"refresh": serializers.CharField(required=False)}),
        responses={200: SessionSerializer},
        tags=["auth"],
    )
    def post(self, request):
        raw = request.data.get("refresh") or request.COOKIES.get(cookie_names(request)[1], "")
        try:
            access, refresh = services.rotate_refresh_token(raw)
        except ApiError as error:
            return _forget(request, exception_handler(error, {"request": request, "view": self}))
        return _session_response(request, access, refresh, {})


class LogoutView(APIView):
    """Signs out this session; `everywhere` signs out every device."""

    permission_classes = [IsAuthenticated]
    everywhere = False

    @extend_schema(request=None, responses={204: None}, tags=["auth"])
    def post(self, request):
        services.revoke_sessions(request.user, None if self.everywhere else request.auth.get("sid"))
        return _forget(request, Response(status=status.HTTP_204_NO_CONTENT))
