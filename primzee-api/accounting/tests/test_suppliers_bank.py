"""Suppliers and bills (what each supplier is owed), the accountant's adjustments, the trial balance and one
account's ledger, and reconciling the bank statement against the books."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from accounting import ledger
from accounting.models import BankLine, Expense
from accounting.tests.test_ledger import books_now, moved
from administration.tests.test_admin_orders import staff
from administration.tests.test_admin_returns import ADMIN
from orders.tests.test_orders import SKU

pytestmark = pytest.mark.django_db
D = Decimal
ACC = f"{ADMIN}/accounts"


def test_bills_and_payments_track_what_each_supplier_is_owed():
    finance, stock = staff("finance_manager", "f@example.com"), staff("inventory_manager", "i@example.com")
    today = timezone.localdate()
    lenses = finance.post(f"{ACC}/suppliers", {"name": "PuraLenses", "contact": "+974 4400 0000"}, format="json").json()
    landlord = finance.post(f"{ACC}/suppliers", {"name": "Doha Properties"}, format="json").json()
    assert finance.post(f"{ACC}/suppliers", {"name": "PuraLenses"}, format="json").status_code == 400  # unique
    # Stock staff pick a supplier when receiving, but don't see what anyone is owed.
    assert [s["name"] for s in stock.get(f"{ACC}/supplier-names").json()] == ["Doha Properties", "PuraLenses"]
    assert stock.get(f"{ACC}/suppliers").status_code == 403
    line = {"code": SKU, "quantity": 5, "lot_number": "SUP-1", "expiry_date": str(today + timedelta(days=400))}
    delivery = {"lines": [{**line, "unit_cost": "30"}], "note": "INV-77", "supplier_id": lenses["id"]}
    assert stock.post(f"{ADMIN}/inventory/receipts", delivery, format="json").status_code == 201

    start = books_now()
    bill = {
        "supplier_id": landlord["id"],
        "bill_number": "R-11",
        "bill_date": str(today),
        "due_date": str(today + timedelta(days=10)),
        "category": "rent",
        "description": "Next month's rent",
        "amount": "3000",
    }
    assert (
        finance.post(f"{ACC}/bills", {**bill, "due_date": str(today - timedelta(days=1))}, format="json").status_code
        == 400
    )
    made = finance.post(f"{ACC}/bills", bill, format="json")
    assert made.status_code == 201 and made.json()["status"] == "unpaid"
    bill_id = made.json()["id"]
    after_bill = books_now()
    assert moved(start, after_bill, "6000") == D("3000") and moved(start, after_bill, "2500") == D("-3000")

    pay = {"supplier_id": landlord["id"], "bill_id": bill_id, "paid_on": str(today), "amount": "3500"}
    too_much = finance.post(f"{ACC}/supplier-payments", pay, format="json")
    assert too_much.status_code == 400 and too_much.json()["error"]["code"] == "payment_too_big"
    wrong = finance.post(f"{ACC}/supplier-payments", {**pay, "supplier_id": lenses["id"], "amount": "1"}, format="json")
    assert wrong.json()["error"]["code"] == "bill_other_supplier"
    assert finance.post(f"{ACC}/supplier-payments", {**pay, "amount": "1000"}, format="json").status_code == 201
    assert finance.get(f"{ACC}/bills").json()[0]["status"] == "part_paid"
    assert finance.delete(f"{ACC}/bills/{bill_id}").status_code == 409  # it has payments
    assert finance.post(f"{ACC}/supplier-payments", {**pay, "amount": "2000"}, format="json").status_code == 201
    assert finance.get(f"{ACC}/bills").json() == []  # open bills only
    assert finance.get(f"{ACC}/bills", {"status": "all"}).json()[0]["status"] == "paid"
    on_account = {"supplier_id": lenses["id"], "paid_on": str(today), "amount": "100", "paid_from": "cash"}
    assert finance.post(f"{ACC}/supplier-payments", on_account, format="json").status_code == 201

    rows = {r["name"]: r for r in finance.get(f"{ACC}/suppliers").json()}
    assert D(rows["PuraLenses"]["stock_received"]) == D("150") and D(rows["PuraLenses"]["owed"]) == D("50")
    assert D(rows["Doha Properties"]["owed"]) == 0 and rows["Doha Properties"]["open_bills"] == 0
    detail = finance.get(f"{ACC}/suppliers/{lenses['id']}").json()
    assert [(x["kind"], D(x["balance"])) for x in detail["statement"]] == [("stock", D("150")), ("payment", D("50"))]
    assert -books_now()["2500"] == D("50")  # the books owe exactly what the suppliers are owed
    assert moved(after_bill, books_now(), "1010") == D("-100")


def test_adjustments_balance_and_the_trial_balance_and_ledger_add_up():
    finance = staff("finance_manager", "acct@example.com")
    today = str(timezone.localdate())
    lines = [{"account": "6090", "debit": "100"}, {"account": "3000", "credit": "90"}]
    unbalanced = finance.post(
        f"{ACC}/adjustments", {"on": today, "memo": "Depreciation", "lines": lines}, format="json"
    )
    assert unbalanced.status_code == 400
    both = [{"account": "6090", "debit": "5", "credit": "5"}, {"account": "3000", "credit": "5"}]
    assert (
        finance.post(f"{ACC}/adjustments", {"on": today, "memo": "x", "lines": both}, format="json").status_code == 400
    )
    unknown = [{"account": "9999", "debit": "5"}, {"account": "3000", "credit": "5"}]
    assert (
        finance.post(f"{ACC}/adjustments", {"on": today, "memo": "x", "lines": unknown}, format="json").status_code
        == 400
    )
    good = [{"account": "6090", "debit": "100"}, {"account": "3000", "credit": "100"}]
    made = finance.post(
        f"{ACC}/adjustments", {"on": today, "memo": "Owner paid a bill personally", "lines": good}, format="json"
    )
    assert made.status_code == 201, made.json()

    tb = finance.get(f"{ACC}/trial-balance", {"from": today, "to": today}).json()
    assert tb["total_debit"] == tb["total_credit"]
    for r in tb["rows"]:
        assert D(r["closing"]) == D(r["opening"]) + D(r["debit"]) - D(r["credit"])
    assert sum(D(r["closing"]) for r in tb["rows"]) == 0
    assert D(next(r for r in tb["rows"] if r["account"] == "6090")["debit"]) >= D("100")
    csv = finance.get(f"{ACC}/trial-balance", {"from": today, "to": today, "export": "csv"})
    assert csv["Content-Type"].startswith("text/csv")

    ledger_6090 = finance.get(f"{ACC}/ledger", {"account": "6090", "from": today, "to": today}).json()
    assert D(ledger_6090["closing"]) == D(ledger_6090["opening"]) + sum(
        D(r["debit"]) - D(r["credit"]) for r in ledger_6090["rows"]
    )
    assert ledger_6090["rows"][-1]["balance"] == ledger_6090["closing"]
    assert finance.get(f"{ACC}/ledger", {"account": "9999"}).status_code == 400
    entry = next(
        e for e in finance.get(f"{ACC}/journal", {"from": today, "to": today}).json() if e["kind"] == "adjustment"
    )
    assert entry["key"] == f"aj:{made.json()['id']}"
    assert finance.delete(f"{ACC}/adjustments/{made.json()['id']}").status_code == 204


def test_the_bank_statement_is_matched_to_the_books():
    finance = staff("finance_manager", "bank@example.com")
    today = str(timezone.localdate())
    ads = finance.post(
        f"{ACC}/expenses",
        {"spent_on": today, "category": "marketing", "description": "Instagram ads", "amount": "250"},
        format="json",
    ).json()
    statement = {
        "lines": [
            {"on": today, "description": "POS META ADS", "amount": "-250", "balance": "9750"},
            {"on": today, "description": "BANK CHARGE", "amount": "-15", "balance": "9735"},
            {"on": today, "description": "TRANSFER FROM OWNER", "amount": "5000", "balance": "14735"},
        ]
    }
    assert finance.post(f"{ACC}/bank/import", statement, format="json").json() == {"added": 3, "skipped": 0}
    assert finance.post(f"{ACC}/bank/import", statement, format="json").json() == {"added": 0, "skipped": 3}
    view = finance.get(f"{ACC}/bank").json()
    assert view["summary"]["unmatched_lines"] == 3 and view["summary"]["statement_balance"] == "14735.000"
    # The bank held 10,000 before the first line (9750 + 250); the books knew nothing of it.
    assert view["summary"]["opening_gap"] == "10000.000" and view["summary"]["statement_opening"] == "10000.000"
    line = {x["description"]: x for x in view["lines"]}
    assert [s["key"] for s in line["POS META ADS"]["suggestions"]] == [f"ex:{ads['id']}"]
    assert line["BANK CHARGE"]["suggestions"] == []

    ad_line, fee_line, owner_line = (line[k]["id"] for k in ("POS META ADS", "BANK CHARGE", "TRANSFER FROM OWNER"))
    differ = finance.post(f"{ACC}/bank/{fee_line}/match", {"key": f"ex:{ads['id']}"}, format="json")
    assert differ.json()["error"]["code"] == "amounts_differ"
    assert finance.post(f"{ACC}/bank/{ad_line}/match", {"key": f"ex:{ads['id']}"}, format="json").status_code == 200
    # Lines that aren't in the books yet are recorded straight from the statement.
    wrong_way = finance.post(
        f"{ACC}/bank/{owner_line}/record", {"record_as": "expense", "category": "other"}, format="json"
    )
    assert wrong_way.json()["error"]["code"] == "wrong_direction"
    fee = finance.post(
        f"{ACC}/bank/{fee_line}/record", {"record_as": "expense", "category": "payment_fees"}, format="json"
    )
    assert fee.status_code == 201 and fee.json()["matched"]["amount"] == "-15.000"
    assert finance.post(f"{ACC}/bank/{owner_line}/record", {"record_as": "owner_in"}, format="json").status_code == 201
    summary = finance.get(f"{ACC}/bank").json()["summary"]
    assert summary["unmatched_lines"] == 0 and summary["reconciled_through"] == today
    assert Expense.objects.get(description="BANK CHARGE").category == "payment_fees"
    assert books_now()["6040"] == D("15")

    # Something matched to the statement can't silently change; unmatch first.
    assert finance.delete(f"{ACC}/expenses/{ads['id']}").json()["error"]["code"] == "matched_to_bank"
    assert finance.delete(f"{ACC}/bank/{ad_line}").status_code == 409
    assert finance.delete(f"{ACC}/bank/{ad_line}/match").status_code == 200
    assert finance.delete(f"{ACC}/expenses/{ads['id']}").status_code == 204
    assert finance.delete(f"{ACC}/bank/{ad_line}").status_code == 204
    assert BankLine.objects.count() == 2
    assert ledger.unsettled_orders(ledger.journal(None, timezone.localdate())) == []
