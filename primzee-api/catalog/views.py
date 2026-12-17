import re
from decimal import Decimal, InvalidOperation

from django.utils.decorators import method_decorator
from django.utils.translation import gettext as _
from django.views.decorators.cache import cache_control
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from catalog import services
from catalog.serializers import (
    CategoryTreeSerializer,
    FiltersSerializer,
    ProductCardSerializer,
    ProductDetailSerializer,
    filters_payload,
)
from core.errors import ApiError

public_cache = method_decorator(cache_control(public=True, max_age=60), name="get")
_ATTRIBUTE_PARAM = re.compile(r"^attributes\[(\w+)\]$")


class PublicView(APIView):
    """Catalogue reads: no auth, no cookies, cacheable by the CDN (responses vary by Accept-Language)."""

    authentication_classes = []
    permission_classes = [AllowAny]


@public_cache
class CategoryListView(PublicView):
    @extend_schema(responses=CategoryTreeSerializer(many=True), tags=["store"])
    def get(self, request):
        return Response(CategoryTreeSerializer(services.category_tree(), many=True).data)


def _decimal(params, name: str) -> Decimal | None:
    raw = params.get(name)
    if raw in (None, ""):
        return None
    try:
        return Decimal(raw)
    except InvalidOperation:
        raise ApiError("invalid_filter", _("Enter a price as a number."), fields={name: ["invalid"]}) from None


def attribute_params(params) -> dict[str, list[str]]:
    """attributes[color_family]=green,blue (or repeated keys) -> {"color_family": ["green", "blue"]}."""
    found: dict[str, list[str]] = {}
    for key in params:
        if match := _ATTRIBUTE_PARAM.match(key):
            values = [v.strip() for raw in params.getlist(key) for v in raw.split(",") if v.strip()]
            if values:
                found[match.group(1)] = values
    return found


@public_cache
@extend_schema(
    tags=["store"],
    parameters=[
        OpenApiParameter("category", str, description="Category slug; includes subcategories."),
        OpenApiParameter("brand", str, description="Brand slugs, comma-separated."),
        OpenApiParameter("q", str, description="Search names, descriptions and colours (prefix match, EN/AR)."),
        OpenApiParameter("sort", str, enum=services.SORTS, default="featured"),
        OpenApiParameter("price_min", float),
        OpenApiParameter("price_max", float),
        OpenApiParameter("on_sale", bool, description="Only products on sale (a was-price above the price): Offers."),
        OpenApiParameter("exclude", str, description="A product slug to leave out (related products)."),
        OpenApiParameter("variant", str, description="The product carrying this shade code (e.g. from the try-on)."),
        OpenApiParameter("slugs", str, description="Only these products, comma-separated (recently viewed); up to 24."),
        OpenApiParameter(
            "attributes",
            {"type": "object", "additionalProperties": {"type": "string"}},
            style="deepObject",
            explode=True,
            description="attributes[color_family]=green,blue · attributes[lens_power]=-2 (in stock only)",
        ),
    ],
)
class ProductListView(generics.ListAPIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = ProductCardSerializer
    filter_backends: list = []

    def get_queryset(self):
        params = self.request.query_params
        sort = params.get("sort", "featured")
        if sort not in services.SORTS:
            raise ApiError("invalid_sort", _("That sort order isn't available."), fields={"sort": ["invalid_choice"]})
        return services.product_list(
            category=params.get("category") or None,
            brands=[b for b in params.get("brand", "").split(",") if b],
            q=params.get("q", "").strip()[:100],
            attributes=attribute_params(params),
            price_min=_decimal(params, "price_min"),
            price_max=_decimal(params, "price_max"),
            sort=sort,
            exclude=params.get("exclude", ""),
            variant=params.get("variant", ""),
            slugs=[s for s in params.get("slugs", "").split(",") if s][:24],
            on_sale=params.get("on_sale") in ("1", "true"),
        )


@public_cache
class ProductDetailView(PublicView):
    @extend_schema(responses=ProductDetailSerializer, tags=["store"])
    def get(self, request, product_slug: str):
        return Response(ProductDetailSerializer(services.product_detail(product_slug)).data)


@public_cache
class FiltersView(PublicView):
    @extend_schema(
        responses=FiltersSerializer,
        tags=["store"],
        parameters=[OpenApiParameter("category", str, required=True)],
    )
    def get(self, request):
        category = request.query_params.get("category")
        if not category:
            raise ApiError("validation_failed", _("Choose a category."), fields={"category": ["required"]})
        return Response(FiltersSerializer(filters_payload(services.category_filters(category))).data)
