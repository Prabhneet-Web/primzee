from datetime import timedelta

import pytest
from django.db.models import F, Sum
from django.utils import timezone

from administration.tests.test_admin_orders import staff
from catalog.models import Sku
from inventory.models import InventoryItem, InventoryLot, InventoryMovement
from inventory.services import write_off_unsellable
from orders.tests.test_orders import SKU, guest_with_bag, place

pytestmark = pytest.mark.django_db
URL = "/api/v1/admin/inventory"
LATER = (timezone.localdate() + timedelta(days=700)).isoformat()


def totals(sku_code=SKU):
    item = InventoryItem.objects.get(sku__sku_code=sku_code)
    return item.quantity_on_hand, item.quantity_reserved, item.lots.aggregate(n=Sum("quantity_on_hand"))["n"] or 0


def test_receiving_by_barcode_is_all_or_nothing_and_never_takes_short_dated_lots(api):
    keeper = staff("inventory_manager")
    sku = Sku.objects.get(sku_code=SKU)
    before = totals()
    good = {"code": sku.barcode, "quantity": 12, "lot_number": "LX-2611", "expiry_date": LATER}
    short = {**good, "lot_number": "LX-OLD", "expiry_date": (timezone.localdate() + timedelta(days=30)).isoformat()}
    refused = keeper.post(f"{URL}/receipts", {"lines": [good, short]}, format="json")
    assert refused.status_code == 400 and refused.json()["error"]["code"] == "lot_expires_too_soon"
    assert totals() == before  # the good line didn't land either

    unknown = keeper.post(f"{URL}/receipts", {"lines": [{**good, "code": "NOPE-123"}]}, format="json")
    assert unknown.json()["error"]["fields"] == {"NOPE-123": ["unknown"]}

    received = keeper.post(f"{URL}/receipts", {"lines": [good], "note": "Invoice 77"}, format="json")
    assert received.status_code == 201 and received.json() == {"boxes": 12, "skus": 1}
    assert totals() == (before[0] + 12, before[1], before[2] + 12)  # on hand == sum of lots, always
    again = keeper.post(f"{URL}/receipts", {"lines": [{**good, "expiry_date": "2030-01-31"}]}, format="json")
    assert again.json()["error"]["code"] == "lot_expiry_mismatch"
    assert InventoryMovement.objects.filter(movement_type="receipt", note="Invoice 77").count() == 1

    found = keeper.get(URL, {"code": str(sku.barcode)}).json()["results"]
    assert [r["sku_code"] for r in found] == [SKU] and found[0]["attributes"]["lens_power"] == "-2"
    assert api.get("/api/v1/store/products/puralenses-olive-story").status_code == 200


def test_adjustments_keep_lots_and_orders_whole():
    keeper = staff("inventory_manager")
    detail = keeper.get(f"{URL}/{SKU}").json()
    lot = detail["lots"][0]
    damaged = keeper.post(
        f"{URL}/adjustments",
        {"lot_id": lot["id"], "quantity_delta": -3, "reason": "damaged", "note": "crushed box"},
        format="json",
    ).json()
    assert damaged["on_hand"] == detail["on_hand"] - 3
    assert damaged["movements"][0] == {**damaged["movements"][0], "quantity_delta": -3, "note": "Damaged: crushed box"}

    InventoryItem.objects.filter(sku__sku_code=SKU).update(quantity_reserved=F("quantity_on_hand") - 1)
    too_many = keeper.post(
        f"{URL}/adjustments", {"lot_id": lot["id"], "quantity_delta": -2, "reason": "count_correction"}, format="json"
    )
    assert too_many.status_code == 409 and too_many.json()["error"]["code"] == "adjustment_too_large"
    zero = keeper.post(
        f"{URL}/adjustments", {"lot_id": lot["id"], "quantity_delta": 0, "reason": "found"}, format="json"
    )
    assert zero.json()["error"]["field_messages"]["quantity_delta"].startswith("Enter how many boxes")


def test_short_dated_lots_leave_sellable_stock_overnight_but_held_boxes_stay(api):
    item = InventoryItem.objects.get(sku__sku_code=SKU)
    near = InventoryLot.objects.create(
        inventory_item=item,
        lot_number="NEAR-1",
        expiry_date=timezone.localdate() + timedelta(days=20),
        quantity_on_hand=4,
    )
    InventoryItem.objects.filter(pk=item.pk).update(quantity_on_hand=F("quantity_on_hand") + 4)
    place(api, guest_with_bag(api, 2))  # 2 boxes held for an order
    _on_hand, reserved, _lots = totals()
    InventoryLot.objects.exclude(pk=near.pk).filter(inventory_item=item).update(quantity_on_hand=0)
    InventoryItem.objects.filter(pk=item.pk).update(quantity_on_hand=4)  # only the short-dated lot is left

    assert write_off_unsellable() == 2  # 4 boxes, 2 held for the order
    near.refresh_from_db()
    assert near.quantity_on_hand == 2 and totals() == (2, reserved, 2)
    lots = staff("inventory_manager").get(f"{URL}/lots").json()
    assert lots[0]["lot_number"] == "NEAR-1" and lots[0]["sellable"] is False


def test_only_inventory_roles_change_stock():
    assert staff("customer_support").get(URL).status_code == 403
    ops = staff("operations_manager")  # can look, can't move stock
    assert ops.get(URL, {"low": "1"}).status_code == 200
    line = {"code": SKU, "quantity": 1, "lot_number": "L1", "expiry_date": LATER}
    assert ops.post(f"{URL}/receipts", {"lines": [line]}, format="json").status_code == 403
