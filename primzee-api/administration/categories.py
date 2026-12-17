"""PRIMZEE Admin, Products and stock > Categories: what the shop sells, and the switch for each.

Off hides a category from the website, the app and the try-on, and deletes nothing: catalog.services.active_products
and shopping.services.sellable_skus are the two places that read the switch. Lenses can't be switched off."""

from datetime import timedelta

from django.db import transaction
from django.db.models import Count, F, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration import store_settings
from administration.catalog import READ, AdminCategorySerializer
from administration.staff import StaffView, audit
from catalog.models import Category
from catalog.services import links_into
from content.services import published
from core.errors import ApiError
from engagement.models import Banner
from orders.models import Order
from shopping.models import Cart

ALWAYS_ON = "coloured-lenses"
OPEN_ORDERS = ("pending_payment", "paid", "processing", "packed", "shipped")
MENUS = ("header_links", "header_links_end", "footer_links")


class CategoryRowSerializer(AdminCategorySerializer):
    always_on = serializers.SerializerMethodField()
    live_count = serializers.IntegerField(read_only=True)
    draft_count = serializers.IntegerField(read_only=True)
    in_stock_count = serializers.IntegerField(read_only=True, help_text="Live products with a box to sell")
    tryon_count = serializers.IntegerField(read_only=True, help_text="Live shades or versions the try-on can show")

    class Meta(AdminCategorySerializer.Meta):
        fields = [
            *AdminCategorySerializer.Meta.fields,
            "always_on",
            "live_count",
            "draft_count",
            "in_stock_count",
            "tryon_count",
            "off_views",
        ]

    def get_always_on(self, category) -> bool:
        return category.category_slug == ALWAYS_ON


def _rows():
    live = Q(products__product_status="active", products__deleted_at=None)
    stock = "products__variants__skus__inventory_items__quantity"
    return Category.objects.annotate(
        live_count=Count("products", filter=live, distinct=True),
        draft_count=Count(
            "products", filter=Q(products__product_status="draft", products__deleted_at=None), distinct=True
        ),
        in_stock_count=Count(
            "products", filter=live & Q(**{f"{stock}_on_hand__gt": F(f"{stock}_reserved")}), distinct=True
        ),
        tryon_count=Count(
            "products__variants", filter=live & Q(products__variants__vto_asset__is_active=True), distinct=True
        ),
    ).order_by("sort_order", "pk")


class CategoriesView(StaffView):
    permissions = {"GET": READ}

    @extend_schema(responses=CategoryRowSerializer(many=True), tags=["admin"])
    def get(self, request):
        return Response(CategoryRowSerializer(_rows(), many=True).data)


class ImpactSerializer(serializers.Serializer):
    products = serializers.IntegerField(help_text="Live products that disappear")
    bags = serializers.IntegerField(help_text="Bags used in the last 30 days that hold one")
    open_orders = serializers.IntegerField(help_text="Orders not delivered yet; they carry on as normal")
    links = serializers.IntegerField(help_text="Menu and footer links that hide")
    banners = serializers.IntegerField(help_text="Banners now showing that hide")


class CategoryImpactView(StaffView):
    """What switching a category off touches, for the question staff are asked first."""

    permissions = {"GET": READ}

    @extend_schema(responses=ImpactSerializer, tags=["admin"])
    def get(self, request, category_id: int):
        category = get_object_or_404(_rows(), pk=category_id)
        menus = [link["href"] for key in MENUS for link in store_settings.get(key)]
        banners = Banner.objects.filter(is_active=True).values_list("link_url", flat=True)
        return Response(
            {
                "products": category.live_count,
                "bags": Cart.objects.filter(
                    cart_status="active",
                    updated_at__gte=timezone.now() - timedelta(days=30),
                    items__sku__variant__product__category=category,
                )
                .distinct()
                .count(),
                "open_orders": Order.objects.filter(
                    order_status__in=OPEN_ORDERS, items__sku__variant__product__category=category
                )
                .distinct()
                .count(),
                "links": links_into(category, menus),
                "banners": links_into(category, list(banners)),
            }
        )


class SwitchInput(serializers.Serializer):
    on = serializers.BooleanField()


class CategorySwitchView(StaffView):
    """Turns a category on or off for shoppers. Safe to repeat; two people at once take turns."""

    permissions = {"PUT": "settings.update"}

    @extend_schema(request=SwitchInput, responses=CategoryRowSerializer, tags=["admin"])
    def put(self, request, category_id: int):
        data = SwitchInput(data=request.data)
        data.is_valid(raise_exception=True)
        on = data.validated_data["on"]
        with transaction.atomic():
            category = get_object_or_404(Category.objects.select_for_update(), pk=category_id)
            if category.category_slug == ALWAYS_ON and not on:
                raise ApiError("always_on", _("Lenses are always on."), 409, fields={"on": ["always_on"]})
            if on and not (category.category_name.strip() and category.category_name_ar.strip()):
                raise ApiError(
                    "names_missing",
                    _("Add the English and Arabic names before switching this on."),
                    409,
                    fields={"on": ["names_missing"]},
                )
            if category.is_active != on:
                Category.objects.filter(Q(pk=category.pk) | Q(parent_category=category)).update(
                    is_active=on, off_views=0, updated_at=timezone.now()
                )
                audit(
                    request,
                    "catalog.category_on" if on else "catalog.category_off",
                    category,
                    {"name": category.category_name},
                )
                published("catalog", "settings", "content")  # products, menus and banners
        return Response(CategoryRowSerializer(_rows().get(pk=category_id)).data)
