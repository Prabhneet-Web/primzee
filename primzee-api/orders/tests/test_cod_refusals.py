"""Cash on delivery stops being offered to a phone that refused too many cash deliveries; staff see the count."""

import pytest
from django.utils import timezone

from administration.models import StoreSetting
from administration.tests.test_admin_orders import client_for, staff
from identity.models import User
from orders.models import Order
from orders.tests.test_orders import guest_with_bag, place
from shopping.pricing import cod_refusals, cod_refused_too_often

pytestmark = pytest.mark.django_db
PHONE = "+97455551234"


def _cod(shopper) -> Order:
    placed = place(shopper, guest_with_bag(shopper, 1), payment_method="cash_on_delivery")
    assert placed.status_code == 201, placed.json()
    return Order.objects.get(order_number=placed.json()["order_number"])


def _refused(admin, order: Order) -> None:
    """Packed, sent, and the customer wouldn't pay: it comes back."""
    url = f"/api/v1/admin/orders/{order.order_number}"
    line = admin.get(url).json()["items"][0]
    pick = {"order_item_id": line["id"], "lot_id": line["pickable_lots"][0]["id"], "quantity": line["quantity"]}
    assert admin.post(f"{url}/pack", {"picks": [pick]}, format="json").status_code == 200
    assert admin.post(f"{url}/ship", {"tracking_number": "AWB-R"}, format="json").status_code == 200
    assert admin.post(f"{url}/cancel", {"reason": "Customer refused"}, format="json").status_code == 200


def test_a_phone_that_refuses_cash_deliveries_pays_online_after_the_limit():
    shopper = client_for(User.objects.create_user(phone_number=PHONE, phone_verified_at=timezone.now()))
    admin = staff("order_manager", "cod-om@example.com")
    _refused(admin, _cod(shopper))
    assert cod_refusals(PHONE) == 1
    assert not cod_refused_too_often(PHONE)  # the default allows 2

    second = _cod(shopper)  # still offered
    assert admin.get(f"/api/v1/admin/orders/{second.order_number}").json()["cod_refusals"] == 1  # staff are warned

    StoreSetting.objects.create(setting_key="cod_max_refusals", setting_value=1)
    blocked = place(shopper, guest_with_bag(shopper, 1), payment_method="cash_on_delivery")
    assert blocked.status_code == 400 and blocked.json()["error"]["code"] == "cod_unavailable"
    by_card = place(shopper, guest_with_bag(shopper, 1), payment_method="card")
    assert by_card.status_code == 201  # paying online still works

    StoreSetting.objects.filter(setting_key="cod_max_refusals").update(setting_value=0)  # 0: never stop
    assert not cod_refused_too_often(PHONE)
