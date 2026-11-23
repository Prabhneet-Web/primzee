"""The two rules every hand-entered money record obeys: nothing changes in a closed month, and nothing matched to a
bank statement line changes until it's unmatched (the reconciliation would silently break)."""

from datetime import date

from django.utils import formats, timezone
from django.utils.translation import gettext as _

from accounting.ledger import locked_through
from accounting.models import BankLine
from core.errors import ApiError


def ensure_open(*days: date | None, field: str = "date") -> None:
    locked = locked_through()
    if locked and any(d and d <= locked for d in days):
        raise ApiError(
            "period_closed",
            _("The books are closed through %(date)s. Pick a later date, or reopen that month in Month end.")
            % {"date": formats.date_format(locked, "j F Y")},
            fields={field: ["closed"]},
        )


def not_future(day: date, field: str = "date") -> None:
    if day > timezone.localdate():
        raise ApiError(
            "future_date", _("That date is in the future. Money is recorded once it moves."), fields={field: ["future"]}
        )


def ensure_unmatched(key: str) -> None:
    if BankLine.objects.filter(matched_key=key).exists():
        raise ApiError(
            "matched_to_bank", _("This is matched to a line on the bank statement. Unmatch it in Bank first."), 409
        )
