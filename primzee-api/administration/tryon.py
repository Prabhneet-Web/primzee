"""PRIMZEE Admin, try-on (tryon.publish): a lens texture per shade, a lash strip per lash style and a frame model per
frame colour, then Publish, which deploys the VTO app.

The admin page reads the VTO directly for its texture list (/c/<client>/textures.json: lens textures under /contacts/,
lash strips under /lashes/, frame models under /frames/) and for the version it serves (/c/<client>/catalog.json
`contactsVersion`), so it can say when a publish is live.
"""

import re
from decimal import Decimal

from django.conf import settings
from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration import store_settings
from administration.staff import StaffView, audit
from catalog.models import ProductVariant, VariantAttributeValue
from tryon import services
from tryon.models import VtoAsset, VtoCatalogPublication


class TryOnShadeSerializer(serializers.Serializer):
    product_kind = serializers.CharField(
        help_text="lenses (a lens texture), lashes (a lash strip) or glasses (a frame model)"
    )
    variant_code = serializers.CharField()
    variant_name = serializers.CharField()
    product_name = serializers.CharField()
    product_live = serializers.BooleanField()
    color_hex = serializers.CharField()
    texture_url = serializers.CharField(allow_null=True)
    opacity = serializers.DecimalField(max_digits=3, decimal_places=2, allow_null=True)
    is_active = serializers.BooleanField()


class PublicationSerializer(serializers.Serializer):
    catalog_version = serializers.IntegerField()
    item_count = serializers.IntegerField()
    publication_status = serializers.CharField()
    published_by = serializers.EmailField(source="published_by_user.email", allow_null=True, default=None)
    published_at = serializers.DateTimeField()


class TryOnSerializer(serializers.Serializer):
    vto_base_url = serializers.CharField(help_text="Textures starting with / load from here")
    client_code = serializers.CharField(help_text="The VTO client: /c/<client_code>/ on vto_base_url")
    auto_deploy = serializers.BooleanField(help_text="Publish starts the VTO deploy (VTO_DEPLOY_TOKEN is set)")
    shades = TryOnShadeSerializer(many=True)
    publications = PublicationSerializer(many=True)
    unpublished_changes = serializers.BooleanField(help_text="The live catalogue differs from the last published one")


class TryOnView(StaffView):
    permissions = {"GET": "tryon.publish"}

    @extend_schema(responses=TryOnSerializer, tags=["admin"])
    def get(self, request):
        colours = Prefetch(
            "attribute_values",
            queryset=VariantAttributeValue.objects.filter(attribute__attribute_code="lens_color").select_related(
                "option"
            ),
        )
        variants = (
            ProductVariant.objects.select_related("product__category", "vto_asset")
            .prefetch_related(colours)
            .filter(product__category__product_kind__in=list(TEXTURES))
            .exclude(product__product_status="archived")
            .order_by("product__product_name", "sort_order")
        )
        shades = []
        for v in variants:
            asset = getattr(v, "vto_asset", None)
            colour = next((a.option.color_hex for a in v.attribute_values.all() if a.option), "")
            shades.append(
                {
                    "product_kind": v.product.category.product_kind,
                    "variant_code": v.variant_code,
                    "variant_name": v.variant_name,
                    "product_name": v.product.product_name,
                    "product_live": v.product.product_status == "active",
                    "color_hex": colour,
                    "texture_url": asset.texture_url if asset else None,
                    "opacity": asset.opacity if asset else None,
                    "is_active": bool(asset and asset.is_active),
                }
            )
        live, last = services.catalog(), services.published() or {}
        return Response(
            TryOnSerializer(
                {
                    "vto_base_url": settings.VTO_BASE_URL,
                    "client_code": store_settings.get("vto_client_code"),
                    "auto_deploy": bool(settings.VTO_DEPLOY_TOKEN),
                    "shades": shades,
                    "publications": VtoCatalogPublication.objects.select_related("published_by_user").order_by("-pk")[
                        :10
                    ],
                    # A snapshot from before lashes or frames has none: the same as an empty list.
                    "unpublished_changes": live
                    != {
                        "contacts": last.get("contacts"),
                        "lashes": last.get("lashes", []),
                        "frames": last.get("frames", []),
                    },
                }
            ).data
        )


class TextureInput(serializers.Serializer):
    texture_url = serializers.CharField(max_length=500)
    opacity = serializers.DecimalField(max_digits=3, decimal_places=2, min_value=Decimal("0.3"), max_value=Decimal(1))
    is_active = serializers.BooleanField()


# The try-on only loads its own versioned files (it refuses other addresses for security): a lens texture for a shade,
# a straightened strip for a lash style, a frame model (built from the product photo) for a frame colour.
TEXTURES = {
    "lenses": (r"/contacts/[a-z0-9-]+/[a-z0-9-]+/v\d+\.(png|webp)", "Pick one of the try-on's lens textures."),
    "lashes": (r"/lashes/[a-z0-9-]+/[a-z0-9-]+/v\d+\.(png|webp)", "Pick one of the try-on's lash strips."),
    "glasses": (r"/frames/[a-z0-9-]+/[a-z0-9-]+/v\d+\.glb", "Pick one of the try-on's frames."),
}


class TextureView(StaffView):
    permissions = {"PUT": "tryon.publish"}

    @extend_schema(request=TextureInput, responses=TryOnShadeSerializer, tags=["admin"])
    def put(self, request, variant_code: str):
        variant = get_object_or_404(
            ProductVariant.objects.select_related("product__category"),
            variant_code=variant_code,
            product__category__product_kind__in=list(TEXTURES),
        )
        data = TextureInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        kind = variant.product.category.product_kind
        pattern, problem = TEXTURES[kind]
        if not re.fullmatch(pattern, v["texture_url"]):
            raise serializers.ValidationError({"texture_url": [problem]})
        asset, created = VtoAsset.objects.get_or_create(variant=variant, defaults=v)
        if not created:
            if asset.texture_url != v["texture_url"]:
                asset.texture_version += 1  # the VTO app caches by version
            asset.texture_url, asset.opacity, asset.is_active = v["texture_url"], v["opacity"], v["is_active"]
            asset.save()
        audit(request, "tryon.texture", asset, {"variant": variant_code, **{k: str(x) for k, x in v.items()}})
        return Response(
            TryOnShadeSerializer(
                {
                    "product_kind": kind,
                    "variant_code": variant.variant_code,
                    "variant_name": variant.variant_name,
                    "product_name": variant.product.product_name,
                    "product_live": variant.product.product_status == "active",
                    "color_hex": "",
                    **v,
                }
            ).data
        )


class PublishView(StaffView):
    """Snapshot the live shades and textures, then deploy the try-on. Shoppers see it once the deploy finishes."""

    permissions = {"POST": "tryon.publish"}

    @extend_schema(request=None, responses={201: PublicationSerializer}, tags=["admin"])
    def post(self, request):
        publication = services.publish(by=request.user)
        audit(
            request,
            "tryon.publish",
            publication,
            {"version": publication.catalog_version, "shades": publication.item_count},
        )
        return Response(PublicationSerializer(publication).data, status=201)
