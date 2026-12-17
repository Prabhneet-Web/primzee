"""Bugs found by the second 2026-12-17 test round (docs/qa/r2-2026-12-17/), each kept fixed here."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.db.models import F
from django.utils import timezone
from rest_framework.test import APIClient

from administration.models import StoreSetting
from administration.tests.test_admin_orders import client_for, staff
from administration.tests.test_admin_returns import ADMIN, ask_return, card_order, delivered
from administration.tests.test_qa_2026_12_17 import _at_once, _catalogue
from catalog.models import Category
from core.errors import ApiError
from identity import services as identity
from identity import twostep
from identity.models import Role, User
from orders import services as orders
from orders.models import Order
from orders.tests.test_orders import guest_with_bag, place
from payments.models import Payment, Refund
from shopping.models import PointsEntry
from shopping.rewards import _add_months, expires_on
from wallet import services as wallet
from wallet.models import WalletLot
from wallet.tests.test_wallet import shopper

pytestmark = pytest.mark.django_db


@pytest.fixture
def whatsapp(settings, monkeypatch):
    settings.WHATSAPP_TOKEN = "test-token"
    sent: list[str] = []
    monkeypatch.setattr(identity, "send_whatsapp_code", lambda phone, code: sent.append(code))
    return sent


@pytest.mark.django_db(transaction=True)
def test_place_order_sent_twice_at_once_makes_one_order():
    """API2-01: requests waiting on the bag's lock read it after the first had ordered it, and ordered it again."""
    _catalogue()
    token = guest_with_bag(APIClient(), 2)
    keys = iter(["00000000-0000-0000-0000-0000000000b1", "00000000-0000-0000-0000-0000000000b2"])
    codes = _at_once(lambda: place(APIClient(), token, key=next(keys)).status_code)
    assert sorted(codes) == [201, 400] and Order.objects.count() == 1


@pytest.mark.django_db(transaction=True)
def test_goodwill_sent_in_pieces_at_once_still_needs_a_second_person():
    """API2-02: 4 x 499 sent together each summed "today" before any was saved, and all went in."""
    customer = User.objects.create_user(phone_number="+97455519931")
    staff("finance_manager")
    finance = User.objects.get(email="finance_manager@example.com")
    url = f"{ADMIN}/customers/{customer.pk}/wallet"
    codes = _at_once(
        lambda: client_for(finance).post(url, {"amount": "499", "note": "Sorry"}, format="json").status_code
    )
    assert sorted(codes) == [200, 202]


def test_only_wallet_staff_make_wallet_credit_codes_below_the_second_person_limit_and_wallets_stay_capped():
    """API2-03: an Operations Manager (no wallet permission) made a 999,999,999 credit code anyone could redeem."""
    body = {"promotion_name": "Gift", "promotion_type": "wallet_credit", "discount_value": "100"}
    ops = staff("operations_manager")
    refused = ops.post(f"{ADMIN}/promotions", body, format="json")
    assert refused.status_code == 403 and refused.json()["error"]["code"] == "wallet_permission"
    owner = staff("super_admin")
    assert owner.post(f"{ADMIN}/promotions", {**body, "discount_value": "500"}, format="json").status_code == 400
    made = owner.post(f"{ADMIN}/promotions", body, format="json").json()
    assert (
        ops.post(f"{ADMIN}/promotions/{made['id']}/coupons", {"coupon_code": "GIFT100"}, format="json").status_code
        == 403
    )
    assert (
        owner.post(f"{ADMIN}/promotions/{made['id']}/coupons", {"coupon_code": "GIFT100"}, format="json").status_code
        == 201
    )
    StoreSetting.objects.create(setting_key="wallet_max_balance", setting_value=150)
    user, client = shopper("+97455519932")
    wallet.credit(user, "goodwill", Decimal("60"))
    full = client.post("/api/v1/store/me/wallet/redeem", {"code": "GIFT100"}, format="json")
    assert full.status_code == 400 and full.json()["error"]["code"] == "code_unavailable"
    assert wallet.balance(user) == Decimal("60")


def test_a_top_up_paid_late_never_takes_the_wallet_past_its_limits():
    """API2-04: a top-up page older than the card hold stopped counting, so six 1,000 top-ups were each paid."""
    StoreSetting.objects.create(setting_key="wallet_top_ups_enabled", setting_value=True)
    user, client = shopper("+97455519933")
    body = {"amount": "1000", "payment_method": "card", "return_url": "http://localhost:3000/en/account"}
    assert client.post("/api/v1/store/me/wallet/top-ups", body, format="json").status_code == 201
    Payment.objects.filter(wallet_lot__user=user).update(created_at=timezone.now() - timedelta(hours=1))
    assert client.post("/api/v1/store/me/wallet/top-ups", body, format="json").status_code == 201  # the old page lapsed
    Payment.objects.filter(wallet_lot__user=user).update(payment_status="captured", captured_at=timezone.now())
    for lot in WalletLot.objects.filter(user=user).order_by("pk"):
        wallet.activate_top_up(lot)
    assert wallet.balance(user) == Decimal("1000")  # the day's limit
    (late,) = Refund.objects.filter(refund_reason="wallet top-up over the limit")
    assert (
        late.refund_amount == Decimal("1000")
        and WalletLot.objects.get(top_up_payments=late.payment).lot_status == "closed"
    )


def test_points_used_on_a_cancelled_order_dont_restart_the_expiry_clock(api: APIClient):
    """API2-05: placing an order with points and cancelling it kept the points for another 12 months."""
    user = User.objects.create_user(phone_number="+97455519934")
    earned = PointsEntry.objects.create(user=user, points=300, entry_type="adjusted", note="Welcome")
    long_ago = timezone.now() - timedelta(days=400)
    PointsEntry.objects.filter(pk=earned.pk).update(created_at=long_ago)
    before = expires_on(user)
    order = Order.objects.get(order_number=place(api, guest_with_bag(api)).json()["order_number"])
    PointsEntry.objects.create(user=user, points=-250, entry_type="redeemed", order=order)
    PointsEntry.objects.create(user=user, points=250, entry_type="restored", order=order)
    assert expires_on(user) == before == _add_months(timezone.localdate(long_ago), 12)


def test_staff_never_sign_in_by_whatsapp_code_or_take_a_phone_in_the_shop(whatsapp):
    """API2-06: a staff account with a phone signed in by WhatsApp code alone, past its two-step sign-in."""
    member = User.objects.create_user(email="fin@example.com", password="x" * 12, is_staff=True)
    member.phone_number = "+97455519935"
    member.save()
    identity.request_otp("+97455519935")
    with pytest.raises(ApiError) as refused:
        identity.verify_otp("+97455519935", whatsapp[-1])
    assert refused.value.code == "staff_account"
    reply = client_for(member).post(
        "/api/v1/store/me/phone/verify", {"phone_number": "55519936", "code": "123456"}, format="json"
    )
    assert reply.status_code == 400 and reply.json()["error"]["code"] == "staff_account"


def test_an_email_typed_in_profile_never_joins_someone_elses_google_sign_in():
    """API2-07: a shopper typed another person's email; that person's Google sign-in then opened her account."""
    squatter = User.objects.create_user(phone_number="+97455519937", email="victim@example.com")
    claims = {"sub": "google-victim", "email": "victim@example.com", "email_verified": "true"}
    victim = identity.social_user("google", claims)
    assert victim.pk != squatter.pk and victim.email == "victim@example.com"
    squatter.refresh_from_db()
    assert squatter.email is None
    proved = User.objects.create_user(email="sara@example.com", email_verified_at=timezone.now())
    assert identity.social_user("google", {**claims, "sub": "google-sara", "email": "sara@example.com"}) == proved


def test_a_deeply_nested_body_is_a_400_not_a_crash(api: APIClient):
    """API2-09: a 5 KB body nested 800 deep gave a 500 on every JSON endpoint, signed in or not."""
    body = '{"a":' * 800 + "1" + "}" * 800
    reply = api.post("/api/v1/auth/otp/request", body, content_type="application/json")
    assert reply.status_code == 400


def test_a_line_returned_one_box_at_a_time_refunds_exactly_what_it_cost(api: APIClient):
    """API2-10: three single-box returns of a 3-box line refunded 0.01 more than the line cost."""
    placed = place(api, guest_with_bag(api, 3)).json()
    order, token = Order.objects.get(order_number=placed["order_number"]), placed["order_token"]
    Payment.objects.create(
        order=order,
        payment_provider="fake",
        payment_method="card",
        amount=order.total_amount,
        currency_code="QAR",
        payment_status="captured",
        idempotency_key="00000000-0000-0000-0000-0000000000b3",
        captured_at=timezone.now(),
    )
    order.items.update(discount_amount=Decimal("0.01"), line_total_amount=F("unit_price_amount") * 3 - Decimal("0.01"))
    cost = order.items.get().line_total_amount  # 404.99: a third of it isn't a whole dirham
    orders.mark_paid(order)
    delivered(order)
    manager, finance = staff("order_manager"), staff("finance_manager")
    for _box in range(3):
        url = f"{ADMIN}/returns/{ask_return(api, order, token, quantity=1)}"
        manager.post(f"{url}/approve")
        item = manager.get(url).json()["items"][0]
        manager.post(f"{url}/receive", {"items": [{"id": item["id"], "item_condition": "unopened"}]}, format="json")
        assert finance.post(f"{url}/refund").status_code == 200
    refunded = sum(r.refund_amount for r in Refund.objects.filter(order=order))
    assert refunded == cost


def test_changing_the_mobile_needs_the_current_one_and_a_new_number_is_not_the_wallet_check(whatsapp):
    """API2-11/12: an open session moved the account to another phone with a code to that phone alone, which also
    passed the wallet's "it's you"; a fresh sign-in code didn't pass it."""
    user, client = shopper("+97455519938")
    User.objects.filter(pk=user.pk).update(stepped_up_at=timezone.now() - timedelta(minutes=30))

    def prove(local: str):
        client.post("/api/v1/store/me/phone/request", {"phone_number": local}, format="json")
        return client.post(
            "/api/v1/store/me/phone/verify", {"phone_number": local, "code": whatsapp[-1]}, format="json"
        )

    moved = prove("55519939")
    assert moved.status_code == 403 and moved.json()["error"]["code"] == "confirm_current_number"
    assert prove("55519938").status_code == 200  # her own number first: it's her
    assert not wallet.needs_step_up(User.objects.get(pk=user.pk), Decimal("10000"))
    assert prove("55519939").status_code == 200
    assert User.objects.get(pk=user.pk).phone_number == "+97455519939"
    User.objects.filter(pk=user.pk).update(stepped_up_at=timezone.now() - timedelta(minutes=30))
    identity.request_otp("+97455519939")
    signed_in = identity.verify_otp("+97455519939", whatsapp[-1])
    assert not wallet.needs_step_up(signed_in, Decimal("10000"))  # the code just typed is the proof


def test_an_order_shows_its_returns_and_a_second_ask_says_how_many_are_left(api: APIClient):
    """WEB2-09: the order said nothing about a return, and asking again said "more boxes than you ordered"."""
    order, token = card_order(api)  # 2 boxes
    delivered(order)
    number = ask_return(api, order, token, quantity=1)
    url = f"/api/v1/store/orders/{order.order_number}"
    seen = api.get(url, HTTP_X_ORDER_TOKEN=token).json()
    line = seen["items"][0]["line_key"]
    assert seen["returns"] == [
        {"return_number": number, "return_status": "requested", "items": [{"line_key": line, "quantity": 1}]}
    ]
    again = {"items": [{"sku_code": line, "quantity": 2}], "reason": "Wrong shade", "unopened": True}
    refused = api.post(f"{url}/returns", again, format="json", HTTP_X_ORDER_TOKEN=token)
    assert refused.json()["error"]["message"] == "Some of these are already on a return. You can return up to 1 more."


# ------------------------------------------------------------------ Admin round (docs/qa/r2-2026-12-17/admin)


@pytest.mark.django_db(transaction=True)
def test_a_return_approved_twice_at_once_is_approved_once(api: APIClient):
    """ADM2-01: approvals (or an approval and a rejection) sent together all succeeded, each telling the shopper."""
    _catalogue()
    order, token = card_order(api)
    delivered(order)
    url = f"{ADMIN}/returns/{ask_return(api, order, token)}"
    staff("order_manager")
    manager = User.objects.get(email="order_manager@example.com")
    codes = _at_once(lambda: client_for(manager).post(f"{url}/approve").status_code)
    assert sorted(codes) == [200, 409]
    assert client_for(manager).post(f"{url}/reject", {"reason": "late"}, format="json").status_code == 409


def test_an_owner_cannot_strip_their_own_two_step_without_a_code():
    """ADM2-05: the owners' "reset someone's two-step" worked on themselves, with no code."""
    me = User.objects.create_user(email="owner-r2@example.com", password="x" * 12, is_staff=True)
    me.roles.add(Role.objects.get(role_code="super_admin"))
    User.objects.filter(pk=me.pk).update(totp_secret="JBSWY3DPEHPK3PXP", totp_enabled_at=timezone.now())
    refused = client_for(me).delete(f"{ADMIN}/staff/{me.pk}/two-step")
    assert refused.status_code == 409 and User.objects.get(pk=me.pk).totp_enabled_at is not None


def test_a_two_step_code_in_arabic_digits_is_read_and_odd_characters_never_crash():
    """ADM2-06: ١٢٣٤٥٦ crashed sign-in (500) in compare_digest."""
    secret, now = "JBSWY3DPEHPK3PXP", 1_800_000_000
    code = twostep._code(secret, now // twostep.STEP)
    arabic = code.translate(str.maketrans("0123456789", "٠١٢٣٤٥٦٧٨٩"))
    assert twostep.matching_step(secret, arabic, None, now) == now // twostep.STEP
    assert twostep.matching_step(secret, "é12345", None, now) is None


def test_list_searches_find_a_mobile_written_as_admin_shows_it(api: APIClient):
    """ADM2-09: "+974 5555 1234" and Arabic digits found nothing, though the header search found them."""
    number = card_order(api)[0].order_number
    phone = Order.objects.get(order_number=number).customer_phone[-8:]
    manager = staff("order_manager")
    for typed in (phone, f"+974 {phone[:4]} {phone[4:]}", phone.translate(str.maketrans("0123456789", "٠١٢٣٤٥٦٧٨٩"))):
        found = manager.get(f"{ADMIN}/orders", {"q": typed}).json()["results"]
        assert [o["order_number"] for o in found] == [number], typed


def test_a_live_category_keeps_its_arabic_name():
    """ADM2-11: a switched-on category's Arabic name could be blanked."""
    lenses = Category.objects.filter(is_active=True, parent_category=None).order_by("pk").first()
    assert lenses is not None
    owner = staff("super_admin")
    body = {"category_name": lenses.category_name, "category_name_ar": "  "}
    refused = owner.put(f"{ADMIN}/categories/{lenses.pk}", body, format="json")
    assert refused.status_code == 400 and "category_name_ar" in refused.json()["error"]["fields"]


def test_a_huge_wallet_credit_is_refused_not_a_crash():
    """ADM2-13: QAR 1,000,000,000 overflowed the column (500)."""
    user, _client = shopper("+97455550931")
    finance = staff("finance_manager", "huge@example.com")
    url = f"{ADMIN}/customers/{user.pk}/wallet"
    assert finance.post(url, {"amount": "1000000000", "note": "x"}, format="json").status_code == 400


def test_cash_credit_is_paid_back_only_with_a_bank_account_which_goes_once_the_transfer_is_done(api: APIClient):
    """API2-08: paying back credit from a cash refund made a bank refund with nowhere to send it."""
    from wallet.tests.test_wallet import _card_order_refunded_to_wallet

    user, _client, order, lot = _card_order_refunded_to_wallet("+97455550932", "5555 0932")
    Payment.objects.filter(order=order).update(payment_method="cash_on_delivery")
    finance = staff("finance_manager", "bank-back@example.com")
    seen = finance.get(f"{ADMIN}/customers/{user.pk}/wallet").json()
    assert next(x for x in seen["lots"] if x["id"] == lot.pk)["pays_back_by_bank"] is True
    url = f"{ADMIN}/wallet-lots/{lot.pk}/withdraw"
    assert finance.post(url).json()["error"]["code"] == "bank_details_needed"
    bad = {"refund_account_name": "Mariam", "refund_iban": "QA00 1234"}
    assert finance.post(url, bad, format="json").status_code == 400
    good = {"refund_account_name": "Mariam  Al Thani", "refund_iban": "QA58 DOHB 0000 1234 5678 90AB CDEF G"}
    assert finance.post(url, good, format="json").status_code == 200
    back = Refund.objects.get(paid_back_from=lot)
    listed = next(r for r in finance.get(f"{ADMIN}/refunds").json() if r["id"] == back.pk)
    assert listed["bank"]["name"] == "Mariam Al Thani" and listed["bank"]["iban"].startswith("QA58")
    done = finance.post(f"{ADMIN}/refunds/{back.pk}/confirm", {"provider_refund_reference": "TRF-1"}, format="json")
    assert done.status_code == 200
    back.refresh_from_db()
    assert (back.refund_account_name, back.refund_iban) == ("", "")
