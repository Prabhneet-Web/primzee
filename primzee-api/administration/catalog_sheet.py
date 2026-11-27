"""PRIMZEE Admin: the catalogue as a spreadsheet. Download every item (shade x power x pack) with its barcode, prices
and status; change them in Excel; upload to see each change and problem first, then apply them all at once.

Only existing items change (matched by item code): new shades and powers come from the product editor's generator."""

from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration.reports import _csv
from administration.staff import StaffView, audit
from catalog.models import Sku
from content.services import published
from core.i18n import localized

READ, WRITE = "catalog.view", "catalog.update"
HEADER = ["sku_code", "product", "shade", "power", "barcode", "price", "compare_at", "status"]
CHANGEABLE = ("barcode", "price", "compare_at", "status")
FIELD = {"barcode": "barcode", "price": "price_amount", "compare_at": "compare_at_amount", "status": "sku_status"}


def _skus():
    return Sku.objects.select_related("variant__product").prefetch_related("attribute_values__attribute")


def _power(sku) -> str:
    return next(
        (str(a.value_number) for a in sku.attribute_values.all() if a.attribute.attribute_code == "lens_power"), ""
    )


class SheetExportView(StaffView):
    """Every item as CSV, in the columns the import reads back."""

    permissions = {"GET": READ}

    @extend_schema(tags=["admin"], responses={(200, "text/csv"): str})
    def get(self, request):
        rows = [
            [
                s.sku_code,
                localized(s.variant.product, "product_name"),
                localized(s.variant, "variant_name"),
                _power(s),
                s.barcode or "",
                s.price_amount,
                s.compare_at_amount if s.compare_at_amount is not None else "",
                s.sku_status,
            ]
            for s in _skus().order_by("variant__product__product_name", "variant__sort_order", "sku_code")
        ]
        return _csv("primzee-catalogue", HEADER, rows)


class SheetRow(serializers.Serializer):
    line = serializers.IntegerField(help_text="Its line in the file, for the messages")
    sku_code = serializers.CharField(max_length=60)
    barcode = serializers.CharField(max_length=40, required=False, allow_blank=True)
    price = serializers.CharField(max_length=20, required=False, allow_blank=True)
    compare_at = serializers.CharField(max_length=20, required=False, allow_blank=True)
    status = serializers.CharField(max_length=20, required=False, allow_blank=True)


class SheetInput(serializers.Serializer):
    rows = serializers.ListField(child=SheetRow(), min_length=1, max_length=20000)
    apply = serializers.BooleanField(default=False, help_text="False: only show what would change")


class Change(serializers.Serializer):
    field = serializers.ChoiceField(choices=list(CHANGEABLE))
    before = serializers.CharField(allow_null=True)
    after = serializers.CharField(allow_null=True)


class RowResult(serializers.Serializer):
    line = serializers.IntegerField()
    sku_code = serializers.CharField()
    changes = Change(many=True)
    problem = serializers.CharField(allow_null=True)


class SheetResult(serializers.Serializer):
    rows = RowResult(many=True, help_text="Lines with a change or a problem")
    changed = serializers.IntegerField(help_text="Items that change")
    problems = serializers.IntegerField()
    applied = serializers.BooleanField()


def _money(text: str) -> Decimal:
    value = Decimal(text.replace(",", "").replace("QAR", "").strip())
    if value < 0 or value != value.quantize(Decimal("0.001")):
        raise InvalidOperation
    return value


def _plan(rows: list[dict]) -> tuple[list[dict], dict[str, dict]]:
    """Each line's changes or its problem, and sku_code -> {model field: new value} for the lines without one."""
    skus = {s.sku_code: s for s in Sku.objects.filter(sku_code__in=[r["sku_code"].strip() for r in rows])}
    taken = dict(Sku.objects.exclude(barcode__isnull=True).values_list("barcode", "sku_code"))
    out, updates, seen = [], {}, set()
    for r in rows:
        code = r["sku_code"].strip()
        sku = skus.get(code)

        def problem(text: str, line=r["line"], code=code) -> None:
            out.append({"line": line, "sku_code": code, "changes": [], "problem": text})

        if sku is None:
            problem(_("No item has this code. Add the power in the product editor first."))
            continue
        if code in seen:
            problem(_("This item is on two lines. Keep one."))
            continue
        seen.add(code)
        new: dict = {}
        try:
            if "price" in r and r["price"].strip():
                new["price_amount"] = _money(r["price"])
            if "compare_at" in r:
                new["compare_at_amount"] = _money(r["compare_at"]) if r["compare_at"].strip() else None
        except InvalidOperation:
            problem(_("A price isn't a number of riyals (like 129 or 129.50)."))
            continue
        price = new.get("price_amount", sku.price_amount)
        compare = new.get("compare_at_amount", sku.compare_at_amount)
        if compare is not None and compare <= price:
            problem(_("The was-price must be higher than the price, or empty."))
            continue
        if "barcode" in r:
            barcode = r["barcode"].strip() or None
            owner = taken.get(barcode) if barcode else None
            if owner and owner != code:
                problem(_("Barcode %(barcode)s is already on %(other)s.") % {"barcode": barcode, "other": owner})
                continue
            new["barcode"] = barcode
        if "status" in r and r["status"].strip():
            status = r["status"].strip().lower()
            if status not in ("active", "inactive"):
                problem(_("Status is active or inactive."))
                continue
            new["sku_status"] = status
        names = [name for name, f in FIELD.items() if f in new and new[f] != getattr(sku, f)]
        changes = [
            {"field": name, "before": _text(getattr(sku, FIELD[name])), "after": _text(new[FIELD[name]])}
            for name in names
        ]
        if changes:
            out.append({"line": r["line"], "sku_code": code, "changes": changes, "problem": None})
            updates[code] = {FIELD[name]: new[FIELD[name]] for name in names}
            for c in changes:  # a barcode moving between two lines of the file is fine; a clash isn't
                if c["field"] == "barcode":
                    if c["before"]:
                        taken.pop(c["before"], None)
                    if c["after"]:
                        taken[c["after"]] = code
    return out, updates


def _text(value) -> str | None:
    return None if value is None else str(value)


class SheetImportView(StaffView):
    """Upload the edited sheet: every change and problem is listed; with `apply` (and no problems) they're saved
    together, or none are."""

    permissions = {"POST": WRITE}

    @extend_schema(tags=["admin"], request=SheetInput, responses=SheetResult)
    def post(self, request):
        data = SheetInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        out, updates = _plan(v["rows"])
        problems = sum(1 for r in out if r["problem"])
        applied = bool(v["apply"] and not problems and updates)
        if applied:
            with transaction.atomic():
                skus = {s.sku_code: s for s in Sku.objects.select_for_update().filter(sku_code__in=updates)}
                for code, fields in updates.items():
                    sku = skus[code]
                    for f, value in fields.items():
                        setattr(sku, f, value)
                    sku.save(update_fields=[*fields, "updated_at"])
            audit(request, "catalog.sheet_import", next(iter(skus.values())), {"items": len(updates)})
            published("catalog")
        body = {"rows": out, "changed": len(updates), "problems": problems, "applied": applied}
        return Response(SheetResult(body).data)
