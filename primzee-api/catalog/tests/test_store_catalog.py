import pytest

from catalog.models import Product

pytestmark = pytest.mark.django_db
PRODUCTS = "/api/v1/store/products"


def _slugs(response) -> list[str]:
    assert response.status_code == 200, response.json()
    return [p["product_slug"] for p in response.json()["results"]]


def test_listing_cards_carry_everything_a_card_shows(api, django_assert_max_num_queries):
    with django_assert_max_num_queries(8):  # constant: count, page, variants(+attrs), media, attributes
        response = api.get(PRODUCTS, {"category": "coloured-lenses", "page_size": 24})
    body = response.json()
    assert body["count"] == 10
    card = body["results"][0]
    assert card["product_name"] == "Diamond Silver Mist" and card["brand_name"] == "PuraLenses"
    assert card["price_from"] == "129.000" and card["compare_at_from"] == "149.000" and card["in_stock"] is True
    assert [v["variant_name"] for v in card["variants"]] == ["Silver Gray", "Pearl Gray", "Graphite Gray"]
    assert card["variants"][0]["color_hex"] == "#839298" and card["variants"][0]["vto_available"] is True
    badge = next(a for a in card["attributes"] if a["attribute_code"] == "merch_badge")
    assert badge["value"] == "bestseller" and badge["value_label"] == "Bestseller"
    assert {m["media_role"] for m in card["media"]} == {"packshot", "eye_closeup", "model"}


def test_filter_by_colour_family_and_wear(api):
    green = _slugs(api.get(PRODUCTS, {"attributes[color_family]": "green"}))
    assert green == ["puralenses-olive-story", "puralenses-forest-muse"]
    daily_or_monthly_green = _slugs(
        api.get(PRODUCTS, {"attributes[color_family]": "green,blue", "attributes[replacement_schedule]": "daily"})
    )
    assert daily_or_monthly_green == ["puralenses-one-day-colour"]


def test_power_filter_only_counts_in_stock_powers(api):
    # The seed sells out -5.75 and -6.00 for every 4th product (Diamond Silver Mist, Velvet Cocoa, Olive Story).
    in_minus_six = _slugs(api.get(PRODUCTS, {"attributes[lens_power]": "-6"}))
    assert len(in_minus_six) == 7 and "puralenses-olive-story" not in in_minus_six
    assert len(_slugs(api.get(PRODUCTS, {"attributes[lens_power]": "-2"}))) == 10


def test_search_prefix_english_arabic_and_colour(api):
    assert _slugs(api.get(PRODUCTS, {"q": "stor"})) == ["puralenses-olive-story"]  # name prefix
    # "oliv" also finds Forest Muse, which comes in an Olive Green shade
    assert _slugs(api.get(PRODUCTS, {"q": "oliv"})) == ["puralenses-olive-story", "puralenses-forest-muse"]
    assert _slugs(api.get(PRODUCTS, {"q": "الزيتون"})) == ["puralenses-olive-story"]
    assert set(_slugs(api.get(PRODUCTS, {"q": "Sky Blue"}))) == {"puralenses-one-day-colour", "puralenses-skyline-blue"}


def test_sorting_and_price_range(api):
    prices = [p["price_from"] for p in api.get(PRODUCTS, {"sort": "price_asc"}).json()["results"]]
    assert prices == sorted(prices, key=float)
    cheap = api.get(PRODUCTS, {"price_max": "120"}).json()
    assert {p["price_from"] for p in cheap["results"]} == {"119.000"}
    bad = api.get(PRODUCTS, {"sort": "random"})
    assert bad.status_code == 400 and bad.json()["error"]["code"] == "invalid_sort"
    unknown = api.get(PRODUCTS, {"attributes[nope]": "1"})
    assert unknown.status_code == 400 and unknown.json()["error"]["fields"] == {"attributes[nope]": ["unknown"]}


def test_arabic_names_follow_accept_language(api):
    card = api.get(PRODUCTS, {"q": "olive"}, HTTP_ACCEPT_LANGUAGE="ar").json()["results"][0]
    assert card["product_name"] == "حكاية الزيتون" and card["variants"][0]["variant_name"] == "أخضر زيتوني"


def test_product_detail_has_shades_skus_and_capped_stock(api, django_assert_max_num_queries):
    with django_assert_max_num_queries(10):
        response = api.get(f"{PRODUCTS}/puralenses-olive-story")
    product = response.json()
    assert response["Cache-Control"] == "public, max-age=60"
    category = product["category"]
    assert (category["category_slug"], category["category_name"], category["parent"]) == (
        "coloured-lenses",
        "Lenses",
        None,
    )
    assert (
        category["product_kind"] == "lenses" and category["can_reorder"] and "unopened" in category["return_condition"]
    )
    olive = product["variants"][0]
    assert olive["variant_code"] == "PRZ-OLS-OLIVEGRE" and len(olive["skus"]) == 24
    by_power = {s["attributes"]["lens_power"]: s for s in olive["skus"]}
    assert by_power["0"]["quantity_available"] == 10  # 25 in stock, capped
    assert by_power["-6"]["quantity_available"] == 0  # sold out in the seed
    assert by_power["-2"]["attributes"]["pack_quantity"] == "2"
    assert product["rating"] == {"average": None, "count": 0}


def test_unpublished_products_are_hidden(api):
    Product.objects.filter(product_slug="puralenses-olive-story").update(product_status="draft")
    assert api.get(f"{PRODUCTS}/puralenses-olive-story").status_code == 404
    assert "puralenses-olive-story" not in _slugs(api.get(PRODUCTS))


def test_filters_offer_only_options_in_use_with_counts(api):
    body = api.get("/api/v1/store/filters", {"category": "coloured-lenses"}).json()
    families = next(a for a in body["attributes"] if a["attribute_code"] == "color_family")
    assert {o["value"]: o["product_count"] for o in families["options"]} == {
        "brown": 2,
        "gray": 2,
        "green": 2,
        "blue": 2,
        "hazel": 2,
    }
    powers = next(a for a in body["attributes"] if a["attribute_code"] == "lens_power")
    assert powers["options"][0]["value"] == "0" and len(powers["options"]) == 24
    assert body["price_min"] == "119.000" and body["price_max"] == "149.000"


def test_categories_banners_and_app_config(api, settings):
    tree = api.get("/api/v1/store/categories").json()
    assert [(c["category_slug"], c["product_count"], c["children"]) for c in tree] == [("coloured-lenses", 10, [])]
    strip = api.get("/api/v1/store/banners", {"placement": "home_strip"}, HTTP_ACCEPT_LANGUAGE="ar").json()
    assert strip[0]["banner_title"].startswith("استخدمي الرمز PRIMZEE10")
    config = api.get("/api/v1/store/app-config").json()
    assert config["vto"] == {"sdk_url": f"{settings.VTO_BASE_URL}/v1/sdk.js", "client_code": "primzee"}
    assert "cash_on_delivery" in config["payment_methods"] and config["sign_in"]["google"] is False


def test_offers_list_only_products_on_sale(api):
    every = api.get("/api/v1/store/products", {"page_size": 48}).json()["results"]
    sale = api.get("/api/v1/store/products", {"page_size": 48, "on_sale": "true"}).json()["results"]
    on_sale = {p["product_slug"] for p in every if p["compare_at_from"] and p["compare_at_from"] > p["price_from"]}
    assert sale and {p["product_slug"] for p in sale} == on_sale
