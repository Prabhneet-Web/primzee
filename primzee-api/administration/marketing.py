"""PRIMZEE Admin: banners, promotions and their coupon codes (marketing.view / marketing.update)."""

from decimal import Decimal
from urllib.parse import urlparse

from django.core.files.storage import default_storage
from django.db import transaction
from django.db.models import Count, ProtectedError
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema, extend_schema_field
from rest_framework import serializers
from rest_framework.response import Response

from administration.staff import StaffView, audit, permission_codes
from administration.wallet import second_approval_from
from content.services import published
from core.errors import ApiError
from engagement.models import Banner
from shopping.models import Coupon, Promotion
from wallet import services as wallet

READ, WRITE = "marketing.view", "marketing.update"


def _credit_allowed(request, kind: str, value: Decimal) -> None:
    """A "wallet credit" promotion hands out money: only staff who may credit a wallet make or change one, and each
    code gives less than one person may give alone (above that, credit goes through the customer's wallet)."""
    if kind != "wallet_credit":
        return
    if "wallet.adjust" not in permission_codes(request.user):
        raise ApiError(
            "wallet_permission",
            _("Only staff who can add wallet credit can make or change a wallet credit promotion."),
            403,
        )
    limit = second_approval_from()
    if limit and value >= limit:
        raise ApiError(
            "validation_failed",
            _("Less than QAR %(n)s: credit this big needs a second person, so add it from the customer's wallet.")
            % {"n": f"{limit:,.0f}"},
            fields={"discount_value": ["too_high"]},
        )


def _when_ok(data):
    if data.get("starts_at") and data.get("ends_at") and data["starts_at"] >= data["ends_at"]:
        raise serializers.ValidationError({"ends_at": _("The end must be after the start.")})
    return data


def _uploaded(url: str) -> None:
    """The shop shows only pictures uploaded to PRIMZEE: the API's /media/, or the CDN in production."""
    cdn = getattr(default_storage, "custom_domain", None)  # S3 in production; local disk has none
    u = urlparse(url)
    here = u.path.startswith("/media/") or bool(cdn and u.hostname == cdn)
    if url and not (here and (u.scheme in ("http", "https") or url.startswith("/media/"))):
        raise serializers.ValidationError(
            _("Upload the picture here: pictures from other websites don't show in the shop.")
        )


class AdminBannerSerializer(serializers.ModelSerializer):
    class Meta:
        model = Banner
        fields = [
            "id",
            "placement_code",
            "banner_title",
            "banner_title_ar",
            "image_url",
            "image_url_ar",
            "mobile_image_url",
            "mobile_image_url_ar",
            "link_url",
            "sort_order",
            "starts_at",
            "ends_at",
            "is_active",
        ]
        extra_kwargs = {
            f: {"validators": [_uploaded]}
            for f in ("image_url", "image_url_ar", "mobile_image_url", "mobile_image_url_ar")
        }

    def validate_link_url(self, url: str) -> str:
        # Our own pages ("/shop/green") or https links only: no javascript: links on the home page.
        if url and not (url.startswith("/") and not url.startswith("//")) and not url.startswith("https://"):
            raise serializers.ValidationError(_("Use a shop path like /shop/green, or an https:// address."))
        return url

    def validate(self, data):
        def now(field: str) -> str:
            return data.get(field, getattr(self.instance, field, "") if self.instance else "")

        # The app's first screen: an Arabic shopper must not meet English there.
        if now("placement_code") == "app_welcome" and now("banner_title") and not now("banner_title_ar").strip():
            raise serializers.ValidationError(
                {"banner_title_ar": _("App welcome slides need the Arabic headline too: it's the first screen.")}
            )
        return _when_ok(data)


class BannersView(StaffView):
    """Hero slides, the announcement strip and category headers."""

    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(responses=AdminBannerSerializer(many=True), tags=["admin"])
    def get(self, request):
        return Response(
            AdminBannerSerializer(Banner.objects.order_by("placement_code", "sort_order", "pk"), many=True).data
        )

    @extend_schema(request=AdminBannerSerializer, responses={201: AdminBannerSerializer}, tags=["admin"])
    def post(self, request):
        data = AdminBannerSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        banner = data.save()
        audit(request, "banner.create", banner, {"title": banner.banner_title})
        published("catalog")
        return Response(AdminBannerSerializer(banner).data, status=201)


class BannerView(StaffView):
    permissions = {"PUT": WRITE, "DELETE": WRITE}

    @extend_schema(request=AdminBannerSerializer, responses=AdminBannerSerializer, tags=["admin"])
    def put(self, request, banner_id: int):
        data = AdminBannerSerializer(get_object_or_404(Banner, pk=banner_id), data=request.data)
        data.is_valid(raise_exception=True)
        banner = data.save()
        audit(request, "banner.update", banner, {"title": banner.banner_title})
        published("catalog")
        return Response(AdminBannerSerializer(banner).data)

    @extend_schema(responses={204: None}, tags=["admin"])
    def delete(self, request, banner_id: int):
        banner = get_object_or_404(Banner, pk=banner_id)
        audit(request, "banner.delete", banner, {"title": banner.banner_title})
        banner.delete()
        published("catalog")
        return Response(status=204)


class AdminCouponSerializer(serializers.ModelSerializer):
    times_used = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Coupon
        fields = [
            "coupon_code",
            "usage_limit_total",
            "usage_limit_per_user",
            "is_first_order_only",
            "starts_at",
            "ends_at",
            "is_active",
            "times_used",
        ]
        extra_kwargs: dict[str, dict[str, list]] = {
            "coupon_code": {"validators": []}
        }  # uniqueness checked below, with a clear message

    def validate_coupon_code(self, code: str) -> str:
        code = code.strip().upper()
        # A-Z and 0-9 only: a shopper typing EID25 on an Arabic keyboard sends Arabic digits, made Latin on the way in
        if not (code.isascii() and code.replace("-", "").isalnum()) or len(code) < 4:
            raise serializers.ValidationError(_("Use 4 to 30 English letters, numbers or dashes, e.g. EID25."))
        taken = Coupon.objects.filter(coupon_code=code)
        if self.instance:
            taken = taken.exclude(pk=self.instance.pk)
        if taken.exists():
            raise serializers.ValidationError(_("That code is already used by another promotion."))
        return code

    def validate(self, data):
        if data.get("usage_limit_per_user") is not None and data["usage_limit_per_user"] < 1:
            raise serializers.ValidationError({"usage_limit_per_user": _("At least 1.")})
        # 0 or less would make a code no one can ever use (while the list reads "Unlimited"); empty means unlimited.
        if data.get("usage_limit_total") is not None and data["usage_limit_total"] < 1:
            raise serializers.ValidationError({"usage_limit_total": _("At least 1, or leave it empty for unlimited.")})
        return _when_ok(data)


class AdminPromotionSerializer(serializers.ModelSerializer):
    coupons = serializers.SerializerMethodField()

    class Meta:
        model = Promotion
        fields = [
            "id",
            "promotion_name",
            "promotion_type",
            "discount_value",
            "minimum_order_amount",
            "maximum_discount_amount",
            "starts_at",
            "ends_at",
            "is_active",
            "is_referral",
            "credit_expiry_days",
            "created_at",
            "coupons",
            "personal_codes",
        ]
        read_only_fields = ["created_at"]
        extra_kwargs = {"discount_value": {"allow_null": True}}  # free delivery is sent with no value: kept as 0

    personal_codes = serializers.SerializerMethodField(help_text="Customers' own referral codes on this offer")

    @extend_schema_field(AdminCouponSerializer(many=True))
    def get_coupons(self, promotion) -> list[dict]:
        rows = promotion.coupons.filter(owner__isnull=True).annotate(times_used=Count("redemptions")).order_by("pk")
        return list(AdminCouponSerializer(rows, many=True).data)

    def get_personal_codes(self, promotion) -> int:
        return promotion.coupons.filter(owner__isnull=False).count()

    def save(self, **kwargs):
        """One promotion is the referral offer: marking another moves every customer's code onto it."""
        with transaction.atomic():
            if self.validated_data.get("is_referral"):
                others = Promotion.objects.filter(is_referral=True)
                if self.instance is not None:
                    others = others.exclude(pk=self.instance.pk)
                others.update(is_referral=False)
            promotion = super().save(**kwargs)
            if promotion.is_referral:
                Coupon.objects.filter(owner__isnull=False).exclude(promotion=promotion).update(promotion=promotion)
        return promotion

    def validate(self, data):
        kind = data.get("promotion_type", getattr(self.instance, "promotion_type", ""))
        if "discount_value" in data and data["discount_value"] is None:
            data["discount_value"] = Decimal(0)
        value = data.get("discount_value", getattr(self.instance, "discount_value", 0))
        if kind == "percentage" and not 1 <= value <= 100:
            raise serializers.ValidationError({"discount_value": _("A percentage from 1 to 100.")})
        if kind in ("fixed_amount", "wallet_credit") and value <= 0:
            raise serializers.ValidationError({"discount_value": _("Enter the amount off in QAR.")})
        if kind == "wallet_credit" and value < (least := wallet.min_use()):
            # Credit she could never spend on its own is a misleading offer (round 4).
            raise serializers.ValidationError(
                {
                    "discount_value": _(
                        "At least QAR %(least)s: a wallet holding less can't pay (Settings > Wallet > Smallest "
                        "balance that can pay)."
                    )
                    % {"least": f"{least:,.0f}"}
                }
            )
        if value is not None and value < 0:  # free delivery: no value, never a negative one
            raise serializers.ValidationError({"discount_value": _("Can't be below zero.")})
        if (least := data.get("minimum_order_amount")) is not None and least < 0:
            raise serializers.ValidationError({"minimum_order_amount": _("Can't be below zero.")})
        if (cap := data.get("maximum_discount_amount")) is not None and cap <= 0:
            raise serializers.ValidationError({"maximum_discount_amount": _("More than zero, or leave it empty.")})
        return _when_ok(data)


class PromotionsView(StaffView):
    """Discounts (percentage, fixed amount, free delivery). Customers use them through coupon codes."""

    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(responses=AdminPromotionSerializer(many=True), tags=["admin"])
    def get(self, request):
        promotions = Promotion.objects.prefetch_related("coupons").order_by("-created_at", "-pk")
        return Response(AdminPromotionSerializer(promotions, many=True).data)

    @extend_schema(request=AdminPromotionSerializer, responses={201: AdminPromotionSerializer}, tags=["admin"])
    def post(self, request):
        data = AdminPromotionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        _credit_allowed(request, data.validated_data["promotion_type"], data.validated_data.get("discount_value", 0))
        promotion = data.save()
        audit(request, "promotion.create", promotion, {"name": promotion.promotion_name})
        published("settings")  # the home page offer (app-config) may show this code
        return Response(AdminPromotionSerializer(promotion).data, status=201)


class PromotionView(StaffView):
    permissions = {"GET": READ, "PUT": WRITE, "DELETE": WRITE}

    @extend_schema(responses=AdminPromotionSerializer, tags=["admin"])
    def get(self, request, promotion_id: int):
        return Response(AdminPromotionSerializer(get_object_or_404(Promotion, pk=promotion_id)).data)

    @extend_schema(request=AdminPromotionSerializer, responses=AdminPromotionSerializer, tags=["admin"])
    def put(self, request, promotion_id: int):
        promotion = get_object_or_404(Promotion, pk=promotion_id)
        data = AdminPromotionSerializer(promotion, data=request.data)
        data.is_valid(raise_exception=True)
        if promotion.promotion_type == "wallet_credit":  # changing one at all needs the wallet permission
            _credit_allowed(request, "wallet_credit", Decimal(0))
        kind = data.validated_data.get("promotion_type", promotion.promotion_type)
        _credit_allowed(request, kind, data.validated_data.get("discount_value", promotion.discount_value))
        promotion = data.save()
        audit(request, "promotion.update", promotion, {"name": promotion.promotion_name})
        published("settings")  # the home page offer (app-config) may show this code
        return Response(AdminPromotionSerializer(promotion).data)

    @extend_schema(responses={204: None}, tags=["admin"])
    def delete(self, request, promotion_id: int):
        promotion = get_object_or_404(Promotion, pk=promotion_id)
        if promotion.is_referral:
            raise ApiError(
                "referral_offer",
                _("Customers' referral codes use this promotion. Mark another one as the referral offer first."),
                409,
            )
        try:
            promotion.delete()
        except ProtectedError:
            raise ApiError(
                "promotion_used",
                _("Customers have used this promotion, so it stays for the order records. Switch it off instead."),
                409,
            ) from None
        audit(request, "promotion.delete", promotion, {"name": promotion.promotion_name})
        published("settings")  # the home page offer (app-config) may show this code
        return Response(status=204)


class CouponsView(StaffView):
    permissions = {"POST": WRITE}

    @extend_schema(request=AdminCouponSerializer, responses={201: AdminCouponSerializer}, tags=["admin"])
    def post(self, request, promotion_id: int):
        promotion = get_object_or_404(Promotion, pk=promotion_id)
        _credit_allowed(request, promotion.promotion_type, promotion.discount_value)
        data = AdminCouponSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        coupon = data.save(promotion=promotion)
        audit(request, "coupon.create", coupon, {"code": coupon.coupon_code})
        published("settings")  # the home page offer (app-config) may show this code
        return Response(AdminCouponSerializer(coupon).data, status=201)


class CouponView(StaffView):
    permissions = {"PUT": WRITE, "DELETE": WRITE}

    @extend_schema(request=AdminCouponSerializer, responses=AdminCouponSerializer, tags=["admin"])
    def put(self, request, coupon_code: str):
        coupon = get_object_or_404(Coupon.objects.select_related("promotion"), coupon_code=coupon_code.upper())
        _credit_allowed(request, coupon.promotion.promotion_type, coupon.promotion.discount_value)
        data = AdminCouponSerializer(coupon, data=request.data)
        data.is_valid(raise_exception=True)
        coupon = data.save()
        audit(request, "coupon.update", coupon, {"code": coupon.coupon_code})
        published("settings")  # the home page offer (app-config) may show this code
        coupon.times_used = coupon.redemptions.count()  # as the list shows it (round 4: always 0 here)
        return Response(AdminCouponSerializer(coupon).data)

    @extend_schema(responses={204: None}, tags=["admin"])
    def delete(self, request, coupon_code: str):
        coupon = get_object_or_404(Coupon, coupon_code=coupon_code.upper())
        try:
            coupon.delete()
        except ProtectedError:
            raise ApiError(
                "coupon_used",
                _("This code has been used, so it stays for the order records. Switch it off instead."),
                409,
            ) from None
        audit(request, "coupon.delete", coupon, {"code": coupon_code})
        published("settings")  # the home page offer (app-config) may show this code
        return Response(status=204)
