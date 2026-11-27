"""Deliveries: one day's own-driver orders by time window, with the address, map pin, cash to collect and driver."""

from datetime import time
from decimal import Decimal

import pytest
from django.utils import timezone

from administration.tests.test_admin_orders import cod_order, staff
from orders.models import Order, OrderAddress
from shipping.models import DeliverySlot

pytestmark = pytest.mark.django_db
BOARD = "/api/v1/admin/deliveries"


def test_the_days_deliveries_show_where_to_go_what_to_collect_and_who_takes_them():
    order = cod_order()
    slot = DeliverySlot.objects.create(slot_label="Morning", start_time=time(9), end_time=time(12))
    Order.objects.filter(pk=order.pk).update(delivery_date=timezone.localdate(), delivery_slot=slot)
    OrderAddress.objects.filter(order=order, address_type="shipping").update(
        zone_number="66", street_number="830", building_number="12", latitude=Decimal("25.3"), longitude=Decimal("51.5")
    )
    manager = staff("order_manager", "board@example.com")
    board = manager.get(BOARD).json()
    row = next(r for r in board["rows"] if r["order_number"] == order.order_number)
    assert row["slot_id"] == slot.pk and "Zone 66, Street 830, Building 12" in row["address"]
    assert row["map_url"] == "https://maps.google.com/?q=25.300000,51.500000"
    assert Decimal(row["collect"]) == order.total_amount  # cash on delivery, not paid yet
    assert {"id": slot.pk, "name": "Morning"} in board["slots"]

    put = manager.put(f"{BOARD}/{order.order_number}/driver", {"driver_name": " Ahmed "}, format="json")
    assert put.status_code == 204
    again = manager.get(BOARD).json()
    assert "Ahmed" in again["drivers"]
    assert next(r for r in again["rows"] if r["order_number"] == order.order_number)["driver_name"] == "Ahmed"
    tomorrow = manager.get(BOARD, {"date": str(timezone.localdate().replace(day=1))}).json()
    assert order.order_number not in [r["order_number"] for r in tomorrow["rows"]] or timezone.localdate().day == 1
    assert staff("inventory_manager", "board-inv@example.com").get(BOARD).status_code == 403
