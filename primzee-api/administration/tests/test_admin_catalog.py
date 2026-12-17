import pytest

from administration.tests.test_admin_orders import staff
from catalog.models import Brand, Category
from inventory.models import InventoryItem

pytestmark = pytest.mark.django_db
ADMIN = "/api/v1/admin"


def new_product(editor) -> dict:
    body = {
        "product_name": "Honey Glow",
        "product_name_ar": "توهج العسل",
        "product_slug": "puralenses-honey-glow",
        "category_id": Category.objects.get(category_slug="coloured-lenses").pk,
        "brand_id": Brand.objects.get().pk,
        "attributes": {"replacement_schedule": "monthly"},
        "media": [{"media_role": "packshot", "media_url": "/demo/pack-brown.jpg"}],
    }
    created = editor.post(f"{ADMIN}/products", body, format="json")
    assert created.status_code == 201, created.json()
    return created.json()


def test_a_product_goes_live_only_when_complete_and_the_generator_never_duplicates(api):
    editor = staff("operations_manager")
    product = new_product(editor)
    assert product["product_status"] == "draft" and "Add at least one shade." in product["publish_problems"]
    url = f"{ADMIN}/products/{product['id']}"

    shade = {"variant_code": "prz-hgl-honey", "variant_name": "Honey", "attributes": {"color_family": "hazel"}}
    assert editor.post(f"{url}/variants", shade, format="json").json()["variant_code"] == "PRZ-HGL-HONEY"
    live = editor.put(url, {**product, "product_status": "active"}, format="json")
    assert live.status_code == 400 and live.json()["error"]["code"] == "not_publishable"
    assert "Shade Honey needs a Colour." in live.json()["error"]["message"]

    editor.put(
        f"{ADMIN}/variants/PRZ-HGL-HONEY",
        {**shade, "attributes": {"color_family": "hazel", "lens_color": "golden_hazel"}},
        format="json",
    )
    generate = {
        "variant_codes": ["PRZ-HGL-HONEY"],
        "power_from": "0",
        "power_to": "-1",
        "power_step": "0.25",
        "pack_quantities": [2],
        "price_amount": "129",
        "base_curve": "8.6",
    }
    assert editor.post(f"{url}/skus/generate", generate, format="json").json() == {"created": 5, "already_there": 0}
    assert editor.post(f"{url}/skus/generate", generate, format="json").json() == {"created": 0, "already_there": 5}
    skus = editor.get(f"{url}/skus").json()
    assert [s["sku_code"] for s in skus][:2] == ["PRZ-HGL-HONEY-M025-2", "PRZ-HGL-HONEY-M050-2"]
    assert skus[0]["attributes"] == {"lens_power": "-0.25", "pack_quantity": "2", "base_curve": "8.6"}
    assert InventoryItem.objects.filter(sku__variant__variant_code="PRZ-HGL-HONEY").count() == 5  # ready to receive

    published = editor.put(url, {**product, "product_status": "active"}, format="json")
    assert published.status_code == 200 and published.json()["publish_problems"] == []
    shop = api.get("/api/v1/store/products/puralenses-honey-glow").json()
    assert shop["variants"][0]["skus"][0]["quantity_available"] == 0  # live, nothing in stock yet


def test_bulk_prices_and_was_prices_are_checked():
    editor = staff("operations_manager")
    product = new_product(editor)
    url = f"{ADMIN}/products/{product['id']}"
    editor.post(f"{url}/variants", {"variant_code": "PRZ-HGL-AMBER", "variant_name": "Amber"}, format="json")
    generate = {"variant_codes": ["PRZ-HGL-AMBER"], "power_from": "0", "power_to": "0", "power_step": "0.25"}
    editor.post(f"{url}/skus/generate", {**generate, "pack_quantities": [2, 10], "price_amount": "99"}, format="json")
    codes = [s["sku_code"] for s in editor.get(f"{url}/skus").json()]
    wrong = editor.patch(f"{ADMIN}/skus", {"sku_codes": codes, "compare_at_amount": "90"}, format="json")
    assert wrong.status_code == 400 and wrong.json()["error"]["code"] == "invalid_compare_at"
    sale = editor.patch(
        f"{ADMIN}/skus", {"sku_codes": codes, "price_amount": "79", "compare_at_amount": "99"}, format="json"
    )
    assert sale.json() == {"updated": 2}
    assert {s["price_amount"] for s in editor.get(f"{url}/skus").json()} == {"79.000"}
    bad_range = editor.post(
        f"{url}/skus/generate",
        {**generate, "power_to": "-0.30", "pack_quantities": [2], "price_amount": "9"},
        format="json",
    )
    assert bad_range.json()["error"]["code"] == "invalid_powers"


def test_options_feed_the_shop_and_only_catalogue_editors_change_things(api):
    editor, viewer = staff("operations_manager"), staff("inventory_manager")
    setup = editor.get(f"{ADMIN}/catalog/setup").json()
    family = next(a for a in setup["attributes"] if a["attribute_code"] == "color_family")
    hazel = next(o for o in family["options"] if o["option_code"] == "hazel")
    edited = {**hazel, "description": "Amber with a honey glow."}
    assert viewer.put(f"{ADMIN}/attribute-options/{hazel['id']}", edited, format="json").status_code == 403
    assert editor.put(f"{ADMIN}/attribute-options/{hazel['id']}", edited, format="json").status_code == 200
    filters = api.get("/api/v1/store/filters", {"category": "coloured-lenses"}).json()
    options = next(f for f in filters["attributes"] if f["attribute_code"] == "color_family")["options"]
    assert next(o for o in options if o["value"] == "hazel")["description"] == "Amber with a honey glow."

    bad = editor.post(
        f"{ADMIN}/attributes/color_family/options", {"option_code": "Rose Gold", "option_label": "Rose"}, format="json"
    )
    assert bad.status_code == 400 and "option_code" in bad.json()["error"]["field_messages"]
    unsafe = {**new_product(editor), "media": [{"media_role": "model", "media_url": "javascript:alert(1)"}]}
    refused = editor.put(f"{ADMIN}/products/{unsafe['id']}", unsafe, format="json")
    assert refused.json()["error"]["field_messages"] == {"media.0.media_url": "Use an uploaded image's address."}


def test_categories_name_and_shop_intro_are_edited_in_admin(api):
    """Found 2026-11-22 (QA): the "All shades" intro is the category description; only Django admin could edit it."""
    editor, viewer = staff("operations_manager"), staff("inventory_manager")
    lenses = next(
        c for c in editor.get(f"{ADMIN}/catalog/setup").json()["categories"] if c["category_slug"] == "coloured-lenses"
    )
    edited = {
        **lenses,
        "description": "Every shade, layered like a real iris.",
        "description_ar": "كل درجة بطبقات كقزحية حقيقية.",
    }
    assert viewer.put(f"{ADMIN}/categories/{lenses['id']}", edited, format="json").status_code == 403
    saved = editor.put(f"{ADMIN}/categories/{lenses['id']}", {**edited, "category_slug": "hacked"}, format="json")
    assert saved.status_code == 200 and saved.json()["category_slug"] == "coloured-lenses"  # links never change
    tree = api.get("/api/v1/store/categories").json()
    shop = next(c for top in tree for c in [top, *top["children"]] if c["category_slug"] == "coloured-lenses")
    assert shop["description"] == "Every shade, layered like a real iris."
    arabic = api.get("/api/v1/store/categories", HTTP_ACCEPT_LANGUAGE="ar").json()
    shop_ar = next(c for top in arabic for c in [top, *top["children"]] if c["category_slug"] == "coloured-lenses")
    assert shop_ar["description"] == "كل درجة بطبقات كقزحية حقيقية."


def test_a_product_never_sold_or_stocked_is_deleted_and_one_with_stock_is_archived_instead():
    """Owner 2026-12-17: a product, once added, couldn't be deleted."""
    editor, viewer = staff("operations_manager"), staff("inventory_manager")
    product = new_product(editor)
    url = f"{ADMIN}/products/{product['id']}"
    shade = {"variant_code": "prz-hgl-honey", "variant_name": "Honey", "attributes": {"color_family": "hazel"}}
    editor.post(f"{url}/variants", shade, format="json")
    assert viewer.delete(url).status_code == 403
    assert editor.delete(url).status_code == 204
    assert editor.get(url).status_code == 404
    assert editor.get(f"{ADMIN}/products", {"q": "Honey Glow"}).json()["count"] == 0

    stocked = InventoryItem.objects.select_related("sku__variant__product").first()
    assert stocked is not None
    kept = editor.delete(f"{ADMIN}/products/{stocked.sku.variant.product_id}")
    assert kept.status_code == 409 and kept.json()["error"]["code"] == "product_in_use"
    assert editor.get(f"{ADMIN}/products/{stocked.sku.variant.product_id}").status_code == 200
