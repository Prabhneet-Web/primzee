"""Round 4 findings (docs/qa/round4-*.md, 10 December 2026): one check each."""

from decimal import Decimal
from unittest import mock

import pytest

from administration import store_settings
from administration.tests.test_admin_orders import staff
from administration.tests.test_admin_returns import ADMIN
from engagement import services as engagement
from engagement.models import Notification
from engagement.tasks import send_notification

pytestmark = pytest.mark.django_db
D = Decimal


@pytest.mark.parametrize(
    "body", ["Got {order_number", "Got {order_number:>99999999}", "Got {order_number.__class__}", "Got {0}", "}{"]
)
def test_r4_w_05_wording_that_cant_be_filled_is_refused_at_save(body):
    admin = staff("super_admin")
    put = admin.put(
        f"{ADMIN}/message-wording/order.placed", {"language": "en", "subject": "Hi", "body": body}, format="json"
    )
    assert put.status_code == 400, body


def test_r4_w_05_a_message_that_cant_be_filled_is_marked_failed_not_left_queued(mailoutbox):
    from engagement.models import NotificationTemplate

    NotificationTemplate.objects.create(
        template_code="order.placed", channel="email", language_code="en", subject="Hi", body="Got {order_number"
    )
    note = Notification.objects.create(
        channel="email", template_code="order.placed", recipient="a@example.com", payload={"order_number": "PRZ-1"}
    )
    send_notification(note.pk)
    note.refresh_from_db()
    assert note.notification_status == "failed" and not mailoutbox
    # Braces typed twice show as braces.
    ok = staff("super_admin").put(
        f"{ADMIN}/message-wording/order.placed",
        {"language": "en", "subject": "Hi", "body": "Order {order_number} {{thanks}}"},
        format="json",
    )
    assert ok.status_code == 200


def test_r4_pm_02_order_steps_go_by_whatsapp_too_as_the_approved_template(
    settings, api, django_capture_on_commit_callbacks
):
    from orders.tests.test_orders import guest_with_bag, place

    settings.WHATSAPP_TOKEN = "t"
    sent = []
    with (
        mock.patch("identity.services.send_whatsapp_template", side_effect=lambda *a: sent.append(a)),
        django_capture_on_commit_callbacks(execute=True),
    ):
        order = place(api, guest_with_bag(api, 1)).json()
    whatsapp = Notification.objects.get(channel="whatsapp", template_code="order.placed")
    assert whatsapp.recipient == "+97455551234" and whatsapp.notification_status == "sent"
    _phone, name, language, params = sent[0]
    assert name == "primzee_order_placed" and language == "en" and params == {"order_number": order["order_number"]}
    assert api.get("/api/v1/store/app-config").json()["message_channels"] == ["email", "whatsapp"]


def test_r4_pm_02_whatsapp_refusing_a_template_marks_it_failed(settings):
    import urllib.error

    settings.WHATSAPP_TOKEN = "t"
    refused = urllib.error.HTTPError("u", 400, "template not approved", {}, None)  # type: ignore[arg-type]
    note = Notification.objects.create(
        channel="whatsapp", template_code="order.shipped", recipient="+97455550000", payload={"order_number": "P"}
    )
    with mock.patch("identity.services._whatsapp", side_effect=refused):
        send_notification(note.pk)
    note.refresh_from_db()
    assert note.notification_status == "failed"


def test_r4_pm_02_without_a_channel_the_shop_promises_no_updates(api, settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
    settings.WHATSAPP_TOKEN = ""
    assert engagement.channels() == []
    assert api.get("/api/v1/store/app-config").json()["message_channels"] == []


def test_r4_a_05_app_config_carries_the_cod_fee(api, monkeypatch):
    monkeypatch.setitem(store_settings.DEFAULTS, "cod_fee_amount", 10)
    assert D(api.get("/api/v1/store/app-config").json()["cod_fee_amount"]) == 10


def test_r4_w_02_a_changed_total_is_refused_even_when_the_wallet_pays_it_all():
    from orders.tests.test_checkout_edges import member
    from orders.tests.test_orders import guest_with_bag, place
    from orders.tests.test_round3 import quote
    from wallet import services as wallet

    user, client = member("+97455574001")
    wallet.credit(user, "goodwill", D(2000))
    token = guest_with_bag(client, 1)
    shown = quote(client, token, use_wallet="2000")
    assert shown["amount_due"] == "0.000"
    guest_with_bag(client, 1)  # another tab adds a box: still nothing to pay, but a bigger total
    body = {"phone_number": "5557 4001", "use_wallet": "2000", "expected_amount_due": shown["amount_due"]}
    changed = place(client, token, **body, expected_total=shown["total"])
    assert changed.status_code == 409 and changed.json()["error"]["code"] == "total_changed"
    fresh = quote(client, token, use_wallet="2000")
    assert place(client, token, **body, expected_total=fresh["total"]).status_code == 201


def test_r4_pm_09_erasing_an_account_removes_the_map_pin_and_the_delivery_mobile(api):
    from identity.account import erase
    from orders.models import OrderAddress
    from orders.tests.test_checkout_edges import member
    from orders.tests.test_orders import guest_with_bag, place

    user, client = member("+97455574002")
    place(client, guest_with_bag(client, 1), phone_number="5557 4002", latitude="25.2949", longitude="51.531")
    address = OrderAddress.objects.get(order__user=user)
    assert address.latitude is not None
    erase(user)
    address.refresh_from_db()
    assert (address.latitude, address.longitude, address.phone_number) == (None, None, "")
    assert address.recipient_name  # kept for the books, as the confirmation says


def test_r4_pm_07_ask_us_to_pay_it_back_raises_one_staff_task_for_her_own_money():
    from engagement.models import ContactMessage
    from orders.tests.test_checkout_edges import member
    from wallet import services as wallet

    user, client = member("+97455574003")
    wallet.credit(user, "goodwill", D(30))
    nothing = client.post("/api/v1/store/me/wallet/pay-back")
    assert nothing.status_code == 400  # promo and goodwill credit isn't hers to take as money
    wallet.credit(user, "refund", D(15))
    for _ in range(2):
        asked = client.post("/api/v1/store/me/wallet/pay-back")
        assert asked.status_code == 200 and D(asked.json()["amount"]) == 15
    task = ContactMessage.objects.get(user=user, topic="wallet_pay_back")
    assert "15.00" in task.message and task.message_status == "new"


def test_r4_pm_04_the_code_limit_per_address_lets_a_shared_carrier_address_through(api, settings, monkeypatch):
    from engagement.models import DailyCount
    from identity import services as identity

    settings.WHATSAPP_TOKEN = "t"
    monkeypatch.setattr(identity, "send_whatsapp_code", lambda phone, code: None)

    for n in range(15):  # 15 different shoppers behind one carrier address
        sent = api.post("/api/v1/auth/otp/request", {"phone_number": f"+9745557{n:04d}"}, format="json")
        assert sent.status_code == 202, sent.json()
    assert not DailyCount.objects.filter(event="otp_throttled").exists()


def test_r4_pm_07_a_wallet_credit_offer_below_the_wallet_minimum_is_refused(monkeypatch):
    monkeypatch.setitem(store_settings.DEFAULTS, "wallet_min_use", 20)
    editor = staff("super_admin")  # wallet credit codes need the wallet permission too (QA r2, API2-03)
    body = {"promotion_name": "Welcome credit", "promotion_type": "wallet_credit"}
    small = editor.post(f"{ADMIN}/promotions", {**body, "discount_value": "10"}, format="json")
    assert small.status_code == 400 and "QAR 20" in small.json()["error"]["field_messages"]["discount_value"]
    assert editor.post(f"{ADMIN}/promotions", {**body, "discount_value": "20"}, format="json").status_code == 201


def test_r4_w_09_lusail_comes_back_as_lusail_not_its_municipality(api, monkeypatch):
    import io
    import json

    from django.core.cache import cache

    cache.clear()
    areas = [{"value": "doha", "en": "Doha", "ar": "الدوحة"}, {"value": "lusail", "en": "Lusail", "ar": "لوسيل"}]
    monkeypatch.setitem(store_settings.DEFAULTS, "same_day_areas", areas)
    osm = {"suburb": "Lusail", "state": "Al-Daayen", "country_code": "qa"}
    with mock.patch(
        "shipping.geo.urllib.request.urlopen", return_value=io.BytesIO(json.dumps({"address": osm}).encode())
    ):
        found = api.get("/api/v1/store/address-from-location", {"latitude": 25.42, "longitude": 51.49}).json()
    assert found["city"] == "Lusail"


def test_r4_w_10_the_wallet_bonus_never_takes_a_balance_past_the_maximum(monkeypatch):
    from datetime import timedelta

    from django.utils import timezone

    from orders.tests.test_checkout_edges import member
    from wallet import services as wallet
    from wallet.models import WalletLot, WalletTransaction

    for key, value in {"wallet_bonus_percent": 5, "wallet_bonus_days": 30, "wallet_max_balance": 300}.items():
        monkeypatch.setitem(store_settings.DEFAULTS, key, value)
    user, _client = member("+97455574004")
    top_up = wallet.credit(user, "top_up", D(290))
    WalletTransaction.objects.filter(lot=top_up).update(created_at=timezone.now() - timedelta(days=30))
    assert wallet.pay_bonuses() == 1
    assert WalletLot.objects.get(user=user, source="bonus").balance_amount == 10  # not 14.50
    assert wallet.balance(user) == 300


def test_r4_a_19_top_up_messages_read_like_money():
    from orders.tests.test_checkout_edges import member

    _user, client = member("+97455574005")
    store_settings.DEFAULTS["wallet_top_ups_enabled"]
    body = {"amount": "150.555", "payment_method": "card", "return_url": "http://localhost:3000/en/account"}
    many = client.post("/api/v1/store/me/wallet/top-ups", body, format="json")
    assert "150.50" in many.json()["error"]["field_messages"]["amount"]


def test_r4_w_11_12_18_cash_return_iban_rules_and_the_collection_day():
    from datetime import timedelta

    from django.utils import timezone
    from rest_framework.test import APIClient

    from administration.tests.test_admin_orders import cod_order
    from administration.tests.test_admin_returns import BANK, delivered
    from orders import services
    from orders.tests.test_orders import SKU

    api = APIClient()
    order = cod_order(1)
    delivered(order)
    url, token = f"/api/v1/store/orders/{order.order_number}/returns", services.order_token(order)
    # R4-W-18: dashes and Arabic digits, as a bank app copies them.
    iban = "QA58-DOHB-٠٠٠٠-1234-5678-90AB-CDEF-G"  # noqa: RUF001 (Arabic digits on purpose)
    body = {"items": [{"sku_code": SKU, "quantity": 1}], "unopened": True, **BANK, "refund_iban": iban}
    asked = api.post(url, body, format="json", HTTP_X_ORDER_TOKEN=token)
    assert asked.status_code == 201, asked.json()
    number = asked.json()["return_number"]
    # R4-W-12: the whole IBAN only for the people who pay refunds.
    assert staff("customer_support").get(f"{ADMIN}/returns/{number}").json()["refund_iban"] == "•••• DEFG"
    assert staff("finance_manager").get(f"{ADMIN}/returns/{number}").json()["refund_iban"].startswith("QA58DOHB")
    # R4-W-11: no collection day in the past.
    admin, yesterday = staff("super_admin", "r4@example.com"), str(timezone.localdate() - timedelta(days=1))
    past = admin.post(f"{ADMIN}/returns/{number}/approve", {"collect_on": yesterday}, format="json")
    assert past.status_code == 400


@pytest.mark.parametrize("typed", ["5555 1234", "+974 5555-1234", "٥٥٥٥١٢٣٤"])
def test_r4_w_17_admin_search_finds_a_mobile_however_it_is_typed(api, typed):
    from orders.tests.test_orders import guest_with_bag, place

    number = place(api, guest_with_bag(api, 1)).json()["order_number"]
    hits = staff("super_admin").get(f"{ADMIN}/search", {"q": typed}).json()
    assert number in [h["key"] for h in hits if h["kind"] == "order"]


@pytest.mark.parametrize("words", ["daily", "monthly", "grey", "هازل", "يومية", "شهري"])
def test_r4_a_11_search_finds_wear_types_and_other_colour_names(api, words):
    found = api.get("/api/v1/store/products", {"q": words}).json()
    assert 0 < found["count"] < 10, words  # some shades, not the whole shop


@pytest.mark.parametrize("junk", ["%", "'", "%%"])
def test_r4_w_20_search_for_only_punctuation_finds_nothing(api, junk):
    assert api.get("/api/v1/store/products", {"q": junk}).json()["count"] == 0


def test_r4_a_06_an_ended_session_says_so_in_words():
    from rest_framework.test import APIClient

    stale = APIClient(HTTP_AUTHORIZATION="Bearer not-a-token").get("/api/v1/store/me")
    assert stale.status_code == 401
    error = stale.json()["error"]
    assert error["code"] == "token_not_valid" and error["message"] == "You've been signed out. Please sign in again."


def test_r4_w_20_pressing_a_step_a_colleague_just_did_says_so():
    from rest_framework.test import APIClient

    from core.errors import ApiError
    from orders import services
    from orders.models import Order
    from orders.tests.test_orders import guest_with_bag, place

    place(APIClient(), guest_with_bag(APIClient()))
    order = Order.objects.get()
    services.transition(order, "cancelled")
    with pytest.raises(ApiError) as again:
        services.transition(order, "cancelled")
    assert again.value.code == "already_done" and "Refresh" in str(again.value.detail)


def test_r4_pm_16_on_time_counts_the_day_promised_at_checkout():
    from datetime import date, datetime, time

    from django.utils import timezone

    from accounting.insights import promised_by

    # Placed Thursday, Friday off: checkout promised Sunday. Arriving Sunday afternoon is on time.
    placed = timezone.make_aware(datetime(2026, 12, 10, 18, 0))
    sunday_3pm = timezone.make_aware(datetime(2026, 12, 13, 15, 0))
    assert sunday_3pm < promised_by(placed, 1, None, None, date(2026, 12, 13))
    assert sunday_3pm > promised_by(placed, 1, None, None)  # the old recount called it late
    # A chosen window still wins.
    assert promised_by(placed, 1, date(2026, 12, 12), time(14), date(2026, 12, 13)) < sunday_3pm


def test_r4_pm_12_the_dark_eyes_caption_follows_the_photo(api):
    from administration.catalog import _media, _replace_media
    from catalog.models import Product

    product = Product.objects.filter(product_status="active").first()
    assert product
    _replace_media(
        product,
        None,
        [
            {"media_role": "model", "media_url": "https://cdn.primzee.com/a.jpg", "dark_eyes": True},
            {"media_role": "model", "media_url": "https://cdn.primzee.com/b.jpg"},
        ],
    )
    shown = api.get(f"/api/v1/store/products/{product.product_slug}").json()
    ticks = {m["media_url"]: m["dark_eyes"] for m in shown["media"] if m["media_url"].startswith("https://cdn")}
    assert ticks == {"https://cdn.primzee.com/a.jpg": True, "https://cdn.primzee.com/b.jpg": False}
    assert [m["dark_eyes"] for m in _media(product.media.filter(variant=None))] == [True, False]


def test_r4_pm_13_app_welcome_slides_need_the_arabic_headline():
    admin = staff("super_admin")
    slide = {"placement_code": "app_welcome", "banner_title": "Hello", "image_url": "http://testserver/media/s.jpg"}
    refused = admin.post(f"{ADMIN}/banners", slide, format="json")
    assert refused.status_code == 400 and "banner_title_ar" in refused.json()["error"]["field_messages"]
    assert admin.post(f"{ADMIN}/banners", {**slide, "banner_title_ar": "أهلاً"}, format="json").status_code == 201
    hero = {**slide, "placement_code": "home_hero"}
    assert admin.post(f"{ADMIN}/banners", hero, format="json").status_code == 201  # the shop falls back to English


def test_r4_pm_15_the_wallet_bonus_period_is_at_least_30_days():
    admin = staff("super_admin")
    assert admin.put(f"{ADMIN}/settings/wallet_bonus_days", {"value": 7}, format="json").status_code == 400
    assert admin.put(f"{ADMIN}/settings/wallet_bonus_days", {"value": 30}, format="json").status_code == 200


def test_r4_pm_05_the_owner_sees_what_is_still_blank_before_opening(monkeypatch):
    admin = staff("super_admin")
    owner = admin.get(f"{ADMIN}/dashboard").json()["not_ready"]
    keys = {row["key"] for row in owner}
    assert {"support_whatsapp", "licence_number", "same_day_areas", "delivery_holidays"} <= keys
    assert all(row["link"].startswith("/") and row["label"] for row in owner)
    monkeypatch.setitem(store_settings.DEFAULTS, "support_whatsapp", "+97455550000")
    assert "support_whatsapp" not in {row["key"] for row in admin.get(f"{ADMIN}/dashboard").json()["not_ready"]}
    assert staff("customer_support", "helper@example.com").get(f"{ADMIN}/dashboard").json()["not_ready"] is None


def test_r4_pm_08_terms_quote_the_wallet_gift_card_and_points_rules_from_settings(api):
    terms = api.get("/api/v1/store/pages/terms").json()
    text = " ".join(s["body"] for s in terms["sections"])
    assert "QAR 0.02" in text and "12 months" in text and "{" not in text
    privacy = api.get("/api/v1/store/pages/privacy").json()
    assert any("OpenStreetMap" in s["body"] for s in privacy["sections"])
    help_text = " ".join(s["body"] for s in api.get("/api/v1/store/pages/help").json()["sections"])
    assert "cash-on-delivery fee is QAR" in help_text
