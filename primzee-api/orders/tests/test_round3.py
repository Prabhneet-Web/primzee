"""Round 3 findings (docs/qa/round3-web-admin.md R3-W-*, docs/qa/round3-app-admin.md R3-A-*): one check each."""

from datetime import timedelta
from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from administration import store_settings
from administration.tests.test_admin_orders import staff
from catalog.models import Sku
from identity import services as identity
from identity.models import User
from orders.models import Order
from orders.tests.test_checkout_edges import gift_card, member
from orders.tests.test_orders import SKU, guest_with_bag, place
from shipping.models import PickupPoint, ShippingMethod
from wallet import services as wallet

pytestmark = pytest.mark.django_db
D = Decimal


def quote(client, token, **body) -> dict:
    response = client.post("/api/v1/store/checkout/quote", body, format="json", HTTP_X_CART_TOKEN=token)
    assert response.status_code == 200, response.json()
    return response.json()


def test_a01_a_sisters_mobile_confirmed_at_checkout_never_becomes_the_account_number(monkeypatch, settings):
    monkeypatch.setitem(store_settings.DEFAULTS, "verify_phone_for_orders", True)
    settings.WHATSAPP_TOKEN = "test"
    sent: list[str] = []
    monkeypatch.setattr(identity, "send_whatsapp_code", lambda phone, code: sent.append(code))
    user, client = member("+97455570001")
    wallet.credit(user, "refund", D(300))
    client.post("/api/v1/store/me/phone/request", {"phone_number": "5557 7002"}, format="json")
    confirmed = client.post(
        "/api/v1/store/me/phone/verify",
        {"phone_number": "5557 7002", "code": sent[-1], "for_order": True},
        format="json",
    )
    assert confirmed.status_code == 200 and confirmed.json()["order_phones"] == ["+97455577002"]
    assert confirmed.json()["phone_number"] == "+97455570001"
    placed = place(client, guest_with_bag(client, 1), phone_number="5557 7002")
    assert placed.status_code == 201, placed.json()
    user.refresh_from_db()
    assert user.phone_number == "+97455570001"  # the sister's sign-in opens her own (new) account, not this one
    assert not User.objects.filter(phone_number="+97455577002").exists()


def test_a02_a_code_that_cant_apply_is_refused_and_never_blocks_the_order():
    _, client = member("+97455570002")
    first = place(client, guest_with_bag(client, 1), phone_number="5557 0002")
    assert first.status_code == 201
    token = guest_with_bag(client, 1)
    refused = client.post(
        "/api/v1/store/cart/coupon", {"coupon_code": "PRIMZEE10"}, format="json", HTTP_X_CART_TOKEN=token
    )
    assert refused.status_code == 400 and "first order" in refused.json()["error"]["message"]
    assert quote(client, token)["coupon_code"] is None
    # A code that stopped applying after it went on the bag: left out when the total shown already had no discount.
    from shopping.models import Cart, Coupon

    Cart.objects.filter(cart_token=token).update(coupon=Coupon.objects.get(coupon_code="PRIMZEE10"))
    shown = quote(client, token)
    assert shown["coupon_error"] and shown["discount"] == "0.000"
    placed = place(client, token, phone_number="5557 0002", expected_amount_due=shown["amount_due"])
    assert placed.status_code == 201, placed.json()


def test_w02_a_total_that_changed_since_it_was_shown_is_refused():
    _, client = member("+97455570003")
    token = guest_with_bag(client, 1)
    shown = quote(client, token)["amount_due"]
    guest_with_bag(client, 2)  # another tab adds two boxes to the same bag
    changed = place(client, token, phone_number="5557 0003", expected_amount_due=shown)
    assert changed.status_code == 409 and changed.json()["error"]["code"] == "total_changed"
    fresh = quote(client, token)["amount_due"]
    assert place(client, token, phone_number="5557 0003", expected_amount_due=fresh).status_code == 201


def test_w05_an_item_switched_off_in_the_bag_shows_sold_out_and_is_refused(api):
    token = guest_with_bag(api, 1)
    Sku.objects.filter(sku_code=SKU).update(sku_status="inactive")
    bag = api.get("/api/v1/store/cart", HTTP_X_CART_TOKEN=token).json()
    assert bag["lines"][0]["quantity_available"] == 0
    refused = place(api, token)
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "sku_unavailable"
    assert not Order.objects.exists()


def test_w06_wallet_and_gift_card_parts_are_whole_dirhams():
    user, client = member("+97455570004")
    wallet.credit(user, "goodwill", D("12.345"))
    shown = quote(client, guest_with_bag(client, 1), use_wallet="12.345")
    assert shown["wallet_amount"] == "12.340" and shown["amount_due"].endswith("0")
    card = gift_card("10.005", code="PRZG-R3W6-CARD-0001")
    paid = quote(client, guest_with_bag(client, 1), gift_card_code=card.code)
    assert paid["gift_card_amount"] == "10.000"


def test_w07_gift_card_codes_never_leave_the_api_whole():
    card = gift_card("150", code="PRZG-R3W7-CARD-4DA5")
    rows = staff("operations_manager").get("/api/v1/admin/gift-cards").json()["results"]
    assert [r["code"] for r in rows] == ["…4DA5"] and card.code not in str(rows)


def test_w08_a_price_at_or_above_the_was_price_says_what_to_do():
    Sku.objects.filter(sku_code=SKU).update(compare_at_amount=D(169))
    refused = staff("super_admin").patch(
        "/api/v1/admin/skus", {"sku_codes": [SKU], "price_amount": "169"}, format="json"
    )
    assert refused.status_code == 400 and refused.json()["error"]["fields"]["price_amount"]


def test_w09_no_pickup_promise_without_an_open_pickup_point(api):
    ShippingMethod.objects.create(
        method_code="pickup", method_name="Collect", carrier_code="pickup", estimated_days_min=0, estimated_days_max=1
    )
    codes = lambda: [o["method_code"] for o in api.get("/api/v1/store/app-config").json()["delivery_options"]]  # noqa: E731
    assert "pickup" not in codes()
    PickupPoint.objects.create(point_name="Studio", address_text="Lusail", city="Lusail")
    assert "pickup" in codes()


def test_a10_no_spend_more_nudge_while_a_delivery_option_is_already_free(api):
    token = guest_with_bag(api, 1)
    ShippingMethod.objects.filter(method_code="standard").update(base_rate_amount=0, free_shipping_threshold=None)
    ShippingMethod.objects.exclude(method_code="standard").update(free_shipping_threshold=D(400))
    assert quote(api, token)["free_shipping_from"] is None


def test_a13_no_cash_on_delivery_fee_when_nothing_is_collected(monkeypatch):
    monkeypatch.setitem(store_settings.DEFAULTS, "cod_fee_amount", 10)
    user, client = member("+97455570005")
    wallet.credit(user, "refund", D(1000))
    token = guest_with_bag(client, 1)
    collected = quote(client, token, payment_method="cash_on_delivery")
    assert collected["cod_fee"] == "10.000"
    covered = quote(client, token, payment_method="cash_on_delivery", use_wallet="1000")
    assert covered["cod_fee"] == "0.000" and covered["amount_due"] == "0.000"


def test_w01_the_access_cookie_outlives_its_token_so_it_gets_renewed(monkeypatch, settings):
    settings.WHATSAPP_TOKEN = "test"
    sent: list[str] = []
    monkeypatch.setattr(identity, "send_whatsapp_code", lambda phone, code: sent.append(code))
    web = APIClient(HTTP_X_CLIENT="primzee-web/0.1.0")
    web.post("/api/v1/auth/otp/request", {"phone_number": "5557 0006"}, format="json")
    signed_in = web.post("/api/v1/auth/otp/verify", {"phone_number": "5557 0006", "code": sent[-1]}, format="json")
    access = next(c for name, c in signed_in.cookies.items() if "access" in name)
    assert (
        int(access["max-age"])
        == int(timedelta(days=30).total_seconds())
        == int(settings.REFRESH_TOKEN_LIFETIME.total_seconds())
    )


def test_a17_cancelling_says_where_the_order_is(api):
    order = place(api, guest_with_bag(api)).json()
    Order.objects.filter(order_number=order["order_number"]).update(order_status="shipped")
    refused = api.post(
        f"/api/v1/store/orders/{order['order_number']}/cancel",
        {},
        format="json",
        HTTP_X_ORDER_TOKEN=order["order_token"],
    )
    assert refused.status_code == 409 and "on its way" in refused.json()["error"]["message"]


def test_staff_orders_show_the_channel_and_who_cancelled():
    _, client = member("+97455570007")
    order = place(client, guest_with_bag(client, 1), phone_number="5557 0007").json()
    client.post(f"/api/v1/store/orders/{order['order_number']}/cancel", {}, format="json")
    seen = staff("super_admin").get(f"/api/v1/admin/orders/{order['order_number']}").json()
    assert "channel" in seen and seen["history"][-1]["by_customer"] is True
