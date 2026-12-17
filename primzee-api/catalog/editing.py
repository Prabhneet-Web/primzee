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


def power_label(power: Decimal) -> str:
    """-2 -> "−2.00", 1.5 -> "+1.50", 0 -> "0.00": as printed on lens boxes."""
    return f"{'−' if power < 0 else '+' if power > 0 else ''}{abs(power):.2f}"


def _invalid(code: str, message: str) -> ApiError:
    return ApiError("invalid_attribute", message, fields={code: ["invalid"]})


def set_values(owner, scope: str, values: dict[str, Any]) -> None:
    """Replaces the owner's values for the given attributes ({code: value}); None or "" clears one. Only details of
    the product's own category are taken, so a frame never carries a lens power.

    Options are given by option code, numbers as numbers, booleans as true/false; a detail that takes several
    (Attribute.is_multiple) is given a list of option codes.
    """
    product = owner if scope == "product" else owner.product
    attributes = {
        a.attribute_code: a
        for a in Attribute.objects.filter(
            attribute_scope=scope, attribute_code__in=values, category_attributes__category=product.category_id
        )
    }
    rows = owner.attribute_values
    for code, raw in values.items():
        attribute = attributes.get(code)
        if attribute is None:
            if raw is None or raw == "":
                continue
            raise _invalid(code, _("“%(code)s” isn't a %(scope)s detail.") % {"code": code, "scope": scope})
        rows.filter(attribute=attribute).delete()
        for one in dict.fromkeys(raw) if attribute.is_multiple and isinstance(raw, list) else [raw]:
            if one is not None and one != "":
                rows.create(attribute=attribute, **_value(attribute, one))


def _value(attribute: Attribute, raw: Any) -> dict[str, Any]:
    """One checked value, as the column it's kept in."""
    code, name = attribute.attribute_code, {"name": attribute.attribute_name}
    if attribute.data_type == "option":
        option = AttributeOption.objects.filter(attribute=attribute, option_code=str(raw)).first()
        if option is None:
            raise _invalid(code, _("Choose one of the listed %(name)s options.") % name)
        return {"option": option}
    if attribute.data_type == "number":
        try:
            number = Decimal(str(raw))
        except InvalidOperation:
            number = Decimal("NaN")
        if not number.is_finite() or abs(number) >= 10**7:
            raise _invalid(code, _("%(name)s must be a number.") % name)
        if code == "rx_max_power" and not (Decimal("0.25") <= number <= 20 and number % Decimal("0.25") == 0):
            raise _invalid(code, _("%(name)s is a power from 0.25 to 20.00, in steps of 0.25.") % name)
        return {"value_number": number}
    if attribute.data_type == "boolean":
        return {"value_boolean": raw in (True, "true")}
    return {"value_text": str(raw)[:255]}


def publish_problems(product: Product) -> list[str]:
    """What stops a product going live, in staff words. Empty: it can be published."""
    no_versions, version_needs, no_items = {
        "lenses": (
            _("Add at least one shade."),
            _("Shade %(shade)s needs a %(name)s."),
            _("Add powers and prices for at least one shade."),
        ),
        "glasses": (
            _("Add at least one frame colour."),
            _("Frame colour %(shade)s needs a %(name)s."),
            _("Add sizes and prices for at least one frame colour."),
        ),
    }.get(
        product.category.product_kind,
        (
            _("Add at least one version."),
            _("Version %(shade)s needs a %(name)s."),
            _("Add items and prices for at least one version."),
        ),
    )
    required = CategoryAttribute.objects.filter(category=product.category, is_required=True).select_related("attribute")
    have = set(product.attribute_values.values_list("attribute__attribute_code", flat=True))
    problems = [
        _("Add the %(name)s.") % {"name": r.attribute.attribute_name}
        for r in required
        if r.attribute.attribute_scope == "product" and r.attribute.attribute_code not in have
    ]
    variants = list(product.variants.filter(variant_status="active").prefetch_related("attribute_values__attribute"))
    if not variants:
        problems.append(no_versions)
    for variant in variants:
        codes = {v.attribute.attribute_code for v in variant.attribute_values.all()}
        problems += [
            version_needs % {"shade": variant.variant_name, "name": r.attribute.attribute_name}
            for r in required
            if r.attribute.attribute_scope == "variant" and r.attribute.attribute_code not in codes
        ]
    if not Sku.objects.filter(variant__product=product, variant__variant_status="active", sku_status="active").exists():
        problems.append(no_items)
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
    attributes = {a.attribute_code: a for a in Attribute.objects.filter(attribute_scope="sku")}
    items = {}
    for variant in _variants(product, variant_codes):
        for power in power_list:
            for pack in packs:
                numbers = {"lens_power": power, "pack_quantity": Decimal(pack), **fixed}
                items[f"{variant.variant_code}-{power_code(power)}-{pack}"] = (
                    variant,
                    power_label(power),
                    [(attributes[code], {"value_number": n}) for code, n in numbers.items() if code in attributes],
                )
    return _add_items(items, price, compare_at)


def add_items(
    product: Product, variant_codes: list[str], rows: list[dict[str, Any]], price: Decimal, compare_at: Decimal | None
) -> tuple[int, int]:
    """Creates every version x row item for a product that isn't a lens: a frame's sizes, or a lash's length x curl x
    pack. Each row is {detail code: value}. Existing items are left alone. Returns (created, already there)."""
    rules = CategoryAttribute.objects.filter(category=product.category, attribute__attribute_scope="sku")
    attributes = {r.attribute.attribute_code: r.attribute for r in rules.select_related("attribute")}
    needed = list(
        rules.filter(is_variant_axis=True)
        .order_by("attribute__sort_order")
        .values_list("attribute__attribute_code", flat=True)
    )
    items = {}
    for row in rows:
        values = {}
        for code, raw in row.items():
            if code not in attributes:
                raise _invalid(code, _("“%(code)s” isn't a %(scope)s detail.") % {"code": code, "scope": "sku"})
            if raw is not None and raw != "":
                values[code] = _value(attributes[code], raw)
                if values[code].get("value_number", 1) <= 0:
                    raise _invalid(code, _("%(name)s must be more than 0.") % {"name": attributes[code].attribute_name})
        for code in needed:
            if code not in values:
                raise _invalid(code, _("Add the %(name)s.") % {"name": attributes[code].attribute_name})
        if "lash_length" in values:
            values["lash_length_band"] = {"option": _length_band(values["lash_length"]["value_number"])}
        suffix, label = _item_name(product.category.product_kind, [(attributes[c], values[c]) for c in needed])
        for variant in _variants(product, variant_codes):
            items[f"{variant.variant_code}-{suffix}"] = (
                variant,
                label,
                [(attributes[c], v) for c, v in values.items()],
            )
    return _add_items(items, price, compare_at)


def _length_band(length: Decimal) -> AttributeOption:
    """The shop's length filter ("Medium, 10–12 mm"): each choice's code is its range in whole mm."""
    ranges = AttributeOption.objects.filter(
        attribute__attribute_code="lash_length_band", option_code__regex=r"^\d+_\d+$"
    )
    for band in ranges:
        low, high = map(int, band.option_code.split("_"))
        if low <= int(length) <= high:
            return band
    raise _invalid("lash_length", _("Lash lengths run from 5 to 25 mm."))


def _item_name(kind: str, values: list[tuple[Attribute, dict[str, Any]]]) -> tuple[str, str]:
    """(code ending, label) telling one item from the next: ("52-18-145", "52-18-145") for a frame,
    ("LPLUS-12-5", "L+ · 12 mm · ×5") for lashes. A pack of one isn't worth saying."""
    codes, labels = [], []
    for attribute, value in values:
        if "option" in value:
            codes.append(value["option"].option_code.replace("_", "").upper())
            labels.append(value["option"].option_label)
            continue
        number = format(value["value_number"].normalize(), "f")
        codes.append(number)
        if kind == "glasses":
            labels.append(number)
        elif attribute.unit_code:
            labels.append(f"{number} {attribute.unit_code}")
        elif number != "1":
            labels.append(f"×{number}")
    return "-".join(codes) or "1", ("-" if kind == "glasses" else " · ").join(labels)


def _variants(product: Product, codes: list[str]) -> list[ProductVariant]:
    variants = list(ProductVariant.objects.filter(product=product, variant_code__in=codes))
    if len(variants) != len(set(codes)):
        raise ApiError("unknown_shade", _("Pick shades of this product."), fields={"variant_codes": ["invalid"]})
    return variants


def _add_items(
    items: dict[str, tuple[ProductVariant, str, list[tuple[Attribute, dict[str, Any]]]]],
    price: Decimal,
    compare_at: Decimal | None,
) -> tuple[int, int]:
    """Saves the items that aren't there yet ({code: (version, label, details)}), each with an empty stock row."""
    if len(items) > MAX_GENERATED:
        raise ApiError(
            "too_many_skus",
            _("That's %(n)s items at once. Pick fewer shades or a shorter range (up to %(max)s).")
            % {"n": len(items), "max": MAX_GENERATED},
        )
    warehouse = Warehouse.objects.filter(is_active=True).order_by("pk").first()
    if warehouse is None:
        raise ApiError("no_warehouse", _("Add a warehouse before adding items."), 409)
    existing = set(Sku.objects.filter(sku_code__in=items).values_list("sku_code", flat=True))
    with transaction.atomic():
        created = Sku.objects.bulk_create(
            Sku(variant=variant, sku_code=code, item_label=label, price_amount=price, compare_at_amount=compare_at)
            for code, (variant, label, _details) in items.items()
            if code not in existing
        )
        SkuAttributeValue.objects.bulk_create(
            SkuAttributeValue(sku=sku, attribute=attribute, **value)
            for sku in created
            for attribute, value in items[sku.sku_code][2]
        )
        InventoryItem.objects.bulk_create(InventoryItem(sku=sku, warehouse=warehouse) for sku in created)
    return len(created), len(existing)
