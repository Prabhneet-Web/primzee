import pytest

from administration.tests.test_admin_orders import cod_order, staff

pytestmark = pytest.mark.django_db
URL = "/api/v1/admin/reports"


def test_sales_group_and_hide_money_from_non_finance_roles():
    order = cod_order()  # 2 boxes of olive green, -2.00
    admin, ops = staff("super_admin"), staff("operations_manager")
    by_product = admin.get(f"{URL}/sales", {"group": "product"}).json()
    assert by_product["rows"][0]["boxes"] == 2 and by_product["totals"]["revenue"] == str(
        order.items.get().line_total_amount
    )
    hidden = ops.get(f"{URL}/sales", {"group": "product"}).json()
    assert hidden["rows"][0]["revenue"] is None and hidden["totals"]["revenue"] is None
    powers = admin.get(f"{URL}/sales", {"group": "power"}).json()["rows"]
    assert [(r["name"], r["boxes"]) for r in powers] == [("-2.000", 2)]
    by_method = admin.get(f"{URL}/sales", {"group": "payment"}).json()["rows"]
    assert by_method[0]["key"] == "cash_on_delivery" and by_method[0]["orders"] == 1

    csv = admin.get(f"{URL}/sales", {"group": "day", "export": "csv"})
    assert csv["Content-Type"].startswith("text/csv") and csv.content.decode().startswith(
        "﻿Day,Orders,Boxes,Revenue (QAR)"
    )
    assert "Revenue" not in ops.get(f"{URL}/sales", {"export": "csv"}).content.decode()

    assert admin.get(f"{URL}/sales", {"group": "colour"}).json()["error"]["code"] == "invalid_group"
    assert (
        admin.get(f"{URL}/sales", {"from": "2026-12-01", "to": "2026-11-01"}).json()["error"]["code"] == "invalid_dates"
    )


def test_payments_report_is_finance_only_and_tracks_cash_still_with_couriers():
    from administration.tests.test_admin_returns import delivered

    order = cod_order()
    assert staff("operations_manager").get(f"{URL}/payments").status_code == 403
    finance = staff("finance_manager")
    assert finance.get(f"{URL}/payments").json()["cod_to_collect_count"] == 0
    delivered(order)
    report = finance.get(f"{URL}/payments").json()
    cod = next(r for r in report["rows"] if r["payment_method"] == "cash_on_delivery")
    assert cod["captured"] == str(order.total_amount) and cod["captured_count"] == 1  # collected at the door


def test_stock_report_counts_boxes_and_sold_out_skus():
    rows = staff("super_admin").get(f"{URL}/stock").json()
    assert len(rows) == 10 and all(r["skus"] == 72 for r in rows)  # 3 shades x 24 powers each
    assert sum(r["sold_out"] for r in rows) > 0 and rows[0]["retail_value"] is not None


def test_csv_text_never_runs_as_a_spreadsheet_formula():
    from administration.reports import _cell

    cells = ["=HYPERLINK(1)", "+1+1", "@SUM(A1)", "-2+3", "\tx", "-12.00", "12", 5, "Hazel"]
    assert [_cell(v) for v in cells] == [
        "'=HYPERLINK(1)",
        "'+1+1",
        "'@SUM(A1)",
        "'-2+3",
        "'\tx",
        "-12.00",
        "12",
        5,
        "Hazel",
    ]
