"""R1 checkout edge cases (docs/qa/test-scenarios.md): every discount on one order, rounding, the bag selling out
between quote and place, an empty bag, codes that stopped working, points limits, quantity limits, the free-delivery
boundary, field errors, oversized tracking values, one shopper never seeing another's order (R6-01), and asking for
more wallet than there is (R11-01)."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from administration.tests.test_admin_orders import client_for
from identity.models import User
from inventory.models import InventoryItem, InventoryReservation
from orders.models import Order, OrderItem
from orders.tests.test_orders import SKU, guest_with_bag, place
from payments.models import GiftCard, Payment
from shipping.models import ShippingMethod
from shopping.models import PointsEntry
from shopping.services import sellable_skus
from wallet import services as wallet

pytestmark = pytest.mark.django_db
D = Decimal


def member(phone: str) -> tuple[User, APIClient]:
    user = User.objects.create_user(phone_number=phone, first_name="Noor", phone_verified_at=timezone.now())
    return user, client_for(user)


def gift_card(amount: str, code: str = "PRZG-EDGE-CARD-0001") -> GiftCard:
    return GiftCard.objects.create(
        code=code,
        initial_amount=D(amount),
        balance_amount=D(amount),
        card_status="active",
        purchaser_name="Sara",
        purchaser_email="sara@example.com",
        recipient_name="Huda",
        recipient_email="huda@example.com",
        send_on=timezone.localdate(),
        expires_on=timezone.localdate() + timedelta(days=365),
    )


def test_r1_02_coupon_points_gift_card_and_wallet_on_one_order_add_up():
    user, client = member("+97455550303")
    PointsEntry.objects.create(user=user, points=1000, entry_type="adjusted", note="test")
    wallet.credit(user, "refund", D(20))
    card = gift_card("30")
    token = guest_with_bag(client)  # 2 boxes, QAR 270
    assert client.post(
        "/api/v1/store/cart/coupon", {"coupon_code": "PRIMZEE10"}, format="json", HTTP_X_CART_TOKEN=token
    ).status_code in (200, 201)
    placed = place(client, token, phone_number="5555 0303", use_points=1000, gift_card_code=card.code, use_wallet="20")
    assert placed.status_code == 201, placed.json()
    order = Order.objects.get(order_number=placed.json()["order_number"])
    coupon, points = D("27.000"), D("20.000")  # 10% of 270; 1000 points at QAR 0.02
    assert order.discount_amount == coupon + points and order.points_discount_amount == points
    assert order.total_amount == order.subtotal_amount - order.discount_amount + order.shipping_amount
    items = OrderItem.objects.filter(order=order)
    assert sum(i.discount_amount for i in items) == order.discount_amount  # spread over lines, to the dirham
    paid = {p.payment_method: p.amount for p in Payment.objects.filter(order=order)}
    assert (paid["gift_card"], paid["wallet"]) == (D("30.000"), D("20.000"))
    body = placed.json()
    assert (D(body["gift_card_amount"]), D(body["wallet_amount"])) == (D(30), D(20))  # the rest is left for the card
    card.refresh_from_db()
    assert card.balance_amount == 0 and wallet.balance(user) == 0
    assert sum(e.points for e in PointsEntry.objects.filter(user=user)) == 0


def test_r1_04_a_discount_that_does_not_divide_evenly_still_adds_up_exactly():
    user, client = member("+97455550304")
    PointsEntry.objects.create(user=user, points=251, entry_type="adjusted", note="test")  # QAR 5.02
    skus = list(sellable_skus().filter(inventory_items__quantity_on_hand__gt=5).values_list("sku_code", flat=True)[:3])
    assert len(skus) == 3
    items = [{"sku_code": s, "quantity": 1} for s in skus]
    token = client.post("/api/v1/store/cart/items", {"items": items}, format="json")["X-Cart-Token"]
    placed = place(client, token, phone_number="5555 0304", use_points=251)
    assert placed.status_code == 201, placed.json()
    order = Order.objects.get(order_number=placed.json()["order_number"])
    lines = list(OrderItem.objects.filter(order=order))
    assert order.discount_amount == D("5.020")
    assert sum(i.discount_amount for i in lines) == D("5.020")  # three lines, the dirhams still add up
    assert all(i.line_total_amount == i.unit_price_amount * i.quantity - i.discount_amount for i in lines)


def test_r1_06_sold_out_between_quote_and_place_leaves_nothing_behind():
    user, client = member("+97455550306")
    wallet.credit(user, "refund", D(10))
    token = guest_with_bag(client)
    InventoryItem.objects.filter(sku__sku_code=SKU).update(quantity_on_hand=1, quantity_reserved=0)  # 1 left of 2
    refused = place(client, token, phone_number="5555 0306", use_wallet="10")
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "insufficient_stock"
    assert not Order.objects.exists() and not Payment.objects.exists()
    assert not InventoryReservation.objects.exists() and wallet.balance(user) == 10  # all rolled back


@pytest.mark.parametrize("quantity", [0, -1, 21])
def test_r1_08_quantities_outside_1_to_20_are_refused(api, quantity):
    response = api.post("/api/v1/store/cart/items", {"items": [{"sku_code": SKU, "quantity": quantity}]}, format="json")
    assert response.status_code == 400 and response.json()["error"]["fields"]


def test_r1_12_free_delivery_starts_exactly_at_the_threshold(api):
    token = guest_with_bag(api)  # QAR 270
    express = ShippingMethod.objects.exclude(base_rate_amount=0).exclude(carrier_code="pickup").first()
    assert express is not None

    def charge(threshold: str) -> str:
        ShippingMethod.objects.filter(pk=express.pk).update(free_shipping_threshold=D(threshold))
        quote = api.post(
            "/api/v1/store/checkout/quote",
            {"shipping_method_code": express.method_code},
            format="json",
            HTTP_X_CART_TOKEN=token,
        ).json()
        return next(o["amount"] for o in quote["shipping_options"] if o["method_code"] == express.method_code)

    assert D(charge("270")) == 0  # exactly on it: free
    assert D(charge("270.001")) == express.base_rate_amount  # a dirham short: charged


def test_r1_14_missing_or_bad_details_name_the_field_and_say_how_to_fix_it(api):
    token = guest_with_bag(api)
    for change, field in (({"recipient_name": ""}, "recipient_name"), ({"city": ""}, "city")):
        response = place(api, token, **change)
        body = response.json()["error"]
        assert response.status_code == 400 and field in body["fields"], (change, body)
        assert body["message"], change  # a sentence the shop shows as is
    assert not Order.objects.exists()


def test_r1_16_an_oversized_tracking_value_never_blocks_an_order(api):
    """A referring site's name can be longer than the 80 characters kept: the order goes through, trimmed."""
    long_site = "a" * 70 + ".shop-with-a-very-long-name.example.com"
    placed = place(api, guest_with_bag(api), utm_source=long_site, utm_medium="referral", utm_campaign="x" * 200)
    assert placed.status_code == 201, placed.json()
    order = Order.objects.get(order_number=placed.json()["order_number"])
    assert order.utm_source == long_site[:80] and len(order.utm_campaign) == 80


def test_r6_01_a_signed_in_shopper_never_sees_another_shoppers_order():
    _owner, mine = member("+97455550310")
    _other, theirs = member("+97455550311")
    placed = place(mine, guest_with_bag(mine), phone_number="5555 0310").json()
    number = placed["order_number"]
    assert mine.get(f"/api/v1/store/orders/{number}").status_code == 200
    assert theirs.get(f"/api/v1/store/orders/{number}").status_code == 404
    assert number not in [o["order_number"] for o in theirs.get("/api/v1/store/orders").json()]
    assert theirs.post(f"/api/v1/store/orders/{number}/cancel", {}, format="json").status_code == 404


def test_r1_07_an_empty_bag_cannot_be_ordered():
    from shopping.models import CartItem

    _, client = member("+97455550307")
    token = guest_with_bag(client)
    CartItem.objects.filter(cart__cart_token=token).delete()  # emptied in another tab
    refused = place(client, token, phone_number="5555 0307")
    assert refused.status_code == 400 and refused.json()["error"]["code"] == "empty_cart"
    assert not Order.objects.exists()


@pytest.mark.parametrize(
    ("change", "says"),
    [
        ({"ends_at": timezone.now() - timedelta(minutes=1)}, "expired"),
        ({"starts_at": timezone.now() + timedelta(days=3)}, "works from"),  # not "expired": it hasn't begun
        ({"usage_limit_total": 0}, "fully used"),
        ({"is_active": False}, "expired"),
    ],
)
def test_r1_10_a_code_that_stopped_working_after_it_was_added_says_why(change, says):
    from shopping.models import Coupon

    _, client = member("+97455550310")
    token = guest_with_bag(client)
    added = client.post(
        "/api/v1/store/cart/coupon", {"coupon_code": "PRIMZEE10"}, format="json", HTTP_X_CART_TOKEN=token
    )
    assert added.status_code in (200, 201)
    Coupon.objects.filter(coupon_code="PRIMZEE10").update(**change)
    refused = place(client, token, phone_number="5555 0310")
    assert refused.status_code == 400 and refused.json()["error"]["code"] == "coupon_invalid"
    assert says in refused.json()["error"]["message"]


def test_r1_11_points_are_capped_at_what_you_have_and_refused_below_the_minimum():
    from administration.models import StoreSetting

    user, client = member("+97455550311")
    PointsEntry.objects.create(user=user, points=100, entry_type="adjusted", note="test")
    too_few = place(client, guest_with_bag(client), phone_number="5555 0311", use_points=100)
    assert too_few.status_code == 400 and too_few.json()["error"]["code"] == "points_unavailable"  # 250 minimum

    PointsEntry.objects.create(user=user, points=900, entry_type="adjusted", note="test")  # 1000 now
    small = place(client, guest_with_bag(client), phone_number="5555 0311", use_points=100)
    assert small.status_code == 400 and "at least 250" in small.json()["error"]["message"]
    capped = place(client, guest_with_bag(client), phone_number="5555 0311", use_points=5000)
    assert capped.status_code == 201, capped.json()
    assert Order.objects.get(order_number=capped.json()["order_number"]).points_discount_amount == D("20.000")  # 1000

    PointsEntry.objects.create(user=user, points=1000, entry_type="adjusted", note="test")
    StoreSetting.objects.create(setting_key="points_max_percent", setting_value=1)
    tiny = place(client, guest_with_bag(client, quantity=1), phone_number="5555 0311", use_points=1000)
    assert tiny.status_code == 400 and "too small" in tiny.json()["error"]["message"]  # 1% of 135 is 67 points' worth


def test_r11_01_asking_for_more_wallet_than_you_have_takes_the_balance_and_leaves_the_rest_to_pay():
    user, client = member("+97455550312")
    wallet.credit(user, "refund", D(20))
    placed = place(client, guest_with_bag(client), phone_number="5555 0312", use_wallet="100")
    assert placed.status_code == 201, placed.json()
    body = placed.json()
    assert D(body["wallet_amount"]) == 20 and wallet.balance(user) == 0
    order = Order.objects.get(order_number=body["order_number"])
    assert order.order_status == "pending_payment"  # the card pays the rest
