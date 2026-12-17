"""Month end and the accountant's tools: closing months (nothing dated in them can change afterwards), reopening
them (owner only, with a reason), hand-written adjustments, the trial balance and one account's ledger."""

from datetime import date, timedelta
from decimal import Decimal

from django.db import connection, transaction
from django.db.models import Count, Sum
from django.shortcuts import get_object_or_404
from django.utils import formats, timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from accounting import ledger as books
from accounting.locks import ensure_open, ensure_unmatched, not_future
from accounting.models import Adjustment, AdjustmentLine, BankLine, PeriodClose, Transfer
from accounting.views import LEAD, READ, WRITE, CheckSerializer, _cod_outstanding, _range, integrity_checks, money
from administration.reports import _csv
from administration.staff import StaffView, audit
from core.errors import ApiError
from core.parsers import query_date
from inventory.models import InventoryMovement
from payments.models import Refund

ZERO = books.ZERO


def month_end(day: date) -> date:
    return (day.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)


def _when(day: date) -> str:
    return formats.date_format(day, "j F Y")


# ------------------------------------------------------------------ trial balance and one account's ledger


class TrialRow(serializers.Serializer):
    account = serializers.CharField()
    opening = money(help_text="Debit minus credit before the period")
    debit = money()
    credit = money()
    closing = money()


class TrialBalance(serializers.Serializer):
    start = serializers.DateField()
    end = serializers.DateField()
    rows = TrialRow(many=True)
    total_debit = money()
    total_credit = money()


class TrialBalanceView(StaffView):
    """Every account's opening balance, debits, credits and closing balance for the period. ?export=csv."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("from", date),
            OpenApiParameter("to", date),
            OpenApiParameter("export", str, enum=["csv"]),
        ],
        responses=TrialBalance,
    )
    def get(self, request):
        start, end = _range(request)
        read = books.Reader()
        rows = books.trial_balance(read.balances(start - timedelta(days=1)), read.flows(start, end))
        if request.query_params.get("export") == "csv":
            return _csv(
                f"primzee-trial-balance-{start}-{end}",
                [
                    "Account",
                    "Account name",
                    "Type",
                    "Opening (Dr-Cr)",
                    "Debit (QAR)",
                    "Credit (QAR)",
                    "Closing (Dr-Cr)",
                ],
                [
                    [r["account"], *books.ACCOUNTS[r["account"]], r["opening"], r["debit"], r["credit"], r["closing"]]
                    for r in rows
                ],
            )
        return Response(
            TrialBalance(
                {
                    "start": start,
                    "end": end,
                    "rows": rows,
                    "total_debit": sum((r["debit"] for r in rows), ZERO),
                    "total_credit": sum((r["credit"] for r in rows), ZERO),
                }
            ).data
        )


class LedgerRow(serializers.Serializer):
    on = serializers.DateField()
    kind = serializers.CharField()
    ref = serializers.CharField()
    memo = serializers.CharField()
    key = serializers.CharField()
    debit = money()
    credit = money()
    balance = money(help_text="Debit minus credit after this line")


class AccountLedger(serializers.Serializer):
    account = serializers.CharField()
    opening = money()
    closing = money()
    rows = LedgerRow(many=True)


class AccountLedgerView(StaffView):
    """One account, line by line, with the running balance (debit minus credit). ?export=csv."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("account", str, required=True),
            OpenApiParameter("from", date),
            OpenApiParameter("to", date),
            OpenApiParameter("export", str, enum=["csv"]),
        ],
        responses=AccountLedger,
    )
    def get(self, request):
        start, end = _range(request)
        account = request.query_params.get("account", "")
        if account not in books.ACCOUNTS:
            raise ApiError("unknown_account", _("There's no account %(code)s.") % {"code": account})
        read = books.Reader()
        opening = read.balances(start - timedelta(days=1)).get(account, ZERO)
        period = (
            [e for e in read.entries if start <= e.on <= end] if start >= read.open_from else books.journal(start, end)
        )
        rows: list[dict] = []
        running = opening
        for e in period:
            for a, d, c in e.lines:
                if a == account:
                    running += d - c
                    rows.append(
                        {
                            "on": e.on,
                            "kind": e.kind,
                            "ref": e.ref,
                            "memo": e.memo,
                            "key": e.key,
                            "debit": d,
                            "credit": c,
                            "balance": running,
                        }
                    )
        if request.query_params.get("export") == "csv":
            return _csv(
                f"primzee-ledger-{account}-{start}-{end}",
                [
                    "Date",
                    "Entry ID",
                    "Entry",
                    "Reference",
                    "Description",
                    "Debit (QAR)",
                    "Credit (QAR)",
                    "Balance (Dr-Cr)",
                ],
                [[start.isoformat(), "", "opening", "", "Opening balance", "", "", opening]]
                + [
                    [
                        r["on"].isoformat(),
                        r["key"],
                        r["kind"],
                        r["ref"],
                        r["memo"],
                        r["debit"] or "",
                        r["credit"] or "",
                        r["balance"],
                    ]
                    for r in rows
                ],
            )
        return Response(AccountLedger({"account": account, "opening": opening, "closing": running, "rows": rows}).data)


# ------------------------------------------------------------------ adjustments


class AdjustmentLineSerializer(serializers.Serializer):
    account = serializers.ChoiceField(choices=list(books.ACCOUNTS))
    debit = serializers.DecimalField(max_digits=12, decimal_places=3, min_value=Decimal("0"), default=Decimal("0"))
    credit = serializers.DecimalField(max_digits=12, decimal_places=3, min_value=Decimal("0"), default=Decimal("0"))

    def validate(self, attrs):
        if (attrs["debit"] > 0) == (attrs["credit"] > 0):
            raise serializers.ValidationError(_("Each line is a debit or a credit, not both and not zero."))
        return attrs


class AdjustmentSerializer(serializers.ModelSerializer):
    lines = AdjustmentLineSerializer(many=True)
    created_by = serializers.EmailField(source="created_by.email", read_only=True, allow_null=True, default=None)

    class Meta:
        model = Adjustment
        fields = ["id", "on", "memo", "reference", "lines", "created_by", "created_at"]
        read_only_fields = ["id", "created_by", "created_at"]

    def validate(self, attrs):
        if not 2 <= len(attrs["lines"]) <= 50:
            raise serializers.ValidationError({"lines": _("An adjustment needs at least two lines (and at most 50).")})
        debit = sum((line["debit"] for line in attrs["lines"]), ZERO)
        credit = sum((line["credit"] for line in attrs["lines"]), ZERO)
        if debit != credit:
            raise serializers.ValidationError(
                {"lines": _("Debits (QAR %(d)s) and credits (QAR %(c)s) must be equal.") % {"d": debit, "c": credit}}
            )
        return attrs


class AdjustmentsView(StaffView):
    permissions = {"GET": READ, "POST": WRITE}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("from", date), OpenApiParameter("to", date)],
        responses=AdjustmentSerializer(many=True),
    )
    def get(self, request):
        start, end = _range(request)
        rows = (
            Adjustment.objects.filter(on__gte=start, on__lte=end).prefetch_related("lines").select_related("created_by")
        )
        return Response(AdjustmentSerializer(rows.order_by("-on", "-pk"), many=True).data)

    @extend_schema(tags=["admin"], request=AdjustmentSerializer, responses={201: AdjustmentSerializer})
    def post(self, request):
        data = AdjustmentSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        not_future(v["on"], "on")
        ensure_open(v["on"], field="on")
        with transaction.atomic():
            adjustment = Adjustment.objects.create(
                on=v["on"], memo=v["memo"], reference=v.get("reference", ""), created_by=request.user
            )
            AdjustmentLine.objects.bulk_create([AdjustmentLine(adjustment=adjustment, **line) for line in v["lines"]])
        total = sum((line["debit"] for line in v["lines"]), ZERO)
        audit(request, "accounts.adjustment_create", adjustment, {"memo": adjustment.memo, "amount": str(total)})
        return Response(AdjustmentSerializer(adjustment).data, status=201)


class AdjustmentView(StaffView):
    permissions = {"DELETE": WRITE}

    @extend_schema(tags=["admin"], responses={204: None})
    def delete(self, request, adjustment_id: int):
        adjustment = get_object_or_404(Adjustment, pk=adjustment_id)
        ensure_open(adjustment.on, field="on")
        ensure_unmatched(f"aj:{adjustment.pk}")
        audit(request, "accounts.adjustment_delete", adjustment, {"memo": adjustment.memo})
        adjustment.delete()
        return Response(status=204)


# ------------------------------------------------------------------ month end


class HistoryRow(serializers.Serializer):
    closed_through = serializers.DateField(allow_null=True)
    action = serializers.ChoiceField(choices=["close", "reopen"])
    reason = serializers.CharField()
    by = serializers.EmailField(source="created_by.email", allow_null=True, default=None)
    at = serializers.DateTimeField(source="created_at")


class MonthEnd(serializers.Serializer):
    locked_through = serializers.DateField(allow_null=True)
    through = serializers.DateField(allow_null=True, help_text="The month end these checks are for")
    closable = serializers.ListField(child=serializers.DateField(), help_text="Month ends that can be closed")
    checks = CheckSerializer(many=True)
    blocked = serializers.BooleanField(help_text="An error must be fixed before closing")
    history = HistoryRow(many=True)


def _closable(locked: date | None, first: date | None) -> list[date]:
    """Month ends after the lock (or from the first entry) up to the last month that has ended."""
    today = timezone.localdate()
    start = (locked + timedelta(days=1)) if locked else first
    out: list[date] = []
    if not start:
        return out
    d = month_end(start)
    while d < today:
        out.append(d)
        d = month_end(d + timedelta(days=1))
    return out


def _month_checks(start: date, through: date, read: "books.Books", *, live: bool = False) -> list[dict]:
    """The checklist for closing [start, through]. `read`: Books from LEAD before `start` to today."""
    drift = books.closed_drift() if live else books.nightly_checks()["drift"]
    checks = integrity_checks(read.balances(timezone.localdate()), books.unsettled_orders(read.entries, start), drift)

    def add(code, level, title, detail="", amount=None, count=None):
        checks.append(
            {"code": code, "level": level, "title": title, "detail": detail, "amount": amount, "count": count}
        )

    uncosted = InventoryMovement.objects.filter(
        movement_type="shipment", unit_cost__isnull=True, created_at__date__gte=start, created_at__date__lte=through
    ).aggregate(n=Count("pk"), boxes=Sum("quantity_delta"))
    add(
        "sales_without_cost",
        "warn" if uncosted["n"] else "ok",
        _("%(boxes)s boxes sold have no cost") % {"boxes": -(uncosted["boxes"] or 0)}
        if uncosted["n"]
        else _("Every box sold has a cost"),
        _("After closing, their cost is booked on the day you add it.") if uncosted["n"] else "",
    )
    lines = BankLine.objects.filter(on__lte=through)
    last = BankLine.objects.order_by("-on").values_list("on", flat=True).first()
    unmatched = lines.filter(matched_key="").count()
    if last is None:
        add(
            "bank_statement",
            "warn",
            _("No bank statement imported"),
            _("Import it in Bank to check the books against the bank."),
        )
    elif last < through or unmatched:
        add(
            "bank_statement",
            "warn",
            _("The bank isn't fully reconciled to %(date)s") % {"date": _when(through)},
            (_("%(n)s statement lines aren't matched. ") % {"n": unmatched} if unmatched else "")
            + (_("The statement ends on %(date)s.") % {"date": _when(last)} if last < through else ""),
            count=unmatched,
        )
    else:
        add("bank_statement", "ok", _("The bank is reconciled to %(date)s") % {"date": _when(through)})
    held = _cod_outstanding().filter(captured_at__date__lte=through).aggregate(n=Count("pk"), total=Sum("amount"))
    if held["n"]:
        add(
            "cod_with_couriers",
            "info",
            _("Couriers still held cash from %(n)s deliveries at month end") % {"n": held["n"]},
            _("Record any payouts that reached the bank by then."),
            amount=held["total"],
            count=held["n"],
        )
    gateway = read.balances(through).get("1100", ZERO)
    if gateway > 0:
        add(
            "gateway_balance",
            "info",
            _("Card money still at the gateway at month end"),
            _("Record the gateway payouts that reached the bank by then.")
            if Transfer.objects.filter(kind="gateway_payout").exists()
            else _("No gateway payout has been recorded yet."),
            amount=gateway,
        )
    waiting = Refund.objects.filter(
        refund_status__in=["requested", "processing"], created_at__date__lte=through
    ).count()
    if waiting:
        add("refunds_waiting", "info", _("%(n)s refunds were still waiting to be paid") % {"n": waiting}, count=waiting)
    return checks


class MonthEndView(StaffView):
    """Where the books are closed, what can be closed next, and the checks for it (?through=a month end)."""

    permissions = {"GET": READ}

    @extend_schema(tags=["admin"], parameters=[OpenApiParameter("through", date)], responses=MonthEnd)
    def get(self, request):
        locked = books.locked_through()
        first = None if locked else books.first_day()
        closable = _closable(locked, first)
        through = query_date(request, "through") or (closable[0] if closable else None)
        if through and through not in closable:
            raise ApiError(
                "not_closable",
                _("Pick a month end that has passed and isn't closed yet."),
                fields={"through": ["invalid"]},
            )
        start = (locked + timedelta(days=1)) if locked else (first or through)
        checks = (
            _month_checks(start, through, books.Books(start - LEAD, timezone.localdate())) if through and start else []
        )
        return Response(
            MonthEnd(
                {
                    "locked_through": locked,
                    "through": through,
                    "closable": closable,
                    "checks": checks,
                    "blocked": any(c["level"] == "error" for c in checks),
                    "history": [
                        {
                            **row.__dict__,
                            "created_by": row.created_by,
                            "action": "close" if row.reason == "" else "reopen",
                        }
                        for row in PeriodClose.objects.select_related("created_by").order_by("-pk")[:50]
                    ],
                }
            ).data
        )


class CloseInput(serializers.Serializer):
    through = serializers.DateField(help_text="The last day of the month to close")


class ReopenInput(serializers.Serializer):
    through = serializers.DateField(allow_null=True, help_text="Keep months closed through this month end (null: none)")
    reason = serializers.CharField(min_length=5, max_length=255)


def _snapshot(totals: dict) -> dict[str, str]:
    return {k: str(v) for k, v in totals.items() if v}


class CloseView(StaffView):
    """Close the books through a month end: from then on nothing dated on or before it can be added, changed or
    deleted, and every account's balance is saved to catch anything that slips through."""

    permissions = {"POST": WRITE}

    @extend_schema(tags=["admin"], request=CloseInput, responses={201: None})
    def post(self, request):
        data = CloseInput(data=request.data)
        data.is_valid(raise_exception=True)
        through = data.validated_data["through"]
        with transaction.atomic():
            # One close at a time, the very first too (a row lock finds nothing to lock while the table is empty).
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_advisory_xact_lock(hashtext('accounts.close'))")
            locked = books.locked_through()
            first = None if locked else books.first_day()
            if through not in _closable(locked, first):
                raise ApiError(
                    "not_closable",
                    _("Pick a month end that has passed and isn't closed yet."),
                    fields={"through": ["invalid"]},
                )
            start = (locked + timedelta(days=1)) if locked else (first or through)
            read = books.Books(start - LEAD, timezone.localdate())
            # Live: a change in the months already closed must stop this close, not be absorbed into its snapshot.
            checks = _month_checks(start, through, read, live=True)
            blocking = [c for c in checks if c["level"] == "error"]
            if blocking:
                raise ApiError("close_blocked", _("Fix this first: %(what)s") % {"what": blocking[0]["title"]}, 409)
            row = PeriodClose.objects.create(
                closed_through=through, totals=_snapshot(read.balances(through)), created_by=request.user
            )
        books.after_close(books.unsettled_orders(read.entries, start))
        audit(request, "accounts.close", row, {"through": through.isoformat()})
        return Response({"locked_through": through}, status=201)


class ReopenView(StaffView):
    """Reopen closed months (the owner, with a reason): keep months closed only through `through`, or none."""

    permissions = {"POST": "accounts.reopen"}

    @extend_schema(tags=["admin"], request=ReopenInput, responses={201: None})
    def post(self, request):
        data = ReopenInput(data=request.data)
        data.is_valid(raise_exception=True)
        through, reason = data.validated_data["through"], data.validated_data["reason"]
        locked = books.locked_through()
        if locked is None or (through is not None and (through >= locked or through != month_end(through))):
            raise ApiError(
                "not_reopenable", _("Pick a month end before the one closed now."), fields={"through": ["invalid"]}
            )
        # Recomputed from the beginning, never copied from an older close: those months may have changed since.
        row = PeriodClose.objects.create(
            closed_through=through,
            totals=_snapshot(books.totals(books.journal(None, through))) if through else {},
            reason=reason,
            created_by=request.user,
        )
        audit(
            request,
            "accounts.reopen",
            row,
            {"from": locked.isoformat(), "to": through.isoformat() if through else None, "reason": reason},
        )
        return Response({"locked_through": through}, status=201)


class Lock(serializers.Serializer):
    locked_through = serializers.DateField(allow_null=True)


class LockView(StaffView):
    """Where the books are closed, so date pickers can grey out closed days (the API refuses them anyway)."""

    permissions = {"GET": READ}

    @extend_schema(tags=["admin"], responses=Lock)
    def get(self, request):
        return Response(Lock({"locked_through": books.locked_through()}).data)
