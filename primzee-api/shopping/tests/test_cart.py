import threading
from decimal import Decimal

import pytest
from django.db import connection

from administration.models import StoreSetting
from identity.models import User
from inventory.models import InventoryItem
from shopping.models import Cart
from shopping.services import find_cart

pytestmark = pytest.mark.django_db
OLIVE_M2 = "PRZ-OLS-OLIVEGRE-M200-2"  # Olive Story, Olive Green, -2.00, pack of 2, QAR 135 (was 155)
OLIVE_M6 = "PRZ-OLS-OLIVEGRE-M600-2"  # sold out in the seed
DSM_P0 = "PRZ-DSM-SILVERGR-P000-10"  # Diamond Silver Mist, daily, QAR 129


def add(api, *items, token=None):
    headers = {"HTTP_X_CART_TOKEN": token} if token else {}
    return api.post(
        "/api/v1/store/cart/items",
        {"items": [{"sku_code": c, "quantity": q} for c, q in items]},
        format="json",
        **headers,
    )


def test_guest_cart_is_created_with_a_token_and_priced(api):
    response = add(api, (OLIVE_M2, 2), (DSM_P0, 1))
    assert response.status_code == 201, response.json()
    cart = response.json()
    assert response["X-Cart-Token"] == cart["cart_token"]
    assert cart["item_count"] == 3
    assert Decimal(cart["subtotal"]) == Decimal("399")  # 2 x 135 + 129
    line = cart["lines"][0]
    assert line["attributes"]["lens_power"] == "-2" and line["variant_name"] == "Olive Green"
    again = api.get("/api/v1/store/cart", HTTP_X_CART_TOKEN=cart["cart_token"]).json()
    assert again["item_count"] == 3


def test_cannot_add_more_than_in_stock(api):
    response = add(api, (OLIVE_M6, 1))
    assert response.status_code == 409 and response.json()["error"]["code"] == "insufficient_stock"
    InventoryItem.objects.filter(sku__sku_code=OLIVE_M2).update(quantity_on_hand=3)
    response = add(api, (OLIVE_M2, 5))
    assert response.status_code == 409 and response.json()["error"]["message"] == "Only 3 left in this power."


def test_changing_power_swaps_the_sku_and_merges(api):
    token = add(api, (OLIVE_M2, 1), ("PRZ-OLS-OLIVEGRE-M250-2", 1)).json()["cart_token"]
    response = api.patch(
        f"/api/v1/store/cart/items/{OLIVE_M2}",
        {"quantity": 1, "replace_with": "PRZ-OLS-OLIVEGRE-M250-2"},
        format="json",
        HTTP_X_CART_TOKEN=token,
    )
    lines = response.json()["lines"]
    assert [(line["sku_code"], line["quantity"]) for line in lines] == [("PRZ-OLS-OLIVEGRE-M250-2", 2)]


def test_quote_applies_primzee10_and_totals_add_up(api):
    token = add(api, (OLIVE_M2, 2)).json()["cart_token"]
    cart = api.post(
        "/api/v1/store/cart/coupon", {"coupon_code": "primzee10"}, format="json", HTTP_X_CART_TOKEN=token
    ).json()
    assert cart["coupon_code"] == "PRIMZEE10" and Decimal(cart["discount"]) == Decimal("27.00")
    q = api.post(
        "/api/v1/store/checkout/quote", {"shipping_method_code": "express"}, format="json", HTTP_X_CART_TOKEN=token
    ).json()
    assert q["shipping_method_code"] == "express" and Decimal(q["shipping"]) == Decimal("25")
    assert Decimal(q["total"]) == Decimal(q["subtotal"]) - Decimal(q["discount"]) + Decimal(q["shipping"])
    assert Decimal(q["total"]) == Decimal("268")  # 270 - 27 + 25
    assert [o["method_code"] for o in q["shipping_options"]] == ["standard", "express", "same_day"]
    assert sum(Decimal(line["discount"]) for line in q["lines"]) == Decimal(q["discount"])


def test_unknown_coupon_is_refused(api):
    token = add(api, (OLIVE_M2, 1)).json()["cart_token"]
    response = api.post("/api/v1/store/cart/coupon", {"coupon_code": "NOPE"}, format="json", HTTP_X_CART_TOKEN=token)
    assert response.status_code == 400 and response.json()["error"]["code"] == "invalid_coupon"


def test_same_day_closes_after_the_cutoff(api):
    StoreSetting.objects.create(setting_key="same_day_cutoff", setting_value="00:00")
    token = add(api, (OLIVE_M2, 1)).json()["cart_token"]
    q = api.post(
        "/api/v1/store/checkout/quote", {"shipping_method_code": "same_day"}, format="json", HTTP_X_CART_TOKEN=token
    ).json()
    same_day = next(o for o in q["shipping_options"] if o["method_code"] == "same_day")
    assert same_day["available"] is False and same_day["note"]
    assert q["shipping_method_code"] == "standard"  # falls back to an available method


def test_cod_has_a_limit_and_fee(api):
    StoreSetting.objects.create(setting_key="cod_fee_amount", setting_value=10)
    token = add(api, (OLIVE_M2, 2)).json()["cart_token"]
    q = api.post(
        "/api/v1/store/checkout/quote", {"payment_method": "cash_on_delivery"}, format="json", HTTP_X_CART_TOKEN=token
    ).json()
    assert q["cod_available"] is True and Decimal(q["shipping"]) == Decimal("10")
    StoreSetting.objects.create(setting_key="cod_max_order_amount", setting_value=100)
    q = api.post("/api/v1/store/checkout/quote", {}, format="json", HTTP_X_CART_TOKEN=token).json()
    assert q["cod_available"] is False


def test_guest_cart_merges_into_the_user_cart_at_sign_in(api):
    user = User.objects.create_user(phone_number="+97455557777")
    mine = Cart.objects.create(user=user)
    mine.items.create(sku_id=InventoryItem.objects.get(sku__sku_code=OLIVE_M2).sku_id, quantity=1)
    token = add(api, (OLIVE_M2, 2), (DSM_P0, 1)).json()["cart_token"]
    merged = find_cart(user, token)
    assert merged == mine
    assert {(i.sku.sku_code, i.quantity) for i in merged.items.select_related("sku")} == {(OLIVE_M2, 3), (DSM_P0, 1)}
    assert Cart.objects.get(cart_token=token).cart_status == "abandoned"


@pytest.mark.django_db(transaction=True)
def test_two_requests_right_after_sign_in_keep_the_bag():
    """QA 2026-12-16: the bag joined the account between the other request's two reads, so that one merged the bag
    into itself and marked it abandoned: the shopper's bag was empty."""
    user = User.objects.create_user(phone_number="+97455557778")
    cart = Cart.objects.create()
    found, looked, joined = [], threading.Event(), threading.Event()

    def pause_after_first_read(execute, *query):
        result = execute(*query)
        if not looked.is_set():
            looked.set()
            joined.wait(timeout=1)
        return result

    def other_request():
        try:
            with connection.execute_wrapper(pause_after_first_read):
                found.append(find_cart(user, str(cart.cart_token)))
        finally:
            connection.close()

    other = threading.Thread(target=other_request)
    other.start()
    looked.wait(timeout=5)
    found.append(find_cart(user, str(cart.cart_token)))
    joined.set()
    other.join(timeout=10)
    cart.refresh_from_db()
    assert found == [cart, cart] and (cart.user_id, cart.cart_status) == (user.pk, "active")


def test_cart_reads_are_a_fixed_number_of_queries(api, django_assert_max_num_queries):
    token = add(api, (OLIVE_M2, 1), (DSM_P0, 1), ("PRZ-OLS-OLIVEGRE-M250-2", 1)).json()["cart_token"]
    # 16: delivery days off and same-day areas, read once; the lines' prescription lens extras, one query for all
    with django_assert_max_num_queries(16):
        api.get("/api/v1/store/cart", HTTP_X_CART_TOKEN=token)


def test_quote_without_a_bag_is_empty_not_an_error(api):
    q = api.post("/api/v1/store/checkout/quote", {}, format="json")
    assert q.status_code == 200
    assert q.json()["lines"] == [] and q.json()["total"] == "0.000"


def test_cart_without_a_token_is_an_empty_bag(api):
    r = api.get("/api/v1/store/cart")
    assert r.status_code == 200 and r.json()["lines"] == [] and r.json()["cart_token"] is None
