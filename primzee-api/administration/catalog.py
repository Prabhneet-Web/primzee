"""PRIMZEE Admin, catalogue: products, shades (with photos), SKUs and their generator, attribute options."""

from decimal import Decimal

from django.db import transaction
from django.db.models import Count, Max, Min, Prefetch, ProtectedError, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils.text import slugify
from django.utils.translation import gettext as _
from django.utils.translation import ngettext
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_field
from rest_framework import serializers
from rest_framework.response import Response

from administration.staff import StaffView, audit
from catalog import editing
from catalog.models import (
    Attribute,
    AttributeOption,
    Brand,
    Category,
    CategoryAttribute,
    Product,
    ProductMedia,
    ProductVariant,
    Sku,
    VariantAttributeValue,
    VariantStatus,
)
from catalog.serializers import LocalizedCharField, attribute_value
from content.services import published
from core.errors import ApiError
from core.pagination import PagePagination
from core.parsers import query_int, whole_dirhams

READ, WRITE = "catalog.view", "catalog.update"


def _check_url(url: str) -> None:
    if not (url.startswith("/") and not url.startswith("//")) and not url.startswith(("https://", "http://")):
        raise serializers.ValidationError(_("Use an uploaded image's address."))


def _values(rows) -> dict[str, str | list[str]]:
    """{code: value} as the editors send it back: a list for a detail that takes several."""
    found: dict = {}
    for r in rows:
        value = attribute_value(r)[0]
        if r.attribute.is_multiple:
            found.setdefault(r.attribute.attribute_code, []).append(value)
        else:
            found[r.attribute.attribute_code] = value
    return found


# ---------------------------------------------------------------- setup (dropdowns for the editors)


class AdminOptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = AttributeOption
        fields = [
            "id",
            "option_code",
            "option_label",
            "option_label_ar",
            "color_hex",
            "description",
            "description_ar",
            "image_url",
            "sort_order",
        ]
        read_only_fields = ["id"]

    def validate_option_code(self, code: str) -> str:
        if not code.replace("_", "").isalnum() or code != code.lower():
            raise serializers.ValidationError(_("Lowercase letters, numbers and _ only, e.g. honey_amber."))
        return code

    def validate_image_url(self, url: str) -> str:
        if url:
            _check_url(url)
        return url


class AttributeSetupSerializer(serializers.ModelSerializer):
    options = AdminOptionSerializer(many=True)

    class Meta:
        model = Attribute
        fields = [
            "attribute_code",
            "attribute_name",
            "attribute_name_ar",
            "data_type",
            "attribute_scope",
            "unit_code",
            "is_multiple",
            "options",
        ]


class AdminCategorySerializer(serializers.ModelSerializer):
    """What shoppers read: the name, the intro above the list, the picture, what they confirm to return something,
    and the safety note on its product pages."""

    class Meta:
        model = Category
        fields = [
            "id",
            "category_slug",
            "category_name",
            "category_name_ar",
            "description",
            "description_ar",
            "image_url",
            "return_condition",
            "return_condition_ar",
            "safety_note",
            "safety_note_ar",
            "product_kind",
            "expiry_rule",
            "can_reorder",
            "is_active",
        ]
        # The slug is in links, so changing it would break them; is_active has its own switch (categories.py).
        read_only_fields = ["id", "category_slug", "product_kind", "expiry_rule", "can_reorder", "is_active"]

    def validate_image_url(self, url: str) -> str:
        if url:
            _check_url(url)
        return url

    def validate_category_name_ar(self, name: str) -> str:
        if self.instance and self.instance.is_active and not name.strip():  # shoppers reading Arabic see it now
            raise serializers.ValidationError(_("Shoppers see this category, so it needs its Arabic name."))
        return name


class SetupSerializer(serializers.Serializer):
    categories = AdminCategorySerializer(many=True)
    brands = serializers.ListField(child=serializers.DictField())
    attributes = AttributeSetupSerializer(many=True)
    rules = serializers.ListField(
        child=serializers.DictField(),
        help_text="{category_id, attribute__attribute_code, is_required, is_variant_axis, ...}",
    )


class BrandSerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Brand
        fields = ["id", "brand_name", "is_active", "product_count"]

    def validate_brand_name(self, name: str) -> str:
        name = " ".join(name.split())
        others = Brand.objects.filter(brand_name__iexact=name)
        if self.instance is not None:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError(_("There's already a brand with this name."))
        return name


def _brand_slug(name: str) -> str:
    base, n = slugify(name)[:90] or "brand", 1
    slug = base
    while Brand.objects.filter(brand_slug=slug).exists():
        n += 1
        slug = f"{base}-{n}"
    return slug


class BrandsView(StaffView):
    """The brands products are filed under. Staff add them here (and from the product editor)."""

    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(responses=BrandSerializer(many=True), tags=["admin"])
    def get(self, request):
        brands = Brand.objects.annotate(product_count=Count("products")).order_by("brand_name")
        return Response(BrandSerializer(brands, many=True).data)

    @extend_schema(request=BrandSerializer, responses={201: BrandSerializer}, tags=["admin"])
    def post(self, request):
        data = BrandSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        brand = data.save(brand_slug=_brand_slug(data.validated_data["brand_name"]))
        audit(request, "catalog.brand_create", brand, {"name": brand.brand_name})
        return Response(BrandSerializer(brand).data, status=201)


class BrandView(StaffView):
    permissions = {"PUT": WRITE, "DELETE": WRITE}

    @extend_schema(request=BrandSerializer, responses=BrandSerializer, tags=["admin"])
    def put(self, request, brand_id: int):
        brand = get_object_or_404(Brand, pk=brand_id)
        data = BrandSerializer(brand, data=request.data)
        data.is_valid(raise_exception=True)
        brand = data.save()
        audit(request, "catalog.brand_update", brand, {"name": brand.brand_name})
        published("catalog")
        return Response(BrandSerializer(brand).data)

    @extend_schema(responses={204: None}, tags=["admin"])
    def delete(self, request, brand_id: int):
        brand = get_object_or_404(Brand, pk=brand_id)
        if n := brand.products.count():
            raise ApiError(
                "in_use",
                ngettext(
                    "%(n)s product uses this brand. Move it to another brand first.",
                    "%(n)s products use this brand. Move them to another brand first.",
                    n,
                )
                % {"n": n},
                409,
            )
        audit(request, "catalog.brand_delete", brand, {"name": brand.brand_name})
        brand.delete()
        return Response(status=204)


class CatalogSetupView(StaffView):
    """What the product editor needs: categories, brands, attributes with their options, and which are required."""

    permissions = {"GET": READ}

    @extend_schema(responses=SetupSerializer, tags=["admin"])
    def get(self, request):
        options = Prefetch("options", queryset=AttributeOption.objects.order_by("sort_order", "pk"))
        return Response(
            {
                "categories": AdminCategorySerializer(Category.objects.order_by("sort_order", "pk"), many=True).data,
                "brands": list(Brand.objects.values("id", "brand_name")),
                "attributes": AttributeSetupSerializer(
                    Attribute.objects.prefetch_related(options).order_by("sort_order", "pk"), many=True
                ).data,
                "rules": list(
                    CategoryAttribute.objects.values(
                        "category_id",
                        "attribute__attribute_code",
                        "is_required",
                        "is_variant_axis",
                        "filter_place",
                        "is_highlight",
                    )
                ),
            }
        )


class OptionsView(StaffView):
    """Add a choice, e.g. a new shade colour or colour family."""

    permissions = {"POST": WRITE}

    @extend_schema(request=AdminOptionSerializer, responses={201: AdminOptionSerializer}, tags=["admin"])
    def post(self, request, attribute_code: str):
        attribute = get_object_or_404(Attribute, attribute_code=attribute_code, data_type="option")
        data = AdminOptionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        if attribute.options.filter(option_code=data.validated_data["option_code"]).exists():
            raise ApiError("option_exists", _("That code is taken."), fields={"option_code": ["taken"]})
        option = data.save(attribute=attribute)
        audit(request, "catalog.option_create", option, {"attribute": attribute_code, "code": option.option_code})
        published("catalog")
        return Response(AdminOptionSerializer(option).data, status=201)


class OptionView(StaffView):
    permissions = {"PUT": WRITE}

    @extend_schema(request=AdminOptionSerializer, responses=AdminOptionSerializer, tags=["admin"])
    def put(self, request, option_id: int):
        option = get_object_or_404(AttributeOption, pk=option_id)
        data = AdminOptionSerializer(option, data={**request.data, "option_code": option.option_code})  # code is fixed
        data.is_valid(raise_exception=True)
        option = data.save()
        audit(request, "catalog.option_update", option, {"code": option.option_code})
        published("catalog")
        return Response(AdminOptionSerializer(option).data)


class CategoryView(StaffView):
    """Edit a category's name and shop intro (EN/AR). Found missing in the 2026-11-22 QA: only Django admin could."""

    permissions = {"PUT": WRITE}

    @extend_schema(request=AdminCategorySerializer, responses=AdminCategorySerializer, tags=["admin"])
    def put(self, request, category_id: int):
        category = get_object_or_404(Category, pk=category_id)
        data = AdminCategorySerializer(category, data=request.data)
        data.is_valid(raise_exception=True)
        category = data.save()
        audit(request, "catalog.category_update", category, {"slug": category.category_slug})
        published("catalog")
        return Response(AdminCategorySerializer(category).data)


# ---------------------------------------------------------------- products


class ProductRowSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    product_name = serializers.CharField()
    product_slug = serializers.CharField()
    brand_name = serializers.CharField(source="brand.brand_name")
    category_name = LocalizedCharField(source="category.category_name")
    category_on = serializers.BooleanField(source="category.is_active", help_text="False: shoppers can't see it")
    product_status = serializers.CharField()
    shade_count = serializers.IntegerField()
    sku_count = serializers.IntegerField()
    price_min = serializers.DecimalField(max_digits=12, decimal_places=3, allow_null=True)
    price_max = serializers.DecimalField(max_digits=12, decimal_places=3, allow_null=True)
    stock = serializers.IntegerField(allow_null=True, help_text="Boxes on hand, all SKUs")
    image_url = serializers.SerializerMethodField()

    def get_image_url(self, product) -> str | None:
        return self.context["images"].get(product.pk)

    updated_at = serializers.DateTimeField()


class ProductPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = ProductRowSerializer(many=True)


class MediaInput(serializers.Serializer):
    media_role = serializers.ChoiceField(["model", "eye_closeup", "packshot", "gallery", "spin"])
    media_url = serializers.CharField(max_length=500, validators=[_check_url])
    alt_text = serializers.CharField(max_length=200, allow_blank=True, required=False, default="")
    alt_text_ar = serializers.CharField(max_length=200, allow_blank=True, required=False, default="")
    dark_eyes = serializers.BooleanField(
        required=False, default=False, help_text="Shot on dark brown eyes: the shop says so under this photo"
    )


class AdminVariantSerializer(serializers.Serializer):
    variant_code = serializers.CharField(max_length=40, required=False)
    variant_name = serializers.CharField(max_length=120)
    variant_name_ar = serializers.CharField(max_length=120, allow_blank=True, required=False, default="")
    variant_status = serializers.ChoiceField(VariantStatus.choices, default="active")
    sort_order = serializers.IntegerField(min_value=0, max_value=999, default=0)
    attributes = serializers.DictField(child=serializers.JSONField(), default=dict, help_text="variant details by code")
    media = serializers.ListField(child=MediaInput(), max_length=80, default=list)  # room for 72 spin frames
    sku_count = serializers.IntegerField(read_only=True, default=0)


class AdminProductSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    product_name = serializers.CharField(max_length=150)
    product_name_ar = serializers.CharField(max_length=150, allow_blank=True, required=False, default="")
    product_slug = serializers.SlugField(max_length=170)
    category_id = serializers.IntegerField()
    brand_id = serializers.IntegerField()
    short_description = serializers.CharField(max_length=300, allow_blank=True, required=False, default="")
    short_description_ar = serializers.CharField(max_length=300, allow_blank=True, required=False, default="")
    long_description = serializers.CharField(allow_blank=True, required=False, default="")
    long_description_ar = serializers.CharField(allow_blank=True, required=False, default="")
    product_status = serializers.ChoiceField(["draft", "active", "archived"], default="draft")
    attributes = serializers.DictField(child=serializers.JSONField(), default=dict, help_text="product details by code")
    media = serializers.ListField(child=MediaInput(), max_length=20, default=list, help_text="Photos for every shade")
    variants = AdminVariantSerializer(many=True, read_only=True)
    publish_problems = serializers.ListField(child=serializers.CharField(), read_only=True)
    updated_at = serializers.DateTimeField(read_only=True)

    def validate_product_slug(self, slug: str) -> str:
        taken = Product.objects.filter(product_slug=slug)
        if self.instance:
            taken = taken.exclude(pk=self.instance.pk)
        if taken.exists():
            raise serializers.ValidationError(_("Another product has this address."))
        return slug

    def validate_category_id(self, pk: int) -> int:
        if not Category.objects.filter(pk=pk).exists():
            raise serializers.ValidationError(_("Choose a category."))
        return pk

    def validate_brand_id(self, pk: int) -> int:
        if not Brand.objects.filter(pk=pk).exists():
            raise serializers.ValidationError(_("Choose a brand."))
        return pk


_FIELDS = [
    "product_name",
    "product_name_ar",
    "product_slug",
    "category_id",
    "brand_id",
    "short_description",
    "short_description_ar",
    "long_description",
    "long_description_ar",
]


def _media(rows) -> list[dict]:
    return [
        {
            "media_role": m.media_role,
            "media_url": m.media_url,
            "alt_text": m.alt_text,
            "alt_text_ar": m.alt_text_ar,
            "dark_eyes": m.dark_eyes,
        }
        for m in sorted(rows, key=lambda m: (m.sort_order, m.pk))
    ]


def _replace_media(product: Product, variant: ProductVariant | None, media: list[dict]) -> None:
    ProductMedia.objects.filter(product=product, variant=variant).delete()
    ProductMedia.objects.bulk_create(
        ProductMedia(product=product, variant=variant, media_type="image", sort_order=i, is_primary=i == 0, **m)
        for i, m in enumerate(media)
    )


def product_detail(product_id: int) -> dict:
    product = get_object_or_404(
        Product.objects.prefetch_related(
            "attribute_values__attribute",
            "attribute_values__option",
            "media",
            Prefetch(
                "variants",
                queryset=ProductVariant.objects.annotate(sku_count=Count("skus"))
                .prefetch_related("attribute_values__attribute", "attribute_values__option")
                .order_by("sort_order", "pk"),
            ),
        ),
        pk=product_id,
    )
    return {
        **{f: getattr(product, f) for f in _FIELDS},
        "id": product.pk,
        "product_status": product.product_status,
        "attributes": _values(product.attribute_values.all()),
        "media": _media(m for m in product.media.all() if m.variant_id is None),
        "variants": [
            {
                "variant_code": v.variant_code,
                "variant_name": v.variant_name,
                "variant_name_ar": v.variant_name_ar,
                "variant_status": v.variant_status,
                "sort_order": v.sort_order,
                "attributes": _values(v.attribute_values.all()),
                "media": _media(m for m in product.media.all() if m.variant_id == v.pk),
                "sku_count": getattr(v, "sku_count", 0),
            }
            for v in product.variants.all()
        ],
        "publish_problems": editing.publish_problems(product),
        "updated_at": product.updated_at,
    }


class ProductsView(StaffView):
    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(
        tags=["admin"],
        operation_id="admin_products_list",
        parameters=[
            OpenApiParameter("q", str),
            OpenApiParameter("status", str, enum=["draft", "active", "archived"]),
            OpenApiParameter("category", str, description="Category slug"),
            OpenApiParameter("page", int),
            OpenApiParameter("page_size", int),
        ],
        responses=ProductPage,
    )
    def get(self, request):
        p = request.query_params
        products = (
            Product.objects.select_related("brand", "category")
            .annotate(
                shade_count=Count("variants", distinct=True),
                sku_count=Count("variants__skus", distinct=True),
                price_min=Min("variants__skus__price_amount"),
                price_max=Max("variants__skus__price_amount"),
                stock=Sum("variants__skus__inventory_items__quantity_on_hand"),
            )
            .order_by("product_name", "pk")
        )
        if p.get("status"):
            products = products.filter(product_status=p["status"])
        if p.get("category"):
            products = products.filter(category__category_slug=p["category"])
        if q := p.get("q", "").strip():
            products = products.filter(Q(product_name__icontains=q) | Q(variants__variant_code__icontains=q)).distinct()
        pager = PagePagination()
        page = pager.paginate_queryset(products, request, view=self) or []
        images = {
            m.product_id: m.media_url
            for m in ProductMedia.objects.filter(product__in=page, media_role__in=["packshot", "eye_closeup"]).order_by(
                "-media_role", "sort_order"
            )
        }  # ponytail: a thumbnail per product; any of its packshot or close-up photos
        return pager.get_paginated_response(ProductRowSerializer(page, many=True, context={"images": images}).data)

    @extend_schema(request=AdminProductSerializer, responses={201: AdminProductSerializer}, tags=["admin"])
    def post(self, request):
        data = AdminProductSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        with transaction.atomic():
            product = Product.objects.create(**{f: v[f] for f in _FIELDS})  # new products start as drafts
            editing.set_values(product, "product", v["attributes"])
            _replace_media(product, None, v["media"])
        audit(request, "catalog.product_create", product, {"name": product.product_name})
        return Response(product_detail(product.pk), status=201)


def _change_category(product: Product, category_id: int) -> None:
    """For a product started in the wrong category. Its old details go; once it has items they'd go too, so no."""
    if Sku.objects.filter(variant__product=product).exists():
        raise ApiError(
            "category_fixed",
            _("This product has items, so its category can't change. Make a new product in the right category."),
            409,
            fields={"category_id": ["fixed"]},
        )
    kept = CategoryAttribute.objects.filter(category=category_id).values("attribute")
    product.attribute_values.exclude(attribute__in=kept).delete()
    VariantAttributeValue.objects.filter(variant__product=product).exclude(attribute__in=kept).delete()


class ProductView(StaffView):
    permissions = {"GET": READ, "PUT": WRITE, "DELETE": WRITE}

    @extend_schema(responses=AdminProductSerializer, tags=["admin"])
    def get(self, request, product_id: int):
        return Response(product_detail(product_id))

    @extend_schema(request=AdminProductSerializer, responses=AdminProductSerializer, tags=["admin"])
    def put(self, request, product_id: int):
        product = get_object_or_404(Product, pk=product_id)
        data = AdminProductSerializer(product, data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        with transaction.atomic():
            if v["category_id"] != product.category_id:
                _change_category(product, v["category_id"])
            for f in _FIELDS:
                setattr(product, f, v[f])
            editing.set_values(product, "product", v["attributes"])
            _replace_media(product, None, v["media"])
            editing.set_status(product, v["product_status"])  # after the details, so publishing sees them
            product.save()
        audit(request, "catalog.product_update", product, {"name": product.product_name, "status": v["product_status"]})
        published("catalog")
        return Response(product_detail(product.pk))

    @extend_schema(responses={204: None}, tags=["admin"])
    def delete(self, request, product_id: int):
        """Removes a product made by mistake or never sold, with its versions, items and photos. One that was ordered,
        stocked or bought from a supplier stays for those records (the database protects them): archive it instead."""
        product = get_object_or_404(Product, pk=product_id)
        try:
            with transaction.atomic():
                audit(request, "catalog.product_delete", product, {"name": product.product_name})
                product.delete()
        except ProtectedError:
            raise ApiError(
                "product_in_use",
                _(
                    "This product has orders, stock or purchase orders, so it stays for those records. "
                    "Archive it instead: shoppers stop seeing it."
                ),
                409,
            ) from None
        published("catalog")
        return Response(status=204)


class VariantsView(StaffView):
    permissions = {"POST": WRITE}

    @extend_schema(request=AdminVariantSerializer, responses={201: AdminVariantSerializer}, tags=["admin"])
    def post(self, request, product_id: int):
        product = get_object_or_404(Product, pk=product_id)
        data = AdminVariantSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        code = (v.get("variant_code") or "").strip().upper()
        if not code or ProductVariant.objects.filter(variant_code=code).exists():
            raise ApiError(
                "variant_code_taken",
                _("Give it a new code, e.g. PRZ-OLS-HONEY."),
                fields={"variant_code": ["taken"]},
            )
        with transaction.atomic():
            variant = ProductVariant.objects.create(
                product=product,
                variant_code=code,
                **{k: v[k] for k in ("variant_name", "variant_name_ar", "variant_status", "sort_order")},
            )
            editing.set_values(variant, "variant", v["attributes"])
            _replace_media(product, variant, v["media"])
        audit(request, "catalog.variant_create", variant, {"code": code})
        published("catalog")
        return Response(
            next(x for x in product_detail(product.pk)["variants"] if x["variant_code"] == code), status=201
        )


class VariantView(StaffView):
    permissions = {"PUT": WRITE}

    @extend_schema(request=AdminVariantSerializer, responses=AdminVariantSerializer, tags=["admin"])
    def put(self, request, variant_code: str):
        variant = get_object_or_404(ProductVariant.objects.select_related("product"), variant_code=variant_code)
        data = AdminVariantSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        with transaction.atomic():
            for k in ("variant_name", "variant_name_ar", "variant_status", "sort_order"):
                setattr(variant, k, v[k])
            variant.save()
            editing.set_values(variant, "variant", v["attributes"])
            _replace_media(variant.product, variant, v["media"])
        audit(request, "catalog.variant_update", variant, {"code": variant_code})
        published("catalog")
        detail = product_detail(variant.product_id)
        return Response(next(x for x in detail["variants"] if x["variant_code"] == variant_code))


# ---------------------------------------------------------------- SKUs


class SkuRowSerializer(serializers.Serializer):
    sku_code = serializers.CharField()
    variant_code = serializers.CharField(source="variant.variant_code")
    variant_name = serializers.CharField(source="variant.variant_name")
    item_label = serializers.CharField()
    attributes = serializers.SerializerMethodField()
    price_amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    compare_at_amount = serializers.DecimalField(max_digits=12, decimal_places=3, allow_null=True)
    barcode = serializers.CharField(allow_null=True)
    sku_status = serializers.CharField()
    on_hand = serializers.IntegerField()
    available = serializers.IntegerField()

    @extend_schema_field({"type": "object", "additionalProperties": {"type": "string"}})
    def get_attributes(self, sku) -> dict:
        return _values(sku.attribute_values.all())


class SkusView(StaffView):
    """Every SKU of a product, with its price and stock (all warehouses, or ?warehouse= one)."""

    permissions = {"GET": READ}

    @extend_schema(
        responses=SkuRowSerializer(many=True),
        tags=["admin"],
        parameters=[OpenApiParameter("warehouse", int, description="Stock in this warehouse only")],
    )
    def get(self, request, product_id: int):
        warehouse = query_int(request, "warehouse", 0, 10**9)
        here = Q(inventory_items__warehouse_id=warehouse) if warehouse else None
        skus = (
            Sku.objects.filter(variant__product_id=product_id)
            .select_related("variant")
            .prefetch_related("attribute_values__attribute", "attribute_values__option")
            .annotate(
                on_hand=Sum("inventory_items__quantity_on_hand", default=0, filter=here),
                available=Sum("inventory_items__quantity_on_hand", default=0, filter=here)
                - Sum("inventory_items__quantity_reserved", default=0, filter=here),
            )
            .order_by("variant__sort_order", "variant__pk", "sku_code")
        )
        return Response(SkuRowSerializer(skus, many=True).data)


class GenerateInput(serializers.Serializer):
    variant_codes = serializers.ListField(child=serializers.CharField(), min_length=1, max_length=50)
    power_from = serializers.DecimalField(max_digits=5, decimal_places=2)
    power_to = serializers.DecimalField(max_digits=5, decimal_places=2)
    power_step = serializers.DecimalField(max_digits=3, decimal_places=2)
    pack_quantities = serializers.ListField(
        child=serializers.IntegerField(min_value=1, max_value=360), min_length=1, max_length=6
    )
    price_amount = serializers.DecimalField(
        max_digits=12, decimal_places=3, validators=[whole_dirhams], min_value=Decimal(0)
    )
    compare_at_amount = serializers.DecimalField(
        max_digits=12, decimal_places=3, validators=[whole_dirhams], required=False, allow_null=True
    )
    base_curve = serializers.DecimalField(max_digits=4, decimal_places=2, required=False, allow_null=True)
    lens_diameter = serializers.DecimalField(max_digits=4, decimal_places=2, required=False, allow_null=True)


class Generated(serializers.Serializer):
    created = serializers.IntegerField()
    already_there = serializers.IntegerField()


def _check_was_price(v: dict) -> None:
    if v.get("compare_at_amount") is not None and v["compare_at_amount"] <= v["price_amount"]:
        raise ApiError(
            "invalid_compare_at",
            _("The 'was' price must be higher than the price, or empty."),
            fields={"compare_at_amount": ["too_low"]},
        )


class GenerateSkusView(StaffView):
    """The SKU generator: shades x power range x pack sizes. Existing SKUs keep their prices and stock."""

    permissions = {"POST": WRITE}

    @extend_schema(request=GenerateInput, responses=Generated, tags=["admin"])
    def post(self, request, product_id: int):
        product = get_object_or_404(Product, pk=product_id)
        data = GenerateInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        _check_was_price(v)
        fixed = {k: v[k] for k in ("base_curve", "lens_diameter") if v.get(k) is not None}
        created, existing = editing.generate_skus(
            product,
            v["variant_codes"],
            editing.powers(v["power_from"], v["power_to"], v["power_step"]),
            v["pack_quantities"],
            v["price_amount"],
            v.get("compare_at_amount"),
            fixed,
        )
        audit(request, "catalog.skus_generate", product, {"created": created, **{k: str(x) for k, x in v.items()}})
        published("catalog")
        return Response({"created": created, "already_there": existing}, status=201)


class ItemsInput(serializers.Serializer):
    variant_codes = serializers.ListField(child=serializers.CharField(), min_length=1, max_length=50)
    items = serializers.ListField(
        child=serializers.DictField(child=serializers.JSONField()),
        min_length=1,
        max_length=500,
        help_text='One per size or length, e.g. {"lash_curl": "c", "lash_length": 12, "lash_pack": 1}',
    )
    price_amount = serializers.DecimalField(
        max_digits=12, decimal_places=3, validators=[whole_dirhams], min_value=Decimal(0)
    )
    compare_at_amount = serializers.DecimalField(
        max_digits=12, decimal_places=3, validators=[whole_dirhams], required=False, allow_null=True
    )


class ItemsView(StaffView):
    """Adds items to glasses, lashes and anything else that isn't a lens (those use the generator). Items already
    there keep their prices and stock."""

    permissions = {"POST": WRITE}

    @extend_schema(request=ItemsInput, responses={201: Generated}, tags=["admin"])
    def post(self, request, product_id: int):
        product = get_object_or_404(Product.objects.select_related("category"), pk=product_id)
        data = ItemsInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        _check_was_price(v)
        created, existing = editing.add_items(
            product, v["variant_codes"], v["items"], v["price_amount"], v.get("compare_at_amount")
        )
        audit(request, "catalog.skus_add", product, {"created": created, "variants": v["variant_codes"]})
        published("catalog")
        return Response({"created": created, "already_there": existing}, status=201)


class BulkSkuInput(serializers.Serializer):
    sku_codes = serializers.ListField(child=serializers.CharField(), min_length=1, max_length=2000)
    price_amount = serializers.DecimalField(
        max_digits=12, decimal_places=3, validators=[whole_dirhams], min_value=Decimal(0), required=False
    )
    compare_at_amount = serializers.DecimalField(
        max_digits=12, decimal_places=3, validators=[whole_dirhams], required=False, allow_null=True
    )
    sku_status = serializers.ChoiceField(VariantStatus.choices, required=False)


class Updated(serializers.Serializer):
    updated = serializers.IntegerField()


class BulkSkusView(StaffView):
    """Price, 'was' price or on/off for many SKUs at once."""

    permissions = {"PATCH": WRITE}

    @extend_schema(request=BulkSkuInput, responses=Updated, tags=["admin"])
    def patch(self, request):
        data = BulkSkuInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        changes = {k: v[k] for k in ("price_amount", "compare_at_amount", "sku_status") if k in v}
        if not changes:
            raise ApiError("nothing_to_change", _("Choose a price, a 'was' price or on/off to change."))
        skus = Sku.objects.filter(sku_code__in=v["sku_codes"])
        price = changes.get("price_amount")
        was = changes.get("compare_at_amount")
        if was is not None and (
            (price is not None and was <= price) or (price is None and skus.filter(price_amount__gte=was).exists())
        ):
            raise ApiError(
                "invalid_compare_at",
                _("The 'was' price must be higher than the price, or empty."),
                fields={"compare_at_amount": ["too_low"]},
            )
        if (
            price is not None
            and "compare_at_amount" not in changes
            and skus.filter(compare_at_amount__lte=price).exists()
        ):
            raise ApiError(
                "price_above_compare_at",
                _(
                    "Some of these items have a 'was' price at or below the new price. "
                    "Clear the 'was' price too, or set a lower price."
                ),
                fields={"price_amount": ["above_compare_at"]},
            )
        updated = skus.update(**changes)
        audit(
            request,
            "catalog.skus_update",
            skus.first() or Sku(),
            {"count": updated, **{k: str(x) for k, x in changes.items()}},
        )
        published("catalog")
        return Response({"updated": updated})
