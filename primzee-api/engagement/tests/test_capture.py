"""The raw data behind Analytics > Marketing: where orders came from, try-on adds, why boxes come back, and the
anonymous daily counts (nothing about the shopper is kept)."""

import pytest
from rest_framework.test import APIClient

from administration.tests.test_admin_returns import card_order, delivered
from catalog.models import Product
from engagement.models import DailyCount
from orders.models import Order
from orders.tests.test_orders import SKU, guest_with_bag, place
from shipping.models import Return

pytestmark = pytest.mark.django_db


def test_orders_keep_their_channel_campaign_and_try_on_lines(django_capture_on_commit_callbacks):
    web = APIClient(HTTP_X_CLIENT="primzee-web/0.1.0")
    one = {"items": [{"sku_code": SKU, "quantity": 1}]}
    with django_capture_on_commit_callbacks(execute=True):
        token = web.post("/api/v1/store/cart/items", {**one, "from_tryon": True}, format="json")["X-Cart-Token"]
        web.post("/api/v1/store/cart/items", one, format="json", HTTP_X_CART_TOKEN=token)  # a plain add keeps it
    placed = place(web, token, utm_source=" Instagram ", utm_medium="Social", utm_campaign="Eid-26")
    order = Order.objects.get(order_number=placed.json()["order_number"])
    assert (order.channel, order.utm_source, order.utm_medium, order.utm_campaign) == (
        "web",
        "instagram",
        "social",
        "eid-26",  # campaigns are kept in lower case, so costs tagged "Eid-26" match them
    )
    assert order.items.get().from_tryon
    assert {r.event: r.count for r in DailyCount.objects.all()} == {"bag_add": 2, "tryon_add": 1}

    def channel(client) -> str:
        return Order.objects.get(order_number=place(client, guest_with_bag(client, 1)).json()["order_number"]).channel

    assert channel(APIClient(HTTP_X_CLIENT="primzee-app/1.0.0 (ios)")) == "app" and channel(APIClient()) == ""


def test_shop_counts_ignore_bots_and_unknown_products(api, django_capture_on_commit_callbacks):
    product = Product.objects.filter(product_status="active").first()
    assert product

    def post(body, agent="Mozilla/5.0 (iPhone)"):
        return api.post("/api/v1/store/events", body, format="json", HTTP_USER_AGENT=agent)

    with django_capture_on_commit_callbacks(execute=True):
        assert post({"event": "visit"}).status_code == 204
        post({"event": "visit"})
        post({"event": "product_view", "product_slug": product.product_slug})
        post({"event": "product_view", "product_slug": "no-such-shade"})
        assert post({"event": "visit"}, agent="Mozilla/5.0 (compatible; Googlebot/2.1)").status_code == 204
        assert post({"event": "bag_add"}).status_code == 400  # the bag counts its own adds, never the page
    assert {(r.event, r.product_id): r.count for r in DailyCount.objects.all()} == {
        ("visit", None): 2,  # one row a day, however many visits (NULLS NOT DISTINCT)
        ("product_view", product.pk): 1,
    }


def test_a_return_says_why_and_the_shoppers_words_are_optional(api):
    order, token = card_order(api)
    delivered(order)
    asked = api.post(
        f"/api/v1/store/orders/{order.order_number}/returns",
        {"items": [{"sku_code": order.items.get().sku_code, "quantity": 1}], "reason_code": "colour", "unopened": True},
        format="json",
        HTTP_X_ORDER_TOKEN=token,
    )
    assert asked.status_code == 201, asked.json()
    assert Return.objects.values_list("reason_code", "return_reason").get() == ("colour", "")
