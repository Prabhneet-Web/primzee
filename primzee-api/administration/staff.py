"""PRIMZEE Admin plumbing: staff-only views gated by `resource.action` permissions, and the audit trail."""

from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from administration.models import AuditLog
from core.errors import ApiError
from identity.models import Permission


def permission_codes(user) -> set[str]:
    """The staff member's permissions through their roles, read once per request."""
    if not hasattr(user, "_permission_codes"):
        user._permission_codes = (
            set(Permission.objects.filter(roles__users=user).values_list("permission_code", flat=True))
            if user.is_staff
            else set()
        )
    return user._permission_codes


def must_set_up_two_step(user) -> bool:
    from administration import store_settings

    return bool(user.is_staff and not user.totp_enabled_at and store_settings.get("staff_two_step_required"))


class StaffView(APIView):
    """Each HTTP method names the permission it needs, or a tuple of which any one will do; no entry means nobody may
    call it (fail closed)."""

    permission_classes = [IsAuthenticated]
    permissions: dict[str, str | tuple[str, ...]] = {}

    def check_permissions(self, request):
        super().check_permissions(request)
        if request.user.must_change_password:  # a password an owner set opens nothing but "choose your own"
            raise ApiError(
                "password_change_required",
                _("Choose your own password first: you signed in with one an owner set for you."),
                403,
            )
        if must_set_up_two_step(request.user):  # an owner requires it: nothing opens until it's set up
            raise ApiError(
                "two_step_setup_required",
                _("Set up two-step sign-in first: the shop requires it for every staff member."),
                403,
            )
        needed = self.permissions.get(request.method)
        if needed is None or not set((needed,) if isinstance(needed, str) else needed) & set(
            permission_codes(request.user)
        ):
            raise PermissionDenied()


def audit(request, action_code: str, entity, change_set: dict | None = None) -> None:
    """Every admin write leaves a row: who, what, which record, from where."""
    AuditLog.objects.create(
        actor_user=request.user,
        action_code=action_code,
        entity_type=entity._meta.db_table,
        entity_id=entity.pk,
        change_set=change_set,
        ip_address=request.META.get("REMOTE_ADDR"),
    )


class StaffMeSerializer(serializers.Serializer):
    email = serializers.EmailField()
    first_name = serializers.CharField()
    last_name = serializers.CharField()
    roles = serializers.ListField(child=serializers.CharField())
    permissions = serializers.ListField(child=serializers.CharField())
    must_change_password = serializers.BooleanField(help_text="Signed in with a password an owner set: choose one")
    two_step_on = serializers.BooleanField(help_text="Signs in with a code from an authenticator app too")
    must_set_up_two_step = serializers.BooleanField(help_text="The shop requires two-step sign-in and it isn't set up")


class StaffMeView(APIView):
    """Who is signed in to PRIMZEE Admin and what they may do (the app hides what they can't)."""

    permission_classes = [IsAuthenticated]

    @extend_schema(responses=StaffMeSerializer, tags=["admin"])
    def get(self, request):
        user = request.user
        if not user.is_staff:
            raise PermissionDenied()
        return Response(
            StaffMeSerializer(
                {
                    "email": user.email,
                    "first_name": user.first_name,
                    "last_name": user.last_name,
                    "roles": list(user.roles.values_list("role_name", flat=True)),
                    "permissions": sorted(permission_codes(user)),
                    "must_change_password": user.must_change_password,
                    "two_step_on": bool(user.totp_enabled_at),
                    "must_set_up_two_step": must_set_up_two_step(user),
                }
            ).data
        )


class PasswordChangeInput(serializers.Serializer):
    current_password = serializers.CharField(max_length=128, trim_whitespace=False)
    new_password = serializers.CharField(max_length=128, trim_whitespace=False)


class StaffPasswordChangeView(APIView):
    """Staff change their own password (and must, after an owner set one). Their other devices are signed out."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "staff_login"  # the current password can't be guessed here either

    @extend_schema(request=PasswordChangeInput, responses={204: None}, tags=["admin"])
    def post(self, request):
        from identity.services import set_staff_password

        user = request.user
        if not user.is_staff:
            raise PermissionDenied()
        data = PasswordChangeInput(data=request.data)
        data.is_valid(raise_exception=True)
        current, new = data.validated_data["current_password"], data.validated_data["new_password"]
        if not user.check_password(current):
            raise ApiError(
                "wrong_password",
                _("That isn't your current password. Type the one you signed in with."),
                fields={"current_password": ["wrong"]},
            )
        if new == current:
            raise ApiError(
                "same_password",
                _("Choose a password different from the current one."),
                fields={"new_password": ["same"]},
            )
        set_staff_password(user, new, must_change=False, keep_session=request.auth.get("sid"))
        audit(request, "staff.password_changed", user)
        return Response(status=204)


# ---------------------------------------------------------------- two-step sign-in (identity/twostep.py)


class TwoStepStatus(serializers.Serializer):
    on = serializers.BooleanField()
    recovery_left = serializers.IntegerField(help_text="Recovery codes not yet used")
    enforced = serializers.BooleanField(help_text="The shop requires it: it can't be switched off")


class TwoStepSetup(serializers.Serializer):
    secret = serializers.CharField(help_text="To type into the app if the QR code can't be scanned")
    uri = serializers.CharField(help_text="otpauth:// address to show as a QR code")


class TwoStepCode(serializers.Serializer):
    code = serializers.CharField(max_length=20)


class RecoveryCodes(serializers.Serializer):
    recovery_codes = serializers.ListField(child=serializers.CharField(), help_text="Shown once: keep them safe")


def _status(user) -> dict:
    from administration import store_settings

    return {
        "on": bool(user.totp_enabled_at),
        "recovery_left": len(user.totp_recovery),
        "enforced": bool(store_settings.get("staff_two_step_required")),
    }


def _staff_only(request):
    if not request.user.is_staff:
        raise PermissionDenied()
    return request.user


class TwoStepView(APIView):
    """Your own two-step sign-in: see it, start setting it up (POST), or confirm it with a first code (PUT: returns
    the recovery codes, once). Switching it off is TwoStepOffView."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "staff_login"  # codes can't be guessed here either

    @extend_schema(responses=TwoStepStatus, tags=["admin"])
    def get(self, request):
        return Response(TwoStepStatus(_status(_staff_only(request))).data)

    @extend_schema(request=None, responses=TwoStepSetup, tags=["admin"])
    def post(self, request):
        from identity import twostep

        user = _staff_only(request)
        if user.totp_enabled_at:
            raise ApiError("two_step_on", _("Two-step sign-in is already on. Switch it off first to start again."), 409)
        user.totp_secret = twostep.new_secret()
        user.save(update_fields=["totp_secret"])
        return Response({"secret": user.totp_secret, "uri": twostep.setup_uri(user.totp_secret, user.email)})

    @extend_schema(request=TwoStepCode, responses=RecoveryCodes, tags=["admin"])
    def put(self, request):
        from identity import twostep

        user = _staff_only(request)
        data = TwoStepCode(data=request.data)
        data.is_valid(raise_exception=True)
        if user.totp_enabled_at or not user.totp_secret:
            raise ApiError("two_step_not_started", _("Start setting it up first: scan the new QR code."), 409)
        step = twostep.matching_step(user.totp_secret, data.validated_data["code"].strip(), None)
        if step is None:
            raise ApiError(
                "invalid_code",
                _("That code isn't right. Check the phone's clock is set automatically, and use the newest code."),
                fields={"code": ["invalid"]},
            )
        codes = twostep.recovery_codes()
        user.totp_enabled_at, user.totp_last_step = timezone.now(), step
        user.totp_recovery = [twostep.hashed(c) for c in codes]
        user.save(update_fields=["totp_enabled_at", "totp_last_step", "totp_recovery"])
        audit(request, "staff.two_step_on", user)
        return Response({"recovery_codes": codes})


class TwoStepOffView(APIView):
    """Switch your own two-step sign-in off, with a current code (not while the shop requires it)."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "staff_login"

    @extend_schema(request=TwoStepCode, responses=TwoStepStatus, tags=["admin"])
    def post(self, request):
        from identity.services import use_two_step_code

        user = _staff_only(request)
        data = TwoStepCode(data=request.data)
        data.is_valid(raise_exception=True)
        if _status(user)["enforced"]:
            raise ApiError("two_step_required", _("The shop requires two-step sign-in, so it stays on."), 409)
        if not user.totp_enabled_at or not use_two_step_code(user, data.validated_data["code"]):
            raise ApiError("invalid_code", _("That code isn't right."), fields={"code": ["invalid"]})
        user.totp_secret, user.totp_enabled_at, user.totp_last_step, user.totp_recovery = "", None, None, []
        user.save(update_fields=["totp_secret", "totp_enabled_at", "totp_last_step", "totp_recovery"])
        audit(request, "staff.two_step_off", user)
        return Response(TwoStepStatus(_status(user)).data)
