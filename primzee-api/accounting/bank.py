"""Bank reconciliation: import the bank statement, match each line to the books (or record what's missing straight
from the line), and see the bank's balance next to the books' Bank account. Only account 1000 is reconciled."""

import hashlib
from collections import Counter
from datetime import date, timedelta
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from accounting import ledger as books
from accounting.locks import ensure_open
from accounting.models import (
    Adjustment,
    AdjustmentLine,
    BankLine,
    Expense,
    ExpenseCategory,
    Supplier,
    SupplierPayment,
    Transfer,
)
from accounting.views import READ, WRITE, _range, money
from administration.staff import StaffView, audit
from core.errors import ApiError

ZERO = books.ZERO
WINDOW = timedelta(days=10)  # a payment and its bank line are rarely further apart


def bank_entries(end: date | None = None) -> dict[str, dict]:
    """key -> the entry's effect on the Bank account (1000), for every entry that touches it. Only the sources that
    can move the bank are read (never sales or stock), so this stays quick however big the shop's history gets."""
    out: dict[str, dict] = {}
    for e in books.journal(None, end or timezone.localdate(), books.BANK_SOURCES):
        amount = sum((d - c for a, d, c in e.lines if a == "1000"), ZERO)
        if amount:
            out[e.key] = {"key": e.key, "on": e.on, "kind": e.kind, "ref": e.ref, "memo": e.memo, "amount": amount}
    return out


class EntrySummary(serializers.Serializer):
    key = serializers.CharField()
    on = serializers.DateField()
    kind = serializers.CharField()
    ref = serializers.CharField()
    memo = serializers.CharField()
    amount = money(help_text="+ into the bank, - out of it")


class BankLineSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    on = serializers.DateField()
    description = serializers.CharField()
    amount = money()
    balance = money(allow_null=True)
    reference = serializers.CharField()
    matched = EntrySummary(allow_null=True)
    suggestions = EntrySummary(many=True)


class BankSummary(serializers.Serializer):
    books_balance = money(help_text="The books' Bank account at the end of the period")
    statement_balance = money(allow_null=True, help_text="The last balance on the statement in the period")
    statement_on = serializers.DateField(allow_null=True)
    unmatched_lines = serializers.IntegerField()
    unmatched_in = money()
    unmatched_out = money()
    reconciled_through = serializers.DateField(allow_null=True, help_text="Every statement line up to here is matched")
    first_line = serializers.DateField(allow_null=True)
    last_line = serializers.DateField(allow_null=True)
    statement_opening = money(allow_null=True, help_text="The statement's balance before its first line")
    books_opening = money(allow_null=True, help_text="The books' Bank balance the day before the first line")
    opening_gap = money(
        allow_null=True,
        help_text="statement_opening - books_opening: what the books don't know about (needs a balance column); "
        "record it once as the opening balance",
    )


class BankView(serializers.Serializer):
    summary = BankSummary()
    lines = BankLineSerializer(many=True)
    not_on_statement = EntrySummary(many=True, help_text="Books entries in the period no statement line matches yet")


class BankLinesView(StaffView):
    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("from", date), OpenApiParameter("to", date)],
        responses=BankView,
    )
    def get(self, request):
        start, end = _range(request)
        entries = bank_entries()
        all_lines = list(BankLine.objects.order_by("on", "pk"))
        taken = {line.matched_key for line in all_lines if line.matched_key}
        free = [e for k, e in entries.items() if k not in taken]
        lines = [line for line in all_lines if start <= line.on <= end]
        out = []
        for line in reversed(lines):
            matched = entries.get(line.matched_key) if line.matched_key else None
            suggestions = []
            if not matched:
                suggestions = sorted(
                    (e for e in free if e["amount"] == line.amount and abs(e["on"] - line.on) <= WINDOW),
                    key=lambda e: abs(e["on"] - line.on),
                )[:3]
            out.append({**line.__dict__, "matched": matched, "suggestions": suggestions})
        unmatched = [line for line in lines if not entries.get(line.matched_key)]
        stated = next((line for line in reversed(lines) if line.balance is not None), None)
        first_open = next((line.on for line in all_lines if not entries.get(line.matched_key)), None)
        reconciled = (first_open - timedelta(days=1)) if first_open else (all_lines[-1].on if all_lines else None)
        summary = {
            "books_balance": sum((e["amount"] for e in entries.values() if e["on"] <= end), ZERO),
            "statement_balance": stated.balance if stated else None,
            "statement_on": stated.on if stated else None,
            "unmatched_lines": len(unmatched),
            "unmatched_in": sum((line.amount for line in unmatched if line.amount > 0), ZERO),
            "unmatched_out": sum((-line.amount for line in unmatched if line.amount < 0), ZERO),
            "reconciled_through": reconciled if all_lines and reconciled and reconciled >= all_lines[0].on else None,
            "first_line": all_lines[0].on if all_lines else None,
            "last_line": all_lines[-1].on if all_lines else None,
        }
        summary["statement_opening"], summary["books_opening"], summary["opening_gap"] = _opening_gap(
            all_lines, entries
        )
        since = all_lines[0].on if all_lines else start
        not_on_statement = sorted(
            (e for e in free if max(start, since) <= e["on"] <= end), key=lambda e: e["on"], reverse=True
        )
        return Response(BankView({"summary": summary, "lines": out, "not_on_statement": not_on_statement}).data)


def _opening_gap(
    lines: list[BankLine], entries: dict[str, dict]
) -> tuple[Decimal | None, Decimal | None, Decimal | None]:
    """The statement's balance before its first line, less the books' Bank balance the day before. Lines of one day
    can come in any order, so the opening is the (balance - amount) that isn't another same-day line's balance."""
    if not lines:
        return None, None, None
    first_day = [line for line in lines if line.on == lines[0].on and line.balance is not None]
    balances = {line.balance for line in first_day}
    openings = [line.balance - line.amount for line in first_day if line.balance is not None]
    opening = next((o for o in openings if o not in balances), openings[0] if openings else None)
    if opening is None:
        return None, None, None
    books_before = sum((e["amount"] for e in entries.values() if e["on"] < lines[0].on), ZERO)
    gap = opening - books_before
    return opening, books_before, gap if gap.copy_abs() >= books.TOUCH else ZERO


class ImportLine(serializers.Serializer):
    on = serializers.DateField()
    description = serializers.CharField(max_length=255, trim_whitespace=True)
    amount = serializers.DecimalField(max_digits=12, decimal_places=3, help_text="+ money in, - money out")
    balance = serializers.DecimalField(max_digits=14, decimal_places=3, required=False, allow_null=True, default=None)
    reference = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if attrs["amount"] == 0:
            raise serializers.ValidationError({"amount": _("A statement line needs an amount.")})
        if attrs["on"] > timezone.localdate():
            raise serializers.ValidationError({"on": _("That date is in the future.")})
        return attrs


class ImportInput(serializers.Serializer):
    lines = serializers.ListField(child=ImportLine(), min_length=1, max_length=5000)


class Imported(serializers.Serializer):
    added = serializers.IntegerField()
    skipped = serializers.IntegerField(help_text="Already imported before")


class BankImportView(StaffView):
    """Add statement lines. The same line imported twice is kept once, so overlapping statements are fine."""

    permissions = {"POST": WRITE}

    @extend_schema(tags=["admin"], request=ImportInput, responses={201: Imported})
    def post(self, request):
        data = ImportInput(data=request.data)
        data.is_valid(raise_exception=True)
        seen: Counter = Counter()
        rows = []
        for v in data.validated_data["lines"]:
            same = (v["on"].isoformat(), str(v["amount"].normalize()), v["description"], str(v["balance"]))
            seen[same] += 1  # two identical lines on one day are two lines; the same file again is not
            fingerprint = hashlib.sha256("|".join([*same, str(seen[same])]).encode()).hexdigest()
            rows.append(BankLine(fingerprint=fingerprint, created_by=request.user, **v))
        prints = [r.fingerprint for r in rows]
        before = set(BankLine.objects.filter(fingerprint__in=prints).values_list("fingerprint", flat=True))
        BankLine.objects.bulk_create([r for r in rows if r.fingerprint not in before], ignore_conflicts=True)
        added = BankLine.objects.filter(fingerprint__in=set(prints) - before).count()
        newest = BankLine.objects.order_by("-pk").first()
        if newest:
            audit(request, "accounts.bank_import", newest, {"lines": len(rows), "added": added})
        return Response({"added": added, "skipped": len(rows) - added}, status=201)


class MatchInput(serializers.Serializer):
    key = serializers.CharField(max_length=40)


class BankMatchView(StaffView):
    permissions = {"POST": WRITE, "DELETE": WRITE}

    @extend_schema(tags=["admin"], request=MatchInput, responses={200: BankLineSerializer})
    def post(self, request, line_id: int):
        line = get_object_or_404(BankLine, pk=line_id)
        data = MatchInput(data=request.data)
        data.is_valid(raise_exception=True)
        entry = bank_entries().get(data.validated_data["key"])
        if entry is None:
            raise ApiError(
                "no_such_entry",
                _("That entry doesn't touch the bank. Reload and pick again."),
                fields={"key": ["unknown"]},
            )
        if entry["amount"] != line.amount:
            raise ApiError(
                "amounts_differ",
                _(
                    "The statement says QAR %(line)s; that entry is QAR %(entry)s. "
                    "Fix the entry, or record the difference."
                )
                % {"line": line.amount, "entry": entry["amount"]},
                fields={"key": ["amount"]},
            )
        return Response(_match(request, line, entry))

    @extend_schema(tags=["admin"], responses={200: BankLineSerializer})
    def delete(self, request, line_id: int):
        line = get_object_or_404(BankLine, pk=line_id)
        audit(request, "accounts.bank_unmatch", line, {"key": line.matched_key})
        line.matched_key = ""
        line.save(update_fields=["matched_key"])
        return Response(BankLineSerializer({**line.__dict__, "matched": None, "suggestions": []}).data)


def _match(request, line: BankLine, entry: dict) -> dict:
    line.matched_key = entry["key"]
    try:
        with transaction.atomic():
            line.save(update_fields=["matched_key"])
    except IntegrityError:
        raise ApiError("already_matched", _("Another statement line is already matched to that entry."), 409) from None
    audit(request, "accounts.bank_match", line, {"key": entry["key"]})
    return BankLineSerializer({**line.__dict__, "matched": entry, "suggestions": []}).data


class RecordInput(serializers.Serializer):
    record_as = serializers.ChoiceField(
        choices=["expense", "supplier_payment", "owner_in", "owner_out", "gateway_payout", "other_income"]
    )
    category = serializers.ChoiceField(choices=ExpenseCategory.choices, required=False)
    description = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    supplier_id = serializers.PrimaryKeyRelatedField(queryset=Supplier.objects.all(), required=False, allow_null=True)
    fee = serializers.DecimalField(
        max_digits=12, decimal_places=3, min_value=Decimal("0"), required=False, default=Decimal("0")
    )


IN, OUT = {"owner_in", "gateway_payout", "other_income"}, {"expense", "supplier_payment", "owner_out"}


class BankRecordView(StaffView):
    """Record a statement line that isn't in the books yet (a bank fee, rent paid by transfer, money the owner put
    in...) and match it in one step. The new record is dated on the statement line's day."""

    permissions = {"POST": WRITE}

    @extend_schema(tags=["admin"], request=RecordInput, responses={201: BankLineSerializer})
    def post(self, request, line_id: int):
        line = get_object_or_404(BankLine, pk=line_id)
        data = RecordInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if line.matched_key and bank_entries().get(line.matched_key):
            raise ApiError("already_matched", _("This line is already matched. Unmatch it first."), 409)
        kind, amount = v["record_as"], abs(line.amount)
        if (kind in IN) != (line.amount > 0):
            raise ApiError(
                "wrong_direction",
                _("Money came in on this line.") if line.amount > 0 else _("Money went out on this line."),
                fields={"record_as": ["direction"]},
            )
        ensure_open(line.on, field="record_as")
        what = v["description"] or line.description[:200]
        with transaction.atomic():
            if kind == "expense":
                if not v.get("category"):
                    raise ApiError(
                        "category_required", _("Pick what kind of cost it was."), fields={"category": ["required"]}
                    )
                expense = Expense.objects.create(
                    spent_on=line.on,
                    category=v["category"],
                    description=what,
                    amount=amount,
                    paid_from="bank",
                    created_by=request.user,
                )
                key = f"ex:{expense.pk}"
            elif kind == "supplier_payment":
                if not v.get("supplier_id"):
                    raise ApiError(
                        "supplier_required", _("Pick the supplier that was paid."), fields={"supplier_id": ["required"]}
                    )
                payment = SupplierPayment.objects.create(
                    supplier=v["supplier_id"],
                    paid_on=line.on,
                    amount=amount,
                    paid_from="bank",
                    reference=line.reference,
                    note=what[:255],
                    created_by=request.user,
                )
                key = f"sp:{payment.pk}"
            elif kind == "other_income":
                adjustment = Adjustment.objects.create(
                    on=line.on, memo=what, reference=line.reference[:60], created_by=request.user
                )
                AdjustmentLine.objects.bulk_create(
                    [
                        AdjustmentLine(adjustment=adjustment, account="1000", debit=amount),
                        AdjustmentLine(adjustment=adjustment, account="4300", credit=amount),
                    ]
                )
                key = f"aj:{adjustment.pk}"
            else:
                transfer = Transfer.objects.create(
                    kind=kind,
                    occurred_on=line.on,
                    amount=amount,
                    fee=v["fee"] if kind == "gateway_payout" else ZERO,
                    reference=line.reference,
                    note=what[:255],
                    created_by=request.user,
                )
                key = f"tr:{transfer.pk}"
            result = _match(request, line, bank_entries()[key])  # every record above moves the bank
        audit(request, "accounts.bank_record", line, {"as": kind, "key": key})
        return Response(result, status=201)


class BankLineView(StaffView):
    permissions = {"DELETE": WRITE}

    @extend_schema(tags=["admin"], responses={204: None})
    def delete(self, request, line_id: int):
        """Remove a statement line imported by mistake (only while it isn't matched)."""
        line = get_object_or_404(BankLine, pk=line_id)
        if line.matched_key and bank_entries().get(line.matched_key):
            raise ApiError("already_matched", _("This line is matched. Unmatch it first."), 409)
        audit(request, "accounts.bank_line_delete", line, {"on": line.on.isoformat(), "amount": str(line.amount)})
        line.delete()
        return Response(status=204)
