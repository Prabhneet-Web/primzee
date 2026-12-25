"""/store/me: the shopper's profile, addresses, phone verification and PDPPL rights (export, delete)."""

from decimal import Decimal

from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema, extend_schema_field, inline_serializer
from rest_framework import serializers, status
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from content.services import MAX_UPLOAD_BYTES
from core.errors import ApiError
from identity import services
from identity.models import RX_FIELDS, IdentityProvider, OtpChallenge, Prescription, PrescriptionFile, User, UserAddress
from shipping.delivery import one_doha, shown_city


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
    from django.db.models import Q

    from optical.models import LabJob
    from payments.models import GiftCard
    from shipping.models import Return
    from shopping.models import WishlistItem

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
        "points": list(user.points_entries.values("points", "entry_type", "note", "created_at")),
        "referral_code": getattr(getattr(user, "referral_coupon", None), "coupon_code", None),
        "reviews": list(user.reviews.values("product__product_name", "rating", "review_title", "review_body")),
        "questions": list(user.questions.values("product__product_name", "question_text", "answer_text")),
        "wishlist": list(
            WishlistItem.objects.filter(wishlist__user=user).values("variant__variant_code", "created_at")
        ),
        "gift_cards": list(
            GiftCard.objects.filter(Q(purchaser_user=user) | Q(redeemed_by=user)).values(
                "initial_amount", "balance_amount", "recipient_name", "recipient_email", "gift_message", "expires_on"
            )
        ),
        "returns": list(
            Return.objects.filter(order__user=user).values(
                "return_number", "return_status", "return_reason", "refund_to", "refund_account_name", "refund_iban"
            )
        ),
        "glasses_prescriptions": list(
            LabJob.objects.filter(order_item__order__user=user).values(
                "order_item__order__order_number", "wearer_name", "prescriber_name", "measurements", *RX_FIELDS
            )
        ),
        "prescription_uploads": list(user.prescription_files.values("content_type", "created_at")),
        "sign_in_methods": list(user.identities.values("provider", "email", "created_at")),
        "devices": list(user.devices.values("client_platform", "last_seen_at")),
    }


def erase(user: User) -> None:
    """PDPPL erasure: personal data goes; orders stay (accounting law) under an anonymous record."""
    from optical.services import forget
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
        forget(user)  # the prescriptions copied onto glasses already made (refused while a pair is on its way)
        if user.orders.filter(order_status__in=["paid", "processing", "packed", "shipped"]).exists():
            # the courier still needs the delivery mobile and map pin, which go below
            raise ApiError(
                "order_on_its_way", _("An order of yours is on its way. Close the account after it arrives."), 409
            )
        services.revoke_sessions(user)
        user.addresses.all().delete()
        user.identities.all().delete()
        user.prescriptions.all().delete()
        user.prescription_files.all().delete()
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

    def validate_city(self, value):
        return one_doha(value)

    def to_representation(self, address):
        return {**super().to_representation(address), "city": shown_city(address.city)}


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
MAX_FILES = 30  # uploads not yet saved to a prescription go after a day (optical.services.tidy_files)
QUARTER = Decimal("0.25")  # lens powers come in quarter dioptres
HALF = Decimal("0.5")
# First bytes of what a prescription can be sent as (the doc asks for PDF, JPG and PNG; phones also send WebP).
FILE_TYPES = {
    "application/pdf": lambda b: b.startswith(b"%PDF-"),
    "image/jpeg": lambda b: b.startswith(b"\xff\xd8\xff"),
    "image/png": lambda b: b.startswith(b"\x89PNG\r\n\x1a\n"),
    "image/webp": lambda b: b[:4] == b"RIFF" and b[8:12] == b"WEBP",
}


def _step(value, low: Decimal, high: Decimal, step: Decimal, message: str):
    if value is not None and (not low <= value <= high or value % step != 0):
        raise serializers.ValidationError(message, code="invalid")
    return value


class RxChecks:
    """The checks on an eye test's values, for the shopper's form and the optician's corrections alike."""

    def _sphere(self, value):
        return _step(
            value,
            Decimal(-20),
            Decimal(20),
            QUARTER,
            _("Enter a power from -20.00 to +20.00 in steps of 0.25, as on your prescription."),
        )

    validate_right_sphere = validate_left_sphere = _sphere

    def _cylinder(self, value):
        return _step(
            value, Decimal(-10), Decimal(10), QUARTER, _("Enter a CYL from -10.00 to +10.00 in steps of 0.25.")
        )

    validate_right_cylinder = validate_left_cylinder = _cylinder

    def _axis(self, value):
        if value is not None and not 0 <= value <= 180:
            raise serializers.ValidationError(_("Enter an AXIS from 0 to 180."), code="invalid")
        return value

    validate_right_axis = validate_left_axis = _axis

    def _add(self, value):
        return _step(value, QUARTER, Decimal(4), QUARTER, _("Enter an ADD from +0.25 to +4.00 in steps of 0.25."))

    validate_right_add = validate_left_add = _add

    def _prism(self, value):
        return _step(value, QUARTER, Decimal(10), QUARTER, _("Enter a prism from 0.25 to 10.00 in steps of 0.25."))

    validate_right_prism = validate_left_prism = _prism

    def validate_pd(self, value):
        return _step(value, Decimal(40), Decimal(85), HALF, _("Enter a PD from 40 to 85 mm, in steps of 0.5."))

    def _half_pd(self, value):
        return _step(value, Decimal(20), Decimal("42.5"), HALF, _("Enter each eye's PD from 20 to 42.5 mm."))

    validate_right_pd = validate_left_pd = _half_pd


class OwnFile(serializers.PrimaryKeyRelatedField):
    """Only the shopper's own uploads."""

    def get_queryset(self):
        request = self.context.get("request")
        if request is None or not request.user.is_authenticated:
            return PrescriptionFile.objects.none()
        return request.user.prescription_files.all()


def rx_errors(now) -> dict[str, list[str]]:
    """What doesn't go together; `now(field)` is the value as it will be saved."""
    errors: dict[str, list[str]] = {}
    for side in ("right", "left"):
        if now(f"{side}_cylinder") and now(f"{side}_axis") is None:
            errors[f"{side}_axis"] = [_("Add the AXIS that goes with the CYL.")]
        if now(f"{side}_prism") and not now(f"{side}_base"):
            errors[f"{side}_base"] = [_("Choose which way the prism goes (BASE).")]
    if (now("right_pd") is None) != (now("left_pd") is None):
        errors["left_pd" if now("left_pd") is None else "right_pd"] = [_("Enter the PD for both eyes.")]
    return errors


class PrescriptionSerializer(RxChecks, serializers.ModelSerializer):
    """A saved prescription ("Mine", "Sara's"): fills the lens power picker, and makes prescription glasses. Typed,
    uploaded as a photo or PDF, or both; an optician checks it before any glasses are made."""

    file_id = OwnFile(
        source="file",
        allow_null=True,
        required=False,
        help_text="An upload from /me/prescription-files",
    )
    consent = serializers.BooleanField(
        required=False,
        write_only=True,
        help_text="Agrees that PRIMZEE's optician and lab may use it to make glasses (needed for glasses)",
    )
    consented = serializers.SerializerMethodField(help_text="`consent` was given")
    glasses_problem = serializers.SerializerMethodField(
        help_text="Why it can't be used for prescription glasses today; empty when it can"
    )

    class Meta:
        model = Prescription
        fields = [
            "id",
            "profile_name",
            *RX_FIELDS,
            "prescriber_name",
            "issued_on",
            "expires_on",
            "file_id",
            "consent",
            "consented",
            "verification_status",
            "glasses_problem",
        ]
        read_only_fields = ["verification_status"]
        extra_kwargs = {"profile_name": {"required": True, "allow_blank": False}}

    def get_consented(self, rx) -> bool:
        return rx.consented_at is not None

    def get_glasses_problem(self, rx) -> str:
        from optical.services import prescription_problem

        return prescription_problem(rx)

    def validate(self, data):
        def now(field):
            return data.get(field, getattr(self.instance, field, None))

        errors = rx_errors(now)
        if now("right_sphere") is None and now("left_sphere") is None and now("file") is None:
            errors["right_sphere"] = [_("Enter the power for at least one eye, or upload your prescription.")]
        issued, expires = now("issued_on"), now("expires_on")
        if issued and expires and expires < issued:
            errors["expires_on"] = [_("The expiry date must be after the date it was issued.")]
        if issued and issued > timezone.localdate():
            errors["issued_on"] = [_("The eye test date can't be in the future.")]
        if errors:
            raise serializers.ValidationError(errors, code="invalid")
        if "consent" in data:
            agreed = data.pop("consent")
            kept = getattr(self.instance, "consented_at", None)
            data["consented_at"] = (kept or timezone.now()) if agreed else None
        if self.instance is not None and any(
            data.get(f, getattr(self.instance, f)) != getattr(self.instance, f) for f in (*RX_FIELDS, "file")
        ):  # a changed prescription is checked again
            data["verification_status"] = Prescription.Status.PENDING
        return data


class PrescriptionsView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=PrescriptionSerializer(many=True), tags=["account"])
    def get(self, request):
        rows = request.user.prescriptions.order_by("-pk")
        return Response(PrescriptionSerializer(rows, many=True, context={"request": request}).data)

    @extend_schema(request=PrescriptionSerializer, responses={201: PrescriptionSerializer}, tags=["account"])
    def post(self, request):
        if request.user.prescriptions.count() >= MAX_PRESCRIPTIONS:
            raise ApiError(
                "too_many_prescriptions",
                _("You can save up to %(n)s prescriptions. Delete one you no longer use first.")
                % {"n": MAX_PRESCRIPTIONS},
                409,
            )
        data = PrescriptionSerializer(data=request.data, context={"request": request})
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
        data = PrescriptionSerializer(
            self._prescription(request, prescription_id),
            data=request.data,
            partial=True,
            context={"request": request},
        )
        data.is_valid(raise_exception=True)
        data.save()
        return Response(data.data)

    @extend_schema(responses={204: None}, tags=["account"])
    def delete(self, request, prescription_id: int):
        self._prescription(request, prescription_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PrescriptionFileUpload(serializers.Serializer):
    file = serializers.FileField()


PrescriptionFileOut = inline_serializer(
    "PrescriptionFile",
    {"id": serializers.IntegerField(), "content_type": serializers.CharField()},
)


def prescription_file_response(found: PrescriptionFile) -> HttpResponse:
    """The bytes, never cached and never guessed at by the browser (health data)."""
    response = HttpResponse(bytes(found.content), content_type=found.content_type)
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    response["Content-Disposition"] = "inline"
    return response


class PrescriptionFilesView(APIView):
    """A photo or PDF of a prescription, uploaded before it's saved to one (file_id). Private: never on the CDN."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]

    @extend_schema(
        request={"multipart/form-data": PrescriptionFileUpload}, responses={201: PrescriptionFileOut}, tags=["account"]
    )
    def post(self, request):
        data = PrescriptionFileUpload(data=request.data)
        data.is_valid(raise_exception=True)
        upload = data.validated_data["file"]
        if upload.size > MAX_UPLOAD_BYTES:
            raise ApiError(
                "file_too_large", _("Files can be up to 8 MB. Take a smaller photo."), fields={"file": ["too_large"]}
            )
        head = upload.read(16)
        content_type = next((t for t, matches in FILE_TYPES.items() if matches(head)), None)
        if content_type is None:
            raise ApiError(
                "unsupported_file", _("Upload a photo (JPG or PNG) or a PDF."), fields={"file": ["unsupported_type"]}
            )
        if request.user.prescription_files.count() >= MAX_FILES:
            raise ApiError("too_many_files", _("That's a lot of uploads at once. Try again tomorrow."), 429)
        upload.seek(0)
        found = PrescriptionFile.objects.create(user=request.user, content_type=content_type, content=upload.read())
        return Response({"id": found.pk, "content_type": content_type}, status=status.HTTP_201_CREATED)


class PrescriptionFileView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses={(200, "application/octet-stream"): OpenApiTypes.BINARY}, tags=["account"])
    def get(self, request, file_id: int):
        found = request.user.prescription_files.filter(pk=file_id).first()
        if found is None:
            raise ApiError("not_found", _("That file isn't in your account."), 404)
        return prescription_file_response(found)
