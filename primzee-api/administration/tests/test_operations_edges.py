"""Edge cases for returns (R7), fulfilment and stock (R5, R8) and payments (R4), from docs/qa/test-scenarios.md."""

import json
import threading
import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient

from administration.tests.test_admin_orders import cod_order, staff
from administration.tests.test_admin_returns import ADMIN, card_order, delivered
from inventory.models import InventoryLot
from inventory.services import sellable_from
from orders.models import Order
from payments.gateways import fake_sign
from payments.models import Payment, PaymentEvent, Refund
from shipping.models import Return, Shipment

pytestmark = pytest.mark.django_db
D = Decimal


def ask(api, order: Order, token: str, quantity: int = 1, **extra):
    body = {"items": [{"sku_code": order.items.get().sku_code, "quantity": quantity}], "unopened": True, **extra}
    return api.post(f"/api/v1/store/orders/{order.order_number}/returns", body, format="json", HTTP_X_ORDER_TOKEN=token)


def settle(number: str) -> None:
    """Approve, receive unopened and refund a return through the admin."""
    manager, finance = staff("order_manager", f"om-{number}@example.com"), staff("finance_manager", f"f-{number}@x.com")
    url = f"{ADMIN}/returns/{number}"
    assert manager.post(f"{url}/approve").status_code == 200
    item = manager.get(url).json()["items"][0]
    manager.post(f"{url}/receive", {"items": [{"id": item["id"], "item_condition": "unopened"}]}, format="json")
    assert finance.post(f"{url}/refund").status_code == 200


# ------------------------------------------------------------------ returns (R7)


def test_r7_01_the_return_window_ends_to_the_minute(api):
    from accounting.tests.test_analytics import deliver

    window, admin = timedelta(days=14), staff("super_admin", "window@example.com")  # 14: the store default
    inside, token_in = card_order(api)
    deliver(admin, inside)
    Shipment.objects.filter(order=inside).update(delivered_at=timezone.now() - window + timedelta(minutes=1))
    assert ask(api, inside, token_in).status_code == 201
    Payment.objects.filter(order=inside).update(idempotency_key=uuid.uuid4())  # card_order reuses one key
    late, token_late = card_order(APIClient())
    deliver(admin, late)
    Shipment.objects.filter(order=late).update(delivered_at=timezone.now() - window - timedelta(minutes=1))
    refused = ask(api, late, token_late)
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "return_window_closed"


def test_r7_02_the_rest_of_an_order_can_come_back_after_a_first_return(api):
    order, token = card_order(api)  # 2 boxes
    delivered(order)
    first = ask(api, order, token, quantity=1)
    assert first.status_code == 201
    settle(first.json()["return_number"])
    order.refresh_from_db()
    second = ask(api, order, token, quantity=1)  # the other unopened box, still inside the window
    assert second.status_code == 201, second.json()
    assert ask(api, order, token, quantity=1).status_code in (400, 409)  # nothing left to return


def test_r7_02b_with_every_box_on_a_return_the_order_stops_offering_one(api):
    order, token = card_order(api)  # 2 boxes
    delivered(order)

    def offered() -> bool:
        detail = api.get(f"/api/v1/store/orders/{order.order_number}", HTTP_X_ORDER_TOKEN=token)
        return detail.json()["can_return"]

    first = ask(api, order, token, quantity=1)
    assert first.status_code == 201 and offered()  # one box still at home
    assert ask(api, order, token, quantity=1).status_code == 201
    assert not offered()  # the shop showed the form, then refused it ("more boxes than you ordered")
    manager = staff("order_manager", "r7-02b@example.com")
    url = f"{ADMIN}/returns/{first.json()['return_number']}/reject"
    assert manager.post(url, {"reason": "Boxes were opened"}, format="json").status_code == 200
    assert offered()  # a rejected return gives its box back


def test_r7_03_an_order_not_yet_delivered_cannot_be_returned(api):
    order, token = card_order(api)
    refused = ask(api, order, token)
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "return_window_closed"


def test_r7_04_a_guest_asking_for_wallet_credit_gets_the_original_payment_back(api):
    order, token = card_order(api)  # a guest: no account, no wallet
    delivered(order)
    made = ask(api, order, token, refund_to="wallet")
    assert made.status_code == 201
    assert Return.objects.get(return_number=made.json()["return_number"]).refund_to == "original"


def test_r7_05_an_unknown_reason_is_refused(api):
    order, token = card_order(api)
    delivered(order)
    refused = ask(api, order, token, reason_code="because")
    assert refused.status_code == 400 and "reason_code" in refused.json()["error"]["fields"]


# ------------------------------------------------------------------ fulfilment and stock (R5, R8)


def test_r8_01_steps_cannot_be_skipped():
    order = cod_order()  # to pack
    admin = staff("super_admin", "steps@example.com")
    url = f"{ADMIN}/orders/{order.order_number}"
    for step in ("ship", "deliver"):
        refused = admin.post(f"{url}/{step}", {}, format="json")
        assert refused.status_code == 409, (step, refused.json())
    order.refresh_from_db()
    assert order.order_status == "processing"


def test_r5_02_r5_06_packing_takes_only_this_lines_sellable_lots_and_never_more_than_ordered():
    order = cod_order(quantity=2)
    admin = staff("super_admin", "pack@example.com")
    url = f"{ADMIN}/orders/{order.order_number}"
    line = admin.get(url).json()["items"][0]
    good = line["pickable_lots"][0]["id"]
    other_sku_lot = InventoryLot.objects.exclude(inventory_item__sku_id=order.items.get().sku_id).first()
    assert other_sku_lot is not None

    def pack(lot_id, quantity):
        pick = {"order_item_id": line["id"], "lot_id": lot_id, "quantity": quantity}
        return admin.post(f"{url}/pack", {"picks": [pick]}, format="json")

    assert pack(other_sku_lot.pk, 2).status_code in (400, 409)  # another shade's or power's lot
    assert pack(good, 3).status_code in (400, 409)  # more than ordered
    InventoryLot.objects.filter(pk=good).update(expiry_date=sellable_from() - timedelta(days=1))
    assert good not in [lot["id"] for lot in admin.get(url).json()["items"][0]["pickable_lots"]]
    assert pack(good, 2).status_code in (400, 409)  # too close to expiry to send
    order.refresh_from_db()
    assert order.order_status == "processing"


def test_r5_05_stock_cannot_be_adjusted_below_what_is_there():
    lot = InventoryLot.objects.filter(quantity_on_hand__gt=0).first()
    assert lot is not None
    admin = staff("super_admin", "adjust@example.com")
    reasons = admin.get(f"{ADMIN}/inventory/adjustments").json()
    reason = reasons[0]["value"] if isinstance(reasons, list) and reasons else "count"
    body = {"lot_id": lot.pk, "quantity_delta": -(lot.quantity_on_hand + 1), "reason": reason, "note": "count"}
    refused = admin.post(f"{ADMIN}/inventory/adjustments", body, format="json")
    assert refused.status_code in (400, 409), refused.json()
    assert refused.json()["error"]["message"]
    lot.refresh_from_db()
    assert lot.quantity_on_hand >= 0


# ------------------------------------------------------------------ payments (R4)


def test_r4_04_an_event_for_an_unknown_payment_changes_nothing(api):
    before = (Order.objects.count(), Payment.objects.count())
    body = json.dumps({"id": "evt_unknown", "type": "payment.captured", "reference": "fake_no_such_payment"}).encode()
    response = api.post(
        "/api/v1/webhooks/payments/fake", body, content_type="application/json", HTTP_X_FAKE_SIGNATURE=fake_sign(body)
    )
    assert response.status_code in (200, 202, 204)
    assert (Order.objects.count(), Payment.objects.count()) == before
    assert PaymentEvent.objects.filter(provider_event_id="evt_unknown").exists()  # kept for investigation


def test_r4_06_a_paid_order_cannot_start_another_payment(api):
    order, token = card_order(api)  # paid by card
    again = api.post(
        f"/api/v1/store/orders/{order.order_number}/payments",
        {"payment_method": "card", "return_url": "http://localhost:3000/en/order/x"},
        format="json",
        HTTP_X_ORDER_TOKEN=token,
    )
    assert again.status_code == 409 and again.json()["error"]["code"] == "not_payable"


@pytest.mark.django_db(transaction=True)
def test_r4_05_two_refunds_at_once_never_give_back_more_than_a_payment_took():
    """Two returns on one order refunded by two people at the same moment: together they must not take more from
    one payment than it captured."""
    from django.core.management import call_command
    from django.test import override_settings

    with override_settings(DEBUG=True):
        call_command("seed_demo", stdout=open("/dev/null", "w"))  # noqa: SIM115 (transactional tests start empty)
    api = APIClient()
    order, token = card_order(api)  # 2 boxes, one card payment
    delivered(order)
    numbers = []
    for _ in range(2):
        made = ask(api, order, token, quantity=1)
        assert made.status_code == 201, made.json()
        numbers.append(made.json()["return_number"])
    manager = staff("order_manager", "race-om@example.com")
    for number in numbers:
        url = f"{ADMIN}/returns/{number}"
        manager.post(f"{url}/approve")
        item = manager.get(url).json()["items"][0]
        manager.post(f"{url}/receive", {"items": [{"id": item["id"], "item_condition": "unopened"}]}, format="json")
    # The card paid for both boxes; take most of it back first so one more box is all that's left on it.
    card = Payment.objects.get(order=order, payment_method="card")
    Refund.objects.create(
        payment=card,
        order=order,
        refund_amount=card.amount - D("135"),
        refund_reason="earlier",
        refund_status="succeeded",
    )
    barrier, codes, errors = threading.Barrier(2), [], []
    people = [staff("finance_manager", f"race-{i}@example.com") for i in range(2)]  # made before the race

    def refund(number, person):
        barrier.wait()
        try:
            codes.append(person.post(f"{ADMIN}/returns/{number}/refund").status_code)
        except Exception as error:
            errors.append(repr(error))
        finally:
            connection.close()

    threads = [threading.Thread(target=refund, args=(n, p)) for n, p in zip(numbers, people, strict=True)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    taken = sum(r.refund_amount for r in Refund.objects.filter(payment=card).exclude(refund_status="failed"))
    assert not errors and sorted(codes) == [200, 200], (errors, codes)  # both answered, neither crashed
    assert taken == card.amount  # the card gave back exactly what it took: one box from it, the other elsewhere


def test_r8_01_an_order_still_waiting_for_its_card_payment_cannot_be_packed_or_sent(api):
    from orders.tests.test_orders import guest_with_bag, place

    placed = place(api, guest_with_bag(api))
    order = Order.objects.get(order_number=placed.json()["order_number"])
    assert order.order_status == "pending_payment"
    admin = staff("super_admin", "unpaid@example.com")
    url = f"{ADMIN}/orders/{order.order_number}"
    line = admin.get(url).json()["items"][0]
    lot = InventoryLot.objects.filter(inventory_item__sku_id=order.items.get().sku_id).first()
    pick = {"order_item_id": line["id"], "lot_id": lot.pk if lot else 999999, "quantity": line["quantity"]}
    assert admin.post(f"{url}/pack", {"picks": [pick]}, format="json").status_code == 409
    assert admin.post(f"{url}/ship", {}, format="json").status_code == 409
    order.refresh_from_db()
    assert order.order_status == "pending_payment"


@pytest.mark.parametrize(
    ("quantity", "expiry_days"),
    [(0, 700), (-3, 700), (12, -1)],  # nothing, fewer than nothing, already expired
)
def test_r5_04_receiving_nothing_or_out_of_date_stock_is_refused(quantity, expiry_days):
    from catalog.models import Sku
    from orders.tests.test_orders import SKU

    keeper = staff("inventory_manager", f"keeper{quantity}{expiry_days}@example.com")
    before = InventoryLot.objects.count()
    expiry = (timezone.localdate() + timedelta(days=expiry_days)).isoformat()
    line = {
        "code": Sku.objects.get(sku_code=SKU).barcode,
        "quantity": quantity,
        "lot_number": "LX-BAD",
        "expiry_date": expiry,
    }
    refused = keeper.post(f"{ADMIN}/inventory/receipts", {"lines": [line]}, format="json")
    assert refused.status_code == 400 and refused.json()["error"]["message"], refused.json()
    assert InventoryLot.objects.count() == before
