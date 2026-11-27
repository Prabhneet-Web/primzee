"""Refills due: customers whose last delivered lenses run out about now, with WhatsApp ready; off the list once
contacted or once they order again."""

from datetime import timedelta
from urllib.parse import unquote

import pytest
from django.utils import timezone

from administration.refills import WEAR_DAYS
from administration.tests.test_admin_orders import cod_order, staff
from catalog.models import ProductAttributeValue, SkuAttributeValue
from shipping.models import Shipment

pytestmark = pytest.mark.django_db
REFILLS = "/api/v1/admin/refills"


def _delivered_so_it_runs_out_in(days: int):
    order = cod_order(quantity=1)
    owner = staff("super_admin", "refill-owner@example.com")
    url = f"/api/v1/admin/orders/{order.order_number}"
    line = owner.get(url).json()["items"][0]
    pick = {"order_item_id": line["id"], "lot_id": line["pickable_lots"][0]["id"], "quantity": 1}
    owner.post(f"{url}/pack", {"picks": [pick]}, format="json")
    owner.post(f"{url}/ship", {"tracking_number": "AWB-F"}, format="json")
    owner.post(f"{url}/deliver")
    item = order.items.get()
    boxes = SkuAttributeValue.objects.get(sku=item.sku, attribute__attribute_code="pack_quantity").value_number
    schedule = ProductAttributeValue.objects.get(
        product=item.sku.variant.product, attribute__attribute_code="replacement_schedule"
    ).option
    assert boxes is not None and schedule is not None
    pack, code = int(boxes), schedule.option_code
    lasts = pack * WEAR_DAYS[code] // 2
    Shipment.objects.filter(order=order).update(delivered_at=timezone.now() - timedelta(days=lasts - days))
    return order, owner


def test_a_customer_running_out_is_listed_with_whatsapp_ready_until_contacted():
    order, owner = _delivered_so_it_runs_out_in(3)
    rows = owner.get(REFILLS).json()["rows"]
    row = next(r for r in rows if r["order_number"] == order.order_number)
    assert row["days_left"] == 3 and row["phone_number"] == order.customer_phone
    assert row["whatsapp_url"].startswith("https://wa.me/97455551234?text=")
    assert "PRIMZEE" in unquote(row["whatsapp_url"]) and row["items"] in unquote(row["whatsapp_url"])
    assert owner.post(f"{REFILLS}/{order.order_number}/contacted").status_code == 204
    assert order.order_number not in [r["order_number"] for r in owner.get(REFILLS).json()["rows"]]
    assert staff("inventory_manager", "refill-inv@example.com").get(REFILLS).status_code == 403


def test_customers_not_due_yet_are_left_out_unless_the_window_is_wider():
    order, owner = _delivered_so_it_runs_out_in(12)
    assert order.order_number not in [r["order_number"] for r in owner.get(REFILLS).json()["rows"]]
    wide = owner.get(REFILLS, {"days": 14}).json()["rows"]
    assert order.order_number in [r["order_number"] for r in wide]
