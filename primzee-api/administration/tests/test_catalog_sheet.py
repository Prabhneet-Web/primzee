"""The catalogue as a spreadsheet: download it, change barcodes, prices and status, see every change and problem
first, then apply them together (or none, while any line has a problem)."""

from decimal import Decimal

import pytest

from administration.tests.test_admin_orders import staff
from catalog.models import Sku

pytestmark = pytest.mark.django_db
SHEET = "/api/v1/admin/catalog/sheet"


def test_download_then_upload_shows_changes_and_problems_and_applies_only_a_clean_sheet():
    owner = staff("operations_manager", "sheet@example.com")
    sheet = owner.get(SHEET)
    text = sheet.content.decode("utf-8-sig")
    assert sheet.status_code == 200 and text.splitlines()[0] == (
        "sku_code,product,shade,power,barcode,price,compare_at,status"
    )
    a, b = Sku.objects.order_by("pk")[:2]
    rows = [
        {"line": 2, "sku_code": a.sku_code, "price": str(a.price_amount + 10), "barcode": "6299999000017"},
        {"line": 3, "sku_code": b.sku_code, "status": "inactive", "compare_at": ""},
        {"line": 4, "sku_code": "NOPE-1", "price": "10"},
    ]
    preview = owner.post(f"{SHEET}/import", {"rows": rows}, format="json").json()
    assert (preview["changed"], preview["problems"], preview["applied"]) == (2, 1, False)
    first = next(r for r in preview["rows"] if r["line"] == 2)
    assert {c["field"] for c in first["changes"]} == {"price", "barcode"}
    assert next(r for r in preview["rows"] if r["line"] == 4)["problem"]

    refused = owner.post(f"{SHEET}/import", {"rows": rows, "apply": True}, format="json").json()
    assert refused["applied"] is False  # a line with a problem stops the lot
    a.refresh_from_db()
    assert a.barcode != "6299999000017"

    done = owner.post(f"{SHEET}/import", {"rows": rows[:2], "apply": True}, format="json").json()
    assert done["applied"] is True
    a.refresh_from_db()
    b.refresh_from_db()
    assert (a.barcode, b.sku_status, b.compare_at_amount) == ("6299999000017", "inactive", None)


def test_the_sheet_refuses_clashing_barcodes_bad_prices_and_a_was_price_below_the_price():
    owner = staff("operations_manager", "sheet2@example.com")
    a, b = Sku.objects.order_by("pk")[:2]
    Sku.objects.filter(pk=a.pk).update(barcode="6299999000024")
    rows = [
        {"line": 2, "sku_code": b.sku_code, "barcode": "6299999000024"},  # a's barcode
        {"line": 3, "sku_code": a.sku_code, "price": "12,5x"},
    ]
    out = owner.post(f"{SHEET}/import", {"rows": rows}, format="json").json()
    assert out["problems"] == 2 and all(r["problem"] for r in out["rows"])
    low = [{"line": 2, "sku_code": a.sku_code, "price": "100", "compare_at": "90"}]
    assert owner.post(f"{SHEET}/import", {"rows": low}, format="json").json()["problems"] == 1
    swap = [  # moving a barcode from one item to another in the same sheet is fine
        {"line": 2, "sku_code": a.sku_code, "barcode": ""},
        {"line": 3, "sku_code": b.sku_code, "barcode": "6299999000024"},
    ]
    assert owner.post(f"{SHEET}/import", {"rows": swap, "apply": True}, format="json").json()["applied"] is True
    assert Sku.objects.get(pk=b.pk).barcode == "6299999000024"
    assert staff("customer_support", "sheet-cs@example.com").get(SHEET).status_code == 403
    assert Decimal(Sku.objects.get(pk=a.pk).price_amount) > 0
