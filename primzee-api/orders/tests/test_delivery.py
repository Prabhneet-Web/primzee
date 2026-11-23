"""Pickup points and delivery windows: what checkout offers, and that placing an order checks it again."""

from datetime import date, time

import pytest

from administration.models import StoreSetting
from administration.store_settings import WEEKDAYS
from orders.models import Order
from orders.services import cancel
from orders.tests.test_orders import guest_with_bag, place
from shipping.models import DeliverySlot, PickupPoint, ShippingMethod

pytestmark = pytest.mark.django_db


def quote(api, token, method):
    response = api.post(
        "/api/v1/store/checkout/quote", {"shipping_method_code": method}, format="json", HTTP_X_CART_TOKEN=token
    )
    assert response.status_code == 200, response.json()
    return response.json()


@pytest.fixture
def pickup():
    ShippingMethod.objects.create(
        method_code="pickup",
        method_name="Collect from our studio",
        carrier_code="pickup",
        estimated_days_min=0,
        estimated_days_max=1,
    )


def test_pickup_needs_a_point_and_snapshots_it(api, pickup):
    token = guest_with_bag(api)
    assert "pickup" not in [o["method_code"] for o in quote(api, token, "pickup")["shipping_options"]]  # no point yet

    point = PickupPoint.objects.create(point_name="PRIMZEE Studio", address_text="Place Vendôme, Lusail", city="Lusail")
    offered = quote(api, token, "pickup")
    assert offered["shipping_method_code"] == "pickup"
    assert [p["point_name"] for p in offered["pickup_points"]] == ["PRIMZEE Studio"]
    assert offered["delivery_days"] == []

    no_city = {"city": "", "zone_number": "", "street_number": "", "building_number": ""}
    missing = place(api, token, shipping_method_code="pickup", **no_city)
    assert missing.status_code == 400 and missing.json()["error"]["code"] == "pickup_point_required"
    placed = place(api, token, shipping_method_code="pickup", pickup_point_id=point.pk, **no_city)
    assert placed.status_code == 201, placed.json()
    order = placed.json()
    assert order["pickup_point"]["point_name"] == "PRIMZEE Studio"
    assert order["shipping_address"]["address_line"] == "PRIMZEE Studio, Place Vendôme, Lusail"
    assert order["shipping_address"]["city"] == "Lusail"


def test_delivery_windows_fill_up_and_free_again(api):
    ShippingMethod.objects.create(
        method_code="next_day",
        method_name="Next day (Doha)",
        carrier_code="primzee",
        estimated_days_min=1,
        estimated_days_max=1,
    )
    morning = DeliverySlot.objects.create(
        slot_label="Morning", start_time=time(9), end_time=time(12), capacity_per_day=1
    )
    DeliverySlot.objects.create(slot_label="Evening", start_time=time(16), end_time=time(21))
    token = guest_with_bag(api, quantity=1)
    days = quote(api, token, "next_day")["delivery_days"]
    assert len(days) == 7 and [s["slot_label"] for s in days[0]["slots"]] == ["Morning", "Evening"]
    assert all(s["available"] for d in days for s in d["slots"])
    first = days[0]["date"]

    missing = place(api, token, shipping_method_code="next_day")
    assert missing.status_code == 400 and missing.json()["error"]["code"] == "delivery_window_required"
    booked = place(api, token, shipping_method_code="next_day", delivery_date=first, delivery_slot_id=morning.pk)
    assert booked.status_code == 201, booked.json()
    assert booked.json()["delivery_window"] == "Morning" and booked.json()["delivery_date"] == first

    token = guest_with_bag(api, quantity=1)
    full = place(api, token, shipping_method_code="next_day", delivery_date=first, delivery_slot_id=morning.pk)
    assert full.status_code == 409 and full.json()["error"]["code"] == "delivery_window_full"
    assert quote(api, token, "next_day")["delivery_days"][0]["slots"][0]["available"] is False

    cancel(Order.objects.get(order_number=booked.json()["order_number"]), reason="changed my mind")
    assert quote(api, token, "next_day")["delivery_days"][0]["slots"][0]["available"] is True  # the place is free

    # A closed weekday isn't offered at all.
    StoreSetting.objects.create(
        setting_key="delivery_closed_days", setting_value=[WEEKDAYS[date.fromisoformat(first).weekday()]]
    )
    assert first not in [d["date"] for d in quote(api, token, "next_day")["delivery_days"]]


def test_carrier_deliveries_take_no_window(api):
    DeliverySlot.objects.create(slot_label="Morning", start_time=time(9), end_time=time(12))
    token = guest_with_bag(api, quantity=1)
    assert quote(api, token, "standard")["delivery_days"] == []  # Aramex can't promise a time
    assert place(api, token).status_code == 201
