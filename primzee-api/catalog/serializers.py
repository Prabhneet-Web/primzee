"""Store catalogue responses. Every attribute is serialised the same way at product, variant and SKU scope."""

from decimal import Decimal

from django.utils.translation import get_language
from django.utils.translation import gettext as _
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from catalog.services import AVAILABILITY_CAP
from core.i18n import localized


@extend_schema_field(OpenApiTypes.STR)
class LocalizedField(serializers.Field):
    """Reads `<attr>` or `<attr>_ar` from the object, following the request language."""

    def __init__(self, attr: str, **kwargs):
        self.attr = attr
        super().__init__(source="*", read_only=True, **kwargs)

    def to_representation(self, value):
        return localized(value, self.attr)


class LocalizedCharField(serializers.CharField):
    """A name read through relations (source="variant.product.product_name") in the request language:
    its `_ar` twin when Arabic is asked for and staff wrote one, else the English."""

    def get_attribute(self, instance):
        english = super().get_attribute(instance)
        if get_language() != "ar":
            return english
        *path, field = self.source_attrs
        for step in path:
            instance = getattr(instance, step)
        return getattr(instance, f"{field}_ar", "") or english


def _number(value: Decimal) -> str:
    return format(value.normalize(), "f")  # 14.200 -> "14.2", -2.000 -> "-2"


def attribute_value(row) -> tuple[str, str]:
    """(value, value_label) for one *_attribute_values row: a stable code for logic, a label for people."""
    attribute = row.attribute
    if row.option_id:
        return row.option.option_code, localized(row.option, "option_label")
    if row.value_boolean is not None:
        return ("true", _("Yes")) if row.value_boolean else ("false", _("No"))
    if row.value_number is not None:
        number = _number(row.value_number)
        return number, f"{number} {attribute.unit_code}".strip()
    return row.value_text, row.value_text


class AttributeValueSerializer(serializers.Serializer):
    attribute_code = serializers.CharField(source="attribute.attribute_code")
    attribute_name = serializers.SerializerMethodField()
    unit_code = serializers.CharField(source="attribute.unit_code")
    value = serializers.SerializerMethodField()
    value_label = serializers.SerializerMethodField()
    color_hex = serializers.SerializerMethodField()

    def get_attribute_name(self, row) -> str:
        return localized(row.attribute, "attribute_name")

    def get_value(self, row) -> str:
        return attribute_value(row)[0]

    def get_value_label(self, row) -> str:
        return attribute_value(row)[1]

    def get_color_hex(self, row) -> str:
        return row.option.color_hex if row.option_id else ""


class MediaSerializer(serializers.Serializer):
    media_url = serializers.CharField()
    media_type = serializers.CharField()
    media_role = serializers.CharField()
    alt_text = LocalizedField("alt_text")
    dark_eyes = serializers.BooleanField(help_text="A worn photo shot on dark brown eyes: say so under it")
    variant_code = serializers.SerializerMethodField()

    def get_variant_code(self, media) -> str | None:
        return media.variant.variant_code if media.variant_id else None


class VariantSerializer(serializers.Serializer):
    variant_code = serializers.CharField(help_text="Also the VTO id: data-vto-sku / ?sku= use this.")
    variant_name = LocalizedField("variant_name")
    color_hex = serializers.SerializerMethodField()
    attributes = AttributeValueSerializer(source="attribute_values.all", many=True)
    in_stock = serializers.BooleanField()
    vto_available = serializers.SerializerMethodField()

    def get_color_hex(self, variant) -> str:
        return next(
            (row.option.color_hex for row in variant.attribute_values.all() if row.option_id and row.option.color_hex),
            "",
        )

    def get_vto_available(self, variant) -> bool:
        asset = getattr(variant, "vto_asset", None)
        return bool(asset and asset.is_active)


class ProductCardSerializer(serializers.Serializer):
    product_slug = serializers.CharField()
    product_name = LocalizedField("product_name")
    brand_name = serializers.CharField(source="brand.brand_name")
    short_description = LocalizedField("short_description")
    price_from = serializers.DecimalField(max_digits=12, decimal_places=3, allow_null=True)
    compare_at_from = serializers.DecimalField(max_digits=12, decimal_places=3, allow_null=True)
    currency_code = serializers.SerializerMethodField()
    in_stock = serializers.BooleanField()
    attributes = AttributeValueSerializer(source="attribute_values.all", many=True)
    variants = VariantSerializer(source="variants.all", many=True)
    media = MediaSerializer(source="media.all", many=True)

    def get_currency_code(self, product) -> str:
        return "QAR"  # ponytail: one market at launch; read from the cheapest SKU when a second currency arrives


class SkuSerializer(serializers.Serializer):
    sku_code = serializers.CharField()
    price_amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    compare_at_amount = serializers.DecimalField(max_digits=12, decimal_places=3, allow_null=True)
    currency_code = serializers.CharField()
    quantity_available = serializers.SerializerMethodField(help_text=f"Capped at {AVAILABILITY_CAP}.")
    attributes = serializers.SerializerMethodField(help_text='e.g. {"lens_power": "-2", "pack_quantity": "2"}')

    def get_quantity_available(self, sku) -> int:
        return max(0, min(sku.available, AVAILABILITY_CAP))

    @extend_schema_field({"type": "object", "additionalProperties": {"type": "string"}})
    def get_attributes(self, sku) -> dict[str, str]:
        return {row.attribute.attribute_code: attribute_value(row)[0] for row in sku.attribute_values.all()}


class VariantDetailSerializer(VariantSerializer):
    skus = SkuSerializer(source="skus.all", many=True)


class CategoryRefSerializer(serializers.Serializer):
    category_slug = serializers.CharField()
    category_name = LocalizedField("category_name")


class CategoryCrumbSerializer(CategoryRefSerializer):
    parent = CategoryRefSerializer(source="parent_category", allow_null=True)


class RatingSerializer(serializers.Serializer):
    average = serializers.DecimalField(source="rating_average", max_digits=3, decimal_places=2, allow_null=True)
    count = serializers.IntegerField(source="rating_count")


class ProductDetailSerializer(ProductCardSerializer):
    long_description = LocalizedField("long_description")
    requires_prescription = serializers.BooleanField()
    category = CategoryCrumbSerializer()
    rating = RatingSerializer(source="*")
    variants = VariantDetailSerializer(source="variants.all", many=True)  # type: ignore[assignment]


class CategoryTreeSerializer(CategoryRefSerializer):
    description = LocalizedField("description")
    children = serializers.SerializerMethodField()

    # Children are whole tree nodes (description and their own children): a recursive reference to this schema.
    @extend_schema_field({"type": "array", "items": {"$ref": "#/components/schemas/CategoryTree"}})
    def get_children(self, category) -> list[dict]:
        return list(CategoryTreeSerializer(category.child_list, many=True).data)


class FilterOptionSerializer(serializers.Serializer):
    value = serializers.CharField()
    value_label = serializers.CharField()
    color_hex = serializers.CharField()
    description = serializers.CharField(default="", help_text="Shop section copy (colour families, wear)")
    image_url = serializers.CharField(default="")
    product_count = serializers.IntegerField()


class FilterSerializer(serializers.Serializer):
    attribute_code = serializers.CharField()
    attribute_name = serializers.CharField()
    data_type = serializers.CharField()
    unit_code = serializers.CharField()
    options = FilterOptionSerializer(many=True)


class FiltersSerializer(serializers.Serializer):
    attributes = FilterSerializer(many=True)
    price_min = serializers.DecimalField(max_digits=12, decimal_places=3, allow_null=True)
    price_max = serializers.DecimalField(max_digits=12, decimal_places=3, allow_null=True)


def filters_payload(data: dict) -> dict:
    """Shape catalog.services.category_filters() for FiltersSerializer."""
    attributes = []
    for attribute in data["attributes"]:
        unit = attribute.unit_code
        if attribute.data_type == "option":
            options = [
                {
                    "value": o.option_code,
                    "value_label": localized(o, "option_label"),
                    "color_hex": o.color_hex,
                    "description": localized(o, "description"),
                    "image_url": o.image_url,
                    "product_count": data["counts"].get((attribute.pk, o.pk), 0),
                }
                for o in data["by_attribute"].get(attribute.pk, [])
            ]
        elif attribute.data_type == "boolean":
            options = [
                {
                    "value": "true",
                    "value_label": _("Yes"),
                    "color_hex": "",
                    "product_count": data["counts"].get((attribute.pk, True), 0),
                }
            ]
        else:
            numbers = sorted((k[1] for k in data["counts"] if k[0] == attribute.pk), reverse=True)
            options = [
                {
                    "value": _number(n),
                    "value_label": f"{_number(n)} {unit}".strip(),
                    "color_hex": "",
                    "product_count": data["counts"][attribute.pk, n],
                }
                for n in numbers
            ]
        options = [o for o in options if o["product_count"]]
        if options:
            attributes.append(
                {
                    "attribute_code": attribute.attribute_code,
                    "attribute_name": localized(attribute, "attribute_name"),
                    "data_type": attribute.data_type,
                    "unit_code": unit,
                    "options": options,
                }
            )
    return {"attributes": attributes, "price_min": data["prices"]["low"], "price_max": data["prices"]["high"]}
