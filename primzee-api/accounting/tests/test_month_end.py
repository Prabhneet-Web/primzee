"""Month end: a closed month can't change (adding, editing or deleting anything dated in it is refused); a cost added
later for a box sold in it is booked on the day it's added; anything that slips past the locks is caught; only the
owner reopens, with a reason."""

from datetime import datetime, time, timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from accounting import ledger
from accounting.closing import month_end
from accounting.models import Expense, PeriodClose
from accounting.tasks import check_closed_books
from administration.tests.test_admin_orders import cod_order, staff
from administration.tests.test_admin_returns import ADMIN, delivered
from inventory.models import InventoryLot, InventoryMovement
from payments.models import GiftCard

pytestmark = pytest.mark.django_db
D = Decimal
ACC = f"{ADMIN}/accounts"


def last_month_end():
    return timezone.localdate().replace(day=1) - timedelta(days=1)


def test_a_closed_month_cannot_change_and_only_the_owner_reopens_it():
    finance, owner = staff("finance_manager", "fin@example.com"), staff("super_admin", "owner@example.com")
    today, last = timezone.localdate(), last_month_end()
    rent = {"spent_on": str(last), "category": "rent", "description": "Last month's rent", "amount": "1000"}
    assert finance.post(f"{ACC}/expenses", rent, format="json").status_code == 201
    status = finance.get(f"{ACC}/month-end").json()
    assert status["locked_through"] is None and status["through"] == str(last) and status["closable"] == [str(last)]
    assert not status["blocked"] and {c["code"] for c in status["checks"]} >= {"books_balance", "records_match"}
    assert finance.post(f"{ACC}/close", {"through": str(month_end(today))}, format="json").status_code == 400
    assert finance.post(f"{ACC}/close", {"through": str(last)}, format="json").status_code == 201
    assert finance.post(f"{ACC}/close", {"through": str(last)}, format="json").status_code == 400  # already closed
    assert finance.get(f"{ACC}/overview").json()["locked_through"] == str(last)

    # Nothing dated in it can be added, changed or removed.
    expense = Expense.objects.get()
    refused = [
        finance.post(f"{ACC}/expenses", rent, format="json"),
        finance.put(f"{ACC}/expenses/{expense.pk}", {**rent, "spent_on": str(today)}, format="json"),
        finance.delete(f"{ACC}/expenses/{expense.pk}"),
        finance.post(f"{ACC}/transfers", {"kind": "owner_in", "occurred_on": str(last), "amount": "5"}, format="json"),
        finance.post(
            f"{ACC}/adjustments",
            {
                "on": str(last),
                "memo": "x",
                "lines": [{"account": "6090", "debit": "1"}, {"account": "3000", "credit": "1"}],
            },
            format="json",
        ),
    ]
    assert [r.json()["error"]["code"] for r in refused] == ["period_closed"] * 5
    # Today is still open.
    assert finance.post(f"{ACC}/expenses", {**rent, "spent_on": str(today)}, format="json").status_code == 201

    # Anything that slips past the locks shows up as an error after the nightly check.
    Expense.objects.filter(pk=expense.pk).update(amount=D("900"))
    assert check_closed_books() == 2  # the rent and the bank it was paid from
    checks = {c["code"]: c for c in finance.get(f"{ACC}/overview").json()["checks"]}
    assert checks["closed_changed"]["level"] == "error"
    Expense.objects.filter(pk=expense.pk).update(amount=D("1000"))
    assert check_closed_books() == 0
    assert "closed_changed" not in {c["code"] for c in finance.get(f"{ACC}/overview").json()["checks"]}

    # Reopening is the owner's, with a reason; then the month can be corrected.
    reason = {"through": None, "reason": "Rent was 900"}
    assert finance.post(f"{ACC}/reopen", reason, format="json").status_code == 403
    assert owner.post(f"{ACC}/reopen", {**reason, "reason": "x"}, format="json").status_code == 400
    assert owner.post(f"{ACC}/reopen", reason, format="json").status_code == 201
    assert ledger.locked_through() is None
    assert finance.put(f"{ACC}/expenses/{expense.pk}", {**rent, "amount": "900"}, format="json").status_code == 200
    history = finance.get(f"{ACC}/month-end").json()["history"]
    assert [h["action"] for h in history] == ["reopen", "close"] and history[0]["reason"] == "Rent was 900"


def test_a_cost_added_after_closing_is_booked_the_day_it_is_added():
    finance = staff("finance_manager", "fin2@example.com")
    today, last = timezone.localdate(), last_month_end()
    rent = {"spent_on": str(last), "category": "rent", "description": "Rent", "amount": "10"}
    assert finance.post(f"{ACC}/expenses", rent, format="json").status_code == 201
    order = cod_order(quantity=2)
    lot_id = delivered(order)
    # The boxes left last month (as if this ran then). Another batch was costed back then too.
    then = timezone.make_aware(datetime.combine(last, time(12)))
    InventoryMovement.objects.filter(movement_type="shipment", inventory_lot_id=lot_id).update(created_at=then)
    other = InventoryLot.objects.exclude(pk=lot_id).filter(quantity_on_hand__gt=0).order_by("pk").first()
    assert other is not None
    InventoryMovement.objects.filter(inventory_lot=other).update(created_at=then)
    assert finance.put(f"{ADMIN}/inventory/lots/{other.pk}/cost", {"unit_cost": "20"}, format="json").status_code == 200
    assert finance.post(f"{ACC}/close", {"through": str(last)}, format="json").status_code == 201
    closed_cogs = ledger.totals(ledger.journal(None, last)).get("5000", D(0))

    assert finance.put(f"{ADMIN}/inventory/lots/{lot_id}/cost", {"unit_cost": "40"}, format="json").status_code == 200
    assert ledger.totals(ledger.journal(None, last)).get("5000", D(0)) == closed_cogs  # last month unchanged
    assert ledger.profit_and_loss(today, today)["cost_of_goods_sold"] == D("80")  # booked today
    shipped = InventoryMovement.objects.get(movement_type="shipment", inventory_lot_id=lot_id)
    assert shipped.cost_booked_on == today
    # It's booked in an open month, so correcting it again is fine.
    assert finance.put(f"{ADMIN}/inventory/lots/{lot_id}/cost", {"unit_cost": "35"}, format="json").status_code == 200
    assert ledger.profit_and_loss(today, today)["cost_of_goods_sold"] == D("70")
    assert ledger.closed_drift() == []

    # The batch costed inside the closed month can't be corrected until the month is reopened.
    fix = finance.put(f"{ADMIN}/inventory/lots/{other.pk}/cost", {"unit_cost": "25"}, format="json")
    assert fix.status_code == 409 and fix.json()["error"]["code"] == "cost_in_closed_month"
    assert ledger.closed_drift() == []


def test_closing_is_blocked_while_the_books_disagree_with_the_shop():
    finance = staff("finance_manager", "fin3@example.com")
    last = last_month_end()
    rent = {"spent_on": str(last), "category": "rent", "description": "Rent", "amount": "10"}
    finance.post(f"{ACC}/expenses", rent, format="json")
    GiftCard.objects.create(  # a card that never went through a sale or an issue: the books don't know it
        code="PRZG-ODD-CARD",
        initial_amount=50,
        balance_amount=50,
        card_status="active",
        purchaser_name="A",
        purchaser_email="a@example.com",
        recipient_name="B",
        recipient_email="b@example.com",
        send_on=last,
    )
    status = finance.get(f"{ACC}/month-end").json()
    assert status["blocked"] and next(c for c in status["checks"] if c["code"] == "records_match")["level"] == "error"
    blocked = finance.post(f"{ACC}/close", {"through": str(last)}, format="json")
    assert blocked.status_code == 409 and blocked.json()["error"]["code"] == "close_blocked"
    assert not PeriodClose.objects.exists()
