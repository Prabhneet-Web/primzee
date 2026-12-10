"""/store/me: the shopper's profile, addresses, phone verification and PDPPL rights (export, delete)."""

from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema, extend_schema_field, inline_serializer
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from core.errors import ApiError
from identity import services
from identity.models import IdentityProvider, OtpChallenge, Prescription, User, UserAddress


class MeSerializer(serializers.ModelSerializer):
    marketing_opt_in = serializers.BooleanField(required=False)
    whatsapp_offers = serializers.BooleanField(required=False, help_text="Agreed to offers on WhatsApp (unticked)")
    phone_verified = serializers.SerializerMethodField()
    order_phones = serializers.SerializerMethodField(help_text="Other mobiles confirmed at checkout for orders")
    sign_in_methods = serializers.SerializerMethodField()
    identities = serializers.SerializerMethodField(help_text="Google / Apple accounts connected, with their email")

    class Meta:
        model = User
        fields = [
            "first_name",
            "last_name",
            "email",
            "phone_number",
            "phone_verified",
            "order_phones",
            "preferred_language",
            "marketing_opt_in",
            "whatsapp_offers",
            "sign_in_methods",
            "identities",
        ]
        read_only_fields = ["phone_number"]
        extra_kwargs = {"email": {"required": False, "allow_null": True}}

    def get_phone_verified(self, user) -> bool:
        return user.phone_verified_at is not None

    def get_order_phones(self, user) -> list[str]:
        return services.order_phones(user)

    def get_sign_in_methods(self, user) -> list[str]:
        return [*(["whatsapp"] if user.phone_verified_at else []), *user.identities.values_list("provider", flat=True)]

    @extend_schema_field(
        inline_serializer(
            "ConnectedAccount", {"provider": serializers.CharField(), "email": serializers.CharField()}, many=True
        )
    )
    def get_identities(self, user) -> list[dict]:
        return [{"provider": i.provider, "email": i.email} for i in user.identities.order_by("provider")]

    def to_representation(self, user):
        data = super().to_representation(user)
        data["marketing_opt_in"] = user.marketing_opt_in_at is not None
        data["whatsapp_offers"] = user.whatsapp_opt_in_at is not None
        return data

    def validate_email(self, value):
        value = (value or "").lower() or None
        others = User.objects.filter(email=value)
        if self.instance is not None:
            others = others.exclude(pk=self.instance.pk)
        if value and others.exists():
            raise serializers.ValidationError(_("This email is used by another account."), code="taken")
        return value

    def validate_preferred_language(self, value):
        if value not in ("en", "ar"):
            raise serializers.ValidationError(_("Choose English or Arabic."), code="invalid_choice")
        return value

    def update(self, user, data):
        if "marketing_opt_in" in data:  # PDPPL: explicit, timestamped opt-in; opting out clears it
            user.marketing_opt_in_at = (
                (user.marketing_opt_in_at or timezone.now()) if data.pop("marketing_opt_in") else None
            )
        if "whatsapp_offers" in data:  # the same, for offers on WhatsApp (staff see it on Refills due)
            user.whatsapp_opt_in_at = (
                (user.whatsapp_opt_in_at or timezone.now()) if data.pop("whatsapp_offers") else None
            )
        if "email" in data and data["email"] != user.email:
            user.email_verified_at = None
        return super().update(user, data)


class ConnectInput(serializers.Serializer):
    provider = serializers.ChoiceField(choices=IdentityProvider.choices)
    id_token = serializers.CharField(max_length=4096)
    nonce = serializers.CharField(max_length=255, required=False)


class IdentitiesView(APIView):
    """Connect Google / Apple to this account (Account, Profile), so one person keeps one account."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @extend_schema(request=ConnectInput, responses=MeSerializer, tags=["account"])
    def post(self, request):
        data = ConnectInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        claims = services.verify_id_token(v["provider"], v["id_token"], v.get("nonce"))
        services.link_identity(request.user, v["provider"], claims)
        return Response(MeSerializer(User.objects.get(pk=request.user.pk)).data)


class IdentityView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=MeSerializer, tags=["account"])
    def delete(self, request, provider: str):
        services.unlink_identity(request.user, provider)
        return Response(MeSerializer(request.user).data)


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=MeSerializer, tags=["account"])
    def get(self, request):
        return Response(MeSerializer(request.user).data)

    @extend_schema(request=MeSerializer, responses=MeSerializer, tags=["account"])
    def patch(self, request):
        data = MeSerializer(request.user, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save()
        return Response(data.data)

    @extend_schema(responses={204: None}, tags=["account"])
    def delete(self, request):
        """PDPPL erasure (see erase())."""
        erase(request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class DataExportView(APIView):
    """PDPPL access right: everything PRIMZEE holds about the shopper, as JSON."""

    permission_classes = [IsAuthenticated]

    @extend_schema(request=None, responses={200: dict}, tags=["account"])
    def post(self, request):
        return Response(export(request.user))


def export(user: User) -> dict:
    """PDPPL access: everything PRIMZEE holds about a person (their own request, or staff answering one)."""
    return {
        "profile": MeSerializer(user).data,
        "addresses": SavedAddressSerializer(user.addresses.all(), many=True).data,
        "prescriptions": PrescriptionSerializer(user.prescriptions.all(), many=True).data,
        "lens_reminders": list(
            user.lens_reminders.values("reminder_label", "interval_days", "next_due_on", "is_active")
        ),
        "reorder_plans": list(user.reorder_plans.values("interval_days", "next_due_on", "plan_status", "created_at")),
        "wallet": list(
            user.wallet_lots.values(
                "source", "lot_status", "initial_amount", "balance_amount", "expires_on", "created_at"
            )
        ),
        "orders": list(
            user.orders.values("order_number", "placed_at", "order_status", "total_amount", "currency_code")
        ),
        "sessions": list(user.sessions.values("client_platform", "device_name", "created_at", "revoked_at")),
        "messages": list(
            user.contact_messages.values("topic_label", "order_number", "message", "message_status", "created_at")
        ),
        "consents": {
            "marketing_opt_in_at": user.marketing_opt_in_at,
            "whatsapp_opt_in_at": user.whatsapp_opt_in_at,
        },
    }


def erase(user: User) -> None:
    """PDPPL erasure: personal data goes; orders stay (accounting law) under an anonymous record."""
    from orders.models import OrderAddress
    from wallet.models import PAID_IN, WalletLot

    owed = WalletLot.objects.filter(user=user, source__in=PAID_IN, lot_status="active", balance_amount__gt=0)
    if owed.exists():  # their own money: it has to be spent or paid back before the account goes
        raise ApiError(
            "wallet_balance",
            _(
                "This account still has refunds or top-ups in its wallet. "
                "Spend them, or ask us to pay them back, first."
            ),
            409,
        )
    with transaction.atomic():
        services.revoke_sessions(user)
        user.addresses.all().delete()
        user.identities.all().delete()
        user.prescriptions.all().delete()
        user.lens_reminders.all().delete()
        user.reorder_plans.all().delete()
        user.devices.all().delete()
        user.carts.all().delete()
        user.orders.update(customer_email="")
        # The exact map pin and the delivery mobile go too (round 4); name, address and the order's mobile stay on
        # past orders for the books, and the confirmation says so.
        OrderAddress.objects.filter(order__user=user).update(phone_number="", latitude=None, longitude=None)
        user.contact_messages.update(  # kept as a record that a message came, without who or what
            name="", email=f"deleted-{user.pk}@primzee.invalid", phone_number="", message="", user=None
        )
        user.first_name = user.last_name = ""
        user.email, user.phone_number = f"deleted-{user.pk}@primzee.invalid", None
        user.email_verified_at = user.phone_verified_at = user.marketing_opt_in_at = user.whatsapp_opt_in_at = None
        user.is_active = False
        user.set_unusable_password()
        user.save()


PhoneInput = inline_serializer("PhoneInput", {"phone_number": serializers.CharField(max_length=20)})
PhoneCodeInput = inline_serializer(
    "PhoneCodeInput",
    {
        "phone_number": serializers.CharField(max_length=20),
        "code": serializers.RegexField(r"^\d{6}$"),
        "for_order": serializers.BooleanField(
            required=False, help_text="From checkout: confirm this number for orders, keep the account's own"
        ),
    },
)


class PhoneRequestView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_request"

    @extend_schema(request=PhoneInput, responses={202: None}, tags=["account"])
    def post(self, request):
        services.request_otp(
            services.normalize_phone(str(request.data.get("phone_number", ""))), OtpChallenge.Purpose.VERIFY_CONTACT
        )
        return Response(status=status.HTTP_202_ACCEPTED)


class PhoneVerifyView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_verify"

    @extend_schema(request=PhoneCodeInput, responses=MeSerializer, tags=["account"])
    def post(self, request):
        code = str(request.data.get("code", ""))
        if not (len(code) == 6 and code.isdigit()):
            raise ApiError("validation_failed", _("Enter the 6-digit code."), fields={"code": ["invalid"]})
        phone = services.normalize_phone(str(request.data.get("phone_number", "")))
        user = services.verify_phone_for(request.user, phone, code, for_order=request.data.get("for_order") is True)
        return Response(MeSerializer(user).data)


class SavedAddressSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserAddress
        fields = [
            "id",
            "address_label",
            "recipient_name",
            "phone_number",
            "city",
            "zone_number",
            "street_number",
            "building_number",
            "unit_number",
            "address_line",
            "latitude",
            "longitude",
            "is_default_shipping",
        ]

    def validate_phone_number(self, value):
        return services.normalize_phone(value)


class AddressesView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=SavedAddressSerializer(many=True), tags=["account"])
    def get(self, request):
        return Response(
            SavedAddressSerializer(request.user.addresses.order_by("-is_default_shipping", "-pk"), many=True).data
        )

    @extend_schema(request=SavedAddressSerializer, responses={201: SavedAddressSerializer}, tags=["account"])
    def post(self, request):
        data = SavedAddressSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        with transaction.atomic():
            first = not request.user.addresses.exists()
            if data.validated_data.get("is_default_shipping") or first:
                request.user.addresses.update(is_default_shipping=False)
                data.validated_data["is_default_shipping"] = True
            data.save(user=request.user)
        return Response(data.data, status=status.HTTP_201_CREATED)


class AddressView(APIView):
    permission_classes = [IsAuthenticated]

    def _address(self, request, address_id: int) -> UserAddress:
        address = request.user.addresses.filter(pk=address_id).first()
        if address is None:
            raise ApiError("not_found", _("That address isn't in your account."), 404)
        return address

    @extend_schema(request=SavedAddressSerializer, responses=SavedAddressSerializer, tags=["account"])
    def patch(self, request, address_id: int):
        address = self._address(request, address_id)
        data = SavedAddressSerializer(address, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        with transaction.atomic():
            if data.validated_data.get("is_default_shipping"):
                request.user.addresses.exclude(pk=address.pk).update(is_default_shipping=False)
            data.save()
        return Response(data.data)

    @extend_schema(responses={204: None}, tags=["account"])
    def delete(self, request, address_id: int):
        self._address(request, address_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


MAX_PRESCRIPTIONS = 10
QUARTER = Decimal("0.25")  # lens powers come in quarter dioptres


class PrescriptionSerializer(serializers.ModelSerializer):
    """A saved power profile ("Mine", "Sara's") that fills the power picker. Not a medical record: no document."""

    class Meta:
        model = Prescription
        fields = ["id", "profile_name", "right_sphere", "left_sphere", "prescriber_name", "issued_on", "expires_on"]
        extra_kwargs = {"profile_name": {"required": True, "allow_blank": False}}

    def _sphere(self, value):
        if value is not None and (not -20 <= value <= 20 or value % QUARTER != 0):
            raise serializers.ValidationError(
                _("Enter a power from -20.00 to +20.00 in steps of 0.25, as on your prescription."), code="invalid"
            )
        return value

    validate_right_sphere = _sphere
    validate_left_sphere = _sphere

    def validate(self, data):
        right = data.get("right_sphere", getattr(self.instance, "right_sphere", None))
        left = data.get("left_sphere", getattr(self.instance, "left_sphere", None))
        if right is None and left is None:
            raise serializers.ValidationError(
                {"right_sphere": [_("Enter the power for at least one eye.")]}, code="required"
            )
        issued = data.get("issued_on", getattr(self.instance, "issued_on", None))
        expires = data.get("expires_on", getattr(self.instance, "expires_on", None))
        if issued and expires and expires < issued:
            raise serializers.ValidationError(
                {"expires_on": [_("The expiry date must be after the date it was issued.")]}, code="invalid"
            )
        return data


class PrescriptionsView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=PrescriptionSerializer(many=True), tags=["account"])
    def get(self, request):
        return Response(PrescriptionSerializer(request.user.prescriptions.order_by("-pk"), many=True).data)

    @extend_schema(request=PrescriptionSerializer, responses={201: PrescriptionSerializer}, tags=["account"])
    def post(self, request):
        if request.user.prescriptions.count() >= MAX_PRESCRIPTIONS:
            raise ApiError(
                "too_many_prescriptions",
                _("You can save up to %(n)s prescriptions. Delete one you no longer use first.")
                % {"n": MAX_PRESCRIPTIONS},
                409,
            )
        data = PrescriptionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        data.save(user=request.user)
        return Response(data.data, status=status.HTTP_201_CREATED)


class PrescriptionView(APIView):
    permission_classes = [IsAuthenticated]

    def _prescription(self, request, prescription_id: int) -> Prescription:
        found = request.user.prescriptions.filter(pk=prescription_id).first()
        if found is None:
            raise ApiError("not_found", _("That prescription isn't in your account."), 404)
        return found

    @extend_schema(request=PrescriptionSerializer, responses=PrescriptionSerializer, tags=["account"])
    def patch(self, request, prescription_id: int):
        data = PrescriptionSerializer(self._prescription(request, prescription_id), data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save()
        return Response(data.data)

    @extend_schema(responses={204: None}, tags=["account"])
    def delete(self, request, prescription_id: int):
        self._prescription(request, prescription_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
