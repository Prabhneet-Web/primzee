"""PRIMZEE Admin plumbing: staff-only views gated by `resource.action` permissions, and the audit trail."""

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
