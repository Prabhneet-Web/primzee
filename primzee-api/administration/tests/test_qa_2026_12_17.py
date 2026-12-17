"""Bugs found by the 2026-12-17 full test campaign (docs/qa/full-test-2026-12-17.md), each kept fixed here."""

import threading
from decimal import Decimal

import pytest
from django.core.management import call_command
from django.db import connection
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from administration.models import AuditLog, StoreSetting
from administration.tests.test_admin_orders import client_for, staff
from administration.tests.test_admin_returns import ADMIN, ask_return, card_order, delivered
from core.errors import ApiError
from identity.models import User
from orders import services
from orders.models import Order
from orders.tests.test_checkout_edges import member
from orders.tests.test_orders import SKU, guest_with_bag, place, webhook
from payments.models import GiftCard, Payment, Refund
from payments.services import issue_refund
from payments.tests.test_gift_cards import BODY as GIFT
from shopping.models import Coupon, Promotion
from wallet.tests.test_wallet import shopper

pytestmark = pytest.mark.django_db


def _catalogue():
    """Transactional tests start with an empty database: the demo catalogue again."""
    with override_settings(DEBUG=True):
        call_command("seed_demo", stdout=open("/dev/null", "w"))  # noqa: SIM115


def _at_once(act) -> list:
    """act() in two threads let go together, as a double tap or two people at once did; both results."""
    results: list = []
    barrier = threading.Barrier(2)

    def run():
        barrier.wait()
        try:
            results.append(act())
        finally:
            connection.close()

    threads = [threading.Thread(target=run) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return results


def test_only_staff_who_may_open_prescriptions_see_them_on_a_customer_and_each_look_is_logged():
    """BUG-API-01: Customer Support, Order and Finance Managers read the values, and nothing was logged."""
    shopper = User.objects.create_user(phone_number="+97455519917")
    shopper.prescriptions.create(profile_name="Sara's", right_sphere=Decimal("-1.00"), left_sphere=Decimal("-1.25"))
    url = f"{ADMIN}/customers/{shopper.pk}"
    for role in ("customer_support", "order_manager", "finance_manager"):
        assert [list(row) for row in staff(role).get(url).json()["prescriptions"]] == [["created_at"]]
    assert not AuditLog.objects.filter(action_code="prescription.opened").exists()
    seen = staff("super_admin").get(url).json()["prescriptions"]
    assert seen[0]["profile_name"] == "Sara's" and seen[0]["right_sphere"] == -1.0
    assert AuditLog.objects.get(action_code="prescription.opened").entity_id == shopper.pk


def test_two_cancels_at_once_make_one_refund_and_a_refund_is_paid_once(api: APIClient):
    """BUG-API-02/03: racing taps each read the order (or the refund) before the other wrote, so one payment got four
    refunds, each paid out. Both copies here are read before the first write, as the racing requests did."""
    order, _ = card_order(api)
    stale = Order.objects.get(pk=order.pk)
    services.cancel(order, reason="QA")
    with pytest.raises(ApiError):
        services.cancel(stale, reason="QA")
    refund = Refund.objects.get(order=order)
    copy = Refund.objects.get(pk=refund.pk)
    issue_refund(refund)
    with pytest.raises(ApiError) as twice:
        issue_refund(copy)
    assert twice.value.code == "refund_not_open"
    extra = Refund.objects.create(
        payment=refund.payment, order=order, refund_to="original", refund_amount=Decimal("1"), refund_reason="QA"
    )
    with pytest.raises(ApiError) as too_much:
        issue_refund(extra)
    assert too_much.value.code == "refund_too_much"


def test_a_large_return_refund_waits_for_a_second_person(api: APIClient):
    """BUG-API-04: refunding a return sent the money at once, whatever the amount: one person paid out 596 alone."""
    StoreSetting.objects.create(setting_key="second_approval_from", setting_value=1)
    order, token = card_order(api)
    delivered(order)
    url = f"{ADMIN}/returns/{ask_return(api, order, token)}"
    manager = staff("order_manager")
    manager.post(f"{url}/approve")
    item = manager.get(url).json()["items"][0]
    manager.post(f"{url}/receive", {"items": [{"id": item["id"], "item_condition": "unopened"}]}, format="json")
    finance, other = staff("finance_manager", "asker@example.com"), staff("finance_manager", "other@example.com")
    (refund,) = finance.post(f"{url}/refund").json()["refunds"]
    assert refund["refund_status"] == "requested"
    assert finance.post(f"{ADMIN}/refunds/{refund['id']}/issue").status_code == 409
    assert other.post(f"{ADMIN}/refunds/{refund['id']}/issue").json()["refund_status"] == "succeeded"


def test_an_order_never_paid_gives_its_use_of_a_code_back(api: APIClient):
    """BUG-API-06: a declined card, a cancel or an expired hold used up a one-time code for good."""
    promotion = Promotion.objects.create(promotion_name="Ten off", promotion_type="fixed_amount", discount_value=10)
    Coupon.objects.create(promotion=promotion, coupon_code="ONCE10", usage_limit_total=1)
    token = guest_with_bag(api, 1)
    api.post("/api/v1/store/cart/coupon", {"coupon_code": "ONCE10"}, format="json", HTTP_X_CART_TOKEN=token)
    first = Order.objects.get(order_number=place(api, token).json()["order_number"])
    services.mark_payment_failed(first)
    again = guest_with_bag(api, 1)
    used = api.post("/api/v1/store/cart/coupon", {"coupon_code": "ONCE10"}, format="json", HTTP_X_CART_TOKEN=again)
    assert used.status_code == 200, used.json()


def test_an_order_a_code_makes_free_goes_straight_to_packing(api: APIClient):
    """BUG-API-07: with nothing to pay and no gift card or wallet, the order waited for a card payment of 0, which
    the database refused (500), and stayed stuck."""
    promotion = Promotion.objects.create(promotion_name="On us", promotion_type="percentage", discount_value=100)
    Coupon.objects.create(promotion=promotion, coupon_code="FREE100")
    token = guest_with_bag(api, 1)
    api.post("/api/v1/store/cart/coupon", {"coupon_code": "FREE100"}, format="json", HTTP_X_CART_TOKEN=token)
    placed = place(api, token).json()
    order = Order.objects.get(order_number=placed["order_number"])
    assert (order.total_amount - order.shipping_amount, order.order_status) == (0, "processing")


def test_prices_are_whole_dirhams():
    """BUG-API-09: a price of 64.995 was saved and charged to the card as 64.995."""
    admin = staff("super_admin")
    bad = admin.patch(f"{ADMIN}/skus", {"sku_codes": [SKU], "price_amount": "64.995"}, format="json")
    assert bad.status_code == 400
    assert admin.patch(f"{ADMIN}/skus", {"sku_codes": [SKU], "price_amount": "64.99"}, format="json").status_code == 200


def test_credit_split_into_small_pieces_still_needs_a_second_person():
    """BUG-API-10: 4 credits of 499.99 went straight into one wallet; each was judged alone against the 500 limit."""
    shopper = User.objects.create_user(phone_number="+97455519918")
    finance = staff("finance_manager")
    url = f"{ADMIN}/customers/{shopper.pk}/wallet"
    assert finance.post(url, {"amount": "499.99", "note": "Sorry"}, format="json").status_code == 200
    assert finance.post(url, {"amount": "499.99", "note": "Sorry"}, format="json").status_code == 202  # waits


def test_closing_an_account_waits_for_an_order_on_its_way_and_the_export_holds_everything(api: APIClient):
    """BUG-API-13: closing the account blanked the delivery mobile and map pin of an order still to be delivered, and
    the data export left out points, reviews, returns, gift cards and more."""
    order, _ = card_order(api)
    user = User.objects.create_user(phone_number="+97455519919")
    Order.objects.filter(pk=order.pk).update(user=user)
    me = client_for(user)
    held = me.post("/api/v1/store/me/data-export").json()
    assert {"points", "reviews", "returns", "gift_cards", "glasses_prescriptions", "sign_in_methods"} <= set(held)
    closing = me.delete("/api/v1/store/me")
    assert closing.status_code == 409 and closing.json()["error"]["code"] == "order_on_its_way"


def test_boxes_arrived_saved_twice_puts_them_back_once(api: APIClient):
    """BUG-ADM-03: two saves at once each read the return as approved, so the box went back into stock twice."""
    from shipping import returns
    from shipping.models import Return

    order, token = card_order(api)
    delivered(order)
    number = ask_return(api, order, token)
    manager = staff("order_manager")
    manager.post(f"{ADMIN}/returns/{number}/approve")
    item = manager.get(f"{ADMIN}/returns/{number}").json()["items"][0]["id"]
    first, second = Return.objects.get(return_number=number), Return.objects.get(return_number=number)
    returns.receive(first, {item: "unopened"})
    with pytest.raises(ApiError):
        returns.receive(second, {item: "unopened"})


def test_a_frames_strongest_power_is_a_real_power():
    """BUG-ADM-07: -4, 0 and 1000 were saved; the shop then refused every prescription "up to ±-4.00"."""
    from catalog.models import Brand
    from catalog.tests.test_categories import category, switch

    owner = staff("super_admin")
    switch(owner, "glasses", True)
    details = {"glasses_type": "optical", "frame_shape": "round", "rim_type": "full", "rx_ready": True}
    body = {"product_name": "Frame", "product_name_ar": "منتج", "category_id": category("glasses").pk}
    body["brand_id"] = Brand.objects.get().pk
    for n, power in enumerate(("-4", "0", "1000", "2.13", "8")):
        made = owner.post(
            f"{ADMIN}/products",
            {**body, "product_slug": f"frame-{n}", "attributes": {**details, "rx_max_power": power}},
            format="json",
        )
        assert made.status_code == (201 if power == "8" else 400), (power, made.json())


def test_codes_are_latin_and_a_shopper_typing_arabic_digits_still_gets_the_code(api: APIClient):
    """BUG-ADM-08: EID٢٥ was a different code from EID25, so a shopper on an Arabic keyboard was told "not valid"."""  # noqa: RUF002
    promotion = Promotion.objects.create(promotion_name="Eid", promotion_type="fixed_amount", discount_value=10)
    url = f"{ADMIN}/promotions/{promotion.pk}/coupons"
    admin = staff("super_admin")
    assert admin.post(url, {"coupon_code": "EID٢٥"}, format="json").status_code == 400  # noqa: RUF001
    assert admin.post(url, {"coupon_code": "خصم10"}, format="json").status_code == 400
    assert admin.post(url, {"coupon_code": "EID25"}, format="json").status_code == 201
    token = guest_with_bag(api, 1)
    typed = api.post("/api/v1/store/cart/coupon", {"coupon_code": "eid٢٥"}, format="json", HTTP_X_CART_TOKEN=token)  # noqa: RUF001
    assert typed.status_code == 200, typed.json()


def test_settings_refuse_nan_and_a_smallest_top_up_above_the_largest():
    """BUG-ADM-11: "NaN" crashed the save (500); a smallest top-up of 2000 with a largest of 100 was saved."""
    admin = staff("super_admin")
    assert admin.put(f"{ADMIN}/settings/cod_max_order_amount", {"value": "NaN"}, format="json").status_code == 400
    assert admin.put(f"{ADMIN}/settings/wallet_top_up_min", {"value": 2000}, format="json").status_code == 400
    assert admin.put(f"{ADMIN}/settings/wallet_top_up_min", {"value": 100}, format="json").status_code == 200


def test_banners_take_only_pictures_uploaded_to_primzee():
    """BUG-ADM-12: any address was saved; the shop only shows pictures from its own uploads, so they came out broken."""
    editor = staff("super_admin")
    banner = {"placement_code": "home_hero", "banner_title": "Eid"}
    for url in ("javascript:alert(1)", "https://other.example.com/w.jpg"):
        assert editor.post(f"{ADMIN}/banners", {**banner, "image_url": url}, format="json").status_code == 400
    ours = editor.post(f"{ADMIN}/banners", {**banner, "image_url": "http://testserver/media/w.jpg"}, format="json")
    assert ours.status_code == 201, ours.json()


def test_the_books_vs_records_check_names_the_account_in_arabic():
    """BUG-ADM-13: "Gift cards outstanding" stayed English inside the Arabic sentence."""
    GiftCard.objects.create(  # the books never heard of this card: books 0, records 50
        code="PRZG-QA-13",
        initial_amount=50,
        balance_amount=50,
        card_status="active",
        purchaser_name="A",
        purchaser_email="a@example.com",
        recipient_name="B",
        recipient_email="b@example.com",
        send_on=timezone.localdate(),
    )
    checks = staff("finance_manager").get(f"{ADMIN}/accounts/overview", HTTP_ACCEPT_LANGUAGE="ar").json()
    detail = next(c for c in checks["checks"] if c["code"] == "records_match")["detail"]
    assert detail.startswith("أرصدة بطاقات الهدايا القائمة"), detail


def test_top_ups_started_but_not_yet_paid_count_toward_the_limits(api: APIClient):
    """BUG-WEB-01: three tabs each started a QAR 1,000 top-up before any was paid; all three passed the daily 1,000."""
    StoreSetting.objects.create(setting_key="wallet_top_ups_enabled", setting_value=True)
    user, client = shopper("+97455519921")
    body = {"amount": "1000", "payment_method": "card", "return_url": "http://localhost:3000/en/account"}
    first = client.post("/api/v1/store/me/wallet/top-ups", body, format="json")
    assert first.status_code == 201, first.json()
    second = client.post("/api/v1/store/me/wallet/top-ups", body, format="json")
    assert second.status_code == 400 and second.json()["error"]["code"] == "top_up_unavailable"
    Payment.objects.filter(wallet_lot__user=user).update(payment_status="failed")  # declined: no longer on its way
    assert client.post("/api/v1/store/me/wallet/top-ups", body, format="json").status_code == 201


@pytest.mark.django_db(transaction=True)
def test_a_double_tap_on_send_return_request_makes_one_return(api: APIClient):
    """BUG-WEB-02: two requests at once both counted 0 boxes already returned, so one box got two returns."""
    _catalogue()
    order, _token = card_order(api)
    delivered(order)
    line = order.items.get()

    def ask() -> str:
        try:
            services.request_return(Order.objects.get(pk=order.pk), [(line.sku_code, line.quantity)], "Wrong shade")
            return "made"
        except ApiError:
            return "refused"

    assert sorted(_at_once(ask)) == ["made", "refused"]


@pytest.mark.django_db(transaction=True)
def test_a_one_use_code_is_used_once_when_two_shoppers_check_out_together():
    """BUG-API-05: a code limited to one use was redeemed by two shoppers checking out at the same moment."""
    _catalogue()
    promotion = Promotion.objects.create(promotion_name="Ten off", promotion_type="fixed_amount", discount_value=10)
    Coupon.objects.create(promotion=promotion, coupon_code="ONCE10", usage_limit_total=1)
    tokens = [guest_with_bag(APIClient(), 1) for _ in range(2)]
    for token in tokens:
        APIClient().post("/api/v1/store/cart/coupon", {"coupon_code": "ONCE10"}, format="json", HTTP_X_CART_TOKEN=token)
    assert sorted(_at_once(lambda: place(APIClient(), tokens.pop()).status_code)) == [201, 400]


@pytest.mark.django_db(transaction=True)
def test_two_take_aways_at_once_never_leave_points_below_zero():
    """BUG-ADM-06: two "take away points" at the same moment left the customer at -100 points."""
    shopper = User.objects.create_user(email="qa-points@example.com")
    points = f"{ADMIN}/customers/{shopper.pk}/points"
    staff("super_admin").post(points, {"points": 100, "note": "Goodwill"}, format="json")
    admin = User.objects.get(email="super_admin@example.com")
    take = {"points": -100, "note": "Correction"}
    assert sorted(_at_once(lambda: client_for(admin).post(points, take, format="json").status_code)) == [200, 400]


def test_a_declined_gift_card_says_so_at_once(api: APIClient):
    """BUG-WEB-08: the thanks page said "Confirming your payment…" for half a minute after the bank said no."""
    shopper_, buyer = member("+97455519923")
    token = buyer.post("/api/v1/store/gift-cards", GIFT, format="json").json()["purchase_token"]
    status = lambda: buyer.get(f"/api/v1/store/gift-cards/purchases/{token}").json()  # noqa: E731
    assert status()["failed"] is False
    assert (
        webhook(api, GiftCard.objects.get(purchaser_user=shopper_).purchase_payments.get(), "failed").status_code == 200
    )
    assert status()["failed"] is True


def test_the_arabic_order_page_names_the_lenses_in_arabic(api: APIClient):
    """BUG-WEB-18: the bag said "ضباب الفضة الماسي", the order page "Diamond Silver Mist"."""
    order, token = card_order(api)
    variant = order.items.get().sku.variant
    variant.variant_name_ar = "رمادي فضي"
    variant.save(update_fields=["variant_name_ar"])
    url = f"/api/v1/store/orders/{order.order_number}"
    english = api.get(url, HTTP_X_ORDER_TOKEN=token).json()["items"][0]
    arabic = api.get(url, HTTP_X_ORDER_TOKEN=token, HTTP_ACCEPT_LANGUAGE="ar").json()["items"][0]
    assert english["variant_name"] == order.items.get().variant_name  # English keeps the name at purchase
    assert arabic["variant_name"] == "رمادي فضي"
