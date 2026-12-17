"""Warehouses and shelves: where every box is, holds across warehouses, packing in one, moving and transferring."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.db.models import Sum
from django.utils import timezone

from accounting.tests.test_ledger import books_now, moved, reconciled
from administration.tests.test_admin_orders import client_for, staff
from catalog.models import Sku
from core.errors import ApiError
from identity.models import User
from inventory import counts, transfers
from inventory import services as stock
from inventory.models import InventoryItem, InventoryLot, InventoryReservation, Shelf, Warehouse
from orders.models import Order
from orders.tests.test_orders import SKU, guest_with_bag, place

pytestmark = pytest.mark.django_db
ADMIN = "/api/v1/admin"
D = Decimal


def fresh() -> tuple[Sku, Warehouse, Warehouse]:
    """The test item with no stock anywhere, and the two seeded warehouses: Doha and Al Wakrah."""
    sku = Sku.objects.get(sku_code=SKU)
    assert not InventoryReservation.objects.filter(inventory_item__sku=sku, reservation_status="active").exists()
    InventoryLot.objects.filter(inventory_item__sku=sku).update(quantity_on_hand=0)
    InventoryItem.objects.filter(sku=sku).update(quantity_on_hand=0, quantity_reserved=0)
    doha = Warehouse.objects.get(warehouse_code="DOH-01")
    wakrah = Warehouse.objects.get(warehouse_code="WAK-01")
    return sku, doha, wakrah


def shelf(warehouse: Warehouse, code: str) -> Shelf:
    aisle, rack, level = code.split("-")
    return Shelf.objects.get_or_create(warehouse=warehouse, aisle=aisle, rack=int(rack), level=int(level))[0]


def expiry(days: int = 400):
    return timezone.localdate() + timedelta(days=days)


def cod_order(quantity: int) -> Order:
    """A cash-on-delivery order (to pack at once), from a shopper whose phone is verified."""
    user = User.objects.filter(phone_number="+97455551234").first() or User.objects.create_user(
        phone_number="+97455551234", phone_verified_at=timezone.now()
    )
    shopper = client_for(user)
    placed = place(shopper, guest_with_bag(shopper, quantity), payment_method="cash_on_delivery")
    assert placed.status_code == 201, placed.json()
    return Order.objects.get(order_number=placed.json()["order_number"])


def whole(sku: Sku) -> None:
    """Every warehouse: its batch rows add up to its on-hand, and holds never exceed it."""
    for item in InventoryItem.objects.filter(sku=sku):
        assert (item.lots.aggregate(n=Sum("quantity_on_hand"))["n"] or 0) == item.quantity_on_hand
        assert 0 <= item.quantity_reserved <= item.quantity_on_hand


def boxes(sku: Sku, warehouse: Warehouse) -> tuple[int, int]:
    item = InventoryItem.objects.get(sku=sku, warehouse=warehouse)
    return item.quantity_on_hand, item.quantity_reserved


def test_a_batch_sits_on_shelves_in_any_warehouse_with_one_expiry_and_one_cost():
    sku, doha, wakrah = fresh()
    a = stock.receive(sku, 4, "L-W1", expiry(), unit_cost=D("10"), warehouse=doha, shelf=shelf(doha, "A-01-1"))
    b = stock.receive(sku, 4, "L-W1", expiry(), unit_cost=D("14"), warehouse=wakrah, shelf=shelf(wakrah, "A-01-1"))
    c = stock.receive(sku, 2, "L-W1", expiry(), warehouse=doha)  # no shelf yet, no cost given: the batch's
    assert len({a.pk, b.pk, c.pk}) == 3
    rows = InventoryLot.objects.filter(inventory_item__sku=sku, lot_number="L-W1")
    assert {r.unit_cost for r in rows} == {D("12.000")}  # one batch, one cost: averaged over 8 boxes
    assert boxes(sku, doha) == (6, 0) and boxes(sku, wakrah) == (4, 0)
    whole(sku)

    with pytest.raises(ApiError) as other_expiry:
        stock.receive(sku, 1, "L-W1", expiry(500), warehouse=wakrah)
    assert other_expiry.value.code == "lot_expiry_mismatch"
    with pytest.raises(ApiError) as elsewhere:
        stock.receive(sku, 1, "L-W2", expiry(), warehouse=wakrah, shelf=shelf(doha, "A-01-1"))
    assert elsewhere.value.code == "shelf_not_here"

    stock.set_lot_cost([b.pk], D("11"))  # a correction reaches every shelf and warehouse
    assert {r.unit_cost for r in rows.all()} == {D("11")}


def test_the_shop_sells_boxes_from_every_warehouse(api):
    sku, doha, wakrah = fresh()
    stock.receive(sku, 2, "L-S1", expiry(), warehouse=doha)
    stock.receive(sku, 1, "L-S2", expiry(), warehouse=wakrah)
    assert stock.available(sku) == 3
    placed = place(api, guest_with_bag(api, 3))
    assert placed.status_code == 201, placed.json()
    assert boxes(sku, doha) == (2, 2) and boxes(sku, wakrah) == (1, 1)  # held from both

    refused = api.post("/api/v1/store/cart/items", {"items": [{"sku_code": SKU, "quantity": 1}]}, format="json")
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "insufficient_stock"
    whole(sku)


def test_packing_in_one_warehouse_moves_another_orders_hold_out_of_the_way():
    sku, doha, wakrah = fresh()
    in_doha = stock.receive(sku, 1, "L-P1", expiry(), warehouse=doha, shelf=shelf(doha, "B-02-1"))
    in_wakrah = stock.receive(sku, 1, "L-P2", expiry(), warehouse=wakrah, shelf=shelf(wakrah, "A-01-1"))
    first, second = cod_order(1), cod_order(1)  # holds: first in Doha, second in Al Wakrah
    assert boxes(sku, doha) == (1, 1) and boxes(sku, wakrah) == (1, 1)

    admin = staff("super_admin")
    admin.default_format = "json"
    url = f"{ADMIN}/orders/{first.order_number}"
    line = admin.get(url).json()["items"][0]
    offered = {(x["id"], x["warehouse_name"], x["shelf_code"]) for x in line["pickable_lots"]}
    assert offered == {(in_doha.pk, doha.warehouse_name, "B-02-1"), (in_wakrah.pk, wakrah.warehouse_name, "A-01-1")}
    pick = {"order_item_id": line["id"], "lot_id": in_wakrah.pk, "quantity": 1}  # the packer is in Al Wakrah
    packed = admin.post(f"{url}/pack", {"picks": [pick]})
    assert packed.status_code == 200, packed.json()
    shipped = packed.json()["shipments"][0]["items"][0]
    assert (shipped["warehouse_name"], shipped["shelf_code"]) == (wakrah.warehouse_name, "A-01-1")

    # the second order's hold moved to Doha, where the first order's box was let go
    assert boxes(sku, doha) == (1, 1) and boxes(sku, wakrah) == (0, 0)
    held = InventoryReservation.objects.filter(order=second, reservation_status__in=["active", "committed"])
    assert [(h.inventory_item.warehouse_id, h.quantity) for h in held] == [(doha.pk, 1)]
    assert [o["order_number"] for o in admin.get(f"{ADMIN}/orders", {"pack_in": doha.pk}).json()["results"]] == [
        second.order_number
    ]
    assert admin.get(f"{ADMIN}/orders", {"pack_in": wakrah.pk}).json()["results"] == []
    whole(sku)


def test_an_order_is_packed_from_one_warehouse_only():
    sku, doha, wakrah = fresh()
    one = stock.receive(sku, 1, "L-O1", expiry(), warehouse=doha)
    other = stock.receive(sku, 1, "L-O2", expiry(), warehouse=wakrah)
    order = cod_order(2)
    admin = staff("super_admin")
    admin.default_format = "json"
    url = f"{ADMIN}/orders/{order.order_number}"
    line = admin.get(url).json()["items"][0]
    picks = [{"order_item_id": line["id"], "lot_id": lot.pk, "quantity": 1} for lot in (one, other)]
    refused = admin.post(f"{url}/pack", {"picks": picks})
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "pack_one_warehouse"
    assert boxes(sku, doha) == (1, 1) and boxes(sku, wakrah) == (1, 1)  # nothing changed


def test_moving_boxes_between_shelves_keeps_stock_and_counts_right():
    sku, doha, wakrah = fresh()
    lot = stock.receive(sku, 5, "L-M1", expiry(), warehouse=doha)  # not put away yet
    keeper = staff("inventory_manager")
    keeper.default_format = "json"
    put = keeper.post(
        f"{ADMIN}/inventory/moves",
        {"lot_id": lot.pk, "quantity": 5, "shelf_id": shelf(doha, "C-03-2").pk},
    )
    assert put.status_code == 201, put.json()
    shelved = InventoryLot.objects.get(pk=put.json()["lot_id"])
    assert shelved.shelf is not None and (shelved.shelf.code, shelved.quantity_on_hand) == ("C-03-2", 5)

    count = counts.start([], warehouse=doha, aisle="C")
    line = count.lines.get(inventory_lot=shelved)
    counts.record(count, {line.pk: 5})
    stock.move(shelved, 2, shelf(doha, "C-03-3"))  # moved after it was counted: not a loss
    counts.apply(count)
    line.refresh_from_db()
    assert line.difference == 0 and boxes(sku, doha) == (5, 0)

    wrong = keeper.post(
        f"{ADMIN}/inventory/moves",
        {"lot_id": shelved.pk, "quantity": 1, "shelf_id": shelf(wakrah, "A-01-1").pk},
    )
    assert wrong.status_code == 400 and wrong.json()["error"]["code"] == "shelf_not_here"
    too_many = keeper.post(
        f"{ADMIN}/inventory/moves",
        {"lot_id": shelved.pk, "quantity": 9, "shelf_id": shelf(doha, "C-03-3").pk},
    )
    assert too_many.status_code == 409
    whole(sku)


def test_a_transfer_is_stock_on_the_way_and_missing_boxes_are_booked():
    sku, doha, wakrah = fresh()
    lot = stock.receive(sku, 5, "L-T1", expiry(), unit_cost=D("10"), warehouse=doha, shelf=shelf(doha, "A-01-1"))
    before = books_now()
    keeper = staff("inventory_manager")
    keeper.default_format = "json"
    sent = keeper.post(
        f"{ADMIN}/transfers",
        {"from_warehouse_id": doha.pk, "to_warehouse_id": wakrah.pk, "lines": [{"lot_id": lot.pk, "quantity": 3}]},
    )
    assert sent.status_code == 201, sent.json()
    transfer = sent.json()
    assert transfer["transfer_status"] == "on_the_way" and transfer["boxes"] == 3
    assert boxes(sku, doha) == (2, 0) and not InventoryItem.objects.filter(sku=sku, warehouse=wakrah).exists()
    assert moved(before, books_now(), "1200") == 0  # still ours, at cost
    reconciled()

    url = f"{ADMIN}/transfers/{transfer['id']}"
    line = transfer["lines"][0]
    over = keeper.post(f"{url}/receive", {"lines": [{"line_id": line["id"], "received_quantity": 4}]})
    assert over.status_code == 400 and over.json()["error"]["code"] == "more_than_sent"
    got = keeper.post(
        f"{url}/receive",
        {"lines": [{"line_id": line["id"], "received_quantity": 2, "shelf_id": shelf(wakrah, "B-01-1").pk}]},
    )
    assert got.status_code == 200, got.json()
    assert got.json()["lines"][0]["to_shelf"] == "B-01-1" and boxes(sku, wakrah) == (2, 0)
    assert moved(before, books_now(), "1200") == D("-10")  # one box lost on the way
    reconciled()
    again = keeper.post(f"{url}/receive", {"lines": [{"line_id": line["id"], "received_quantity": 2}]})
    assert again.status_code == 409

    oops = transfers.send(doha, wakrah, [(lot, 1)])
    transfers.cancel(oops)
    lot.refresh_from_db()
    assert lot.quantity_on_hand == 2 and boxes(sku, doha) == (2, 0)
    whole(sku)


def test_boxes_held_for_orders_or_recalled_dont_travel():
    sku, doha, wakrah = fresh()
    lot = stock.receive(sku, 2, "L-H1", expiry(), warehouse=doha)
    cod_order(2)  # both boxes held, and no other warehouse has any
    with pytest.raises(ApiError) as held:
        transfers.send(doha, wakrah, [(lot, 1)])
    assert held.value.code == "held_for_orders"

    spare = stock.receive(sku, 1, "L-H2", expiry(), warehouse=doha)
    stock.recall(spare, "supplier notice")
    with pytest.raises(ApiError) as recalled:
        transfers.send(doha, wakrah, [(spare, 1)])
    assert recalled.value.code == "lot_recalled"


def test_a_recall_covers_the_batch_on_every_shelf_in_every_warehouse():
    sku, doha, wakrah = fresh()
    a = stock.receive(sku, 3, "L-R1", expiry(), warehouse=doha, shelf=shelf(doha, "A-01-1"))
    stock.receive(sku, 2, "L-R1", expiry(), warehouse=doha, shelf=shelf(doha, "A-01-2"))
    stock.receive(sku, 4, "L-R1", expiry(), warehouse=wakrah)
    assert stock.recall(a, "ministry notice") == 9
    rows = InventoryLot.objects.filter(inventory_item__sku=sku, lot_number="L-R1")
    assert all(r.recalled_at for r in rows) and sum(r.quantity_on_hand for r in rows) == 0
    batch = staff("inventory_manager").get(f"{ADMIN}/inventory/lots/{a.pk}").json()
    assert batch["recalled_quantity"] == 9 and batch["places"] == []
    assert stock.lift_recall(a) == 9
    assert boxes(sku, doha) == (5, 0) and boxes(sku, wakrah) == (4, 0)
    whole(sku)


def test_warehouses_shelves_and_where_things_are(django_assert_max_num_queries):
    sku, doha, wakrah = fresh()
    keeper = staff("inventory_manager")
    keeper.default_format = "json"
    made = keeper.post(
        f"{ADMIN}/warehouses/{wakrah.pk}/shelves",
        {"aisle_from": "a", "aisle_to": "B", "rack_from": 1, "rack_to": 3, "level_from": 1, "level_to": 2},
    )
    assert made.status_code == 201 and made.json() == {"added": 6, "skipped": 6}  # aisle A's were seeded
    again = keeper.post(
        f"{ADMIN}/warehouses/{wakrah.pk}/shelves",
        {"aisle_from": "A", "aisle_to": "C", "rack_from": 1, "rack_to": 3, "level_from": 1, "level_to": 2},
    )
    assert again.json() == {"added": 6, "skipped": 12}
    huge = keeper.post(
        f"{ADMIN}/warehouses/{wakrah.pk}/shelves",
        {"aisle_from": "A", "aisle_to": "Z", "rack_from": 1, "rack_to": 99, "level_from": 1, "level_to": 1},
    )
    assert huge.status_code == 400 and huge.json()["error"]["code"] == "too_many_shelves"

    on_b = stock.receive(sku, 5, "L-G1", expiry(), warehouse=wakrah, shelf=shelf(wakrah, "B-02-1"))
    stock.receive(sku, 5, "L-G1", expiry(), warehouse=doha)  # same count in both: totals must add, not merge
    stock.receive(sku, 1, "L-G2", expiry(30 + 400), warehouse=wakrah)
    with django_assert_max_num_queries(12):
        page = keeper.get(f"{ADMIN}/warehouses/{wakrah.pk}").json()
    assert (page["boxes"], page["unshelved"], page["shelves_total"], page["shelves_used"]) == (6, 1, 24, 1)
    assert [(x["lot_number"], x["boxes"], x["shelf_id"]) for x in page["lots"]] == [
        ("L-G1", 5, on_b.shelf_id),
        ("L-G2", 1, None),
    ]
    everywhere = keeper.get(f"{ADMIN}/inventory", {"code": SKU}).json()["results"][0]
    assert (everywhere["on_hand"], everywhere["lot_count"]) == (11, 2)
    assert [p["shelf_code"] for p in everywhere["places"]] == [None, "B-02-1", None]
    here = keeper.get(f"{ADMIN}/inventory", {"code": SKU, "warehouse": str(wakrah.pk)}).json()["results"][0]
    assert here["on_hand"] == 6
    grid = keeper.get(f"{ADMIN}/products/{sku.variant.product_id}/skus", {"warehouse": str(wakrah.pk)}).json()
    assert next(r["on_hand"] for r in grid if r["sku_code"] == SKU) == 6

    busy = keeper.put(f"{ADMIN}/shelves/{on_b.shelf_id}", {"is_active": False})
    assert busy.status_code == 409 and busy.json()["error"]["code"] == "shelf_not_empty"
    closing = keeper.put(
        f"{ADMIN}/warehouses/{wakrah.pk}",
        {"warehouse_code": "WAK-01", "warehouse_name": "Al Wakrah", "is_active": False},
    )
    assert closing.status_code == 409 and closing.json()["error"]["code"] == "warehouse_not_empty"


def test_a_count_starts_for_products_or_for_one_aisle_of_a_warehouse():
    sku, _doha, wakrah = fresh()
    stock.receive(sku, 3, "L-C1", expiry(), warehouse=wakrah, shelf=shelf(wakrah, "A-02-1"))
    stock.receive(sku, 2, "L-C1", expiry(), warehouse=wakrah, shelf=shelf(wakrah, "B-01-1"))
    keeper = staff("inventory_manager")
    keeper.default_format = "json"
    product = sku.variant.product_id
    # exactly what the admin sends for "these products, every warehouse"
    by_product = keeper.post(
        f"{ADMIN}/stock-counts", {"product_ids": [product], "warehouse_id": None, "aisle": "", "note": ""}
    )
    assert by_product.status_code == 201, by_product.json()
    aisle = keeper.post(f"{ADMIN}/stock-counts", {"warehouse_id": wakrah.pk, "aisle": "a", "note": "Aisle A"})
    assert aisle.status_code == 201, aisle.json()
    body = aisle.json()
    assert (body["warehouse_name"], body["aisle"]) == (wakrah.warehouse_name, "A")
    assert [(x["shelf_code"], x["expected"]) for x in body["lines"]] == [("A-02-1", 3)]
    nothing = keeper.post(f"{ADMIN}/stock-counts", {"product_ids": [], "warehouse_id": None, "aisle": "", "note": ""})
    assert nothing.status_code == 400 and nothing.json()["error"]["code"] == "nothing_to_count"


def test_boxes_received_without_a_cost_reach_the_books_when_a_later_delivery_brings_one():
    """QA-W01: the earlier boxes of the batch take the cost on the shelf, so the books must value them too."""
    sku, doha, wakrah = fresh()
    stock.receive(sku, 5, "L-Q1", expiry(), warehouse=doha)  # cost not known yet
    stock.receive(sku, 5, "L-Q1", expiry(), unit_cost=D("10"), warehouse=wakrah, shelf=shelf(wakrah, "A-01-1"))
    rows = InventoryLot.objects.filter(inventory_item__sku=sku, lot_number="L-Q1")
    assert {r.unit_cost for r in rows} == {D("10")}
    reconciled()


def test_a_recalled_batch_stays_recalled_on_every_shelf_a_transfer_lands_on():
    """QA-W02: a transfer of a recalled batch received with every box missing still leaves a recalled row."""
    sku, doha, wakrah = fresh()
    lot = stock.receive(sku, 3, "L-Q2", expiry(), warehouse=doha)
    moving = transfers.send(doha, wakrah, [(lot, 2)])
    stock.recall(lot, "supplier notice")
    line = moving.lines.get()
    transfers.receive(moving, {line.pk: (0, shelf(wakrah, "A-02-2"))})
    rows = InventoryLot.objects.filter(inventory_item__sku=sku, lot_number="L-Q2")
    assert all(r.recalled_at for r in rows), [(r.pk, r.recalled_at) for r in rows]
    whole(sku)


def test_a_new_cost_is_averaged_over_the_boxes_on_the_way_too():
    """QA-W03: boxes travelling between warehouses are still the batch's, at its cost."""
    sku, doha, wakrah = fresh()
    lot = stock.receive(sku, 10, "L-Q3", expiry(), unit_cost=D("10"), warehouse=doha)
    transfers.send(doha, wakrah, [(lot, 5)])
    stock.receive(sku, 5, "L-Q3", expiry(), unit_cost=D("12.5"), warehouse=doha)
    assert {r.unit_cost for r in InventoryLot.objects.filter(lot_number="L-Q3")} == {D("10.833")}  # 162.5 / 15
    reconciled()


def test_warehouse_codes_are_kept_in_capitals_and_clashes_name_the_field():
    """QA-W04: a clash or a bad code says so on the code field, in words staff understand."""
    keeper = staff("inventory_manager")
    keeper.default_format = "json"
    made = keeper.post(f"{ADMIN}/warehouses", {"warehouse_code": " khr-01 ", "warehouse_name": "Al Khor"})
    assert made.status_code == 201 and made.json()["warehouse_code"] == "KHR-01"
    clash = keeper.post(f"{ADMIN}/warehouses", {"warehouse_code": "khr-01", "warehouse_name": "Again"}).json()["error"]
    assert clash["field_messages"] == {"warehouse_code": "Another warehouse already has this code."}
    bad = keeper.post(f"{ADMIN}/warehouses", {"warehouse_code": "K H", "warehouse_name": "Gap"}).json()["error"]
    assert bad["field_messages"] == {"warehouse_code": "Use 2 to 20 letters, numbers or dashes, e.g. WAK-01."}


def test_a_switched_off_shelf_takes_no_boxes():
    sku, _doha, wakrah = fresh()
    keeper = staff("inventory_manager")
    keeper.default_format = "json"
    lot = stock.receive(sku, 2, "L-OFF", expiry(), warehouse=wakrah, shelf=shelf(wakrah, "A-01-1"))
    empty = shelf(wakrah, "A-04-3")
    assert keeper.put(f"{ADMIN}/shelves/{empty.pk}", {"is_active": False}).status_code == 200
    moved = keeper.post(f"{ADMIN}/inventory/moves", {"lot_id": lot.pk, "quantity": 1, "shelf_id": empty.pk})
    assert moved.status_code == 400 and moved.json()["error"]["code"] == "shelf_not_here"
    line = {
        "code": SKU,
        "quantity": 1,
        "lot_number": "L-OFF",
        "expiry_date": str(lot.expiry_date),
        "shelf_id": empty.pk,
    }
    received = keeper.post(f"{ADMIN}/inventory/receipts", {"warehouse_id": wakrah.pk, "lines": [line]})
    assert received.status_code == 400 and received.json()["error"]["code"] == "shelf_not_here"
    shelves = keeper.get(f"{ADMIN}/warehouses/{wakrah.pk}/shelves").json()
    assert next(s for s in shelves if s["id"] == empty.pk)["is_active"] is False  # pickers leave it out


def _delivery_with_shipping(sku, boxes: int, price: str, extra: str):
    """A purchase order of `boxes` at `price` a box, received with `extra` shipping and customs spread over it."""
    from accounting.models import Supplier
    from inventory import purchasing
    from inventory.models import SupplierPrice

    supplier = Supplier.objects.create(name=f"Ship-in {price}-{extra}")
    SupplierPrice.objects.create(supplier=supplier, product=sku.variant.product, unit_cost=D(price))
    po = purchasing.draft(supplier.pk, [(sku, boxes)])
    po.po_status = "sent"
    po.save(update_fields=["po_status"])
    line = po.lines.get()
    purchasing.receive(
        po,
        [{"line_id": line.pk, "quantity": boxes, "lot_number": "L-SHIP", "expiry_date": expiry()}],
        D(extra),
    )
    return InventoryLot.objects.get(inventory_item__sku=sku, lot_number="L-SHIP")


def test_correcting_a_box_cost_after_shipping_and_customs_keeps_the_books_right():
    """QA-W17: the books value a delivery as the supplier's price plus its shipping share; a corrected box cost is
    the whole cost, so the shipping share isn't counted twice (and re-entering the same cost changes nothing)."""
    sku, _doha, _wakrah = fresh()
    lot = _delivery_with_shipping(sku, 4, "10", "2")  # 0.50 a box of shipping: 10.50 a box
    assert lot.unit_cost == D("10.500")
    reconciled()
    assert stock.set_lot_cost([lot.pk], D("10.5")) == 0  # the same cost: nothing to change
    stock.set_lot_cost([lot.pk], D("12"))  # the invoice said 11.50 a box
    reconciled()
    with pytest.raises(ApiError) as low:
        stock.set_lot_cost([lot.pk], D("0.25"))  # below its shipping share alone
    assert low.value.code == "cost_below_shipping"
