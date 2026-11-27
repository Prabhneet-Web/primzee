"""A batch's trace and recall, and selling before the sell-by date (expiry radar and markdowns)."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from administration.tests.test_admin_orders import cod_order, staff
from administration.tests.test_admin_returns import ADMIN, card_order, delivered
from catalog.models import Sku
from inventory import services as stock
from inventory.expiry import end_due_markdowns
from inventory.models import InventoryItem, InventoryLot, InventoryMovement, PriceMarkdown

pytestmark = pytest.mark.django_db
D = Decimal


def test_a_batch_shows_who_got_its_boxes_and_a_recall_takes_it_off_sale_until_lifted(api):
    first = cod_order()
    lot_id = delivered(first)  # 2 boxes delivered to a customer
    lot = InventoryLot.objects.get(pk=lot_id)
    second, _token = card_order(api)  # paid by card, packed from the same batch but not sent yet
    owner = staff("super_admin", "batch-owner@example.com")
    url = f"{ADMIN}/orders/{second.order_number}"
    line = owner.get(url).json()["items"][0]
    pick = {"order_item_id": line["id"], "lot_id": lot_id, "quantity": line["quantity"]}
    assert owner.post(f"{url}/pack", {"picks": [pick]}, format="json").status_code == 200

    trace = owner.get(f"{ADMIN}/inventory/lots/{lot_id}").json()
    stages = {r["order_number"]: (r["stage"], r["boxes"]) for r in trace["orders"]}
    assert stages == {first.order_number: ("delivered", 2), second.order_number: ("packed", 2)}
    assert trace["totals"]["customers"] == 1 and trace["sell_by"] < trace["expiry_date"]
    delivered_row = next(r for r in trace["orders"] if r["stage"] == "delivered")
    assert delivered_row["phone_number"] == first.customer_phone
    sheet = owner.get(f"{ADMIN}/inventory/lots/{lot_id}", {"export": "csv"})
    assert sheet.status_code == 200 and first.customer_phone in sheet.content.decode("utf-8-sig")

    keeper = staff("inventory_manager", "batch-keeper@example.com")  # stock staff: no customer details
    hidden = keeper.get(f"{ADMIN}/inventory/lots/{lot_id}").json()
    assert all(r["phone_number"] is None and r["customer"] is None for r in hidden["orders"])
    assert keeper.get(f"{ADMIN}/inventory/lots/{lot_id}", {"export": "csv"}).status_code == 403

    lot.refresh_from_db()
    on_shelf = lot.quantity_on_hand
    recalled = keeper.post(f"{ADMIN}/inventory/lots/{lot_id}/recall", {"note": "Supplier notice 26/11"}, format="json")
    assert recalled.status_code == 200, recalled.json()
    body = recalled.json()
    assert body["recalled_at"] and body["recalled_quantity"] <= on_shelf and body["quantity_on_hand"] >= 0
    assert lot_id not in [x.pk for x in stock.pickable_lots(lot.inventory_item.sku_id)]
    again = keeper.post(f"{ADMIN}/inventory/lots/{lot_id}/recall", {"note": "twice"}, format="json")
    assert again.status_code == 409
    sku = lot.inventory_item.sku
    refused = keeper.post(
        f"{ADMIN}/inventory/receipts",
        {
            "lines": [
                {"code": sku.barcode, "quantity": 5, "lot_number": lot.lot_number, "expiry_date": str(lot.expiry_date)}
            ]
        },
        format="json",
    )
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "lot_recalled"

    lifted = keeper.delete(f"{ADMIN}/inventory/lots/{lot_id}/recall").json()
    assert lifted["recalled_at"] is None and lifted["quantity_on_hand"] == on_shelf
    assert lot_id in [x.pk for x in stock.pickable_lots(sku.pk)]
    logged = owner.get(f"{ADMIN}/audit", {"action": "inventory.recall"}).json()["results"]  # Activity links the batch
    assert [(r["action_code"], r["target"], r["link_kind"], r["link_key"]) for r in logged] == [
        ("inventory.recall_lifted", lot.lot_number, "batch", str(lot_id)),
        ("inventory.recall", lot.lot_number, "batch", str(lot_id)),
    ]


def _one_lot_selling_by(days: int, boxes: int) -> InventoryLot:
    """A costed item whose first batch reaches its sell-by date in `days` days; its other batches last years."""
    lot = InventoryLot.objects.filter(quantity_on_hand__gte=boxes, inventory_item__quantity_reserved=0).first()
    assert lot is not None
    item = lot.inventory_item
    InventoryLot.objects.filter(inventory_item=item).exclude(pk=lot.pk).update(
        expiry_date=timezone.localdate() + timedelta(days=900)
    )
    min_days = 180  # the shop default (Settings > Stock)
    InventoryLot.objects.filter(pk=lot.pk).update(
        expiry_date=timezone.localdate() + timedelta(days=min_days + days), unit_cost=D("40")
    )
    lot.refresh_from_db()
    return lot


def test_the_radar_counts_boxes_that_wont_sell_in_time_and_a_markdown_moves_them():
    lot = _one_lot_selling_by(days=30, boxes=20)
    InventoryMovement.objects.create(  # 60 boxes sold in the last 60 days: 1 a day
        inventory_item=lot.inventory_item, movement_type="shipment", quantity_delta=-60
    )
    keeper = staff("inventory_manager", "radar@example.com")
    radar = keeper.get(f"{ADMIN}/inventory/expiry-radar", {"days": 45}).json()
    row = next(r for r in radar["rows"] if r["lot_id"] == lot.pk)
    expected_left = max(0, lot.quantity_on_hand - 30)  # 30 days at 1 a day
    assert (row["days_left"], row["will_sell"], row["at_risk"]) == (
        30,
        lot.quantity_on_hand - expected_left,
        expected_left,
    )
    assert D(row["at_risk_cost"]) == D(40) * expected_left and radar["at_risk"] >= expected_left

    sku = Sku.objects.get(pk=row["sku_id"])
    regular, compare = sku.price_amount, sku.compare_at_amount
    assert keeper.post(f"{ADMIN}/inventory/markdowns", {}, format="json").status_code == 403  # pricing is catalogue's
    pricer = staff("operations_manager", "pricer@example.com")
    ends = timezone.localdate() + timedelta(days=30)
    bad = pricer.post(
        f"{ADMIN}/inventory/markdowns", {"sku_ids": [sku.pk], "percent_off": 95, "ends_on": str(ends)}, format="json"
    )
    assert bad.status_code == 400 and "percent_off" in bad.json()["error"]["fields"]
    made = pricer.post(
        f"{ADMIN}/inventory/markdowns", {"sku_ids": [sku.pk], "percent_off": 20, "ends_on": str(ends)}, format="json"
    )
    assert made.status_code == 201, made.json()
    sku.refresh_from_db()
    assert sku.price_amount == (regular * D("0.8")).quantize(D("1")) and sku.compare_at_amount == max(
        compare or 0, regular
    )
    again = pricer.post(  # a second markdown changes the first, never losing the regular price
        f"{ADMIN}/inventory/markdowns", {"sku_ids": [sku.pk], "percent_off": 30, "ends_on": str(ends)}, format="json"
    ).json()
    assert D(again[0]["regular_price"]) == regular and PriceMarkdown.objects.filter(sku=sku).count() == 1
    shown = keeper.get(f"{ADMIN}/inventory/expiry-radar", {"days": 45}).json()
    assert next(r for r in shown["rows"] if r["lot_id"] == lot.pk)["markdown"]["percent_off"] == 30

    assert pricer.delete(f"{ADMIN}/inventory/markdowns/{again[0]['id']}").status_code == 204
    sku.refresh_from_db()
    assert (sku.price_amount, sku.compare_at_amount) == (regular, compare)


def test_markdowns_end_by_themselves_and_keep_a_price_staff_changed_meanwhile():
    sku = Sku.objects.filter(compare_at_amount__isnull=True).first()
    assert sku is not None
    regular = sku.price_amount
    from inventory.expiry import mark_down

    tomorrow = timezone.localdate() + timedelta(days=1)
    mark_down([sku.pk], 10, tomorrow)
    other = Sku.objects.exclude(pk=sku.pk).filter(compare_at_amount__isnull=True).first()
    assert other is not None
    (second,) = mark_down([other.pk], 10, tomorrow)
    Sku.objects.filter(pk=other.pk).update(price_amount=other.price_amount - 1)  # staff repriced it meanwhile
    PriceMarkdown.objects.update(ends_on=timezone.localdate() - timedelta(days=1))
    assert end_due_markdowns() == 2
    sku.refresh_from_db()
    assert sku.price_amount == regular and sku.compare_at_amount is None
    assert Sku.objects.get(pk=other.pk).price_amount != second.regular_price  # their price stays
    assert InventoryItem.objects.exists()  # (the books invariant runs after every test)
