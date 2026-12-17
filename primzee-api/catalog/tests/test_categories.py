"""Lenses, Glasses and Eyelashes: the on/off switch through every way a shopper could reach a product, and what each
kind of product needs from the product editor, stock and returns (docs: the categories plan, section 3)."""

from datetime import timedelta

import pytest
from django.utils import timezone

from administration.models import AuditLog, StoreSetting
from administration.tests.test_admin_orders import client_for, staff
from catalog.models import Brand, Category, Product, Sku
from catalog.services import line_photo
from engagement.models import Banner
from identity.models import User
from inventory.models import InventoryItem, InventoryLot
from inventory.services import NO_EXPIRY, write_off_unsellable
from orders.models import Order
from orders.tests.test_orders import SKU, place
from shopping.models import ReorderPlan
from shopping.reorders import link, send_due, today

pytestmark = pytest.mark.django_db
ADMIN = "/api/v1/admin"
STORE = "/api/v1/store"
SLUG = {"glasses": "doha-round", "eyelashes": "wispy-volume"}
FRAME = "FR-DOH-BLACK-52-18-145"
LASH = "LS-WIS-ONE-C-12-1"


def category(slug: str) -> Category:
    return Category.objects.get(category_slug=slug)


def switch(owner, slug: str, on: bool):
    return owner.put(f"{ADMIN}/categories/{category(slug).pk}/switch", {"on": on}, format="json")


def make(owner, slug: str, details: dict, variant: str, items: list[dict], quantity: int = 5) -> dict:
    """A live product in `slug`, with stock, made the way staff make one."""
    body = {
        "product_name": SLUG[slug].replace("-", " ").title(),
        "product_name_ar": "منتج",
        "product_slug": SLUG[slug],
        "category_id": category(slug).pk,
        "brand_id": Brand.objects.get().pk,
        "attributes": details,
    }
    product = owner.post(f"{ADMIN}/products", body, format="json").json()
    url = f"{ADMIN}/products/{product['id']}"
    owner.post(f"{url}/variants", {"variant_code": variant, "variant_name": "Black"}, format="json")
    added = owner.post(
        f"{url}/items", {"variant_codes": [variant], "items": items, "price_amount": "250"}, format="json"
    )
    assert added.status_code == 201, added.json()
    live = owner.put(url, {**product, "product_status": "active"}, format="json")
    assert live.status_code == 200, live.json()
    lines = [{"code": s["sku_code"], "quantity": quantity} for s in owner.get(f"{url}/skus").json()]
    received = owner.post(f"{ADMIN}/inventory/receipts", {"lines": lines}, format="json")
    assert received.status_code in (200, 201), received.json()
    return live.json()


SIZES = [
    {"frame_lens_width": 49, "frame_bridge": 19, "frame_temple": 140},
    {"frame_lens_width": 52, "frame_bridge": 18, "frame_temple": 145, "frame_total_width": 138},
]


def glasses(owner) -> dict:
    details = {"glasses_type": "optical", "frame_shape": "round", "rim_type": "full"}
    return make(owner, "glasses", details, "FR-DOH-BLACK", SIZES)


def lashes(owner) -> dict:
    details = {"lash_style": "wispy", "lash_application": "full_strip", "lash_occasion": ["everyday", "party"]}
    rows = [
        {"lash_curl": "c", "lash_length": 12, "lash_pack": 1},
        {"lash_curl": "d", "lash_length": 14, "lash_pack": 5},
    ]
    return make(owner, "eyelashes", details, "LS-WIS-ONE", rows)


def bag(client, *codes, **extra):
    return client.post(
        f"{STORE}/cart/items", {"items": [{"sku_code": c, "quantity": 1} for c in codes], **extra}, format="json"
    )


@pytest.fixture
def owner():
    return staff("super_admin", "owner@example.com")


# ------------------------------------------------------------------ the switch


def test_lenses_are_always_on_and_only_the_owner_switches(owner):
    refused = switch(owner, "coloured-lenses", False)
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "always_on"
    assert switch(owner, "coloured-lenses", True).status_code == 200
    assert switch(staff("operations_manager"), "glasses", True).status_code == 403
    assert category("glasses").is_active is False
    rows = {c["category_slug"]: c["always_on"] for c in owner.get(f"{ADMIN}/categories").json()}
    assert rows == {"coloured-lenses": True, "glasses": False, "eyelashes": False}


def test_a_category_needs_both_names_and_every_switch_is_logged_once(owner):
    Category.objects.filter(category_slug="glasses").update(category_name_ar="")
    assert switch(owner, "glasses", True).json()["error"]["code"] == "names_missing"
    Category.objects.filter(category_slug="glasses").update(category_name_ar="النظارات")
    assert switch(owner, "glasses", True).json()["is_active"] is True
    assert switch(owner, "glasses", True).status_code == 200  # again: nothing new happens
    switch(owner, "glasses", False)
    log = AuditLog.objects.filter(action_code__startswith="catalog.category_").order_by("pk")
    assert list(log.values_list("action_code", flat=True)) == ["catalog.category_on", "catalog.category_off"]


def test_visits_to_a_hidden_category_are_counted_until_the_next_switch(api, owner):
    def visit(**where):
        return api.post(f"{STORE}/events", {"event": "category_off", **where}, format="json").status_code

    glasses(owner)
    assert visit(category_slug="glasses") == visit(product_slug=SLUG["glasses"]) == visit(category_slug="nope") == 204
    assert visit(category_slug="coloured-lenses") == 204  # it's on: nothing to count
    rows = {c["category_slug"]: c["off_views"] for c in owner.get(f"{ADMIN}/categories").json()}
    assert rows == {"coloured-lenses": 0, "glasses": 2, "eyelashes": 0}
    assert switch(owner, "glasses", True).json()["off_views"] == 0


def test_cards_say_their_kind_and_what_to_show_beside_the_price(api, owner):
    glasses(owner)
    switch(owner, "glasses", True)
    card = api.get(f"{STORE}/products?category=glasses").json()["results"][0]
    assert card["product_kind"] == "glasses" and card["highlights"] == ["glasses_type", "frame_shape", "rim_type"]
    lens = api.get(f"{STORE}/products?category=coloured-lenses").json()["results"][0]
    assert lens["product_kind"] == "lenses" and lens["highlights"] == []


def test_a_product_names_what_its_items_differ_by(api, owner):
    lashes(owner)
    switch(owner, "eyelashes", True)
    details = api.get(f"{STORE}/products/{SLUG['eyelashes']}").json()["item_details"]
    assert [(d["attribute_name"], d["is_choice"], [v["value_label"] for v in d["values"]]) for d in details] == [
        ("Curl", True, ["C", "D"]),
        ("Length", True, ["12 mm", "14 mm"]),
        ("Pack size", True, ["1", "5"]),
    ]
    assert details[0]["values"][0]["description"] == "Natural and noticeable"


def test_a_line_shows_the_photo_of_the_version_bought(owner):
    glasses(owner)
    product = Product.objects.get(product_slug=SLUG["glasses"])
    black, gold = product.variants.get(), product.variants.create(variant_code="FR-DOH-GOLD", variant_name="Gold")
    for variant, role, url in [(None, "model", "worn"), (gold, "packshot", "gold"), (black, "gallery", "black-side")]:
        product.media.create(variant=variant, media_type="image", media_role=role, media_url=url)
    assert (line_photo(black), line_photo(gold)) == ("black-side", "gold")
    black.media.all().delete()
    assert line_photo(black) == "worn"  # one that fits every version, not another colour's


def test_a_category_shows_only_when_on_and_with_a_live_product(api, owner):
    def shown():
        return [c["category_slug"] for c in api.get(f"{STORE}/categories").json()]

    assert switch(owner, "glasses", True).status_code == 200
    assert shown() == ["coloured-lenses"]  # on, nothing live yet
    product = glasses(owner)
    assert shown() == ["coloured-lenses", "glasses"]
    tree = api.get(f"{STORE}/categories", HTTP_ACCEPT_LANGUAGE="ar").json()
    assert (tree[1]["category_name"], tree[1]["product_kind"], tree[1]["product_count"]) == ("النظارات", "glasses", 1)
    frame = Product.objects.get(pk=product["id"])
    for role in ("packshot", "model"):
        frame.media.create(media_type="image", media_role=role, media_url=role)
    picture = lambda: api.get(f"{STORE}/categories").json()[1]["image_url"]  # noqa: E731
    assert picture() == "model"  # borrowed from a product until staff add their own
    Category.objects.filter(category_slug="glasses").update(image_url="staff.webp")
    assert picture() == "staff.webp"
    Product.objects.filter(pk=product["id"]).update(product_status="archived")
    assert shown() == ["coloured-lenses"]  # the last one left: it hides itself
    row = next(c for c in owner.get(f"{ADMIN}/categories").json() if c["category_slug"] == "glasses")
    assert (row["is_active"], row["live_count"]) == (True, 0)


def test_an_off_category_cannot_be_reached_any_way(api, owner):
    glasses(owner)  # live, and the category still off
    slug = SLUG["glasses"]

    def slugs(**params):
        return [p["product_slug"] for p in api.get(f"{STORE}/products", {"page_size": 48, **params}).json()["results"]]

    assert slug not in slugs() and slugs(q="doha round") == [] and slugs(slugs=slug) == []
    listed = api.get(f"{STORE}/products", {"category": "glasses"})
    assert (listed.status_code, listed.json()["error"]["code"]) == (404, "category_off")
    assert api.get(f"{STORE}/filters", {"category": "glasses"}).json()["error"]["code"] == "category_off"
    page = api.get(f"{STORE}/products/{slug}")
    assert (page.status_code, page.json()["error"]["code"]) == (404, "category_off")
    assert page.json()["error"]["message"] == "We're not selling Glasses right now."
    assert api.get(f"{STORE}/products/nope").json()["error"]["code"] != "category_off"
    assert api.get(f"{STORE}/products/{slug}/reviews").json().get("count", 0) == 0
    shopper = client_for(User.objects.create_user(phone_number="+97455551234", phone_verified_at=timezone.now()))
    ask = {"product_slug": slug, "question_text": "Does the 52 fit a small face?"}
    assert shopper.post(f"{STORE}/questions", ask, format="json").status_code == 404
    assert bag(api, FRAME).json()["error"]["code"] == "sku_unavailable"

    switch(owner, "glasses", True)
    assert slug in slugs() and slugs(q="glasses") == [slug] and slugs(category="glasses") == [slug]
    assert slug not in slugs(q="lenses")
    assert slugs(q="black") == [slug]  # the frame colour, a name staff typed
    assert api.get(f"{STORE}/products/{slug}").json()["category"]["product_kind"] == "glasses"
    assert bag(api, FRAME).status_code == 201


def test_switching_off_with_glasses_in_the_bag_stops_checkout_until_they_are_removed(api, owner):
    glasses(owner)
    switch(owner, "glasses", True)
    token = bag(api, SKU, FRAME)["X-Cart-Token"]
    switch(owner, "glasses", False)

    lines = {x["sku_code"]: x for x in api.get(f"{STORE}/cart", HTTP_X_CART_TOKEN=token).json()["lines"]}
    assert (lines[FRAME]["quantity_available"], lines[SKU]["quantity_available"]) == (0, 10)
    stopped = place(api, token)
    assert stopped.status_code in (400, 409) and Order.objects.count() == 0
    api.delete(f"{STORE}/cart/items/{FRAME}", HTTP_X_CART_TOKEN=token)
    assert place(api, token).status_code == 201


def test_an_order_placed_before_the_switch_carries_on_and_impact_counts_it(api, owner):
    glasses(owner)
    switch(owner, "glasses", True)
    StoreSetting.objects.update_or_create(
        setting_key="footer_links",
        defaults={"setting_value": [{"label": "Glasses", "label_ar": "نظارات", "href": "/shop/glasses"}]},
    )
    Banner.objects.create(banner_title="Frames", placement_code="home_strip", link_url=f"/p/{SLUG['glasses']}")
    shopper = client_for(User.objects.create_user(phone_number="+97455551234", phone_verified_at=timezone.now()))
    placed = place(shopper, bag(shopper, FRAME)["X-Cart-Token"], payment_method="cash_on_delivery").json()
    bag(api, FRAME)  # someone else's bag

    impact = owner.get(f"{ADMIN}/categories/{category('glasses').pk}/impact").json()
    assert impact == {"products": 1, "bags": 1, "open_orders": 1, "links": 1, "banners": 1}

    switch(owner, "glasses", False)
    url = f"{ADMIN}/orders/{placed['order_number']}"
    line = owner.get(url).json()["items"][0]
    pick = {"order_item_id": line["id"], "lot_id": line["pickable_lots"][0]["id"], "quantity": 1}
    assert owner.post(f"{url}/pack", {"picks": [pick]}, format="json").status_code == 200
    owner.post(f"{url}/ship", {"tracking_number": "AWB-1"}, format="json")
    assert owner.post(f"{url}/deliver").json()["order_status"] == "delivered"
    seen = shopper.get(f"{STORE}/orders/{placed['order_number']}").json()["items"][0]
    assert (seen["item_label"], seen["product_kind"]) == ("52-18-145", "glasses")
    body = {"items": [{"sku_code": FRAME, "quantity": 1}], "reason": "Too small", "unopened": False}
    refused = shopper.post(f"{STORE}/orders/{placed['order_number']}/returns", body, format="json")
    assert refused.json()["error"]["message"] == "Glasses can be returned unworn, with their case and tags."


def test_links_and_banners_to_a_hidden_category_hide_and_come_back(api, owner):
    glasses(owner)
    links = [
        {"label": "Glasses", "label_ar": "نظارات", "href": "/shop/glasses"},
        {"label": "Doha", "label_ar": "الدوحة", "href": f"/en/p/{SLUG['glasses']}"},
        {"label": "Doha", "label_ar": "الدوحة", "href": f"https://primzee.com/p/{SLUG['glasses']}?shade=black"},
        {"label": "Olive", "label_ar": "زيتون", "href": "/p/puralenses-olive-story"},
        {"label": "About", "label_ar": "من نحن", "href": "/about"},
    ]
    StoreSetting.objects.update_or_create(setting_key="footer_links", defaults={"setting_value": links})
    Banner.objects.create(banner_title="Frames", placement_code="home_strip", link_url="/shop/glasses?sort=newest")

    def seen():
        footer = [x["href"] for x in api.get(f"{STORE}/app-config").json()["footer_links"]]
        strip = [b["banner_title"] for b in api.get(f"{STORE}/banners", {"placement": "home_strip"}).json()]
        return footer, "Frames" in strip

    assert seen() == (["/p/puralenses-olive-story", "/about"], False)
    switch(owner, "glasses", True)
    assert seen() == ([x["href"] for x in links], True)


def test_reminders_name_only_what_is_still_sold_and_frames_never_repeat(owner, mailoutbox):
    lashes(owner)
    glasses(owner)
    switch(owner, "eyelashes", True)
    switch(owner, "glasses", True)
    shopper = client_for(User.objects.create_user(email="mariam@example.com"))
    added = bag(shopper, LASH, FRAME, reorder_every_days=30)
    every = {x["sku_code"]: x["reorder_every_days"] for x in added.json()["lines"]}
    assert every == {LASH: 30, FRAME: None}  # a frame isn't used up
    assert place(shopper, added["X-Cart-Token"]).status_code == 201

    switch(owner, "eyelashes", False)
    ReorderPlan.objects.update(next_due_on=today())
    assert send_due() == 0 and mailoutbox == []  # nothing left to offer: no message
    plan = ReorderPlan.objects.get()
    assert plan.items.count() == 1 and plan.next_due_on > today()  # kept, for when lashes are back
    token = link(plan).rsplit("/", 1)[1]
    switch(owner, "eyelashes", True)
    assert client_for(plan.user).post(f"{STORE}/reorder-links/{token}").json()["lines"][0]["sku_code"] == LASH


# ------------------------------------------------------------------ what each kind needs


def test_items_are_named_by_their_kind_and_never_made_twice(api, owner):
    frame, lash = glasses(owner), lashes(owner)
    labels = dict(
        Sku.objects.filter(variant__product__in=[frame["id"], lash["id"]]).values_list("sku_code", "item_label")
    )
    assert labels == {
        "FR-DOH-BLACK-49-19-140": "49-19-140",
        FRAME: "52-18-145",
        LASH: "C · 12 mm",
        "LS-WIS-ONE-D-14-5": "D · 14 mm · ×5",
    }
    again = {"variant_codes": ["FR-DOH-BLACK"], "items": SIZES, "price_amount": "300"}
    url = f"{ADMIN}/products/{frame['id']}/items"
    assert owner.post(url, again, format="json").json() == {"created": 0, "already_there": 2}
    for bad in (
        {"frame_lens_width": 52, "frame_bridge": 18},  # no temple
        {**SIZES[0], "lens_power": -2},  # a lens detail
        {**SIZES[0], "frame_bridge": 0},
        {**SIZES[0], "frame_bridge": "wide"},
    ):
        assert owner.post(url, {**again, "items": [bad]}, format="json").status_code == 400, bad
    assert Sku.objects.get(sku_code=SKU).item_label == "−2.00"  # lens codes and labels are as they were


def test_a_detail_can_hold_several_options_and_only_its_categorys_own(owner):
    lash = lashes(owner)
    url = f"{ADMIN}/products/{lash['id']}"
    assert owner.get(url).json()["attributes"]["lash_occasion"] == ["everyday", "party"]
    body = {**lash, "attributes": {**lash["attributes"], "lash_occasion": ["party", "party"]}}
    assert owner.put(url, body, format="json").json()["attributes"]["lash_occasion"] == ["party"]
    wrong = {**lash, "attributes": {**lash["attributes"], "frame_shape": "round"}}
    assert owner.put(url, wrong, format="json").status_code == 400


def test_two_item_filters_must_be_true_of_the_same_item(api, owner):
    lashes(owner)  # C at 12 mm, and D at 14 mm
    switch(owner, "eyelashes", True)

    def found(**filters):
        params = {"category": "eyelashes", **{f"attributes[{k}]": v for k, v in filters.items()}}
        return api.get(f"{STORE}/products", params).json()["count"]

    assert found(lash_curl="c") == 1 and found(lash_length_band="10_12") == 1
    assert found(lash_curl="c", lash_length_band="10_12") == 1
    assert found(lash_curl="d", lash_length_band="10_12") == 0  # D only comes in 14 mm
    assert found(lash_occasion="party", lash_style="wispy") == 1
    filters = {
        a["attribute_code"]: a for a in api.get(f"{STORE}/filters", {"category": "eyelashes"}).json()["attributes"]
    }
    assert filters["lash_style"]["filter_place"] == "lead"
    assert {o["value"]: o["product_count"] for o in filters["lash_curl"]["options"]} == {"c": 1, "d": 1}


def test_stock_without_an_expiry_is_kept_sold_and_never_written_off(api, owner):
    glasses(owner)
    lashes(owner)
    frame_lot = InventoryLot.objects.get(inventory_item__sku__sku_code=FRAME)
    assert (frame_lot.expiry_date, frame_lot.quantity_on_hand) == (NO_EXPIRY, 5)
    assert InventoryItem.objects.get(sku__sku_code=LASH).quantity_on_hand == 5
    assert write_off_unsellable() == 0
    lens = owner.post(f"{ADMIN}/inventory/receipts", {"lines": [{"code": SKU, "quantity": 1}]}, format="json")
    assert lens.status_code == 400 and lens.json()["error"]["code"] == "expiry_required"
    glued = {
        "code": LASH,
        "quantity": 2,
        "lot_number": "GLUE-1",
        "expiry_date": str(timezone.localdate() + timedelta(days=400)),
    }
    assert owner.post(f"{ADMIN}/inventory/receipts", {"lines": [glued]}, format="json").status_code in (200, 201)
    assert InventoryLot.objects.filter(inventory_item__sku__sku_code=LASH).count() == 2
    radar = owner.get(f"{ADMIN}/inventory/expiry-radar", {"days": 365}).json()
    assert FRAME not in [r["sku_code"] for r in radar["rows"]]
    frame = Sku.objects.get(sku_code=FRAME).variant.product_id
    count = owner.post(f"{ADMIN}/stock-counts", {"product_ids": [frame]}, format="json").json()
    assert {(x["item_label"], x["expected"]) for x in count["lines"]} == {("49-19-140", 5), ("52-18-145", 5)}


def test_a_product_changes_category_only_while_it_has_no_items(owner):
    body = {
        "product_name": "Oops",
        "product_name_ar": "خطأ",
        "product_slug": "oops",
        "category_id": category("glasses").pk,
        "brand_id": Brand.objects.get().pk,
        "attributes": {"frame_shape": "round", "country_of_origin": "it"},
    }
    product = owner.post(f"{ADMIN}/products", body, format="json").json()
    url = f"{ADMIN}/products/{product['id']}"
    moved = {**product, "category_id": category("eyelashes").pk, "attributes": {"country_of_origin": "it"}}
    changed = owner.put(url, moved, format="json")
    assert changed.status_code == 200 and changed.json()["attributes"] == {"country_of_origin": "it"}
    frame = glasses(owner)
    fixed = owner.put(
        f"{ADMIN}/products/{frame['id']}", {**frame, "category_id": category("eyelashes").pk}, format="json"
    )
    assert (fixed.status_code, fixed.json()["error"]["code"]) == (409, "category_fixed")


def test_staff_always_see_every_category_and_reports_group_by_it(api, owner):
    glasses(owner)  # off
    listed = owner.get(f"{ADMIN}/products", {"category": "glasses"}).json()["results"]
    assert [(p["product_slug"], p["category_on"]) for p in listed] == [(SLUG["glasses"], False)]
    shopper = client_for(User.objects.create_user(phone_number="+97455551234", phone_verified_at=timezone.now()))
    switch(owner, "glasses", True)
    place(shopper, bag(shopper, FRAME, SKU)["X-Cart-Token"], payment_method="cash_on_delivery")
    switch(owner, "glasses", False)
    rows = owner.get(f"{ADMIN}/reports/sales", {"group": "category"}).json()["rows"]
    assert {(r["key"], r["boxes"]) for r in rows} == {("glasses", 1), ("coloured-lenses", 1)}
    assert owner.get(f"{ADMIN}/accounts/analytics/profit", {"by": "category"}).status_code == 200
