"""PRIMZEE Admin: store settings and shipping options (settings.update)."""

import re
from decimal import Decimal

from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from django.utils.translation import ngettext
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration import store_settings
from administration.models import StoreSetting
from administration.staff import StaffView, audit
from content.services import published
from core.errors import ApiError
from orders.models import Order
from shipping.models import DeliverySlot, PickupPoint, ShippingMethod
from shopping.models import RewardTier


class ListChoiceSerializer(serializers.Serializer):
    """One line of a staff-edited list (store setting of kind "options")."""

    value = serializers.CharField()
    en = serializers.CharField()
    ar = serializers.CharField(allow_blank=True)


class MenuLinkSerializer(serializers.Serializer):
    """One link of a staff-edited menu (kind "links"); href has no /en or /ar."""

    en = serializers.CharField()
    ar = serializers.CharField(allow_blank=True)
    href = serializers.CharField()


class SettingSerializer(serializers.Serializer):
    key = serializers.CharField()
    group = serializers.ChoiceField(
        [
            "contact",
            "payments",
            "delivery",
            "orders",
            "rewards",
            "wallet",
            "reports",
            "security",
            "website",
            "lists",
            "apps",
        ]
    )
    title = serializers.CharField()  # not "label": that name belongs to DRF's Field
    hint = serializers.CharField()
    kind = serializers.ChoiceField(
        [
            "integer",
            "money",
            "percent",
            "time",
            "text",
            "email",
            "phone",
            "methods",
            "origins",
            "versions",
            "weekdays",
            "dates",
            "areas",
            "boolean",
            "amounts",
            "options",
            "links",
            "sections",
        ]
    )
    minimum = serializers.IntegerField()
    maximum = serializers.IntegerField()
    value = serializers.JSONField()
    default = serializers.JSONField()
    edited = serializers.BooleanField()
    updated_by = serializers.EmailField(allow_null=True)


def _row(key: str, saved: dict[str, StoreSetting]) -> dict:
    f, row = store_settings.FIELDS[key], saved.get(key)
    return {
        "key": key,
        "group": f.group,
        "title": str(f.label),
        "hint": str(f.help),
        "kind": f.kind,
        "minimum": f.minimum,
        "maximum": f.maximum,
        "value": row.setting_value if row else store_settings.DEFAULTS[key],
        "default": store_settings.DEFAULTS[key],
        "edited": row is not None,
        "updated_by": row.updated_by_user.email if row and row.updated_by_user else None,
    }


class SettingsView(StaffView):
    permissions = {"GET": "settings.update"}

    @extend_schema(responses=SettingSerializer(many=True), tags=["admin"])
    def get(self, request):
        saved = {s.setting_key: s for s in StoreSetting.objects.select_related("updated_by_user")}
        return Response(SettingSerializer([_row(k, saved) for k in store_settings.FIELDS], many=True).data)


class SettingInput(serializers.Serializer):
    value = serializers.JSONField()


class SettingView(StaffView):
    """PUT saves a value (checked against its kind); DELETE goes back to the built-in default."""

    permissions = {"PUT": "settings.update", "DELETE": "settings.update"}

    def _field(self, key: str):
        if key not in store_settings.FIELDS:
            raise ApiError("unknown_setting", "There's no setting with that name.", 404)

    @extend_schema(request=SettingInput, responses=SettingSerializer, tags=["admin"])
    def put(self, request, key: str):
        self._field(key)
        data = SettingInput(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            value = store_settings.validate(key, data.validated_data["value"])
        except ValueError as error:
            raise ApiError("invalid_setting", str(error), fields={"value": ["invalid"]}) from None
        row, _created = StoreSetting.objects.update_or_create(
            setting_key=key, defaults={"setting_value": value, "updated_by_user": request.user}
        )
        audit(request, "settings.update", row, {"key": key, "value": value})
        published("settings")
        return Response(SettingSerializer(_row(key, {key: row})).data)

    @extend_schema(responses={204: None}, tags=["admin"])
    def delete(self, request, key: str):
        self._field(key)
        row = StoreSetting.objects.filter(setting_key=key).first()
        if row:
            audit(request, "settings.reset", row, {"key": key})
            row.delete()
            published("settings")
        return Response(status=204)


class ShippingMethodSerializer(serializers.ModelSerializer):
    class Meta:
        model = ShippingMethod
        fields = [
            "method_code",
            "method_name",
            "method_name_ar",
            "carrier_code",
            "base_rate_amount",
            "free_shipping_threshold",
            "estimated_days_min",
            "estimated_days_max",
            "is_active",
        ]
        # A negative price or day count would break checkout (an order's delivery charge can't be below zero).
        extra_kwargs = {
            "method_code": {"validators": []},  # unique: checked below with a clear message
            "base_rate_amount": {"min_value": Decimal(0)},
            "free_shipping_threshold": {"min_value": Decimal(0)},
            "estimated_days_min": {"min_value": 0, "max_value": 365},
            "estimated_days_max": {"min_value": 0, "max_value": 365},
        }

    def validate_method_code(self, code: str) -> str:
        # The code is the option's address in the admin (/shipping-methods/<code>): a space or "/" would leave a row
        # that can never be opened, changed or deleted.
        code = code.strip().lower()
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,19}", code):
            raise serializers.ValidationError(_("Use small letters, numbers, dashes or underscores, e.g. same-day."))
        taken = ShippingMethod.objects.filter(method_code=code)
        if self.instance:
            taken = taken.exclude(pk=self.instance.pk)
        if taken.exists():
            raise serializers.ValidationError(_("Another delivery option already uses this code."))
        return code

    def validate_carrier_code(self, code: str) -> str:
        if code not in ("aramex", "primzee", "pickup"):
            raise serializers.ValidationError(_("Choose Aramex, PRIMZEE's own delivery, or customer pickup."))
        return code

    def validate(self, data):
        low = data.get("estimated_days_min", getattr(self.instance, "estimated_days_min", 0))
        high = data.get("estimated_days_max", getattr(self.instance, "estimated_days_max", 0))
        if low > high:
            raise serializers.ValidationError(
                {"estimated_days_max": _("Must be the same as or more than the minimum.")}
            )
        return data


class ShippingMethodsView(StaffView):
    """Delivery options at checkout. One an order used can't be deleted (the order keeps it); switch it off."""

    permissions = {"GET": "settings.update", "POST": "settings.update"}

    @extend_schema(responses=ShippingMethodSerializer(many=True), tags=["admin"])
    def get(self, request):
        return Response(
            ShippingMethodSerializer(ShippingMethod.objects.order_by("base_rate_amount", "pk"), many=True).data
        )

    @extend_schema(request=ShippingMethodSerializer, responses={201: ShippingMethodSerializer}, tags=["admin"])
    def post(self, request):
        data = ShippingMethodSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        method = data.save()
        audit(request, "shipping.create", method, {k: str(v) for k, v in data.validated_data.items()})
        published("settings")  # the shop shows delivery options from app-config
        return Response(ShippingMethodSerializer(method).data, status=201)


class ShippingMethodView(StaffView):
    permissions = {"PUT": "settings.update", "DELETE": "settings.update"}

    @extend_schema(responses={204: None}, tags=["admin"])
    def delete(self, request, method_code: str):
        method = get_object_or_404(ShippingMethod, method_code=method_code)
        _in_use(Order.objects.filter(shipping_method=method).count())
        audit(request, "shipping.delete", method, {"name": method.method_name})
        published("settings")  # the shop shows delivery options from app-config
        method.delete()
        return Response(status=204)

    @extend_schema(request=ShippingMethodSerializer, responses=ShippingMethodSerializer, tags=["admin"])
    def put(self, request, method_code: str):
        method = get_object_or_404(ShippingMethod, method_code=method_code)
        data = ShippingMethodSerializer(method, data={**request.data, "method_code": method_code})
        data.is_valid(raise_exception=True)
        method = data.save()
        audit(request, "shipping.update", method, {k: str(v) for k, v in data.validated_data.items()})
        published("settings")  # the shop shows delivery options from app-config
        return Response(ShippingMethodSerializer(method).data)


class AdminPickupPointSerializer(serializers.ModelSerializer):
    class Meta:
        model = PickupPoint
        fields = [
            "id",
            "point_name",
            "point_name_ar",
            "address_text",
            "address_text_ar",
            "city",
            "opening_hours",
            "opening_hours_ar",
            "map_url",
            "is_active",
            "sort_order",
        ]

    def validate_map_url(self, url: str) -> str:
        if url and not url.startswith("https://"):
            raise serializers.ValidationError("Paste a full map link starting with https://.")
        return url


class AdminDeliverySlotSerializer(serializers.ModelSerializer):
    start_time = serializers.TimeField(format="%H:%M")
    end_time = serializers.TimeField(format="%H:%M")

    class Meta:
        model = DeliverySlot
        fields = [
            "id",
            "slot_label",
            "slot_label_ar",
            "start_time",
            "end_time",
            "capacity_per_day",
            "is_active",
            "sort_order",
        ]

    def validate(self, data):
        start = data.get("start_time", getattr(self.instance, "start_time", None))
        end = data.get("end_time", getattr(self.instance, "end_time", None))
        if start and end and end <= start:
            raise serializers.ValidationError({"end_time": _("Must be later than the start.")})
        return data


def _in_use(n: int) -> None:
    """Rows past orders point to stay, so those orders keep making sense; staff switch them off instead."""
    if n:
        raise ApiError(
            "in_use",
            ngettext(
                "%(n)s order used this, so it stays for that order's record. Switch it off instead.",
                "%(n)s orders used this, so it stays for their records. Switch it off instead.",
                n,
            )
            % {"n": n},
            409,
        )


def _crud(model, serializer, name: str, order: tuple[str, ...], orders_using: str | None = None):
    """List + create, edit and delete for a small settings table. A row an order used can't be deleted, only
    switched off (`orders_using`: the Order field that points to it)."""

    class ListView(StaffView):
        permissions = {"GET": "settings.update", "POST": "settings.update"}

        @extend_schema(responses=serializer(many=True), tags=["admin"], operation_id=f"admin_{name}_list")
        def get(self, request):
            return Response(serializer(model.objects.order_by(*order), many=True).data)

        @extend_schema(
            request=serializer, responses={201: serializer}, tags=["admin"], operation_id=f"admin_{name}_create"
        )
        def post(self, request):
            data = serializer(data=request.data)
            data.is_valid(raise_exception=True)
            row = data.save()
            audit(request, f"{name}.create", row, {k: str(v) for k, v in data.validated_data.items()})
            return Response(serializer(row).data, status=201)

    class ItemView(StaffView):
        permissions = {"PUT": "settings.update", "DELETE": "settings.update"}

        @extend_schema(responses={204: None}, tags=["admin"], operation_id=f"admin_{name}_delete")
        def delete(self, request, row_id: int):
            row = get_object_or_404(model, pk=row_id)
            if orders_using:
                _in_use(Order.objects.filter(**{orders_using: row}).count())
            audit(request, f"{name}.delete", row, {"name": str(row)})
            row.delete()
            return Response(status=204)

        @extend_schema(request=serializer, responses=serializer, tags=["admin"], operation_id=f"admin_{name}_update")
        def put(self, request, row_id: int):
            row = get_object_or_404(model, pk=row_id)
            data = serializer(row, data=request.data)
            data.is_valid(raise_exception=True)
            row = data.save()
            audit(request, f"{name}.update", row, {k: str(v) for k, v in data.validated_data.items()})
            return Response(serializer(row).data)

    return ListView, ItemView


PickupPointsView, PickupPointView = _crud(
    PickupPoint, AdminPickupPointSerializer, "pickup_points", ("sort_order", "pk"), "pickup_point"
)
DeliverySlotsView, DeliverySlotView = _crud(
    DeliverySlot, AdminDeliverySlotSerializer, "delivery_slots", ("sort_order", "start_time", "pk"), "delivery_slot"
)


class AdminRewardTierSerializer(serializers.ModelSerializer):
    class Meta:
        model = RewardTier
        fields = ["id", "tier_name", "tier_name_ar", "min_spend_12m", "earn_multiplier", "benefits", "benefits_ar"]
        extra_kwargs = {"min_spend_12m": {"min_value": Decimal(0)}}

    def validate_earn_multiplier(self, value):
        if not 1 <= value <= 10:
            raise serializers.ValidationError(_("From 1 (normal points) to 10."))
        return value


RewardTiersView, RewardTierView = _crud(RewardTier, AdminRewardTierSerializer, "reward_tiers", ("min_spend_12m", "pk"))
