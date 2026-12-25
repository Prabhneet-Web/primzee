"""Open findings fixed on 6 December 2026: the round 3 leftovers (R3-W-10, R3-W-13), QA-15 and the product review
(docs/qa/round3-pm-review.md, R3-PM-*). One check each."""

from datetime import date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest
from django.utils import timezone, translation
from rest_framework.test import APIClient

from administration import store_settings
from administration.tests.test_admin_orders import cod_order, staff
from administration.tests.test_admin_returns import ADMIN, BANK, delivered
from content.models import Page
from engagement.models import DailyCount, Notification
from identity import services as identity
from orders import services
from orders.models import Order, OrderAddress
from orders.tests.test_checkout_edges import member
from orders.tests.test_orders import SKU, guest_with_bag, place, webhook
from orders.tests.test_round3 import quote
from payments.models import Payment, Refund
from shipping.delivery import arrives_by
from shipping.models import Return, ShippingMethod

pytestmark = pytest.mark.django_db
D = Decimal


def test_r3_w_10_the_cod_fee_is_its_own_line_and_counts_towards_the_limit(monkeypatch):
    monkeypatch.setitem(store_settings.DEFAULTS, "cod_fee_amount", 10)
    _, client = member("+97455572001")
    token = guest_with_bag(client, 1)
    by_card = D(quote(client, token)["total"])
    order = place(client, token, phone_number="5557 2001", payment_method="cash_on_delivery").json()
    assert order["cod_fee"] == "10.000" and D(order["total"]) == by_card + 10
    # The limit is on what the courier carries, fee included, and the shopper is told why.
    monkeypatch.setitem(store_settings.DEFAULTS, "cod_max_order_amount", float(by_card))
    shown = quote(client, guest_with_bag(client, 1), payment_method="cash_on_delivery")
    assert not shown["cod_available"] and f"QAR {by_card:,.0f}" in shown["cod_unavailable_reason"]


def test_r3_w_13_message_dates_read_day_first_in_both_languages():
    from engagement.tasks import readable_day

    assert readable_day("2027-12-05") == "5 December 2027"
    with translation.override("ar"):
        assert readable_day("2027-12-05") == "5 ديسمبر 2027"
    assert readable_day("PRZG-AAAA-BBBB-CCCC") == "PRZG-AAAA-BBBB-CCCC"


def test_qa_15_journal_lines_follow_the_admins_language_and_the_csv_stays_english(api):
    order = place(api, guest_with_bag(api, 1)).json()
    api.post(
        f"/api/v1/store/orders/{order['order_number']}/payments",
        {"payment_method": "card", "return_url": "http://localhost:3000/en/order/x"},
        format="json",
        HTTP_X_ORDER_TOKEN=order["order_token"],
    )
    webhook(api, Payment.objects.get(order__order_number=order["order_number"]), "captured")
    finance, today = staff("finance_manager"), str(timezone.localdate())
    period = {"from": today, "to": today}
    arabic = finance.get(f"{ADMIN}/accounts/journal", period, HTTP_ACCEPT_LANGUAGE="ar").json()
    assert any(e["memo"].startswith("مدفوع") for e in arabic)
    csv = finance.get(f"{ADMIN}/accounts/journal", {**period, "export": "csv"}, HTTP_ACCEPT_LANGUAGE="ar")
    assert "Paid: card" in csv.getvalue().decode()


def test_r3_pm_02_the_seller_reaches_app_config(api, monkeypatch):
    monkeypatch.setitem(store_settings.DEFAULTS, "company_name", "PRIMZEE Trading W.L.L.")
    monkeypatch.setitem(store_settings.DEFAULTS, "company_cr", "123456")
    company = api.get("/api/v1/store/app-config").json()["company"]
    assert company == {"name": "PRIMZEE Trading W.L.L.", "cr": "123456", "address": "", "phone": ""}


def test_r3_pm_03_the_contact_form_takes_an_email_or_a_mobile(api):
    topic = store_settings.get("contact_topics")[0]["value"]
    body = {"name": "Noor", "topic": topic, "message": "Which shade on dark brown eyes?"}
    neither = api.post("/api/v1/store/contact", body, format="json")
    assert neither.status_code == 400 and "mobile" in neither.json()["error"]["field_messages"]["email"]
    assert api.post("/api/v1/store/contact", {**body, "phone_number": "5555 0101"}, format="json").status_code == 202


def test_r3_pm_06_a_cash_return_asks_where_the_refund_goes_and_forgets_it_once_paid(api):
    order = cod_order(1)
    delivered(order)
    url, token = f"/api/v1/store/orders/{order.order_number}/returns", services.order_token(order)
    body = {"items": [{"sku_code": SKU, "quantity": 1}], "unopened": True}
    asked = api.post(url, body, format="json", HTTP_X_ORDER_TOKEN=token)
    assert asked.status_code == 400 and set(asked.json()["error"]["fields"]) == {"refund_account_name", "refund_iban"}
    wrong = api.post(
        url, {**body, **BANK, "refund_iban": "QA58 DOHB 0000 1234"}, format="json", HTTP_X_ORDER_TOKEN=token
    )
    assert wrong.status_code == 400 and list(wrong.json()["error"]["fields"]) == ["refund_iban"]
    number = api.post(url, {**body, **BANK}, format="json", HTTP_X_ORDER_TOKEN=token).json()["return_number"]
    assert Return.objects.get(return_number=number).refund_iban == "QA58DOHB00001234567890ABCDEFG"

    # R3-PM-11: staff set the collection day; the shopper sees it on the order.
    admin, tomorrow = staff("super_admin", "returns@example.com"), str(timezone.localdate() + timedelta(days=1))
    approved = admin.post(f"{ADMIN}/returns/{number}/approve", {"collect_on": tomorrow}, format="json").json()
    assert approved["collect_on"] == tomorrow
    seen = api.get(f"/api/v1/store/orders/{order.order_number}", HTTP_X_ORDER_TOKEN=token).json()
    assert seen["collect_on"] == tomorrow
    assert admin.get(f"{ADMIN}/dashboard").json()["todo"]["to_collect"] == 1
    item = approved["items"][0]["id"]
    admin.post(
        f"{ADMIN}/returns/{number}/receive", {"items": [{"id": item, "item_condition": "unopened"}]}, format="json"
    )
    admin.post(f"{ADMIN}/returns/{number}/refund")
    refund = Refund.objects.get(return_request__return_number=number)
    [row] = [r for r in admin.get(f"{ADMIN}/refunds").json() if r["id"] == refund.pk]
    assert row["bank"] == {"name": "Layla H", "iban": "QA58DOHB00001234567890ABCDEFG"}
    admin.post(f"{ADMIN}/refunds/{refund.pk}/confirm", {"provider_refund_reference": "TRX-1"}, format="json")
    assert Return.objects.get(return_number=number).refund_iban == ""  # paid: not kept


def test_r3_pm_07_counts_carry_their_channel_and_the_whatsapp_step(
    settings, monkeypatch, django_capture_on_commit_callbacks
):
    settings.WHATSAPP_TOKEN = "test"
    sent: list[str] = []
    monkeypatch.setattr(identity, "send_whatsapp_code", lambda phone, code: sent.append(code))
    app = APIClient(HTTP_X_CLIENT="primzee-app/1.0.0 (ios)")
    with django_capture_on_commit_callbacks(execute=True):
        app.post("/api/v1/auth/otp/request", {"phone_number": "5557 2002"}, format="json")
        app.post("/api/v1/auth/otp/verify", {"phone_number": "5557 2002", "code": sent[-1]}, format="json")
        app.post("/api/v1/store/events", {"event": "search_empty"}, format="json")
    counted = set(DailyCount.objects.values_list("event", "channel"))
    assert {("otp_sent", "app"), ("otp_verified", "app"), ("search_empty", "app")} <= counted
    m = staff("super_admin").get(f"{ADMIN}/accounts/analytics/marketing").json()
    steps = {s["key"]: s["count"] for s in m["checkout_steps"]}
    assert steps["otp_sent"] == steps["otp_verified"] == 1 and m["missed"]["search_empty"] == 1
    assert "app" in m["funnel_by_channel"]


def test_r3_pm_09_offers_on_whatsapp_are_their_own_unticked_consent():
    _, client = member("+97455572003")
    assert client.get("/api/v1/store/me").json()["whatsapp_offers"] is False
    assert client.patch("/api/v1/store/me", {"whatsapp_offers": True}, format="json").json()["whatsapp_offers"] is True
    assert client.post("/api/v1/store/me/data-export").json()["consents"]["whatsapp_opt_in_at"]


def test_r3_pm_10_arabic_search_finds_the_spellings_phones_type(api):
    found = lambda q: api.get("/api/v1/store/products", {"q": q}).json()["count"]  # noqa: E731
    assert found("أخضر") > 0 and found("اخضر") == found("أخضر")
    assert found("بني") > 0 and found("عدسات بنية") == found("بني")


def test_r3_pm_15_help_pages_quote_todays_settings(api):
    Page.objects.create(
        slug="t-delivery",
        title="Delivery",
        sections=[{"heading": "When", "body": "Returns: {return_days} days. Same day {same_day_price}."}],
    )
    body = api.get("/api/v1/store/pages/t-delivery").json()["sections"][0]["body"]
    assert body == f"Returns: {store_settings.get('return_window_days')} days. Same day QAR 35."


def test_r3_pm_22_the_recipients_mobile_goes_on_the_address():
    _, client = member("+97455572004")
    placed = place(client, guest_with_bag(client, 1), phone_number="5557 2004", recipient_phone="5557 9999").json()
    order = Order.objects.get(order_number=placed["order_number"])
    assert order.customer_phone == "+97455572004"
    assert OrderAddress.objects.get(order=order).phone_number == "+97455579999"


def test_r3_pm_05_no_same_day_on_a_holiday_and_only_where_it_reaches(api, monkeypatch):
    from shopping import pricing

    monkeypatch.setattr(pricing, "same_day_open", lambda now=None: True)
    today = timezone.now().astimezone(ZoneInfo("Asia/Qatar")).date()
    monkeypatch.setitem(store_settings.DEFAULTS, "delivery_holidays", [today.isoformat()])
    token = guest_with_bag(api, 1)
    same_day = next(o for o in quote(api, token)["shipping_options"] if o["method_code"] == "same_day")
    assert not same_day["available"] and "today" in same_day["note"]

    monkeypatch.setitem(store_settings.DEFAULTS, "delivery_holidays", [])
    monkeypatch.setitem(store_settings.DEFAULTS, "same_day_areas", [{"value": "doha", "en": "Doha", "ar": "الدوحة"}])
    far = place(api, token, city="Al Khor", shipping_method_code="same_day")
    assert far.status_code == 400 and far.json()["error"]["code"] == "same_day_area"
    near = place(api, token, city="الدوحة", shipping_method_code="same_day")
    assert near.status_code == 201, near.json()
    assert near.json()["promised_by"] == str(today)
    assert near.json()["shipping_address"]["city"] == "Doha"  # one city in staff's lists, whatever language
    order = f"/api/v1/store/orders/{near.json()['order_number']}"
    seen = api.get(order, HTTP_ACCEPT_LANGUAGE="ar", HTTP_X_ORDER_TOKEN=near.json()["order_token"]).json()
    assert seen["shipping_address"]["city"] == "الدوحة"  # and hers in her language


def test_r3_pm_18_the_promised_day_skips_holidays_and_days_off(monkeypatch):
    monkeypatch.setitem(store_settings.DEFAULTS, "delivery_holidays", ["2026-12-08"])  # a Tuesday
    monkeypatch.setitem(store_settings.DEFAULTS, "delivery_closed_days", ["fri"])
    two_days = ShippingMethod(estimated_days_max=2, carrier_code="aramex")
    monday = datetime(2026, 12, 7, 10, tzinfo=ZoneInfo("Asia/Qatar"))
    assert arrives_by(two_days, monday) == date(2026, 12, 10)  # Tue off: Wed, Thu
    thursday = datetime(2026, 12, 10, 10, tzinfo=ZoneInfo("Asia/Qatar"))
    assert arrives_by(two_days, thursday) == date(2026, 12, 13)  # Fri off: Sat, Sun
    assert arrives_by(ShippingMethod(carrier_code="pickup", estimated_days_max=0), monday) is None


def test_r3_pm_11_orders_due_today_are_counted_for_staff():
    order = cod_order(1)
    Order.objects.filter(pk=order.pk).update(promised_by=timezone.localdate())
    admin = staff("super_admin")
    assert admin.get(f"{ADMIN}/dashboard").json()["todo"]["due_today"] == 1
    assert admin.get(f"{ADMIN}/orders", {"status": "processing", "due": "1"}).json()["count"] == 1


def test_r3_pm_21_an_alert_when_whatsapp_codes_stop_being_confirmed():
    DailyCount.objects.create(day=timezone.localdate(), event="otp_sent", channel="web", count=20)
    DailyCount.objects.create(day=timezone.localdate(), event="otp_verified", channel="web", count=2)
    codes = [a["code"] for a in staff("super_admin").get(f"{ADMIN}/alerts").json()]
    assert "whatsapp_codes" in codes


def test_r3_pm_20_message_wording_is_edited_in_admin_and_used(mailoutbox):
    from engagement.tasks import send_notification

    admin, url = staff("super_admin"), f"{ADMIN}/message-wording/order.placed"
    typo = admin.put(url, {"language": "en", "subject": "Thanks", "body": "Got {order_numbr}."}, format="json")
    assert typo.status_code == 400 and "{order_numbr}" in typo.json()["error"]["message"]
    saved = admin.put(url, {"language": "en", "subject": "Thanks {order_number}", "body": "Got it."}, format="json")
    assert saved.json()["en"]["edited"] is True and saved.json()["ar"]["edited"] is False
    note = Notification.objects.create(
        channel="email", template_code="order.placed", recipient="a@example.com", payload={"order_number": "PRZ-1"}
    )
    send_notification(note.pk)
    assert mailoutbox[-1].subject == "Thanks PRZ-1"
    assert admin.delete(f"{url}?language=en").json()["en"]["edited"] is False
