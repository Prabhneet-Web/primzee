"""Content endpoints: public reads for web and app (/store), editing for PRIMZEE Admin (/admin)."""

from django.core.files.storage import default_storage
from django.shortcuts import get_object_or_404
from django.utils.crypto import get_random_string
from django.utils.translation import get_language
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_field
from rest_framework import serializers
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from administration.staff import StaffView, audit
from catalog.views import PublicView, public_cache
from content import services
from content.models import TEXT_KEY, TEXT_KEY_PATTERN, FooterGroup, MediaAsset, Page, SiteText
from core.errors import ApiError
from core.i18n import localized
from core.pagination import PagePagination

# Website routes a page slug can't take (pages live at /{lang}/{slug}).
RESERVED_SLUGS = {
    "about", "account", "api", "bag", "checkout", "compare", "contact", "order", "p", "shop", "track", "wishlist",
}  # fmt: skip


# ---------------------------------------------------------------- public (web, app)


class SiteTextsSerializer(serializers.Serializer):
    texts = serializers.DictField(child=serializers.CharField(), help_text="text key -> edited value")


@public_cache
class SiteTextView(PublicView):
    """Staff edits to website text, in the request language. Keys not listed keep the built-in default."""

    @extend_schema(responses=SiteTextsSerializer, tags=["content"])
    def get(self, request):
        field = "value_ar" if get_language() == "ar" else "value"
        return Response({"texts": dict(SiteText.objects.exclude(**{field: ""}).values_list("text_key", field))})


class PageLinkSerializer(serializers.Serializer):
    slug = serializers.CharField()
    title = serializers.SerializerMethodField()
    footer_group = serializers.CharField()

    def get_title(self, page) -> str:
        return localized(page, "title")


class PageSectionSerializer(serializers.Serializer):
    heading = serializers.CharField()
    body = serializers.CharField()
    anchor = serializers.CharField()


class PageSerializer(PageLinkSerializer):
    seo_description = serializers.SerializerMethodField()
    sections = serializers.SerializerMethodField()
    layout = serializers.CharField()
    show_draft_notice = serializers.BooleanField()
    updated_at = serializers.DateTimeField()

    def get_seo_description(self, page) -> str:
        return localized(page, "seo_description")

    @extend_schema_field(PageSectionSerializer(many=True))
    def get_sections(self, page) -> list[dict]:
        ar = get_language() == "ar"
        facts = page_facts(ar)
        return [
            {
                "heading": fill_facts((ar and s.get("heading_ar")) or s["heading"], facts),
                "body": fill_facts((ar and s.get("body_ar")) or s["body"], facts),
                "anchor": s.get("anchor", ""),
            }
            for s in page.sections
        ]


def page_facts(ar: bool) -> dict[str, str]:
    """What a page may quote from Settings, so Help and Delivery never drift from what checkout charges:
    {return_days}, {same_day_price}, {same_day_cutoff}, {cod_fee}, {cod_limit}, {promo_days}, {wallet_min},
    {gift_card_months}, {point_value}, {points_expiry_months}."""
    from administration import store_settings
    from shipping.models import ShippingMethod

    def qar(amount) -> str:
        n = f"{float(amount):,.2f}".removesuffix(".00")
        return f"{n} ر.ق." if ar else f"QAR {n}"

    same_day = ShippingMethod.objects.filter(is_active=True, estimated_days_max=0).order_by("base_rate_amount").first()
    return {
        "return_days": str(store_settings.get("return_window_days")),
        "same_day_cutoff": str(store_settings.get("same_day_cutoff")),
        "same_day_price": qar(same_day.base_rate_amount) if same_day else "",
        "cod_fee": qar(store_settings.get("cod_fee_amount")),
        "cod_limit": qar(store_settings.get("cod_max_order_amount")),
        "promo_days": str(store_settings.get("wallet_promo_expiry_days")),
        "wallet_min": qar(store_settings.get("wallet_min_use")),
        "gift_card_months": str(store_settings.get("gift_card_expiry_months")),
        "point_value": qar(store_settings.get("point_value")),
        "points_expiry_months": str(store_settings.get("points_expiry_months")),
    }


def fill_facts(text: str, facts: dict[str, str]) -> str:
    for key, value in facts.items():
        text = text.replace("{" + key + "}", value)
    return text


@public_cache
class PageListView(PublicView):
    """Published pages, for the footer and sitemap."""

    @extend_schema(responses=PageLinkSerializer(many=True), tags=["content"])
    def get(self, request):
        return Response(PageLinkSerializer(Page.objects.filter(is_published=True), many=True).data)


@public_cache
class PageView(PublicView):
    @extend_schema(responses=PageSerializer, tags=["content"])
    def get(self, request, slug: str):
        return Response(PageSerializer(get_object_or_404(Page, slug=slug, is_published=True)).data)


# ---------------------------------------------------------------- PRIMZEE Admin


class SiteTextEditSerializer(serializers.Serializer):
    text_key = serializers.CharField(read_only=True)
    value = serializers.CharField(allow_blank=True, max_length=5000, trim_whitespace=False)
    value_ar = serializers.CharField(allow_blank=True, max_length=5000, trim_whitespace=False)
    updated_at = serializers.DateTimeField(read_only=True)
    updated_by = serializers.EmailField(source="updated_by_user.email", read_only=True, default=None)


class AdminSiteTextsView(StaffView):
    """Every edited string. Defaults live with the website; the admin shows both side by side."""

    permissions = {"GET": "content.update"}

    @extend_schema(responses=SiteTextEditSerializer(many=True), tags=["admin"])
    def get(self, request):
        rows = SiteText.objects.select_related("updated_by_user").order_by("text_key")
        return Response(SiteTextEditSerializer(rows, many=True).data)


class AdminSiteTextView(StaffView):
    """PUT saves an edit (a blank language keeps its default); DELETE goes back to the defaults."""

    permissions = {"PUT": "content.update", "DELETE": "content.update"}

    @extend_schema(request=SiteTextEditSerializer, responses=SiteTextEditSerializer, tags=["admin"])
    def put(self, request, text_key: str):
        if not TEXT_KEY_PATTERN.fullmatch(text_key):
            raise ApiError("invalid_text_key", str(TEXT_KEY.message), fields={"text_key": ["invalid"]})
        data = SiteTextEditSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        row, _created = SiteText.objects.update_or_create(
            text_key=text_key, defaults={**data.validated_data, "updated_by_user": request.user}
        )
        audit(request, "content.text", row, {"text_key": text_key, **data.validated_data})
        services.published("content")
        return Response(SiteTextEditSerializer(row).data)

    @extend_schema(responses={204: None}, tags=["admin"])
    def delete(self, request, text_key: str):
        row = get_object_or_404(SiteText, text_key=text_key)
        audit(request, "content.text_reset", row, {"text_key": text_key})
        row.delete()
        services.published("content")
        return Response(status=204)


class SectionInput(serializers.Serializer):
    heading = serializers.CharField(max_length=200)
    heading_ar = serializers.CharField(max_length=200, allow_blank=True, required=False, default="")
    body = serializers.CharField(max_length=10000)
    body_ar = serializers.CharField(max_length=10000, allow_blank=True, required=False, default="")
    anchor = serializers.SlugField(max_length=40, allow_blank=True, required=False, default="")


class AdminPageSerializer(serializers.ModelSerializer):
    sections = serializers.ListField(child=SectionInput(), max_length=60)
    updated_by = serializers.EmailField(source="updated_by_user.email", read_only=True, default=None)

    class Meta:
        model = Page
        fields = [
            "slug",
            "title",
            "title_ar",
            "seo_description",
            "seo_description_ar",
            "sections",
            "layout",
            "footer_group",
            "sort_order",
            "is_published",
            "show_draft_notice",
            "updated_at",
            "updated_by",
        ]
        read_only_fields = ["updated_at"]

    def validate_slug(self, slug: str) -> str:
        if slug in RESERVED_SLUGS:
            raise serializers.ValidationError(_("That address is used by another part of the shop. Choose another."))
        return slug

    def validate_footer_group(self, group: str) -> str:
        if group not in FooterGroup.values:
            raise serializers.ValidationError(_("Choose Help, Legal or not in the footer."))
        return group


class AdminPagesView(StaffView):
    permissions = {"GET": "content.update", "POST": "content.update"}

    @extend_schema(responses=AdminPageSerializer(many=True), tags=["admin"])
    def get(self, request):
        return Response(AdminPageSerializer(Page.objects.select_related("updated_by_user"), many=True).data)

    @extend_schema(request=AdminPageSerializer, responses={201: AdminPageSerializer}, tags=["admin"])
    def post(self, request):
        data = AdminPageSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        page = data.save(updated_by_user=request.user)
        audit(request, "content.page_create", page, {"slug": page.slug})
        services.published("content")
        return Response(AdminPageSerializer(page).data, status=201)


class AdminPageView(StaffView):
    permissions = {"GET": "content.update", "PUT": "content.update", "DELETE": "content.update"}

    @extend_schema(responses=AdminPageSerializer, tags=["admin"])
    def get(self, request, slug: str):
        return Response(AdminPageSerializer(get_object_or_404(Page, slug=slug)).data)

    @extend_schema(request=AdminPageSerializer, responses=AdminPageSerializer, tags=["admin"])
    def put(self, request, slug: str):
        page = get_object_or_404(Page, slug=slug)
        data = AdminPageSerializer(page, data=request.data)
        data.is_valid(raise_exception=True)
        page = data.save(updated_by_user=request.user)
        audit(request, "content.page_update", page, {"slug": page.slug})
        services.published("content")
        return Response(AdminPageSerializer(page).data)

    @extend_schema(responses={204: None}, tags=["admin"])
    def delete(self, request, slug: str):
        page = get_object_or_404(Page, slug=slug)
        audit(request, "content.page_delete", page, {"slug": slug, "title": page.title})
        page.delete()
        services.published("content")
        return Response(status=204)


class MediaAssetSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    url = serializers.SerializerMethodField()
    alt_text = serializers.CharField()
    alt_text_ar = serializers.CharField()
    content_type = serializers.CharField()
    size_bytes = serializers.IntegerField()
    created_at = serializers.DateTimeField()

    def get_url(self, asset) -> str:
        """Absolute, so the website and app can load it from wherever the files are served."""
        return self.context["request"].build_absolute_uri(asset.file.url)


class MediaAssetPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = MediaAssetSerializer(many=True)


class MediaUpload(serializers.Serializer):
    file = serializers.FileField()
    alt_text = serializers.CharField(max_length=200, allow_blank=True, required=False, default="")
    alt_text_ar = serializers.CharField(max_length=200, allow_blank=True, required=False, default="")


class AdminMediaView(StaffView):
    """The image library: upload once, use on pages, site text image slots and banners."""

    permissions = {"GET": "content.update", "POST": "content.update"}
    parser_classes = [MultiPartParser]

    @extend_schema(
        responses=MediaAssetPage,
        tags=["admin"],
        operation_id="admin_media_list",
        parameters=[OpenApiParameter("page", int), OpenApiParameter("page_size", int)],
    )
    def get(self, request):
        pager = PagePagination()
        page = pager.paginate_queryset(MediaAsset.objects.all(), request, view=self)
        return pager.get_paginated_response(MediaAssetSerializer(page, many=True, context={"request": request}).data)

    @extend_schema(request={"multipart/form-data": MediaUpload}, responses={201: MediaAssetSerializer}, tags=["admin"])
    def post(self, request):
        data = MediaUpload(data=request.data)
        data.is_valid(raise_exception=True)
        upload = data.validated_data["file"]
        if upload.size > services.MAX_UPLOAD_BYTES:
            raise ApiError(
                "file_too_large", _("Images can be up to 8 MB. Export a smaller file."), fields={"file": ["too_large"]}
            )
        content_type = services.image_type(upload.read(16))
        upload.seek(0)
        extension = content_type.split("/")[1].replace("jpeg", "jpg")
        name = default_storage.save(f"content/{get_random_string(16).lower()}.{extension}", upload)
        asset = MediaAsset.objects.create(
            file=name,
            alt_text=data.validated_data["alt_text"],
            alt_text_ar=data.validated_data["alt_text_ar"],
            content_type=content_type,
            size_bytes=upload.size,
            uploaded_by_user=request.user,
        )
        audit(request, "content.media_upload", asset, {"file": name})
        return Response(MediaAssetSerializer(asset, context={"request": request}).data, status=201)


def _media_uses(name: str) -> list[str]:
    """Where an uploaded image is still shown, in staff words (it's referenced by its address, not by id)."""
    from django.db.models import Q, TextField
    from django.db.models.functions import Cast

    from catalog.models import AttributeOption, ProductMedia
    from engagement.models import Banner

    places = {
        _("Website text"): SiteText.objects.filter(Q(value__contains=name) | Q(value_ar__contains=name)),
        _("Pages"): Page.objects.annotate(s=Cast("sections", TextField())).filter(s__contains=name),
        _("Banners"): Banner.objects.filter(
            Q(image_url__contains=name)
            | Q(image_url_ar__contains=name)
            | Q(mobile_image_url__contains=name)
            | Q(mobile_image_url_ar__contains=name)
        ),
        _("Colours and options"): AttributeOption.objects.filter(image_url__contains=name),
        _("Products"): ProductMedia.objects.filter(media_url__contains=name),
    }
    return [str(label) for label, rows in places.items() if rows.exists()]


class AdminMediaItemView(StaffView):
    """Delete an image nobody shows any more. One still in use says where, so staff can swap it out first."""

    permissions = {"DELETE": "content.update"}

    @extend_schema(responses={204: None}, tags=["admin"])
    def delete(self, request, asset_id: int):
        asset = get_object_or_404(MediaAsset, pk=asset_id)
        if uses := _media_uses(asset.file.name or ""):
            raise ApiError(
                "in_use",
                _("This image is still used in: %(places)s. Replace it there first.") % {"places": ", ".join(uses)},
                409,
            )
        audit(request, "content.media_delete", asset, {"file": asset.file.name})
        asset.file.delete(save=False)
        asset.delete()
        return Response(status=204)
