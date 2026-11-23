"""Catalogue edits from PRIMZEE Admin: attribute values checked against their definitions, publish rules, SKU generator.

SKU codes follow the launch scheme: {variant_code}-{power}-{pack}, power as M200 (-2.00), P000 (0.00), P125 (+1.25).
"""

from decimal import Decimal, InvalidOperation
from typing import Any

from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _

from catalog.models import (
    Attribute,
    AttributeOption,
    CategoryAttribute,
    Product,
    ProductVariant,
    Sku,
    SkuAttributeValue,
)
from core.errors import ApiError
from inventory.models import InventoryItem, Warehouse

MAX_GENERATED = 2000  # one request; a whole range for 10 shades x 2 packs is ~1000


def power_code(power: Decimal) -> str:
    return f"{'M' if power < 0 else 'P'}{int(abs(power) * 100):03d}"


def _invalid(code: str, message: str) -> ApiError:
    return ApiError("invalid_attribute", message, fields={code: ["invalid"]})


def set_values(owner, scope: str, values: dict[str, Any]) -> None:
    """Replaces the owner's values for the given attributes ({code: value}); None or "" clears one.

    Options are given by option code, numbers as numbers, booleans as true/false.
    """
    attributes = {
        a.attribute_code: a for a in Attribute.objects.filter(attribute_scope=scope, attribute_code__in=values)
    }
    rows = owner.attribute_values
    for code, raw in values.items():
        attribute = attributes.get(code)
        if attribute is None:
            raise _invalid(code, _("“%(code)s” isn't a %(scope)s detail.") % {"code": code, "scope": scope})
        rows.filter(attribute=attribute).delete()
        if raw is None or raw == "":
            continue
        value: dict[str, Any] = {}
        if attribute.data_type == "option":
            option = AttributeOption.objects.filter(attribute=attribute, option_code=raw).first()
            if option is None:
                raise _invalid(
                    code, _("Choose one of the listed %(name)s options.") % {"name": attribute.attribute_name}
                )
            value["option"] = option
        elif attribute.data_type == "number":
            try:
                value["value_number"] = Decimal(str(raw))
            except InvalidOperation:
                raise _invalid(code, _("%(name)s must be a number.") % {"name": attribute.attribute_name}) from None
        elif attribute.data_type == "boolean":
            value["value_boolean"] = raw in (True, "true")
        else:
            value["value_text"] = str(raw)[:255]
        rows.create(attribute=attribute, **value)


def publish_problems(product: Product) -> list[str]:
    """What stops a product going live, in staff words. Empty: it can be published."""
    required = CategoryAttribute.objects.filter(category=product.category, is_required=True).select_related("attribute")
    have = set(product.attribute_values.values_list("attribute__attribute_code", flat=True))
    problems = [
        _("Add the %(name)s.") % {"name": r.attribute.attribute_name}
        for r in required
        if r.attribute.attribute_scope == "product" and r.attribute.attribute_code not in have
    ]
    variants = list(product.variants.filter(variant_status="active").prefetch_related("attribute_values__attribute"))
    if not variants:
        problems.append(_("Add at least one shade."))
    for variant in variants:
        codes = {v.attribute.attribute_code for v in variant.attribute_values.all()}
        problems += [
            _("Shade %(shade)s needs a %(name)s.") % {"shade": variant.variant_name, "name": r.attribute.attribute_name}
            for r in required
            if r.attribute.attribute_scope == "variant" and r.attribute.attribute_code not in codes
        ]
    if not Sku.objects.filter(variant__product=product, variant__variant_status="active", sku_status="active").exists():
        problems.append(_("Add powers and prices for at least one shade."))
    return problems


def set_status(product: Product, status: str) -> None:
    if status == "active" and (problems := publish_problems(product)):
        raise ApiError("not_publishable", " ".join(problems), fields={"product_status": ["incomplete"]})
    if status == "active" and product.published_at is None:
        product.published_at = timezone.now()
    product.product_status = status


def powers(start: Decimal, end: Decimal, step: Decimal) -> list[Decimal]:
    """Every power from start to end (either direction) in steps, e.g. 0.00 to -6.00 by 0.25."""
    if step not in (Decimal("0.25"), Decimal("0.5")) or not (-20 <= start <= 20 and -20 <= end <= 20):
        raise ApiError("invalid_powers", _("Powers run from -20.00 to +20.00 in steps of 0.25 or 0.50."))
    low, high = sorted((start, end))
    if (high - low) % step:
        raise ApiError("invalid_powers", _("The range must fit whole steps, e.g. 0.00 to -6.00 by 0.25."))
    return [low + step * i for i in range(int((high - low) / step) + 1)]


def generate_skus(
    product: Product,
    variant_codes: list[str],
    power_list: list[Decimal],
    packs: list[int],
    price: Decimal,
    compare_at: Decimal | None,
    fixed: dict[str, Decimal],
) -> tuple[int, int]:
    """Creates every missing shade x power x pack SKU (with an empty stock row). Existing SKUs are left alone.

    `fixed` sets other SKU numbers on new SKUs, e.g. {"base_curve": 8.6, "lens_diameter": 14.2}.
    Returns (created, already there).
    """
    variants = list(ProductVariant.objects.filter(product=product, variant_code__in=variant_codes))
    if len(variants) != len(set(variant_codes)):
        raise ApiError("unknown_shade", _("Pick shades of this product."), fields={"variant_codes": ["invalid"]})
    wanted = [(v, p, n) for v in variants for p in power_list for n in packs]
    if len(wanted) > MAX_GENERATED:
        raise ApiError(
            "too_many_skus",
            _("That's %(n)s items at once. Pick fewer shades or a shorter range (up to %(max)s).")
            % {"n": len(wanted), "max": MAX_GENERATED},
        )
    attributes = {a.attribute_code: a for a in Attribute.objects.filter(attribute_scope="sku")}
    warehouse = Warehouse.objects.filter(is_active=True).order_by("pk").first()
    if warehouse is None:
        raise ApiError("no_warehouse", _("Add a warehouse before adding powers."), 409)
    codes = {f"{v.variant_code}-{power_code(p)}-{n}": (v, p, n) for v, p, n in wanted}
    existing = set(Sku.objects.filter(sku_code__in=codes).values_list("sku_code", flat=True))
    with transaction.atomic():
        created = Sku.objects.bulk_create(
            Sku(variant=v, sku_code=code, price_amount=price, compare_at_amount=compare_at)
            for code, (v, _p, _n) in codes.items()
            if code not in existing
        )
        values = []
        for sku in created:
            _v, power, pack = codes[sku.sku_code]
            numbers = {"lens_power": power, "pack_quantity": Decimal(pack), **fixed}
            values += [
                SkuAttributeValue(sku=sku, attribute=attributes[code], value_number=number)
                for code, number in numbers.items()
                if code in attributes
            ]
        SkuAttributeValue.objects.bulk_create(values)
        InventoryItem.objects.bulk_create(InventoryItem(sku=sku, warehouse=warehouse) for sku in created)
    return len(created), len(existing)
