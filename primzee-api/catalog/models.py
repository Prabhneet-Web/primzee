"""Catalog domain. Mirrors schema.sql @domain catalog, plus the `_ar` columns (Arabic at launch).

Category -> Product -> Variant (what the shopper sees, e.g. a lens colour) -> SKU (what is stocked, e.g. power x pack).
Category-specific fields are never columns: they are attributes, so new verticals are data, not migrations.
"""

from django.contrib.postgres.indexes import GinIndex
from django.contrib.postgres.search import SearchVector, SearchVectorField
from django.db import models
from django.db.models import F, Func, IntegerField, Q
from django.db.models.functions import Now
from django.db.models.lookups import Exact

from core.models import Timestamped, in_choices

# Arabic letters written more than one way, made one for search: alef with hamza or madda, taa marbuta, alef
# maqsura; the tatweel (ـ) is dropped. Used on the stored text and on what the shopper types (catalog.services).
ARABIC_VARIANTS, ARABIC_PLAIN = "أإآةىـ", "اااهي"


def plain_arabic(expression) -> Func:
    return Func(expression, models.Value(ARABIC_VARIANTS), models.Value(ARABIC_PLAIN), function="translate")


class ProductKind(models.TextChoices):
    """Which product page, item form and wording a category uses. "general" covers any other vertical."""

    LENSES = "lenses"
    GLASSES = "glasses"
    LASHES = "lashes"
    GENERAL = "general"


class ExpiryRule(models.TextChoices):
    REQUIRED = "required"
    OPTIONAL = "optional"
    NONE = "none"  # never asked: frames don't expire


class Category(Timestamped):
    """A self-parented tree: a subcategory is a category with a parent.

    is_active is the shop's switch (Admin > Categories): off hides the category everywhere shoppers look, and
    deletes nothing. ponytail: a subcategory is switched with its parent, so every check reads this one flag.
    """

    parent_category = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.PROTECT, related_name="children"
    )
    category_name = models.CharField(max_length=80)
    category_name_ar = models.CharField(max_length=80, blank=True, default="", db_default="")
    category_slug = models.SlugField(max_length=100, unique=True)
    description = models.TextField(blank=True, default="", db_default="")
    description_ar = models.TextField(blank=True, default="", db_default="")
    image_url = models.CharField(max_length=500, blank=True, default="", db_default="")
    sort_order = models.IntegerField(default=0, db_default=0)
    is_active = models.BooleanField(default=True, db_default=True)
    product_kind = models.CharField(
        max_length=10, choices=ProductKind.choices, default=ProductKind.GENERAL, db_default=ProductKind.GENERAL
    )
    expiry_rule = models.CharField(
        max_length=10, choices=ExpiryRule.choices, default=ExpiryRule.OPTIONAL, db_default=ExpiryRule.OPTIONAL
    )
    can_reorder = models.BooleanField(default=False, db_default=False)  # runs out, so "subscribe" and reminders fit
    return_condition = models.CharField(max_length=200, blank=True, default="", db_default="")
    return_condition_ar = models.CharField(max_length=200, blank=True, default="", db_default="")
    safety_note = models.TextField(blank=True, default="", db_default="")
    safety_note_ar = models.TextField(blank=True, default="", db_default="")
    # Visits to its pages since it was last switched off: demand the shop can see before switching it on.
    off_views = models.PositiveIntegerField(default=0, db_default=0)

    class Meta:
        db_table = "categories"
        verbose_name_plural = "categories"
        constraints = [
            in_choices("categories_product_kind_check", "product_kind", ProductKind),
            in_choices("categories_expiry_rule_check", "expiry_rule", ExpiryRule),
        ]

    def __str__(self) -> str:
        return self.category_name


class Brand(models.Model):
    brand_name = models.CharField(max_length=80)
    brand_slug = models.SlugField(max_length=100, unique=True)
    logo_url = models.CharField(max_length=500, blank=True, default="", db_default="")
    is_active = models.BooleanField(default=True, db_default=True)
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "brands"

    def __str__(self) -> str:
        return self.brand_name


class DataType(models.TextChoices):
    TEXT = "text"
    NUMBER = "number"
    BOOLEAN = "boolean"
    OPTION = "option"


class AttributeScope(models.TextChoices):
    PRODUCT = "product"
    VARIANT = "variant"
    SKU = "sku"


class Attribute(models.Model):
    """An attribute definition (lens colour, power, base curve...). New categories add rows, not columns."""

    attribute_code = models.CharField(max_length=50, unique=True)
    attribute_name = models.CharField(max_length=80)
    attribute_name_ar = models.CharField(max_length=80, blank=True, default="", db_default="")
    data_type = models.CharField(max_length=10, choices=DataType.choices)
    attribute_scope = models.CharField(max_length=10, choices=AttributeScope.choices)
    unit_code = models.CharField(max_length=10, blank=True, default="", db_default="")
    is_filterable = models.BooleanField(default=False, db_default=False)
    is_multiple = models.BooleanField(default=False, db_default=False)  # several options at once (occasions)
    sort_order = models.IntegerField(default=0, db_default=0)

    class Meta:
        db_table = "attributes"
        constraints = [
            in_choices("attributes_data_type_check", "data_type", DataType),
            in_choices("attributes_scope_check", "attribute_scope", AttributeScope),
        ]

    def __str__(self) -> str:
        return self.attribute_code


class AttributeOption(models.Model):
    attribute = models.ForeignKey(Attribute, on_delete=models.CASCADE, related_name="options")
    option_code = models.CharField(max_length=50)
    option_label = models.CharField(max_length=80)
    option_label_ar = models.CharField(max_length=80, blank=True, default="", db_default="")
    color_hex = models.CharField(max_length=7, blank=True, default="", db_default="")
    # Shown where the option is a shop section (colour families, daily/monthly): copy and photo, from the admin.
    description = models.CharField(max_length=300, blank=True, default="", db_default="")
    description_ar = models.CharField(max_length=300, blank=True, default="", db_default="")
    image_url = models.CharField(max_length=500, blank=True, default="", db_default="")
    sort_order = models.IntegerField(default=0, db_default=0)

    class Meta:
        db_table = "attribute_options"
        constraints = [
            models.UniqueConstraint(fields=["attribute", "option_code"], name="attribute_options_code_unique"),
            models.CheckConstraint(
                condition=Q(color_hex="") | Q(color_hex__regex=r"^#[0-9A-Fa-f]{6}$"),
                name="attribute_options_color_hex_check",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.attribute_id}:{self.option_code}"


class FilterPlace(models.TextChoices):
    """Where the shop offers a filter. Blank: it isn't offered."""

    LEAD = "lead"  # the pills above the list: colour family, frame shape, lash style
    MAIN = "main"
    MORE = "more"


class CategoryAttribute(models.Model):
    """Which attributes a category uses, which are required, and which split a product into variants or SKUs."""

    category = models.ForeignKey(Category, on_delete=models.CASCADE, related_name="category_attributes")
    attribute = models.ForeignKey(Attribute, on_delete=models.PROTECT, related_name="category_attributes")
    is_required = models.BooleanField(default=False, db_default=False)
    is_variant_axis = models.BooleanField(default=False, db_default=False)
    filter_place = models.CharField(max_length=10, choices=FilterPlace.choices, blank=True, default="", db_default="")
    is_highlight = models.BooleanField(default=False, db_default=False)  # shown beside the price

    class Meta:
        db_table = "category_attributes"
        constraints = [models.UniqueConstraint(fields=["category", "attribute"], name="category_attributes_unique")]

    def __str__(self) -> str:
        return f"{self.category_id}:{self.attribute_id}"


class ProductStatus(models.TextChoices):
    DRAFT = "draft"
    ACTIVE = "active"
    ARCHIVED = "archived"


class Product(Timestamped):
    """A sellable product (e.g. PuraLenses Olive Story). No lens-specific columns: those are attributes."""

    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")
    brand = models.ForeignKey(Brand, on_delete=models.PROTECT, related_name="products")
    product_name = models.CharField(max_length=150)
    product_name_ar = models.CharField(max_length=150, blank=True, default="", db_default="")
    product_slug = models.SlugField(max_length=170, unique=True)
    short_description = models.CharField(max_length=300, blank=True, default="", db_default="")
    short_description_ar = models.CharField(max_length=300, blank=True, default="", db_default="")
    long_description = models.TextField(blank=True, default="", db_default="")
    long_description_ar = models.TextField(blank=True, default="", db_default="")
    product_status = models.CharField(
        max_length=10, choices=ProductStatus.choices, default=ProductStatus.DRAFT, db_default=ProductStatus.DRAFT
    )
    requires_prescription = models.BooleanField(default=False, db_default=False)
    search_vector = models.GeneratedField(
        # Arabic is indexed with its common spellings made one (see ARABIC_VARIANTS), as phones type it.
        expression=SearchVector(
            "product_name",
            "short_description",
            plain_arabic(F("product_name_ar")),
            plain_arabic(F("short_description_ar")),
            config="simple",
        ),
        output_field=SearchVectorField(),
        db_persist=True,
    )
    published_at = models.DateTimeField(null=True, blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "products"
        indexes = [
            models.Index(
                fields=["category", "-published_at"],
                condition=Q(product_status="active", deleted_at__isnull=True),
                name="products_active_idx",
            ),
            GinIndex(fields=["search_vector"], name="products_search_vector_idx"),
        ]
        constraints = [in_choices("products_status_check", "product_status", ProductStatus)]

    def __str__(self) -> str:
        return self.product_name


class AttributeValue(models.Model):
    """One typed value: exactly one of option / text / number / boolean is set (DB-enforced)."""

    attribute = models.ForeignKey(Attribute, on_delete=models.PROTECT, related_name="+")
    option = models.ForeignKey(AttributeOption, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    value_text = models.CharField(max_length=255, null=True, blank=True)  # noqa: DJ001 (NULL = "not this type")
    value_number = models.DecimalField(max_digits=10, decimal_places=3, null=True, blank=True)
    value_boolean = models.BooleanField(null=True, blank=True)

    class Meta:
        abstract = True
        constraints = [
            models.CheckConstraint(
                condition=Exact(
                    Func(
                        F("option"),
                        F("value_text"),
                        F("value_number"),
                        F("value_boolean"),
                        function="num_nonnulls",
                        output_field=IntegerField(),
                    ),
                    1,
                ),
                name="%(class)s_one_value",
            )
        ]


class ProductAttributeValue(AttributeValue):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="attribute_values")

    class Meta(AttributeValue.Meta):
        db_table = "product_attribute_values"
        constraints = [
            *AttributeValue.Meta.constraints,
            # One row per detail, or one per option where several fit (Attribute.is_multiple; editing.set_values).
            models.UniqueConstraint(
                fields=["product", "attribute"], condition=Q(option=None), name="product_attribute_values_unique"
            ),
            models.UniqueConstraint(fields=["product", "attribute", "option"], name="product_attribute_options_unique"),
        ]
        indexes = [models.Index(fields=["attribute", "option"], name="product_attr_values_filter_idx")]

    def __str__(self) -> str:
        return f"product {self.product_id} attribute {self.attribute_id}"


class VariantStatus(models.TextChoices):
    ACTIVE = "active"
    INACTIVE = "inactive"


class ProductVariant(Timestamped):
    """One per lens colour. variant_code is also the VTO product code, so store and try-on share one id."""

    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="variants")
    variant_code = models.CharField(max_length=40, unique=True)
    variant_name = models.CharField(max_length=120)
    variant_name_ar = models.CharField(max_length=120, blank=True, default="", db_default="")
    variant_status = models.CharField(
        max_length=10, choices=VariantStatus.choices, default=VariantStatus.ACTIVE, db_default=VariantStatus.ACTIVE
    )
    sort_order = models.IntegerField(default=0, db_default=0)

    class Meta:
        db_table = "product_variants"
        constraints = [in_choices("product_variants_status_check", "variant_status", VariantStatus)]

    def __str__(self) -> str:
        return self.variant_code


class VariantAttributeValue(AttributeValue):
    variant = models.ForeignKey(ProductVariant, on_delete=models.CASCADE, related_name="attribute_values")

    class Meta(AttributeValue.Meta):
        db_table = "variant_attribute_values"
        constraints = [
            *AttributeValue.Meta.constraints,
            models.UniqueConstraint(fields=["variant", "attribute"], name="variant_attribute_values_unique"),
        ]
        indexes = [models.Index(fields=["attribute", "option"], name="variant_attr_values_filter_idx")]

    def __str__(self) -> str:
        return f"variant {self.variant_id} attribute {self.attribute_id}"


class Sku(Timestamped):
    """The stock-keeping unit: colour x power x pack size. What is priced, stocked and ordered."""

    variant = models.ForeignKey(ProductVariant, on_delete=models.CASCADE, related_name="skus")
    sku_code = models.CharField(max_length=60, unique=True)
    # What tells it apart on every screen, in any language: "−2.00", "52-18-145", "C · 12 mm" (catalog.editing).
    item_label = models.CharField(max_length=60, blank=True, default="", db_default="")
    barcode = models.CharField(max_length=32, unique=True, null=True, blank=True)
    price_amount = models.DecimalField(max_digits=12, decimal_places=3)
    compare_at_amount = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    currency_code = models.CharField(max_length=3, default="QAR", db_default="QAR")
    sku_status = models.CharField(
        max_length=10, choices=VariantStatus.choices, default=VariantStatus.ACTIVE, db_default=VariantStatus.ACTIVE
    )
    weight_grams = models.IntegerField(null=True, blank=True)

    class Meta:
        db_table = "skus"
        constraints = [
            models.CheckConstraint(condition=Q(price_amount__gte=0), name="skus_price_non_negative"),
            models.CheckConstraint(
                condition=Q(compare_at_amount__isnull=True) | Q(compare_at_amount__gt=F("price_amount")),
                name="skus_compare_at_above_price",
            ),
            in_choices("skus_status_check", "sku_status", VariantStatus),
        ]

    def __str__(self) -> str:
        return self.sku_code


class SkuAttributeValue(AttributeValue):
    sku = models.ForeignKey(Sku, on_delete=models.CASCADE, related_name="attribute_values")

    class Meta(AttributeValue.Meta):
        db_table = "sku_attribute_values"
        constraints = [
            *AttributeValue.Meta.constraints,
            models.UniqueConstraint(fields=["sku", "attribute"], name="sku_attribute_values_unique"),
        ]
        indexes = [models.Index(fields=["attribute", "value_number"], name="sku_attr_values_filter_idx")]

    def __str__(self) -> str:
        return f"sku {self.sku_id} attribute {self.attribute_id}"


class MediaType(models.TextChoices):
    IMAGE = "image"
    VIDEO = "video"


class MediaRole(models.TextChoices):
    GALLERY = "gallery"
    MODEL = "model"
    EYE_CLOSEUP = "eye_closeup"
    PACKSHOT = "packshot"
    SPIN = "spin"  # one frame of a 360° turn, in order (sort_order)


class ProductMedia(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="media")
    variant = models.ForeignKey(ProductVariant, null=True, blank=True, on_delete=models.CASCADE, related_name="media")
    media_type = models.CharField(max_length=10, choices=MediaType.choices)
    media_role = models.CharField(
        max_length=20, choices=MediaRole.choices, default=MediaRole.GALLERY, db_default=MediaRole.GALLERY
    )
    media_url = models.CharField(max_length=500)
    alt_text = models.CharField(max_length=200, blank=True, default="", db_default="")
    alt_text_ar = models.CharField(max_length=200, blank=True, default="", db_default="")
    sort_order = models.IntegerField(default=0, db_default=0)
    is_primary = models.BooleanField(default=False, db_default=False)
    dark_eyes = models.BooleanField(default=False, db_default=False)  # a worn photo truly shot on dark brown eyes

    class Meta:
        db_table = "product_media"
        verbose_name_plural = "product media"
        indexes = [models.Index(fields=["product", "sort_order"], name="product_media_product_id_idx")]
        constraints = [
            in_choices("product_media_type_check", "media_type", MediaType),
            in_choices("product_media_role_check", "media_role", MediaRole),
        ]

    def __str__(self) -> str:
        return self.media_url
