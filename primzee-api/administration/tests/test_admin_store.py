from datetime import timedelta

import pytest
from django.core import mail
from django.utils import timezone

from administration.store_settings import HOME_SECTIONS
from administration.tests.test_admin_orders import staff
from orders.tests.test_orders import guest_with_bag, place

pytestmark = pytest.mark.django_db


def quote(api, token, **body):
    return api.post("/api/v1/store/checkout/quote", body, format="json", HTTP_X_CART_TOKEN=token).json()


def test_settings_are_super_admin_only_checked_and_live_at_checkout(api):
    admin = staff("super_admin")
    assert staff("operations_manager").get("/api/v1/admin/settings").status_code == 403
    rows = {r["key"]: r for r in admin.get("/api/v1/admin/settings").json()}
    assert rows["same_day_cutoff"]["value"] == "11:00" and rows["same_day_cutoff"]["edited"] is False
    assert rows["payment_methods"]["title"] == "Payment methods at checkout"

    bad = admin.put("/api/v1/admin/settings/same_day_cutoff", {"value": "25:00"}, format="json")
    assert bad.status_code == 400 and bad.json()["error"]["message"] == "Use the 24-hour clock, e.g. 11:00."
    none = admin.put("/api/v1/admin/settings/payment_methods", {"value": []}, format="json")
    assert none.json()["error"]["message"] == "Keep at least one payment method on."

    saved = admin.put("/api/v1/admin/settings/payment_methods", {"value": ["cash_on_delivery", "card"]}, format="json")
    assert saved.json()["value"] == ["card", "cash_on_delivery"] and saved.json()["edited"] is True
    admin.put("/api/v1/admin/settings/payment_methods", {"value": ["card"]}, format="json")
    token = guest_with_bag(api)
    q = quote(api, token)
    assert q["payment_methods"] == ["card"] and q["cod_available"] is False
    refused = place(api, token, payment_method="apple_pay")
    assert refused.status_code == 400 and refused.json()["error"]["code"] == "payment_method_unavailable"

    assert admin.delete("/api/v1/admin/settings/payment_methods").status_code == 204
    assert quote(api, token)["payment_methods"] == ["card", "apple_pay", "google_pay", "cash_on_delivery"]


def test_lists_and_menus_are_edited_in_settings_and_used_everywhere(api):
    admin = staff("super_admin")

    def put(key, value):
        return admin.put(f"/api/v1/admin/settings/{key}", {"value": value}, format="json")

    # Checked: short unique codes, links stay on the site (or https), every home section listed once.
    assert put("contact_topics", [{"value": "Bad Code", "en": "X"}]).status_code == 400
    assert put("header_links", [{"en": "Evil", "href": "javascript:alert(1)"}]).status_code == 400
    assert put("header_links", [{"en": "Away", "href": "//evil.example"}]).status_code == 400
    assert put("home_sections", [{"key": "hero", "on": True}]).status_code == 400
    assert put("reorder_intervals", [2]).status_code == 400  # at least 7 days

    topics = [{"value": "eye_test", "en": "Eye test", "ar": "فحص النظر"}]
    assert put("contact_topics", topics).json()["value"] == topics
    put("home_sections", [{"key": k, "on": k != "tryon"} for k in reversed(HOME_SECTIONS)])
    put("header_links", [{"en": "Sale", "ar": "", "href": "/shop?sort=price"}])
    put("reorder_intervals", [45, 30])

    config = api.get("/api/v1/store/app-config").json()
    assert config["contact_topics"] == topics and config["reorder_intervals"] == [30, 45]
    assert config["home_sections"] == [k for k in reversed(HOME_SECTIONS) if k != "tryon"]
    assert config["header_links"] == [{"en": "Sale", "ar": "", "href": "/shop?sort=price"}]

    body = {"name": "M", "email": "m@example.com", "message": "hi"}
    assert api.post("/api/v1/store/contact", {**body, "topic": "order"}, format="json").status_code == 400
    assert api.post("/api/v1/store/contact", {**body, "topic": "eye_test"}, format="json").status_code == 202
    assert mail.outbox[-1].subject.startswith("[PRIMZEE Eye test]")

    # Staff who use the admin in Arabic get the setting names and messages in Arabic.
    rows = {r["key"]: r for r in admin.get("/api/v1/admin/settings", HTTP_ACCEPT_LANGUAGE="ar").json()}
    assert rows["contact_topics"]["title"] == "مواضيع نموذج التواصل"
    bad = admin.put(
        "/api/v1/admin/settings/same_day_cutoff", {"value": "25:00"}, format="json", HTTP_ACCEPT_LANGUAGE="ar"
    )
    assert bad.json()["error"]["message"] == "استخدم نظام 24 ساعة، مثل 11:00."


def test_shipping_options_are_edited_not_deleted(api):
    admin = staff("super_admin")
    express = next(m for m in admin.get("/api/v1/admin/shipping-methods").json() if m["method_code"] == "express")
    backwards = admin.put(
        "/api/v1/admin/shipping-methods/express",
        {**express, "estimated_days_min": 3, "estimated_days_max": 1},
        format="json",
    )
    assert backwards.status_code == 400 and "estimated_days_max" in backwards.json()["error"]["fields"]
    admin.put("/api/v1/admin/shipping-methods/express", {**express, "base_rate_amount": "30.000"}, format="json")
    options = {o["method_code"]: o for o in quote(api, guest_with_bag(api))["shipping_options"]}
    assert options["express"]["amount"] == "30.000"
    admin.put("/api/v1/admin/shipping-methods/express", {**express, "is_active": False}, format="json")
    assert "express" not in {o["method_code"] for o in quote(api, guest_with_bag(api))["shipping_options"]}


def test_banners_link_safely_and_follow_their_schedule(api):
    editor = staff("operations_manager")
    banner = {"placement_code": "home_strip", "banner_title": "Eid edit · 20% off", "link_url": "javascript:alert(1)"}
    unsafe = editor.post("/api/v1/admin/banners", banner, format="json")
    assert unsafe.status_code == 400 and "link_url" in unsafe.json()["error"]["fields"]
    later = timezone.now() + timedelta(days=3)
    created = editor.post(
        "/api/v1/admin/banners", {**banner, "link_url": "/shop/green", "starts_at": later.isoformat()}, format="json"
    ).json()
    titles = lambda: [b["banner_title"] for b in api.get("/api/v1/store/banners", {"placement": "home_strip"}).json()]  # noqa: E731
    assert "Eid edit · 20% off" not in titles()  # scheduled for later
    editor.put(f"/api/v1/admin/banners/{created['id']}", {**created, "starts_at": None}, format="json")
    assert "Eid edit · 20% off" in titles()
    assert staff("customer_support").post("/api/v1/admin/banners", banner, format="json").status_code == 403


def test_promotions_and_codes_work_at_checkout_and_used_codes_are_kept(api):
    editor = staff("operations_manager")
    wrong = editor.post(
        "/api/v1/admin/promotions",
        {"promotion_name": "Too much", "promotion_type": "percentage", "discount_value": 150},
        format="json",
    )
    assert wrong.status_code == 400 and "discount_value" in wrong.json()["error"]["fields"]
    promo = editor.post(
        "/api/v1/admin/promotions",
        {
            "promotion_name": "Eid 20",
            "promotion_type": "fixed_amount",
            "discount_value": "20",
            "minimum_order_amount": "100",
        },
        format="json",
    ).json()
    coupons = f"/api/v1/admin/promotions/{promo['id']}/coupons"
    assert editor.post(coupons, {"coupon_code": "eid20"}, format="json").json()["coupon_code"] == "EID20"
    taken = editor.post(coupons, {"coupon_code": "PRIMZEE10"}, format="json")
    assert taken.json()["error"]["fields"]["coupon_code"] == ["invalid"]

    token = guest_with_bag(api)
    api.post("/api/v1/store/cart/coupon", {"coupon_code": "EID20"}, format="json", HTTP_X_CART_TOKEN=token)
    assert place(api, token).json()["discount"] == "20.000"
    listed = editor.get(f"/api/v1/admin/promotions/{promo['id']}").json()
    assert listed["coupons"][0]["times_used"] == 1
    kept = editor.delete("/api/v1/admin/coupons/EID20")
    assert kept.status_code == 409 and kept.json()["error"]["code"] == "coupon_used"
    assert editor.delete(f"/api/v1/admin/promotions/{promo['id']}").status_code == 409


def test_a_home_list_saved_before_sections_changed_still_shows_the_new_ones(api):
    from administration.models import StoreSetting

    old = [{"key": "lookbook", "on": True}, {"key": "bestsellers", "on": True}, {"key": "hero", "on": False}]
    StoreSetting.objects.update_or_create(setting_key="home_sections", defaults={"setting_value": old})
    shown = api.get("/api/v1/store/app-config").json()["home_sections"]
    assert shown == ["bestsellers"] + [k for k in HOME_SECTIONS if k not in ("bestsellers", "hero")]


def test_the_home_offer_is_a_real_coupon_chosen_in_admin(api):
    admin = staff("super_admin")

    def put(value):
        return admin.put("/api/v1/admin/settings/home_offer_code", {"value": value}, format="json")

    # The demo starts with PRIMZEE10: its code and real discount reach the shop.
    assert api.get("/api/v1/store/app-config").json()["home_offer"] == {
        "code": "PRIMZEE10",
        "promotion_type": "percentage",
        "discount_value": "10.000",
    }
    assert put("NOPE99").status_code == 400  # only a code that exists and is on
    assert put(" primzee10 ").json()["value"] == "PRIMZEE10"
    from shopping.models import Coupon

    Coupon.objects.filter(coupon_code="PRIMZEE10").update(is_active=False)  # switched off: no offer shown
    from django.core.cache import cache

    cache.clear()
    assert api.get("/api/v1/store/app-config").json()["home_offer"] is None
    assert put("").status_code == 200  # empty hides the offer


def test_pictures_live_in_the_image_library_not_the_website():
    from catalog.models import AttributeOption, ProductMedia
    from content.models import MediaAsset, SiteText
    from engagement.models import Banner

    # The seed ran move_demo_media: nothing points at the website's files; every picture is a library image.
    assert not ProductMedia.objects.filter(media_url__startswith="/demo/").exists()
    assert not AttributeOption.objects.filter(image_url__startswith="/demo/").exists()
    assert not Banner.objects.filter(image_url__startswith="/demo/").exists()
    assert (
        ProductMedia.objects.filter(media_url__contains="/media/content/demo/").count() == ProductMedia.objects.count()
    )
    assert MediaAsset.objects.filter(file__startswith="content/demo/").count() == 17
    slots = dict(SiteText.objects.filter(text_key__startswith="media.").values_list("text_key", "value_ar"))
    assert set(slots) == {"media.heroFallback", "media.aboutStory", "media.tryImage"} and all(slots.values())


def test_the_shop_reads_delivery_options_and_is_told_when_they_change(api, django_capture_on_commit_callbacks):
    """The shop's delivery promises (product page, bag) come from the options staff set, not fixed words."""
    from unittest import mock

    admin = staff("super_admin", "delivery-promises@example.com")
    express = next(m for m in admin.get("/api/v1/admin/shipping-methods").json() if m["method_code"] == "express")
    with mock.patch("content.tasks.refresh_website.delay") as refresh, django_capture_on_commit_callbacks(execute=True):
        admin.put(
            "/api/v1/admin/shipping-methods/express",
            {**express, "base_rate_amount": "18.000", "free_shipping_threshold": "300.000", "method_name_ar": "سريع"},
            format="json",
        )
    refresh.assert_called_with(["settings"])
    options = {o["method_code"]: o for o in api.get("/api/v1/store/app-config").json()["delivery_options"]}
    assert (options["express"]["amount"], options["express"]["free_from"]) == ("18.000", "300.000")
    arabic = api.get("/api/v1/store/app-config", HTTP_ACCEPT_LANGUAGE="ar").json()["delivery_options"]
    assert next(o for o in arabic if o["method_code"] == "express")["method_name"] == "سريع"
    admin.put("/api/v1/admin/shipping-methods/express", {**express, "is_active": False}, format="json")
    assert "express" not in {o["method_code"] for o in api.get("/api/v1/store/app-config").json()["delivery_options"]}


def test_a_changed_offer_refreshes_the_home_page_offer(django_capture_on_commit_callbacks):
    """The home page's offer is in app-config (the shop's "settings" copy): editing its promotion refreshes it."""
    from unittest import mock

    admin = staff("super_admin", "offer-refresh@example.com")
    offer = {"promotion_name": "Eid", "promotion_type": "percentage", "discount_value": "15", "is_active": True}
    with mock.patch("content.tasks.refresh_website.delay") as refresh, django_capture_on_commit_callbacks(execute=True):
        made = admin.post("/api/v1/admin/promotions", offer, format="json").json()
        admin.put(f"/api/v1/admin/promotions/{made['id']}", {**offer, "discount_value": "20"}, format="json")
    assert [c.args for c in refresh.call_args_list] == [(["settings"],), (["settings"],)]
