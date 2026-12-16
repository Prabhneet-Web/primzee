"""PRIMZEE Admin, reports: sales by day / product / shade / power / payment method, payments and refunds,
cash-on-delivery to collect, and stock. Money columns need reports.finance. Every report also downloads as CSV
(?export=csv), the format accountants open in Excel.
"""

import csv
import re
from datetime import date, timedelta

from django.db.models import Count, F, Q, Sum
from django.http import HttpResponse
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration.dashboard import SOLD
from administration.staff import StaffView, permission_codes
from catalog.models import Sku
from core.errors import ApiError
from core.parsers import query_date
from orders.models import OrderItem
from payments.models import Payment, Refund
from shipping.models import Shipment

GROUPS = {
    "day": ("order__placed_at__date", "order__placed_at__date"),
    "category": ("sku__variant__product__category__category_slug", "sku__variant__product__category__category_name"),
    "product": ("product_name", "product_name"),
    "shade": ("sku__variant__variant_code", "variant_name"),
    "power": ("sku__attribute_values__value_number", "sku__attribute_values__value_number"),
}


def _period(request) -> tuple[date, date]:
    today = timezone.localdate()
    start = query_date(request, "from") or today - timedelta(days=29)
    end = query_date(request, "to") or today
    if start > end or (end - start).days > 366:
        raise ApiError(
            "invalid_dates", _("Pick a period of up to a year, start before end."), fields={"from": ["invalid"]}
        )
    return start, end


_NUMBER = re.compile(r"-?\d+(\.\d+)?")


def _cell(value):
    """Text Excel would run as a formula (=, +, -, @, tab, CR) gets a leading ' ; real numbers stay numbers."""
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r") and not _NUMBER.fullmatch(value):
        return "'" + value
    return value


def _csv(name: str, header: list[str], rows: list[list]) -> HttpResponse:
    response = HttpResponse(content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="{name}.csv"'
    response.write("﻿")  # BOM: Excel opens Arabic product names correctly
    writer = csv.writer(response)
    writer.writerow(header)
    writer.writerows([_cell(v) for v in row] for row in rows)
    return response


class SalesRowSerializer(serializers.Serializer):
    key = serializers.CharField()
    name = serializers.CharField()  # not "label": that belongs to DRF's Field
    orders = serializers.IntegerField()
    boxes = serializers.IntegerField()
    revenue = serializers.DecimalField(max_digits=14, decimal_places=3, allow_null=True)


class SalesReportSerializer(serializers.Serializer):
    group = serializers.CharField()
    start = serializers.DateField()
    end = serializers.DateField()
    rows = SalesRowSerializer(many=True)
    totals = SalesRowSerializer()


class SalesReportView(StaffView):
    """Boxes and orders sold, and (finance) revenue after discounts, grouped as asked. Delivery fees excluded."""

    permissions = {"GET": "reports.view"}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter(
                "group", str, enum=["day", "category", "product", "shade", "power", "payment"], default="day"
            ),
            OpenApiParameter("from", date),
            OpenApiParameter("to", date),
            OpenApiParameter("export", str, enum=["csv"]),
        ],
        responses=SalesReportSerializer,
    )
    def get(self, request):
        start, end = _period(request)
        group = request.query_params.get("group", "day")
        finance = "reports.finance" in permission_codes(request.user)
        items = OrderItem.objects.filter(
            order__order_status__in=SOLD, order__placed_at__date__gte=start, order__placed_at__date__lte=end
        )
        totals = items.aggregate(
            orders=Count("order", distinct=True), boxes=Sum("quantity"), revenue=Sum("line_total_amount")
        )
        if group == "payment":
            payments = Payment.objects.filter(order__in=items.values("order")).values("order_id", "payment_method")
            by_order = {p["order_id"]: p["payment_method"] for p in payments}
            rows: dict[str, dict] = {}
            for line in items.values("order_id").annotate(boxes=Sum("quantity"), revenue=Sum("line_total_amount")):
                method = by_order.get(line["order_id"], "unknown")
                agg = rows.setdefault(
                    method, {"key": method, "name": method.replace("_", " "), "orders": 0, "boxes": 0, "revenue": 0}
                )
                agg["orders"] += 1
                agg["boxes"] += line["boxes"]
                agg["revenue"] += line["revenue"]
            data = sorted(rows.values(), key=lambda r: -r["revenue"])
        elif group in GROUPS:
            key, label = GROUPS[group]
            if group == "power":
                items = items.filter(sku__attribute_values__attribute__attribute_code="lens_power")
            data = [
                {
                    "key": str(r["k"]),
                    "name": str(r["l"]),
                    "orders": r["orders"],
                    "boxes": r["boxes"],
                    "revenue": r["revenue"],
                }
                for r in items.values(k=F(key), l=F(label))
                .annotate(orders=Count("order", distinct=True), boxes=Sum("quantity"), revenue=Sum("line_total_amount"))
                .order_by("k" if group in ("day", "power") else "-boxes")
            ]
        else:
            raise ApiError(
                "invalid_group",
                "Group by day, category, product, shade, power or payment.",
                fields={"group": ["invalid"]},
            )
        if not finance:
            for row in data:
                row["revenue"] = None
        total = {"key": "total", "name": "Total", "orders": totals["orders"], "boxes": totals["boxes"] or 0,
                 "revenue": (totals["revenue"] or 0) if finance else None}  # fmt: skip
        if request.query_params.get("export") == "csv":
            header = [group.title(), "Orders", "Boxes"] + (["Revenue (QAR)"] if finance else [])
            lines = [[r["name"], r["orders"], r["boxes"]] + ([r["revenue"]] if finance else []) for r in [*data, total]]
            return _csv(f"primzee-sales-by-{group}-{start}-{end}", header, lines)
        return Response(
            SalesReportSerializer({"group": group, "start": start, "end": end, "rows": data, "totals": total}).data
        )


class MoneyRowSerializer(serializers.Serializer):
    payment_method = serializers.CharField()
    captured = serializers.DecimalField(max_digits=14, decimal_places=3)
    captured_count = serializers.IntegerField()
    refunded = serializers.DecimalField(max_digits=14, decimal_places=3)
    refunds_open = serializers.DecimalField(max_digits=14, decimal_places=3, help_text="Requested or awaiting transfer")


class PaymentsReportSerializer(serializers.Serializer):
    start = serializers.DateField()
    end = serializers.DateField()
    rows = MoneyRowSerializer(many=True)
    cod_to_collect = serializers.DecimalField(max_digits=14, decimal_places=3, help_text="Shipped, not yet delivered")
    cod_to_collect_count = serializers.IntegerField()


class PaymentsReportView(StaffView):
    """Money in (captured payments) and out (refunds) per method, and cash on delivery still with couriers."""

    permissions = {"GET": "reports.finance"}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("from", date),
            OpenApiParameter("to", date),
            OpenApiParameter("export", str, enum=["csv"]),
        ],
        responses=PaymentsReportSerializer,
    )
    def get(self, request):
        start, end = _period(request)
        within = Q(captured_at__date__gte=start, captured_at__date__lte=end)
        captured = {
            r["payment_method"]: r
            for r in Payment.objects.filter(within, payment_status__in=["captured", "refunded", "partially_refunded"])
            .values("payment_method")
            .annotate(captured=Sum("amount"), captured_count=Count("pk"))
        }
        refunds = Refund.objects.filter(created_at__date__gte=start, created_at__date__lte=end)
        done = dict(
            refunds.filter(refund_status="succeeded")
            .values_list("payment__payment_method")
            .annotate(n=Sum("refund_amount"))
        )
        open_ = dict(
            refunds.filter(refund_status__in=["requested", "processing"])
            .values_list("payment__payment_method")
            .annotate(n=Sum("refund_amount"))
        )
        rows = [
            {
                "payment_method": m,
                "captured": captured[m]["captured"] if m in captured else 0,
                "captured_count": captured[m]["captured_count"] if m in captured else 0,
                "refunded": done.get(m) or 0,
                "refunds_open": open_.get(m) or 0,
            }
            for m in ("card", "apple_pay", "google_pay", "cash_on_delivery")
        ]
        out = Shipment.objects.filter(shipment_status="in_transit", cod_amount__isnull=False).aggregate(
            n=Count("pk"), total=Sum("cod_amount")
        )
        if request.query_params.get("export") == "csv":
            lines = [
                [r["payment_method"], r["captured_count"], r["captured"], r["refunded"], r["refunds_open"]]
                for r in rows
            ]
            return _csv(
                f"primzee-payments-{start}-{end}",
                ["Method", "Payments", "Captured (QAR)", "Refunded (QAR)", "Refunds open (QAR)"],
                lines,
            )
        return Response(
            PaymentsReportSerializer(
                {
                    "start": start,
                    "end": end,
                    "rows": rows,
                    "cod_to_collect": out["total"] or 0,
                    "cod_to_collect_count": out["n"],
                }
            ).data
        )


class StockReportRowSerializer(serializers.Serializer):
    product_name = serializers.CharField()
    skus = serializers.IntegerField()
    sold_out = serializers.IntegerField()
    on_hand = serializers.IntegerField()
    retail_value = serializers.DecimalField(
        max_digits=14, decimal_places=3, allow_null=True, help_text="On hand x price"
    )


class StockReportView(StaffView):
    """Boxes on hand and sold-out SKUs per product (retail value for finance; cost prices aren't recorded)."""

    permissions = {"GET": "reports.view"}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("export", str, enum=["csv"])],
        responses=StockReportRowSerializer(many=True),
    )
    def get(self, request):
        finance = "reports.finance" in permission_codes(request.user)
        per_sku = (
            Sku.objects.filter(variant__product__product_status="active")
            .annotate(
                on_hand=Sum("inventory_items__quantity_on_hand", default=0),
                held=Sum("inventory_items__quantity_reserved", default=0),
            )
            .values("variant__product__product_name", "on_hand", "held", "price_amount")
        )
        products: dict[str, dict] = {}
        for s in per_sku:
            row = products.setdefault(
                s["variant__product__product_name"],
                {
                    "product_name": s["variant__product__product_name"],
                    "skus": 0,
                    "sold_out": 0,
                    "on_hand": 0,
                    "retail_value": 0,
                },
            )
            row["skus"] += 1
            row["sold_out"] += s["on_hand"] - s["held"] <= 0
            row["on_hand"] += s["on_hand"]
            row["retail_value"] += s["on_hand"] * s["price_amount"]
        rows = sorted(products.values(), key=lambda r: r["product_name"])
        if not finance:
            for row in rows:
                row["retail_value"] = None
        if request.query_params.get("export") == "csv":
            header = ["Product", "SKUs", "Sold out", "Boxes on hand"] + (["Retail value (QAR)"] if finance else [])
            lines = [
                [r["product_name"], r["skus"], r["sold_out"], r["on_hand"]] + ([r["retail_value"]] if finance else [])
                for r in rows
            ]
            return _csv("primzee-stock", header, lines)
        return Response(StockReportRowSerializer(rows, many=True).data)
