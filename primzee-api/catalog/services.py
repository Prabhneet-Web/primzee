"""Store catalogue queries. Category-agnostic: filters are attributes at product, variant or SKU scope."""

import re
from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.contrib.postgres.search import SearchQuery
from django.db.models import Avg, Count, Exists, F, Max, Min, OuterRef, Prefetch, Q, QuerySet, Subquery, Sum, Value
from django.db.models.functions import Coalesce, NullIf
from django.utils import timezone
from django.utils.translation import get_language
from django.utils.translation import gettext as _

from catalog.models import (
    ARABIC_PLAIN,
    ARABIC_VARIANTS,
    Attribute,
    AttributeOption,
    Category,
    Product,
    ProductAttributeValue,
    ProductMedia,
    ProductVariant,
    Sku,
    SkuAttributeValue,
    VariantAttributeValue,
    plain_arabic,
)
from core.errors import ApiError
from inventory.models import InventoryItem

SORTS = ("featured", "price_asc", "price_desc", "newest", "bestselling", "name_asc")
AVAILABILITY_CAP = 10  # shoppers see "Only 2 left", never the real stock level above this


def category_tree() -> list[Category]:
    """Active categories as a tree: one query, children attached in Python."""
    categories = list(Category.objects.filter(is_active=True).order_by("sort_order", "category_name"))
    by_parent: dict[int | None, list[Category]] = {}
    for category in categories:
        by_parent.setdefault(category.parent_category_id, []).append(category)
    for category in categories:
        category.child_list = by_parent.get(category.pk, [])  # type: ignore[attr-defined]
    return by_parent.get(None, [])


def category_with_descendants(slug: str) -> list[int]:
    pairs = list(Category.objects.filter(is_active=True).values_list("pk", "parent_category_id", "category_slug"))
    root = next((pk for pk, _parent, s in pairs if s == slug), None)
    if root is None:
        raise ApiError("unknown_category", _("That category doesn't exist."), 404)
    ids, frontier = {root}, {root}
    while frontier:
        frontier = {pk for pk, parent, _s in pairs if parent in frontier} - ids
        ids |= frontier
    return list(ids)


def _available_stock(sku_ref: str = "pk"):
    rows = (
        InventoryItem.objects.filter(sku=OuterRef(sku_ref))
        .values("sku")
        .annotate(total=Sum(F("quantity_on_hand") - F("quantity_reserved")))
        .values("total")
    )
    return Coalesce(Subquery(rows), 0)


def _in_stock(**sku_lookup):
    return Exists(
        InventoryItem.objects.filter(
            sku__sku_status="active", quantity_on_hand__gt=F("quantity_reserved"), **sku_lookup
        )
    )


def _active_skus():
    return Sku.objects.filter(variant__product=OuterRef("pk"), sku_status="active", variant__variant_status="active")


def active_products():
    cheapest = _active_skus().order_by("price_amount")
    return Product.objects.filter(
        product_status="active", deleted_at__isnull=True, published_at__lte=timezone.now()
    ).annotate(
        price_from=Subquery(cheapest.values("price_amount")[:1]),
        compare_at_from=Subquery(cheapest.values("compare_at_amount")[:1]),
        in_stock=_in_stock(sku__variant__product=OuterRef("pk"), sku__variant__variant_status="active"),
    )


# Words every shade is ("lenses", "عدسات"): searching "عدسات بنية" means brown ones, so these aren't required.
GENERIC = {"lens", "lenses", "contact", "contacts", "colour", "colours", "color", "colors", "coloured", "colored"}
GENERIC_AR = {"عدسه", "عدسات", "لاصقه", "لاصقات", "ملونه", "ملونات", "لون", "الوان"}
_DIACRITICS = re.compile("[\u064b-\u0652]")


def plain(word: str) -> str:
    """A searched word as the index holds it: Arabic spellings made one; a feminine ending dropped (بنية finds بني)."""
    n = len(ARABIC_PLAIN)  # as SQL translate(): letters past the replacements are dropped (the tatweel)
    word = _DIACRITICS.sub("", word.lower()).translate(
        str.maketrans(ARABIC_VARIANTS[:n], ARABIC_PLAIN, ARABIC_VARIANTS[n:])
    )
    return word[:-1] if len(word) > 3 and word.endswith("\u0647") and re.search("[\u0600-\u06ff]", word) else word


# Other names shoppers use for a colour: each finds the shop's own word too (round 4: "grey", "هازل").
SYNONYMS = {"grey": "gray", "gray": "grey", plain("هازل"): plain("عسلي")}


def _search(products: QuerySet[Product], text: str) -> QuerySet[Product]:
    found = re.findall(r"\w+", text)[:6]  # word characters only: no tsquery injection
    if not found:
        return products.none()  # "%" or "'": nothing to look for, so nothing found (round 4: it listed everything)
    words = [plain(w) for w in found]
    words = [w for w in words if w and w not in GENERIC and w not in GENERIC_AR]
    if not words:
        return products
    prefix = SearchQuery(" & ".join(f"{w}:*" for w in words), search_type="raw", config="simple")
    named = Q()
    for w in words:  # a colour or wear named in any of the words ("brown", "بنية", "daily", "شهري")
        for alias in {w, SYNONYMS.get(w, w)}:
            named |= Q(option__option_label__icontains=alias) | Q(label_ar__icontains=alias)
    on_variant = VariantAttributeValue.objects.filter(variant__product=OuterRef("pk")).annotate(
        label_ar=plain_arabic(F("option__option_label_ar"))
    )
    on_product = ProductAttributeValue.objects.filter(product=OuterRef("pk")).annotate(
        label_ar=plain_arabic(F("option__option_label_ar"))
    )
    return products.filter(
        Q(search_vector=prefix) | Exists(on_variant.filter(named)) | Exists(on_product.filter(named))
    )


def _decimals(values: list[str], code: str) -> list[Decimal]:
    try:
        return [Decimal(v) for v in values]
    except InvalidOperation:
        raise ApiError(
            "invalid_filter", _("That filter value isn't valid."), fields={f"attributes[{code}]": ["invalid"]}
        ) from None


def _attribute_filter(code: str, values: list[str]) -> Exists:
    attribute = Attribute.objects.filter(attribute_code=code, is_filterable=True).first()
    if attribute is None:
        raise ApiError("invalid_filter", _("You can't filter by that."), fields={f"attributes[{code}]": ["unknown"]})
    if attribute.data_type == "option":
        match: dict = {"option__option_code__in": values}
    elif attribute.data_type == "boolean":
        match = {"value_boolean": values[0].lower() == "true"}
    elif attribute.data_type == "number":
        match = {"value_number__in": _decimals(values, code)}
    else:
        match = {"value_text__in": values}
    if attribute.attribute_scope == "product":
        return Exists(ProductAttributeValue.objects.filter(product=OuterRef("pk"), attribute=attribute, **match))
    if attribute.attribute_scope == "variant":
        return Exists(
            VariantAttributeValue.objects.filter(
                variant__product=OuterRef("pk"), variant__variant_status="active", attribute=attribute, **match
            )
        )
    # SKU scope (power, pack): only count SKUs the shopper can actually buy now.
    skus = SkuAttributeValue.objects.filter(attribute=attribute, **match).values("sku")
    return _in_stock(sku__variant__product=OuterRef("pk"), sku__variant__variant_status="active", sku__in=skus)


def product_list(
    *,
    category: str | None = None,
    q: str = "",
    attributes: dict[str, list[str]] | None = None,
    price_min: Decimal | None = None,
    price_max: Decimal | None = None,
    sort: str = "featured",
    exclude: str = "",
    variant: str = "",
    slugs: list[str] | None = None,
    on_sale: bool = False,
) -> QuerySet[Product]:
    products = active_products()
    if on_sale:  # the Offers page: a was-price above today's price
        products = products.filter(compare_at_from__gt=F("price_from"))
    if slugs:
        products = products.filter(product_slug__in=slugs)
    if category:
        products = products.filter(category__in=category_with_descendants(category))
    if q:
        products = _search(products, q)
    for code, values in (attributes or {}).items():
        products = products.filter(_attribute_filter(code, values))
    if price_min is not None:
        products = products.filter(price_from__gte=price_min)
    if price_max is not None:
        products = products.filter(price_from__lte=price_max)
    if exclude:
        products = products.exclude(product_slug=exclude)
    if variant:
        products = products.filter(variants__variant_code=variant, variants__variant_status="active")
    return _sorted(products, sort).prefetch_related(*_card_prefetches()).select_related("brand")


def _sorted(products: QuerySet[Product], sort: str) -> QuerySet[Product]:
    if sort == "price_asc":
        return products.order_by(F("price_from").asc(nulls_last=True), "pk")
    if sort == "price_desc":
        return products.order_by(F("price_from").desc(nulls_last=True), "pk")
    if sort == "newest":
        return products.order_by("-published_at", "-pk")
    if sort == "name_asc":
        name = (
            Coalesce(NullIf("product_name_ar", Value("")), "product_name")
            if get_language() == "ar"
            else F("product_name")
        )
        return products.annotate(sort_name=name).order_by("sort_name", "pk")
    if sort == "bestselling":
        from orders.models import OrderItem  # orders depends on catalog, not the other way round

        sold = (
            OrderItem.objects.filter(
                sku__variant__product=OuterRef("pk"),
                order__placed_at__gte=timezone.now() - timedelta(days=30),
                order__payment_status__in=["paid", "partially_refunded"],
            )
            .values("sku__variant__product")
            .annotate(units=Sum("quantity"))
            .values("units")
        )
        return products.annotate(sold_30d=Coalesce(Subquery(sold), 0)).order_by("-sold_30d", "pk")
    return products.order_by("pk")  # featured: catalogue order


def _attribute_values(model):
    return Prefetch(
        "attribute_values",
        queryset=model.objects.select_related("attribute", "option").order_by("attribute__sort_order"),
    )


def _card_prefetches() -> list:
    variants = (
        ProductVariant.objects.filter(variant_status="active")
        .annotate(in_stock=_in_stock(sku__variant=OuterRef("pk")))
        .select_related("vto_asset")
        .prefetch_related(_attribute_values(VariantAttributeValue))
        .order_by("sort_order", "pk")
    )
    return [
        Prefetch("variants", queryset=variants),
        Prefetch("media", queryset=ProductMedia.objects.select_related("variant").order_by("sort_order", "pk")),
        _attribute_values(ProductAttributeValue),
    ]


def product_detail(slug: str) -> Product:
    skus = (
        Sku.objects.filter(sku_status="active")
        .annotate(available=_available_stock())
        .prefetch_related(_attribute_values(SkuAttributeValue))
        .order_by("pk")
    )
    variants = (
        ProductVariant.objects.filter(variant_status="active")
        .annotate(in_stock=_in_stock(sku__variant=OuterRef("pk")))
        .select_related("vto_asset")
        .prefetch_related(_attribute_values(VariantAttributeValue), Prefetch("skus", queryset=skus))
        .order_by("sort_order", "pk")
    )
    product = (
        active_products()
        .filter(product_slug=slug)
        .select_related("brand", "category__parent_category")
        .prefetch_related(
            Prefetch("variants", queryset=variants),
            Prefetch("media", queryset=ProductMedia.objects.select_related("variant").order_by("sort_order", "pk")),
            _attribute_values(ProductAttributeValue),
        )
        .annotate(
            rating_average=Avg("reviews__rating", filter=Q(reviews__review_status="approved")),
            rating_count=Count("reviews", filter=Q(reviews__review_status="approved")),
        )
        .first()
    )
    if product is None:
        raise ApiError("not_found", _("We couldn't find that product. It may no longer be available."), 404)
    return product


def category_filters(category: str) -> dict:
    """Filterable attributes for a category, with the options that actually occur and how many products have each."""
    products = active_products().filter(category__in=category_with_descendants(category))
    product_ids = products.values("pk")
    attributes = list(
        Attribute.objects.filter(
            is_filterable=True, category_attributes__category__in=category_with_descendants(category)
        )
        .distinct()
        .order_by("sort_order")
    )
    counts: dict[tuple[int, object], int] = {}
    for product_row in (
        ProductAttributeValue.objects.filter(product__in=product_ids)
        .values("attribute_id", "option_id", "value_boolean")
        .annotate(n=Count("product", distinct=True))
    ):
        key = product_row["option_id"] or product_row["value_boolean"]
        counts[product_row["attribute_id"], key] = product_row["n"]
    for variant_row in (
        VariantAttributeValue.objects.filter(variant__product__in=product_ids, variant__variant_status="active")
        .values("attribute_id", "option_id")
        .annotate(n=Count("variant__product", distinct=True))
    ):
        counts[variant_row["attribute_id"], variant_row["option_id"]] = variant_row["n"]
    for sku_row in (
        SkuAttributeValue.objects.filter(sku__variant__product__in=product_ids, sku__sku_status="active")
        .exclude(value_number=None)
        .values("attribute_id", "value_number")
        .annotate(n=Count("sku__variant__product", distinct=True))
    ):
        counts[sku_row["attribute_id"], sku_row["value_number"]] = sku_row["n"]

    options = AttributeOption.objects.filter(attribute__in=attributes).order_by("sort_order", "pk")
    by_attribute: dict[int, list[AttributeOption]] = {}
    for option in options:
        by_attribute.setdefault(option.attribute_id, []).append(option)
    prices = products.aggregate(low=Min("price_from"), high=Max("price_from"))
    return {"attributes": attributes, "by_attribute": by_attribute, "counts": counts, "prices": prices}
