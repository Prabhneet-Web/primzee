"""Store catalogue queries. Category-agnostic: filters are attributes at product, variant or SKU scope."""

import re
from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.contrib.postgres.search import SearchQuery
from django.db.models import (
    Avg,
    Case,
    Count,
    Exists,
    F,
    Max,
    Min,
    OuterRef,
    Prefetch,
    Q,
    QuerySet,
    Subquery,
    Sum,
    Value,
    When,
)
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
    CategoryAttribute,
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
from core.i18n import localized
from inventory.models import InventoryItem

SORTS = ("featured", "price_asc", "price_desc", "newest", "bestselling", "name_asc")
AVAILABILITY_CAP = 10  # shoppers see "Only 2 left", never the real stock level above this


def category_off(category: Category) -> ApiError:
    """The shop's answer for a category switched off in Admin > Categories; the page offers what's still sold."""
    name = localized(category, "category_name")
    return ApiError("category_off", _("We're not selling %(name)s right now.") % {"name": name}, 404)


def category_tree() -> list[Category]:
    """What the shop sells now, as a tree: categories that are on and have a live product, themselves or below."""
    live = dict(active_products().order_by().values_list("category").annotate(n=Count("pk")))
    by_parent: dict[int | None, list[Category]] = {}
    for category in Category.objects.filter(is_active=True).order_by("sort_order", "category_name"):
        by_parent.setdefault(category.parent_category_id, []).append(category)

    def branch(parent: int | None) -> list[Category]:
        shown = []
        for category in by_parent.get(parent, []):
            category.child_list = branch(category.pk)  # type: ignore[attr-defined]
            category.product_count = live.get(category.pk, 0) + sum(  # type: ignore[attr-defined]
                c.product_count
                for c in category.child_list  # type: ignore[attr-defined]
            )
            if category.product_count:  # type: ignore[attr-defined]
                shown.append(category)
        return shown

    return branch(None)


def category_photo(category: Category) -> str:
    """A live product of this category, worn if there's such a photo: its picture until staff add their own."""
    media = ProductMedia.objects.filter(
        Q(product__category=category) | Q(product__category__parent_category=category),
        product__in=active_products().order_by(),
    ).exclude(media_role="spin")
    worn_first = Case(
        *[When(media_role=role, then=n) for n, role in enumerate(("model", "eye_closeup", "packshot"))], default=9
    )
    return media.order_by(worn_first, "product", "sort_order", "pk").values_list("media_url", flat=True).first() or ""


def category_with_descendants(slug: str) -> list[int]:
    pairs = list(Category.objects.filter(is_active=True).values_list("pk", "parent_category_id", "category_slug"))
    root = next((pk for pk, _parent, s in pairs if s == slug), None)
    if root is None:
        if off := Category.objects.filter(category_slug=slug).first():
            raise category_off(off)
        raise ApiError("unknown_category", _("That category doesn't exist."), 404)
    ids, frontier = {root}, {root}
    while frontier:
        frontier = {pk for pk, parent, _s in pairs if parent in frontier} - ids
        ids |= frontier
    return list(ids)


_SHOP_LINK = re.compile(r"^(?:https?://[^/?#]+)?(?:/(?:en|ar))?/(shop|p)/([\w-]+)")  # relative or full address


def hidden_links(urls: list[str]) -> set[str]:
    """Menu and banner links that lead to a category the shop isn't showing, or to a product in one: the shop leaves
    them out, and they come back with the category."""
    targets = {url: match.groups() for url in urls if (match := _SHOP_LINK.match(url or ""))}
    if not targets:
        return set()
    shown: set[str] = set()
    branches = category_tree()
    while branches:
        shown |= {c.category_slug for c in branches}
        branches = [child for c in branches for child in c.child_list]  # type: ignore[attr-defined]
    off = {("shop", s) for s in Category.objects.values_list("category_slug", flat=True) if s not in shown}
    slugs = [slug for page, slug in targets.values() if page == "p"]
    in_off = Product.objects.filter(product_slug__in=slugs, category__is_active=False)
    off |= {("p", s) for s in in_off.values_list("product_slug", flat=True)}
    return {url for url, target in targets.items() if target in off}


def links_into(category: Category, urls: list[str]) -> int:
    """How many of these links lead to the category or one of its products."""
    targets = [match.groups() for url in urls if (match := _SHOP_LINK.match(url or ""))]
    own = category.products.filter(product_slug__in=[slug for page, slug in targets if page == "p"])
    inside = {("shop", category.category_slug)} | {("p", s) for s in own.values_list("product_slug", flat=True)}
    return sum(target in inside for target in targets)


def line_photo(variant: ProductVariant) -> str:
    """The picture beside a line in a bag or an order: a packshot, then any photo; this version's own (the frame in
    this colour) before one that fits every version, and another version's only when there's nothing else."""
    media = [m for m in variant.product.media.all() if m.media_role != "spin"]
    own = (variant.pk, None)
    best = min(
        media,
        key=lambda m: (m.variant_id not in own, m.media_role != "packshot", m.variant_id is None),
        default=None,
    )
    return best.media_url if best else ""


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
    """What shoppers can see and buy: live products in categories that are switched on. Every shopper read goes
    through here, or through shopping.services.sellable_skus for the bag."""
    cheapest = _active_skus().order_by("price_amount")
    return Product.objects.filter(
        product_status="active",
        deleted_at__isnull=True,
        published_at__lte=timezone.now(),
        category__is_active=True,
    ).annotate(
        price_from=Subquery(cheapest.values("price_amount")[:1]),
        compare_at_from=Subquery(cheapest.values("compare_at_amount")[:1]),
        in_stock=_in_stock(sku__variant__product=OuterRef("pk"), sku__variant__variant_status="active"),
    )


_DIACRITICS = re.compile("[\u064b-\u0652]")


def plain(word: str) -> str:
    """A searched word as the index holds it: Arabic spellings made one; a feminine ending dropped (بنية finds بني)."""
    n = len(ARABIC_PLAIN)  # as SQL translate(): letters past the replacements are dropped (the tatweel)
    word = _DIACRITICS.sub("", word.lower()).translate(
        str.maketrans(ARABIC_VARIANTS[:n], ARABIC_PLAIN, ARABIC_VARIANTS[n:])
    )
    return word[:-1] if len(word) > 3 and word.endswith("\u0647") and re.search("[\u0600-\u06ff]", word) else word


# Words that say nothing about a product ("coloured lenses", "عدسات ملونة"): they aren't required.
GENERIC = {"colour", "colours", "color", "colors", "coloured", "colored"} | {
    plain(w) for w in ("ملونة", "ملونات", "لون", "الوان")
}
# Words that name a kind of product: "عدسات بنية" means brown lenses, so they choose the kind instead.
KIND_WORDS = {
    plain(word): kind
    for kind, words in {
        "lenses": "lens lenses contact contacts عدسة عدسات لاصقة لاصقات",
        "glasses": "glasses eyeglasses spectacles frame frames نظارة نظارات إطار إطارات",
        "lashes": "lash lashes eyelash eyelashes رمش رموش",
    }.items()
    for word in words.split()
}


# Other names shoppers use for a colour: each finds the shop's own word too (round 4: "grey", "هازل").
SYNONYMS = {"grey": "gray", "gray": "grey", plain("هازل"): plain("عسلي")}


def _search(products: QuerySet[Product], text: str) -> QuerySet[Product]:
    found = re.findall(r"\w+", text)[:6]  # word characters only: no tsquery injection
    if not found:
        return products.none()  # "%" or "'": nothing to look for, so nothing found (round 4: it listed everything)
    words = [plain(w) for w in found]
    if kinds := {KIND_WORDS[w] for w in words if w in KIND_WORDS}:
        products = products.filter(category__product_kind__in=kinds)
    words = [w for w in words if w and w not in GENERIC and w not in KIND_WORDS]
    if not words:
        return products
    prefix = SearchQuery(" & ".join(f"{w}:*" for w in words), search_type="raw", config="simple")
    named, shade = Q(), Q()
    for w in words:  # a colour or wear named in any of the words ("brown", "بنية", "daily", "شهري")
        for alias in {w, SYNONYMS.get(w, w)}:
            named |= Q(option__option_label__icontains=alias) | Q(label_ar__icontains=alias)
            shade |= Q(variant_name__icontains=alias) | Q(name_ar__icontains=alias)  # staff's own: "Tortoise"
    on_variant = VariantAttributeValue.objects.filter(variant__product=OuterRef("pk")).annotate(
        label_ar=plain_arabic(F("option__option_label_ar"))
    )
    on_product = ProductAttributeValue.objects.filter(product=OuterRef("pk")).annotate(
        label_ar=plain_arabic(F("option__option_label_ar"))
    )
    versions = ProductVariant.objects.filter(product=OuterRef("pk"), variant_status="active").annotate(
        name_ar=plain_arabic(F("variant_name_ar"))
    )
    return products.filter(
        Q(search_vector=prefix)
        | Exists(on_variant.filter(named))
        | Exists(on_product.filter(named))
        | Exists(versions.filter(shade))
    )


def _decimals(values: list[str], code: str) -> list[Decimal]:
    try:
        return [Decimal(v) for v in values]
    except InvalidOperation:
        raise ApiError(
            "invalid_filter", _("That filter value isn't valid."), fields={f"attributes[{code}]": ["invalid"]}
        ) from None


def _attribute_filters(products, attributes: dict[str, list[str]]):
    """Product and version details each narrow the list; item details (power, curl, length) must all be true of one
    item in stock: "12 mm" and "C" means a pair that is both."""
    items = None
    for code, values in attributes.items():
        attribute, match = _attribute_match(code, values)
        if attribute.attribute_scope == "product":
            rows = ProductAttributeValue.objects.filter(product=OuterRef("pk"), attribute=attribute, **match)
            products = products.filter(Exists(rows))
        elif attribute.attribute_scope == "variant":
            shades = VariantAttributeValue.objects.filter(
                variant__product=OuterRef("pk"), variant__variant_status="active", attribute=attribute, **match
            )
            products = products.filter(Exists(shades))
        else:
            values_of_item = SkuAttributeValue.objects.filter(sku=OuterRef("pk"), attribute=attribute, **match)
            items = (Sku.objects.all() if items is None else items).filter(Exists(values_of_item))
    if items is not None:  # only count items the shopper can actually buy now
        products = products.filter(
            _in_stock(
                sku__variant__product=OuterRef("pk"), sku__variant__variant_status="active", sku__in=items.values("pk")
            )
        )
    return products


def _attribute_match(code: str, values: list[str]) -> tuple[Attribute, dict]:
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
    return attribute, match


def product_list(
    *,
    category: str | None = None,
    brands: list[str] | None = None,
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
    if brands:
        products = products.filter(brand__brand_slug__in=brands)
    products = _attribute_filters(products, attributes or {})
    if price_min is not None:
        products = products.filter(price_from__gte=price_min)
    if price_max is not None:
        products = products.filter(price_from__lte=price_max)
    if exclude:
        products = products.exclude(product_slug=exclude)
    if variant:
        products = products.filter(variants__variant_code=variant, variants__variant_status="active")
    return _sorted(products, sort).prefetch_related(*_card_prefetches()).select_related("brand", "category")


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
        queryset=model.objects.select_related("attribute", "option").order_by(
            "attribute__sort_order", "option__sort_order"
        ),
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
        "category__category_attributes",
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
            "category__category_attributes",
        )
        .annotate(
            rating_average=Avg("reviews__rating", filter=Q(reviews__review_status="approved")),
            rating_count=Count("reviews", filter=Q(reviews__review_status="approved")),
        )
        .first()
    )
    if product is None:
        hidden = Category.objects.filter(
            is_active=False, products__product_slug=slug, products__product_status="active"
        ).first()
        if hidden:
            raise category_off(hidden)
        raise ApiError("not_found", _("We couldn't find that product. It may no longer be available."), 404)
    return product


def category_filters(category: str) -> dict:
    """Filterable attributes for a category, with the options that actually occur and how many products have each."""
    ids = category_with_descendants(category)
    products = active_products().filter(category__in=ids)
    product_ids = products.values("pk")
    places = {
        rule.attribute: rule.filter_place
        for rule in CategoryAttribute.objects.filter(category__in=ids, attribute__is_filterable=True)
        .select_related("attribute")
        .order_by("attribute__sort_order")
    }
    attributes = list(places)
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
        .values("attribute_id", "option_id", "value_number")
        .annotate(n=Count("sku__variant__product", distinct=True))
    ):
        counts[sku_row["attribute_id"], sku_row["option_id"] or sku_row["value_number"]] = sku_row["n"]

    options = AttributeOption.objects.filter(attribute__in=attributes).order_by("sort_order", "pk")
    by_attribute: dict[int, list[AttributeOption]] = {}
    for option in options:
        by_attribute.setdefault(option.attribute_id, []).append(option)
    prices = products.aggregate(low=Min("price_from"), high=Max("price_from"))
    brands = (
        products.values("brand__brand_slug", "brand__brand_name").annotate(n=Count("pk")).order_by("brand__brand_name")
    )
    return {
        "attributes": attributes,
        "places": places,
        "by_attribute": by_attribute,
        "counts": counts,
        "prices": prices,
        "brands": [
            {"brand_slug": b["brand__brand_slug"], "brand_name": b["brand__brand_name"], "product_count": b["n"]}
            for b in brands
        ],
    }
