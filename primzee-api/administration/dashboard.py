"""PRIMZEE Admin, Dashboard: how the shop is doing (compared with the period before) and what needs doing now.

Money figures need reports.finance; everyone with dashboard.view sees counts and the to-do list.
"""

from datetime import date, datetime, time, timedelta
from decimal import Decimal

from django.db.models import Count, F, Max, Min, OuterRef, Q, Subquery, Sum
from django.db.models.functions import TruncDate, TruncHour
from django.utils import timezone
from django.utils.translation import get_language, ngettext
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration import store_settings
from administration.staff import StaffView, permission_codes
from catalog.models import Sku, VariantAttributeValue
from core.i18n import localized
from engagement.models import ContactMessage, ProductQuestion, ProductReview
from inventory.models import InventoryItem, InventoryLot, PurchaseOrder, StockTransfer
from inventory.services import sellable_from
from optical.models import LabJob
from orders.models import Order, OrderAddress, OrderItem
from payments.models import GiftCard, Payment, Refund
from shipping.models import Return
from shopping.models import PointsEntry
from wallet.models import WalletLot

# Orders that count as sales: paid (card) or accepted (cash on delivery), including ones returned later. A sale
# stays in the period it was placed; its refunds are taken off there (net sales), never made to vanish.
SOLD = ["paid", "processing", "packed", "shipped", "delivered", "partially_returned", "returned"]
# Refunds that reduce sales: sent, being sent, or approved and owed. A failed refund gave nothing back.
REFUNDED = ["requested", "processing", "succeeded"]
# Taken but not delivered yet: Accounts books these as sales on the day they're delivered.
ON_THE_WAY = ["paid", "processing", "packed", "shipped"]
ZERO = Decimal(0)


def _midnight(day: date) -> datetime:
    """Start of a Doha day (TIME_ZONE), so "today" and every daily bar follow the shop's clock, not UTC."""
    return timezone.make_aware(datetime.combine(day, time.min))


def _sold(since: datetime, until: datetime):
    """Sales placed in [since, until)."""
    return Order.objects.filter(order_status__in=SOLD, placed_at__gte=since, placed_at__lt=until)


def _refunds(sold):
    """The refunds on those sales, to take off them (net sales)."""
    return Refund.objects.filter(order__in=sold.values("pk"), refund_status__in=REFUNDED, paid_back_from__isnull=True)


def _by(rows, key: str, amount: str) -> dict:
    return {r[key]: r[amount] for r in rows}


def _totals(since: datetime, until: datetime) -> dict:
    sold = _sold(since, until)
    agg = sold.aggregate(orders=Count("pk"), gross=Sum("total_amount"))
    gross, orders = agg["gross"] or ZERO, agg["orders"]
    refunded = _refunds(sold).aggregate(n=Sum("refund_amount"))["n"] or ZERO
    waiting = sold.filter(order_status__in=ON_THE_WAY)
    on_the_way = (waiting.aggregate(n=Sum("total_amount"))["n"] or ZERO) - (
        _refunds(waiting).aggregate(n=Sum("refund_amount"))["n"] or ZERO
    )
    first_orders = (  # a phone's first sale ever, counted in the window where it happened
        Order.objects.filter(order_status__in=SOLD)
        .values("customer_phone")
        .annotate(first=Min("placed_at"))
        .filter(first__gte=since, first__lt=until)
        .count()
    )
    return {
        "orders": orders,
        "revenue": gross - refunded,
        "refunded": refunded,
        "on_the_way": on_the_way,
        "average_order": (gross / orders).quantize(Decimal("0.001")) if orders else ZERO,  # what a basket was worth
        "boxes": OrderItem.objects.filter(order__in=sold.values("pk")).aggregate(n=Sum("quantity"))["n"] or 0,
        "customers": sold.values("customer_phone").distinct().count(),
        "new_customers": first_orders,
        "cancelled": Order.objects.filter(
            order_status__in=["cancelled", "payment_failed"], placed_at__gte=since, placed_at__lt=until
        ).count(),
    }


def _series(days: int, start: date, prev_start: date) -> list[dict]:
    """Today: hour by hour against yesterday. Longer periods: day by day against the period before. Each bar is
    net sales, so the bars add up to the Sales figure."""
    if days == 1:

        def by_hour(day):
            sold = _sold(_midnight(day), _midnight(day + timedelta(days=1)))
            back = _by(
                _refunds(sold)
                .annotate(slot=TruncHour("order__placed_at"))
                .values("slot")
                .annotate(s=Sum("refund_amount")),
                "slot",
                "s",
            )
            rows = (
                sold.annotate(slot=TruncHour("placed_at")).values("slot").annotate(n=Count("pk"), g=Sum("total_amount"))
            )
            return {
                timezone.localtime(r["slot"]).hour: {"orders": r["n"], "revenue": r["g"] - back.get(r["slot"], ZERO)}
                for r in rows
            }

        now, before = by_hour(start), by_hour(prev_start)
        return [
            {
                "at": f"{h:02d}:00",
                "orders": now.get(h, {}).get("orders", 0),
                "revenue": now.get(h, {}).get("revenue") or ZERO,
                "previous_orders": before.get(h, {}).get("orders", 0),
                "previous_revenue": before.get(h, {}).get("revenue") or ZERO,
            }
            for h in range(24)
        ]

    def by_day(first, last):
        sold = _sold(_midnight(first), _midnight(last + timedelta(days=1)))
        back = _by(
            _refunds(sold).annotate(day=TruncDate("order__placed_at")).values("day").annotate(s=Sum("refund_amount")),
            "day",
            "s",
        )
        rows = sold.annotate(day=TruncDate("placed_at")).values("day").annotate(n=Count("pk"), g=Sum("total_amount"))
        return {r["day"]: {"orders": r["n"], "revenue": r["g"] - back.get(r["day"], ZERO)} for r in rows}

    now, before = by_day(start, start + timedelta(days=days - 1)), by_day(prev_start, start - timedelta(days=1))
    out = []
    for i in range(days):
        d, p = start + timedelta(days=i), prev_start + timedelta(days=i)
        out.append(
            {
                "at": d.isoformat(),
                "orders": now.get(d, {}).get("orders", 0),
                "revenue": now.get(d, {}).get("revenue") or ZERO,
                "previous_orders": before.get(p, {}).get("orders", 0),
                "previous_revenue": before.get(p, {}).get("revenue") or ZERO,
            }
        )
    return out


class TotalsSerializer(serializers.Serializer):
    orders = serializers.IntegerField()
    revenue = serializers.DecimalField(
        max_digits=14, decimal_places=3, allow_null=True, help_text="Net sales: order totals less their refunds"
    )
    refunded = serializers.DecimalField(max_digits=14, decimal_places=3, allow_null=True)
    on_the_way = serializers.DecimalField(
        max_digits=14,
        decimal_places=3,
        allow_null=True,
        help_text="Part of revenue from orders not delivered yet (Accounts books them on delivery)",
    )
    average_order = serializers.DecimalField(max_digits=14, decimal_places=3, allow_null=True)
    boxes = serializers.IntegerField()
    customers = serializers.IntegerField()
    new_customers = serializers.IntegerField()
    cancelled = serializers.IntegerField()


class PointSerializer(serializers.Serializer):
    at = serializers.CharField(help_text="An hour (HH:00) for Today, else a date")
    orders = serializers.IntegerField()
    revenue = serializers.DecimalField(max_digits=14, decimal_places=3, allow_null=True)
    previous_orders = serializers.IntegerField()
    previous_revenue = serializers.DecimalField(max_digits=14, decimal_places=3, allow_null=True)


class ShareSerializer(serializers.Serializer):
    key = serializers.CharField()
    name = serializers.CharField()
    orders = serializers.IntegerField()
    amount = serializers.DecimalField(max_digits=14, decimal_places=3, allow_null=True)


class ShadeSerializer(serializers.Serializer):
    variant_code = serializers.CharField()
    product_name = serializers.CharField()
    variant_name = serializers.CharField()
    color_hex = serializers.CharField()
    boxes = serializers.IntegerField()
    revenue = serializers.DecimalField(max_digits=14, decimal_places=3, allow_null=True)


class RecentOrderSerializer(serializers.Serializer):
    order_number = serializers.CharField()
    customer = serializers.CharField()
    total = serializers.DecimalField(max_digits=14, decimal_places=3)
    order_status = serializers.CharField()
    placed_at = serializers.DateTimeField()


class StockAlertSerializer(serializers.Serializer):
    sku_code = serializers.CharField()
    product_name = serializers.CharField()
    variant_name = serializers.CharField()
    item_label = serializers.CharField()
    available = serializers.IntegerField()
    reorder_level = serializers.IntegerField()


class MoneyHeldSerializer(serializers.Serializer):
    gift_cards = serializers.DecimalField(max_digits=14, decimal_places=3, help_text="Unspent on active gift cards")
    wallets = serializers.DecimalField(max_digits=14, decimal_places=3, help_text="In customers' wallets")
    points = serializers.DecimalField(max_digits=14, decimal_places=3, help_text="Points not yet spent, in QAR")
    refunds_to_send = serializers.DecimalField(max_digits=14, decimal_places=3)
    refunds_to_send_count = serializers.IntegerField()
    cash_to_collect = serializers.DecimalField(
        max_digits=14, decimal_places=3, help_text="Unpaid cash-on-delivery orders not delivered yet"
    )


class TodoSerializer(serializers.Serializer):
    to_pack = serializers.IntegerField()
    to_ship = serializers.IntegerField()
    out_for_delivery = serializers.IntegerField()
    pending_payment = serializers.IntegerField()
    returns = serializers.IntegerField()
    to_collect = serializers.IntegerField(help_text="Approved returns whose boxes haven't arrived")
    due_today = serializers.IntegerField(help_text="Orders to pack that were promised for today or earlier")
    refunds = serializers.IntegerField()
    reviews = serializers.IntegerField()
    questions = serializers.IntegerField()
    messages = serializers.IntegerField(help_text="Customer messages nobody has opened")
    low_stock = serializers.IntegerField()
    expiring_lots = serializers.IntegerField()
    late_deliveries = serializers.IntegerField(help_text="Purchase orders sent and past their expected date")
    follow_ups = serializers.IntegerField(help_text="My follow-ups due today or overdue")
    transfers = serializers.IntegerField(help_text="Stock transfers on the way between warehouses")
    glasses = serializers.IntegerField(help_text="Prescription glasses waiting for the optician (check or quality)")


class NotReadySerializer(serializers.Serializer):
    key = serializers.CharField(help_text="A setting key, or draft_pages")
    label = serializers.CharField()  # type: ignore[assignment]  # a field named label, as the Admin reads it
    link = serializers.CharField(help_text="Where in Admin to fill it")


class DashboardSerializer(serializers.Serializer):
    days = serializers.IntegerField()
    finance = serializers.BooleanField(help_text="Money figures included (reports.finance)")
    current = TotalsSerializer()
    previous = TotalsSerializer(help_text="The same number of days just before")
    series = PointSerializer(many=True)
    payments = ShareSerializer(many=True)
    delivery = ShareSerializer(many=True)
    top_shades = ShadeSerializer(many=True)
    recent_orders = RecentOrderSerializer(many=True)
    stock_alerts = StockAlertSerializer(many=True)
    money_held = MoneyHeldSerializer(allow_null=True)
    todo = TodoSerializer()
    not_ready = NotReadySerializer(
        many=True, allow_null=True, help_text="Launch settings still blank (owners only; null for other staff)"
    )


# Blank on opening day, each turns a safeguard off: no WhatsApp help, no seller in the footer, deliveries promised on
# holidays and days off, same-day anywhere in Qatar (R4-PM-05).
LAUNCH = (
    "support_whatsapp",
    "company_name",
    "company_cr",
    "company_address",
    "company_phone",
    "licence_number",
    "delivery_holidays",
    "delivery_closed_days",
    "same_day_areas",
)


def _not_ready() -> list[dict]:
    from content.models import Page

    fields = store_settings.FIELDS
    rows = [
        {"key": k, "label": str(fields[k].label), "link": f"/settings?section={fields[k].group}&focus={k}"}
        for k in LAUNCH
        if not store_settings.get(k)
    ]
    drafts = Page.objects.filter(is_published=True, show_draft_notice=True).count()
    if drafts:
        label = ngettext("%(n)d page still says Draft", "%(n)d pages still say Draft", drafts) % {"n": drafts}
        rows.append({"key": "draft_pages", "label": label, "link": "/content/pages"})
    return rows


def _low_stock():
    """Items at or below their low-stock alert, every warehouse together (one row per item)."""
    return (
        InventoryItem.objects.values("sku")
        .annotate(on=Sum("quantity_on_hand"), held=Sum("quantity_reserved"), level=Max("reorder_level"))
        .filter(on__lte=F("held") + F("level"))
        .annotate(available=F("on") - F("held"))
    )


def _todo(user) -> dict:
    from administration.notes import mine_due

    statuses = dict(
        Order.objects.filter(order_status__in=["processing", "packed", "shipped", "pending_payment"])
        .values_list("order_status")
        .annotate(n=Count("pk"))
        .values_list("order_status", "n")
    )
    return {
        "to_pack": statuses.get("processing", 0),
        "to_ship": statuses.get("packed", 0),
        "out_for_delivery": statuses.get("shipped", 0),
        "pending_payment": statuses.get("pending_payment", 0),
        "returns": Return.objects.filter(return_status="requested").count(),
        "to_collect": Return.objects.filter(return_status="approved").count(),
        "due_today": Order.objects.filter(order_status="processing", promised_by__lte=timezone.localdate()).count(),
        "refunds": Refund.objects.filter(refund_status__in=["requested", "processing"]).count(),
        "reviews": ProductReview.objects.filter(review_status="pending").count(),
        "questions": ProductQuestion.objects.filter(question_status="pending").count(),
        "messages": ContactMessage.objects.filter(message_status="new").count(),
        "follow_ups": mine_due(user),
        "transfers": StockTransfer.objects.filter(transfer_status="on_the_way").count(),
        "glasses": LabJob.objects.filter(
            job_status__in=["check", "approved", "quality"], order_item__order__order_status="processing"
        ).count(),
        "late_deliveries": PurchaseOrder.objects.filter(
            po_status__in=("sent", "partly_received"), expected_on__lt=timezone.localdate()
        ).count(),
        "low_stock": _low_stock().count(),
        "expiring_lots": InventoryLot.objects.filter(  # batches, not their shelves
            quantity_on_hand__gt=0, expiry_date__lt=sellable_from() + timedelta(days=30)
        )
        .values("inventory_item__sku", "lot_number")
        .distinct()
        .count(),
    }


def _money_held() -> dict:
    """What the shop owes or will receive right now (not for a period). Expired credit isn't owed any more, even
    before the nightly job closes it."""
    today = timezone.localdate()
    live = Q(expires_on__isnull=True) | Q(expires_on__gte=today)
    points = PointsEntry.objects.aggregate(n=Sum("points"))["n"] or 0
    open_refunds = Refund.objects.filter(refund_status__in=["requested", "processing"])
    cod = Payment.objects.filter(
        payment_method="cash_on_delivery",
        payment_status="initiated",
        order__order_status__in=["processing", "packed", "shipped"],
    )
    return {
        "gift_cards": GiftCard.objects.filter(live, card_status="active").aggregate(n=Sum("balance_amount"))["n"]
        or ZERO,
        "wallets": WalletLot.objects.filter(live, lot_status="active").aggregate(n=Sum("balance_amount"))["n"] or ZERO,
        "points": max(ZERO, Decimal(points) * Decimal(str(store_settings.get("point_value")))),
        "refunds_to_send": open_refunds.aggregate(n=Sum("refund_amount"))["n"] or ZERO,
        "refunds_to_send_count": open_refunds.count(),
        "cash_to_collect": cod.aggregate(n=Sum("amount"))["n"] or ZERO,
    }


class DashboardView(StaffView):
    permissions = {"GET": "dashboard.view"}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("days", int, enum=[1, 7, 30, 90], default=30)],
        responses=DashboardSerializer,
    )
    def get(self, request):
        days = {"1": 1, "7": 7, "90": 90}.get(request.query_params.get("days", ""), 30)
        finance = "reports.finance" in permission_codes(request.user)
        now = timezone.now()
        start = timezone.localdate(now) - timedelta(days=days - 1)
        prev_start = start - timedelta(days=days)
        sold = _sold(_midnight(start), now)
        hide = (lambda v: v) if finance else (lambda v: None)

        # Like for like: this period until now, against the period before until the same moment (today so far is
        # compared with yesterday up to this time, not with all of yesterday).
        current = _totals(_midnight(start), now)
        previous = _totals(_midnight(prev_start), now - timedelta(days=days))
        for t in (current, previous):
            t["revenue"], t["refunded"], t["on_the_way"] = (
                hide(t["revenue"]),
                hide(t["refunded"]),
                hide(t["on_the_way"]),
            )
            t["average_order"] = hide(t["average_order"])
        series = _series(days, start, prev_start)
        for p in series:
            p["revenue"], p["previous_revenue"] = hide(p["revenue"]), hide(p["previous_revenue"])

        paid_by = (  # how the order totals were paid (before refunds), so these add up to sales plus refunds
            Payment.objects.filter(order__in=sold.values("pk"))
            .exclude(payment_status__in=["failed", "cancelled"])
            .values("payment_method")
            .annotate(orders=Count("order", distinct=True), amount=Sum("amount"))
            .order_by("-amount")
        )
        ar = get_language() == "ar"  # staff using the admin in Arabic see Arabic names where staff wrote them
        delivery = (
            sold.values(
                "shipping_method__method_code", "shipping_method__method_name", "shipping_method__method_name_ar"
            )
            .annotate(orders=Count("pk"), amount=Sum("total_amount"))
            .order_by("-orders")
        )
        delivery_back = _by(
            _refunds(sold).values("order__shipping_method__method_code").annotate(s=Sum("refund_amount")),
            "order__shipping_method__method_code",
            "s",
        )
        shades = list(
            OrderItem.objects.filter(order__in=sold.values("pk"))
            .values(
                code=F("sku__variant__variant_code"),
                product=F("sku__variant__product__product_name"),
                product_ar=F("sku__variant__product__product_name_ar"),
                variant=F("sku__variant__variant_name"),
                variant_ar=F("sku__variant__variant_name_ar"),
            )
            .annotate(boxes=Sum("quantity"), revenue=Sum("line_total_amount"))
            .order_by("-boxes")[:8]
        )
        hexes = dict(
            VariantAttributeValue.objects.filter(
                variant__variant_code__in=[s["code"] for s in shades], option__color_hex__gt=""
            ).values_list("variant__variant_code", "option__color_hex")
        )
        recipient = OrderAddress.objects.filter(order=OuterRef("pk"), address_type="shipping").values("recipient_name")[
            :1
        ]
        recent = Order.objects.annotate(customer=Subquery(recipient)).order_by("-placed_at", "-pk")[:8]
        low = list(_low_stock().order_by("available", "sku")[:6])
        skus = Sku.objects.select_related("variant__product").in_bulk([r["sku"] for r in low])

        data = {
            "days": days,
            "finance": finance,
            "current": current,
            "previous": previous,
            "series": series,
            "payments": [
                {
                    "key": r["payment_method"],
                    "name": r["payment_method"],
                    "orders": r["orders"],
                    "amount": hide(r["amount"]),
                }
                for r in paid_by
            ],
            "delivery": [
                {
                    "key": r["shipping_method__method_code"],
                    "name": (ar and r["shipping_method__method_name_ar"]) or r["shipping_method__method_name"],
                    "orders": r["orders"],
                    "amount": hide(r["amount"] - delivery_back.get(r["shipping_method__method_code"], ZERO)),
                }
                for r in delivery
            ],
            "top_shades": [
                {
                    "variant_code": s["code"],
                    "product_name": (ar and s["product_ar"]) or s["product"],
                    "variant_name": (ar and s["variant_ar"]) or s["variant"],
                    "color_hex": hexes.get(s["code"], ""),
                    "boxes": s["boxes"],
                    "revenue": hide(s["revenue"]),
                }
                for s in shades
            ],
            "recent_orders": [
                {
                    "order_number": o.order_number,
                    "customer": o.customer or o.customer_phone,
                    "total": o.total_amount,
                    "order_status": o.order_status,
                    "placed_at": o.placed_at,
                }
                for o in recent
            ],
            "stock_alerts": [
                {
                    "sku_code": skus[r["sku"]].sku_code,
                    "product_name": localized(skus[r["sku"]].variant.product, "product_name"),
                    "variant_name": localized(skus[r["sku"]].variant, "variant_name"),
                    "item_label": skus[r["sku"]].item_label,
                    "available": max(0, r["available"]),
                    "reorder_level": r["level"],
                }
                for r in low
            ],
            "money_held": _money_held() if finance else None,
            "todo": _todo(request.user),
            "not_ready": _not_ready() if "settings.update" in permission_codes(request.user) else None,
        }
        return Response(DashboardSerializer(data).data)


class BadgesView(StaffView):
    """Counts beside menu items (what's waiting), refreshed every minute by the admin."""

    permissions = {"GET": "dashboard.view"}

    @extend_schema(tags=["admin"], responses=TodoSerializer)
    def get(self, request):
        return Response(TodoSerializer(_todo(request.user)).data)
