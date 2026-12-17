"""Accounts > Analytics: what makes money, where it goes, who buys and comes back, and how healthy cash and stock
are. Built from the same records and on the same dates as the ledger (sales on delivery, cost when boxes ship or come
back, returns when refunded), so the profit table adds up to the profit and loss to the dirham."""

from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Max, Min, Q, Sum
from django.utils import timezone
from django.utils.timezone import localdate
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from accounting import ledger as books
from accounting.models import Bill, SupplierPayment, Transfer
from accounting.views import READ, _cod_outstanding, _month_starts, _range, money
from administration.reports import _csv
from administration.staff import StaffView
from catalog.models import Sku, SkuAttributeValue
from core.errors import ApiError
from core.i18n import localized
from identity.models import User
from inventory.models import InventoryLot, InventoryMovement
from inventory.transfers import on_the_way
from orders.models import Order, OrderAddress, OrderItem
from payments.models import Payment, Refund

ZERO = books.ZERO
CENT = Decimal("0.001")
KEYS = ("units", "sales", "discounts", "returns", "delivery", "cogs")
FIXED = ("6000", "6010", "6020", "6060", "6070", "6080", "6090")  # costs that don't grow with each order
CASH = ("1000", "1010", "1100", "1110")
MONTH = Decimal("30.4375")  # days in an average month


def split(total: Decimal, weights: list[Decimal]) -> list[Decimal]:
    """`total` shared by weight, to the dirham, adding up exactly (the last share takes the rounding)."""
    whole = sum(weights, ZERO)
    if not weights:
        return []
    if not whole:
        return [ZERO] * (len(weights) - 1) + [total]
    parts = [(total * w / whole).quantize(CENT) for w in weights[:-1]]
    return [*parts, total - sum(parts, ZERO)]


def facts(start: date, end: date) -> dict[tuple, dict[str, Decimal]]:
    """(order id, sku id) -> its money in the period. Sku None: order-level money (delivery charges, refunds after
    delivery that aren't a product return). Same rules and dates as the ledger's sale, refund and stock entries."""
    out: dict[tuple, dict[str, Decimal]] = defaultdict(lambda: dict.fromkeys(KEYS, ZERO))
    first_at = Min("status_history__created_at", filter=Q(status_history__to_status="delivered"))
    period = (
        Order.objects.annotate(at=first_at)
        .filter(at__gte=books._local(start), at__lt=books._local(end, 1))
        .prefetch_related("items")
    )
    for o in period:
        lines = list(o.items.all())
        values = [line.unit_price_amount * line.quantity for line in lines]
        for line, sale, discount in zip(
            lines, split(o.subtotal_amount, values), split(o.discount_amount, values), strict=True
        ):
            f = out[(o.pk, line.sku_id)]
            f["units"] += line.quantity
            f["sales"] += sale
            f["discounts"] += discount
        out[(o.pk, None)]["delivery"] += o.shipping_amount
    later = Q(cost_booked_on__isnull=False, cost_booked_on__gte=start, cost_booked_on__lte=end)
    on_time = Q(cost_booked_on__isnull=True) & books._between(start, end, "created_at")
    moves = InventoryMovement.objects.filter(
        later | on_time, movement_type__in=["shipment", "return"], unit_cost__isnull=False
    ).select_related("inventory_item")
    for m in moves:
        order = m.reference_id if m.reference_type == "order" else None
        out[(order, m.inventory_item.sku_id)]["cogs"] += -m.quantity_delta * (m.unit_cost or ZERO)
    refunds = list(
        Refund.objects.filter(
            books._between(start, end, "completed_at"),
            refund_status="succeeded",
            payment__gift_card__isnull=True,
            payment__wallet_lot__isnull=True,
            paid_back_from__isnull=True,  # wallet credit paid back isn't a second refund
        ).select_related("payment__order", "order", "return_request")
    )
    ids = {(r.order_id or r.payment.order_id) for r in refunds} - {None}
    when = {d["order_id"]: d["at"] for d in books._delivered_on().filter(order_id__in=ids)} if ids else {}
    for r in refunds:
        refunded = r.order or r.payment.order
        if refunded is None or not (
            r.return_request_id or (refunded.pk in when and when[refunded.pk] <= r.completed_at)
        ):
            continue  # refunded before delivery: never a sale
        returned = list(r.return_request.items.select_related("order_item")) if r.return_request else []
        weights = [i.order_item.line_total_amount / i.order_item.quantity * i.quantity for i in returned]
        weight: Decimal = sum(weights, ZERO)
        if returned and weight:
            for i, part in zip(returned, split(r.refund_amount, weights), strict=True):
                out[(refunded.pk, i.order_item.sku_id)]["returns"] += part
        else:
            out[(refunded.pk, None)]["returns"] += r.refund_amount
    return out


def firsts_among(pks) -> set[int]:
    """Which of these delivered orders were their customer's first delivered order, looking at the whole history of
    just those customers (one grouped query per kind of customer)."""
    rows = list(Order.objects.filter(pk__in=list(pks)).values_list("pk", "user_id", "customer_phone"))
    users = {u for _p, u, _ph in rows if u}
    phones = {ph for _p, u, ph in rows if not u}
    first_at = Min("status_history__created_at", filter=Q(status_history__to_status="delivered"))
    best: dict[str, tuple] = {}
    for kind, keys in (("user_id", users), ("customer_phone", phones)):
        if not keys:
            continue
        found = Order.objects.annotate(at=first_at).filter(at__isnull=False, **{f"{kind}__in": keys})
        if kind == "customer_phone":
            found = found.filter(user__isnull=True)
        for pk, who, at in found.values_list("pk", kind, "at"):
            k = f"{kind}:{who}"
            if k not in best or (at, pk) < best[k]:
                best[k] = (at, pk)
    return {pk for _at, pk in best.values()}


# ------------------------------------------------------------------ profit by ...

DIMENSIONS = ["category", "product", "shade", "power", "payment", "delivery", "code", "customer"]
BY_LINE = {"category", "product", "shade", "power"}


class ProfitRow(serializers.Serializer):
    key = serializers.CharField()
    name = serializers.CharField()
    orders = serializers.IntegerField()
    units = serializers.IntegerField()
    sales = money()
    discounts = money()
    returns = money()
    delivery = money()
    net_sales = money()
    cogs = money()
    gross_profit = money()
    margin = serializers.DecimalField(max_digits=7, decimal_places=1, allow_null=True)
    uncosted_units = serializers.IntegerField(help_text="Units sold with no cost yet: their profit is overstated")


class ProfitTable(serializers.Serializer):
    by = serializers.CharField()
    start = serializers.DateField()
    end = serializers.DateField()
    rows = ProfitRow(many=True)
    totals = ProfitRow()
    written_off = money(help_text="Stock written off in the period (not by product)")
    pnl_gross_profit = money(help_text="Gross profit on the profit and loss: totals less written off equal it")


def _row(key: str, name: str, f: dict, orders: int, uncosted: int = 0) -> dict:
    net = f["sales"] - f["discounts"] - f["returns"] + f["delivery"]
    gp = net - f["cogs"]
    return {
        "key": key,
        "name": name,
        "orders": orders,
        "units": int(f["units"]),
        **{k: f[k] for k in KEYS if k != "units"},
        "net_sales": net,
        "cogs": f["cogs"],
        "gross_profit": gp,
        "margin": (gp / net * 100).quantize(Decimal("0.1")) if net > 0 else None,
        "uncosted_units": uncosted,
    }


def profit_table(start: date, end: date, by: str) -> dict:
    money_in = facts(start, end)
    order_ids = {o for o, _s in money_in if o}
    sku_ids = {s for _o, s in money_in if s}
    skus = {s.pk: s for s in Sku.objects.filter(pk__in=sku_ids).select_related("variant__product__category")}
    powers = {
        v.sku_id: v.value_number
        for v in SkuAttributeValue.objects.filter(sku__in=sku_ids, attribute__attribute_code="lens_power")
    }
    orders = {o.pk: o for o in Order.objects.filter(pk__in=order_ids).select_related("shipping_method", "coupon")}
    paid: dict[int, tuple[Decimal, str]] = {}
    for p in Payment.objects.filter(
        order__in=order_ids, payment_status__in=["captured", "refunded", "partially_refunded"]
    ).values("order_id", "payment_method", "amount"):
        if p["order_id"] not in paid or p["amount"] > paid[p["order_id"]][0]:
            paid[p["order_id"]] = (p["amount"], p["payment_method"])
    firsts = firsts_among(order_ids) if by == "customer" else set()
    uncosted = {
        (m.reference_id, m.inventory_item.sku_id): -m.quantity_delta
        for m in InventoryMovement.objects.filter(
            movement_type="shipment", unit_cost__isnull=True, reference_type="order", reference_id__in=order_ids
        ).select_related("inventory_item")
    }

    def dimension(order_id, sku_id) -> tuple[str, str]:
        if by in BY_LINE:
            sku = skus.get(sku_id)
            if sku is None:
                return "_order", _("Not by product: delivery charges and other refunds")
            if by == "category":
                category = sku.variant.product.category
                return f"c{category.pk}", localized(category, "category_name")
            if by == "product":
                return f"p{sku.variant.product_id}", localized(sku.variant.product, "product_name")
            if by == "shade":
                v = sku.variant
                return f"v{v.pk}", f"{localized(v.product, 'product_name')} · {localized(v, 'variant_name')}"
            power = powers.get(sku_id)
            return (f"w{power}", f"{power:+.2f}" if power else "0.00") if power is not None else ("w?", "—")
        o = orders.get(order_id)
        if o is None:
            return "_none", _("Not tied to an order")
        if by == "payment":
            method = paid.get(order_id, (ZERO, "none"))[1]
            return method, method
        if by == "delivery":
            return o.shipping_method.method_code, localized(o.shipping_method, "method_name")
        if by == "code":
            return (o.coupon.coupon_code, o.coupon.coupon_code) if o.coupon else ("_none", _("No code"))
        return ("new", _("First order")) if order_id in firsts else ("returning", _("Returning customer"))

    groups: dict[str, dict] = {}
    for (order_id, sku_id), f in money_in.items():
        key, name = dimension(order_id, sku_id)
        g = groups.setdefault(key, {"name": name, "f": dict.fromkeys(KEYS, ZERO), "orders": set(), "uncosted": 0})
        for k in KEYS:
            g["f"][k] += f[k]
        if f["units"] and order_id:
            g["orders"].add(order_id)
            g["uncosted"] += uncosted.get((order_id, sku_id), 0)
    rows = [_row(k, g["name"], g["f"], len(g["orders"]), g["uncosted"]) for k, g in groups.items()]
    rows.sort(key=lambda r: (r["key"].startswith("_"), -r["gross_profit"]))
    total = {k: sum((g["f"][k] for g in groups.values()), ZERO) for k in KEYS}
    all_orders = set().union(*(g["orders"] for g in groups.values())) if groups else set()
    pnl = books.profit_and_loss(start, end)
    return {
        "by": by,
        "start": start,
        "end": end,
        "rows": rows,
        "totals": _row("total", _("Total"), total, len(all_orders), sum(g["uncosted"] for g in groups.values())),
        "written_off": pnl["stock_written_off"],
        "pnl_gross_profit": pnl["gross_profit"],
    }


class ProfitView(StaffView):
    """Profit by product, shade, power, payment method, delivery option, discount code, or first vs returning
    customer. ?export=csv."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("from", date),
            OpenApiParameter("to", date),
            OpenApiParameter("by", str, enum=DIMENSIONS),
            OpenApiParameter("export", str, enum=["csv"]),
        ],
        responses=ProfitTable,
    )
    def get(self, request):
        start, end = _range(request)
        by = request.query_params.get("by", "product")
        if by not in DIMENSIONS:
            raise ApiError("invalid_group", _("Group by one of: %(list)s.") % {"list": ", ".join(DIMENSIONS)})
        table = profit_table(start, end, by)
        if request.query_params.get("export") == "csv":
            cols = [
                "orders",
                "units",
                "sales",
                "discounts",
                "returns",
                "delivery",
                "net_sales",
                "cogs",
                "gross_profit",
                "margin",
            ]
            return _csv(
                f"primzee-profit-by-{by}-{start}-{end}",
                ["Group", *cols],
                [[r["name"], *[r[c] for c in cols]] for r in [*table["rows"], table["totals"]]],
            )
        return Response(ProfitTable(table).data)


# ------------------------------------------------------------------ performance


class Kpis(serializers.Serializer):
    orders_placed = serializers.IntegerField()
    orders_cancelled = serializers.IntegerField()
    orders_delivered = serializers.IntegerField()
    units = serializers.IntegerField()
    net_sales = money()
    gross_profit = money()
    gross_margin = serializers.DecimalField(max_digits=7, decimal_places=1, allow_null=True)
    net_profit = money()
    average_order = money(allow_null=True, help_text="What a delivered order came to, on average")
    units_per_order = serializers.DecimalField(max_digits=6, decimal_places=2, allow_null=True)
    return_rate = serializers.DecimalField(max_digits=6, decimal_places=1, allow_null=True)
    discount_rate = serializers.DecimalField(max_digits=6, decimal_places=1, allow_null=True)
    cancel_rate = serializers.DecimalField(max_digits=6, decimal_places=1, allow_null=True)
    new_customers = serializers.IntegerField()
    marketing = money()
    cost_per_new_customer = money(allow_null=True)


class PerOrder(serializers.Serializer):
    revenue = money()
    cost_of_goods = money()
    delivery = money()
    payment_fees = money()
    packaging = money()
    contribution = money(help_text="What each order leaves to pay the fixed costs")


class BreakEven(serializers.Serializer):
    fixed_per_month = money()
    orders_per_month = serializers.DecimalField(max_digits=10, decimal_places=1, help_text="Delivered, now")
    needed_per_month = serializers.DecimalField(max_digits=10, decimal_places=1, allow_null=True)


class TrendMonth(serializers.Serializer):
    month = serializers.DateField()
    net_sales = money()
    gross_profit = money()
    gross_margin = serializers.DecimalField(max_digits=7, decimal_places=1, allow_null=True)
    net_profit = money()
    orders = serializers.IntegerField()
    average_order = money(allow_null=True)
    expenses = serializers.DictField(child=money(), help_text="account -> amount")
    net_sales_year_before = money(help_text="The same month a year earlier")


class Performance(serializers.Serializer):
    start = serializers.DateField()
    end = serializers.DateField()
    compare = serializers.ChoiceField(["previous", "year"])
    before_start = serializers.DateField()
    before_end = serializers.DateField()
    now = Kpis()
    before = Kpis()
    per_order = PerOrder(allow_null=True)
    break_even = BreakEven()
    months = TrendMonth(many=True)


def year_before(d: date) -> date:
    return d.replace(year=d.year - 1, day=min(d.day, 28) if (d.month, d.day) == (2, 29) else d.day)


def _pct(a: Decimal, b: Decimal) -> Decimal | None:
    return (a / b * 100).quantize(Decimal("0.1")) if b else None


def delivered_between(start: date, end: date) -> dict[int, tuple[date, Decimal]]:
    """order id -> (day first delivered, order total) for orders delivered in [start, end]: one grouped query."""
    first_at = Min("status_history__created_at", filter=Q(status_history__to_status="delivered"))
    rows = (
        Order.objects.annotate(at=first_at)
        .filter(at__gte=books._local(start), at__lt=books._local(end, 1))
        .values_list("pk", "at", "total_amount")
    )
    return {pk: (localdate(at), total) for pk, at, total in rows}


def kpis(start: date, end: date, sales: dict[int, tuple[date, Decimal]], firsts: set[int], pnl: dict) -> dict:
    ids = [k for k, (d, _t) in sales.items() if start <= d <= end]
    done = {"total": sum((sales[k][1] for k in ids), ZERO)}
    units = OrderItem.objects.filter(order_id__in=ids).aggregate(n=Sum("quantity"))["n"] or 0 if ids else 0
    placed = Order.objects.filter(books._between(start, end, "placed_at")).exclude(
        order_status__in=["pending_payment", "payment_failed"]
    )
    cancelled = placed.filter(order_status="cancelled").count()
    n_placed = placed.count()
    new = len([pk for pk in ids if pk in firsts])
    marketing = next((x["amount"] for x in pnl["expenses"] if x["account"] == "6020"), ZERO)
    n = len(ids)
    return {
        "orders_placed": n_placed,
        "orders_cancelled": cancelled,
        "orders_delivered": n,
        "units": units,
        "net_sales": pnl["net_sales"],
        "gross_profit": pnl["gross_profit"],
        "gross_margin": pnl["gross_margin"],
        "net_profit": pnl["net_profit"],
        "average_order": (done["total"] / n).quantize(CENT) if n else None,
        "units_per_order": (Decimal(units) / n).quantize(Decimal("0.01")) if n else None,
        "return_rate": _pct(pnl["returns"], pnl["gross_sales"]),
        "discount_rate": _pct(pnl["discounts"] + pnl["points_used"], pnl["gross_sales"]),
        "cancel_rate": _pct(Decimal(cancelled), Decimal(n_placed)),
        "new_customers": new,
        "marketing": marketing,
        "cost_per_new_customer": (marketing / new).quantize(CENT) if new and marketing else None,
        "_pnl": pnl,
    }


class PerformanceView(StaffView):
    """Key figures against the previous period, what each order earns, break-even, and 12 months of trends."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("from", date),
            OpenApiParameter("to", date),
            OpenApiParameter(
                "compare",
                str,
                enum=["previous", "year"],
                description="Against the days just before, or the same days a year earlier",
            ),
        ],
        responses=Performance,
    )
    def get(self, request):
        start, end = _range(request)
        compare = "year" if request.query_params.get("compare") == "year" else "previous"
        if compare == "year":
            prev_start, prev_end = year_before(start), year_before(end)
        else:
            prev_end = start - timedelta(days=1)
            prev_start = prev_end - (end - start)
        months = _month_starts(end, 12)
        read = books.Reader()  # closed months from cache, the open ones read once
        sales = delivered_between(min(months[0], prev_start), end)
        firsts = firsts_among(k for k, (d, _t) in sales.items() if d >= prev_start)
        t = read.net(start, end)
        pnl = books.profit_and_loss(start, end, t=t)
        now = kpis(start, end, sales, firsts, pnl)
        before = kpis(
            prev_start,
            prev_end,
            sales,
            firsts,
            books.profit_and_loss(prev_start, prev_end, t=read.net(prev_start, prev_end)),
        )
        now.pop("_pnl")
        before.pop("_pnl")
        n = now["orders_delivered"]
        per_order = None
        if n:
            each = {
                "revenue": pnl["net_sales"],
                "cost_of_goods": pnl["cost_of_goods_sold"],
                "delivery": t.get("6030", ZERO),
                "payment_fees": t.get("6040", ZERO),
                "packaging": t.get("6050", ZERO),
            }
            per_order = {k: (v / n).quantize(CENT) for k, v in each.items()}
            per_order["contribution"] = per_order["revenue"] - sum(
                (per_order[k] for k in ("cost_of_goods", "delivery", "payment_fees", "packaging")), ZERO
            )
        span = Decimal((end - start).days + 1) / MONTH
        fixed = sum((t.get(a, ZERO) for a in FIXED), ZERO) / span
        orders_month = Decimal(n) / span
        contribution = per_order["contribution"] if per_order else ZERO
        trend = []
        for m in months:
            m_end = min((m.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1), end)
            mt = read.net(m, m_end)
            # The same month a year earlier: all of it, or the same days while this month is still running.
            ly = (
                year_before(m),
                books.month_end(year_before(m)) if m_end == books.month_end(m) else year_before(m_end),
            )
            p = books.profit_and_loss(m, m_end, t=mt)
            ids = [k for k, (d, _t) in sales.items() if m <= d <= m_end]
            total = sum((sales[k][1] for k in ids), ZERO)
            trend.append(
                {
                    "month": m,
                    "net_sales": p["net_sales"],
                    "gross_profit": p["gross_profit"],
                    "gross_margin": p["gross_margin"],
                    "net_profit": p["net_profit"],
                    "orders": len(ids),
                    "average_order": (total / len(ids)).quantize(CENT) if ids and total else None,
                    "expenses": {
                        a: mt[a] for a, (_n, kind) in books.ACCOUNTS.items() if kind == "expense" and mt.get(a)
                    },
                    "net_sales_year_before": books.profit_and_loss(*ly, t=read.net(*ly))["net_sales"],
                }
            )
        return Response(
            Performance(
                {
                    "start": start,
                    "end": end,
                    "compare": compare,
                    "before_start": prev_start,
                    "before_end": prev_end,
                    "now": now,
                    "before": before,
                    "per_order": per_order,
                    "break_even": {
                        "fixed_per_month": fixed.quantize(CENT),
                        "orders_per_month": orders_month.quantize(Decimal("0.1")),
                        "needed_per_month": (fixed / contribution).quantize(Decimal("0.1"))
                        if contribution > 0
                        else None,
                    },
                    "months": trend,
                }
            ).data
        )


# ------------------------------------------------------------------ customers


class TopCustomer(serializers.Serializer):
    name = serializers.CharField()
    user_id = serializers.IntegerField(allow_null=True)
    phone = serializers.CharField(help_text="Masked")
    orders = serializers.IntegerField()
    spent = money()
    last_order = serializers.DateField()


class Cohort(serializers.Serializer):
    month = serializers.DateField()
    customers = serializers.IntegerField()
    back = serializers.ListField(
        child=serializers.DecimalField(max_digits=5, decimal_places=1, allow_null=True),
        help_text="% who ordered again 1, 2, 3... months later (null: not reached yet)",
    )


class Customers(serializers.Serializer):
    customers = serializers.IntegerField(help_text="Who had an order delivered in the period")
    new = serializers.IntegerField()
    returning = serializers.IntegerField()
    new_sales = money()
    returning_sales = money()
    repeat_rate = serializers.DecimalField(
        max_digits=5, decimal_places=1, allow_null=True, help_text="Of everyone who ever bought, % who bought again"
    )
    lifetime_value = money(allow_null=True, help_text="Average a customer has spent so far")
    orders_per_customer = serializers.DecimalField(max_digits=6, decimal_places=2, allow_null=True)
    days_to_second_order = serializers.IntegerField(allow_null=True, help_text="Median")
    top = TopCustomer(many=True)
    cohorts = Cohort(many=True)


def _mask(phone: str) -> str:
    return f"{phone[:4]} •••• {phone[-4:]}" if len(phone) > 8 else "••••"


class CustomersView(StaffView):
    """New and returning customers, how many come back and when, what they're worth, and the best customers."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"], parameters=[OpenApiParameter("from", date), OpenApiParameter("to", date)], responses=Customers
    )
    def get(self, request):
        start, end = _range(request)
        first_at = Min("status_history__created_at", filter=Q(status_history__to_status="delivered"))
        # Lifetime figures need every delivered order, so read them lean: one grouped query, plain values.
        rows = (
            Order.objects.annotate(at=first_at)
            .filter(at__isnull=False, at__lt=books._local(end, 1))
            .values_list("pk", "user_id", "customer_phone", "total_amount", "at")
        )
        delivered: dict[int, date] = {}
        total_of: dict[int, Decimal] = {}
        by_customer: dict[str, list[int]] = defaultdict(list)
        who: dict[str, tuple[int | None, str]] = {}
        for pk, user, phone, total, at in rows:
            delivered[pk], total_of[pk] = localdate(at), total
            key = f"u{user}" if user else f"p{phone}"
            by_customer[key].append(pk)
            who[key] = (user, phone)
        for history in by_customer.values():
            history.sort(key=lambda pk: (delivered[pk], pk))
        in_period = {k: h for k, h in by_customer.items() if any(start <= delivered[pk] <= end for pk in h)}
        new = {k for k, h in in_period.items() if start <= delivered[h[0]] <= end}

        def spent(h, only_period=False):
            return sum((total_of[pk] for pk in h if not only_period or start <= delivered[pk] <= end), ZERO)

        everyone = len(by_customer)
        repeaters = [h for h in by_customer.values() if len(h) > 1]
        gaps = sorted((delivered[h[1]] - delivered[h[0]]).days for h in repeaters)
        orders = list(delivered)
        top_keys = sorted(by_customer, key=lambda k: spent(by_customer[k]), reverse=True)[:10]
        users = {
            u.pk: f"{u.first_name} {u.last_name}".strip()
            for u in User.objects.filter(pk__in=[who[k][0] for k in top_keys if who[k][0]])
        }
        recipients = {
            a.order_id: a.recipient_name
            for a in OrderAddress.objects.filter(order_id__in=[by_customer[k][-1] for k in top_keys])
        }

        def name(key: str) -> str:
            user = who[key][0]
            return (users.get(user) if user else None) or recipients.get(by_customer[key][-1]) or _("Guest")

        end_month = end.replace(day=1)
        cohorts = []
        for m in _month_starts(end, 6):
            members = [h for h in by_customer.values() if delivered[h[0]].replace(day=1) == m]
            back: list[Decimal | None] = []
            for k in range(1, 6):
                target = m
                for _i in range(k):
                    target = (target.replace(day=28) + timedelta(days=4)).replace(day=1)
                if target > end_month or not members:
                    back.append(None)
                    continue
                again = sum(1 for h in members if any(delivered[pk].replace(day=1) == target for pk in h[1:]))
                back.append((Decimal(again) / len(members) * 100).quantize(Decimal("0.1")))
            cohorts.append({"month": m, "customers": len(members), "back": back})
        return Response(
            Customers(
                {
                    "customers": len(in_period),
                    "new": len(new),
                    "returning": len(in_period) - len(new),
                    "new_sales": sum((spent(h, True) for k, h in in_period.items() if k in new), ZERO),
                    "returning_sales": sum((spent(h, True) for k, h in in_period.items() if k not in new), ZERO),
                    "repeat_rate": _pct(Decimal(len(repeaters)), Decimal(everyone)),
                    "lifetime_value": (spent_all / everyone).quantize(CENT)
                    if everyone and (spent_all := sum((spent(h) for h in by_customer.values()), ZERO))
                    else None,
                    "orders_per_customer": (Decimal(len(orders)) / everyone).quantize(Decimal("0.01"))
                    if everyone
                    else None,
                    "days_to_second_order": gaps[len(gaps) // 2] if gaps else None,
                    "top": [
                        {
                            "name": name(k),
                            "user_id": who[k][0],
                            "phone": _mask(who[k][1]),
                            "orders": len(by_customer[k]),
                            "spent": spent(by_customer[k]),
                            "last_order": delivered[by_customer[k][-1]],
                        }
                        for k in top_keys
                    ],
                    "cohorts": cohorts,
                }
            ).data
        )


# ------------------------------------------------------------------ cash and stock health


class Bucket(serializers.Serializer):
    band = serializers.CharField(help_text="e.g. 0-7 (days), not_due")
    count = serializers.IntegerField()
    amount = money()


class CashMonth(serializers.Serializer):
    month = serializers.DateField()
    money_in = money()
    money_out = money()
    net = money()


class SlowMover(serializers.Serializer):
    name = serializers.CharField()
    sku_code = serializers.CharField()
    boxes = serializers.IntegerField()
    value = money(allow_null=True)
    last_sold = serializers.DateField(allow_null=True)


class Health(serializers.Serializer):
    cash = money(help_text="Bank, cash on hand, gateway and couriers, now")
    monthly_net = money(allow_null=True, help_text="Average net cash flow of the last 3 full months")
    runway_months = serializers.DecimalField(max_digits=6, decimal_places=1, allow_null=True)
    cash_months = CashMonth(many=True)
    courier_cash = Bucket(many=True, help_text="Cash couriers hold, by days since collected")
    gateway = money()
    last_gateway_payout = serializers.DateField(allow_null=True)
    bills = Bucket(many=True, help_text="Unpaid bills by how overdue they are")
    owed_to_suppliers = money()
    owed_to_customers = serializers.DictField(child=money(), help_text="advances, gift cards, wallets")
    stock_value = money()
    stock_boxes = serializers.IntegerField()
    uncosted_boxes = serializers.IntegerField()
    days_of_stock = serializers.IntegerField(allow_null=True, help_text="At the last 90 days' rate of sale")
    slow_value = money()
    slow_boxes = serializers.IntegerField()
    slow = SlowMover(many=True, help_text="In stock, nothing sold in 90 days; biggest value first")
    expiring_value = money()
    expiring_boxes = serializers.IntegerField()


class HealthView(StaffView):
    """Cash runway and flow, money owed to the shop and by it (by age), and how much stock sits still."""

    permissions = {"GET": READ}

    @extend_schema(tags=["admin"], responses=Health)
    def get(self, request):
        today = timezone.localdate()
        six = _month_starts(today, 6)
        read = books.Reader(today)  # closed months from cache, the open ones read once
        t = read.balances(today)
        months: dict[date, dict[str, Decimal]] = {}
        for m in six:
            flow = read.flows(m, min(books.month_end(m), today)).get("_cash", [ZERO, ZERO])
            months[m] = {"in": flow[0], "out": flow[1]}
        cash_months = [
            {"month": m, "money_in": v["in"], "money_out": v["out"], "net": v["in"] - v["out"]}
            for m, v in months.items()
        ]
        # The last 3 full months that saw any money move (a new shop has no history to average yet).
        full: list[Decimal] = [v["in"] - v["out"] for v in list(months.values())[:-1] if v["in"] or v["out"]][-3:]
        monthly = (sum(full, ZERO) / len(full)).quantize(CENT) if full else None
        cash = sum((t.get(a, ZERO) for a in CASH), ZERO)

        def buckets(rows, edges: list[tuple[str, int, int]]) -> list[dict]:
            out: list[dict] = [{"band": band, "count": 0, "amount": ZERO} for band, _lo, _hi in edges]
            for days, amount in rows:
                for i, (_label, lo, hi) in enumerate(edges):
                    if lo <= days <= hi:
                        out[i]["count"] += 1
                        out[i]["amount"] += amount
                        break
            return out

        courier = buckets(
            [((today - localdate(p.captured_at)).days, p.amount) for p in _cod_outstanding()],
            [("0-7", 0, 7), ("8-14", 8, 14), ("15-30", 15, 30), ("31+", 31, 10**6)],
        )
        paid = {
            r["bill"]: r["n"]
            for r in SupplierPayment.objects.filter(bill__isnull=False).values("bill").annotate(n=Sum("amount"))
        }
        open_bills = [
            ((today - b.due_date).days if b.due_date else -1, b.amount - paid.get(b.pk, ZERO))
            for b in Bill.objects.all()
            if b.amount - paid.get(b.pk, ZERO) > 0
        ]
        bills = buckets(
            open_bills,
            [("not_due", -(10**6), 0), ("1-30", 1, 30), ("31-60", 31, 60), ("61+", 61, 10**6)],
        )
        lots = InventoryLot.objects.filter(quantity_on_hand__gt=0).select_related(
            "inventory_item__sku__variant__product"
        )
        last_sold = {
            r["inventory_item__sku"]: localdate(r["at"])
            for r in InventoryMovement.objects.filter(movement_type="shipment")
            .values("inventory_item__sku")
            .annotate(at=Max("created_at"))
        }
        cutoff, soon = today - timedelta(days=90), today + timedelta(days=90)
        boxes = uncosted = slow_boxes = expiring_boxes = 0
        slow_value = expiring_value = ZERO
        slow: dict[int, dict] = {}
        stock_value = ZERO
        for lot in lots:
            sku = lot.inventory_item.sku
            worth = lot.quantity_on_hand * lot.unit_cost if lot.unit_cost is not None else None
            boxes += lot.quantity_on_hand
            if worth is None:
                uncosted += lot.quantity_on_hand
            else:
                stock_value += worth
            if lot.expiry_date <= soon:
                expiring_boxes += lot.quantity_on_hand
                expiring_value += worth or ZERO
            sold = last_sold.get(sku.pk)
            if (sold is None or sold < cutoff) and lot.created_at.date() < cutoff:
                slow_boxes += lot.quantity_on_hand
                slow_value += worth or ZERO
                s = slow.setdefault(
                    sku.pk,
                    {
                        "name": " · ".join(
                            (localized(sku.variant.product, "product_name"), localized(sku.variant, "variant_name"))
                        ),
                        "sku_code": sku.sku_code,
                        "boxes": 0,
                        "value": ZERO,
                        "last_sold": sold,
                    },
                )
                s["boxes"] += lot.quantity_on_hand
                s["value"] += worth or ZERO
        for line in on_the_way():  # between warehouses: still stock
            boxes += line.quantity
            if line.from_lot.unit_cost is None:
                uncosted += line.quantity
            else:
                stock_value += line.quantity * line.from_lot.unit_cost
        cogs_90 = read.net(cutoff + timedelta(days=1), today).get("5000", ZERO)
        gateway_payout = Transfer.objects.filter(kind="gateway_payout").order_by("-occurred_on").first()
        return Response(
            Health(
                {
                    "cash": cash,
                    "monthly_net": monthly,
                    "runway_months": (cash / -monthly).quantize(Decimal("0.1")) if monthly and monthly < 0 else None,
                    "cash_months": cash_months,
                    "courier_cash": courier,
                    "gateway": t.get("1100", ZERO),
                    "last_gateway_payout": gateway_payout.occurred_on if gateway_payout else None,
                    "bills": bills,
                    "owed_to_suppliers": -t.get("2500", ZERO),
                    "owed_to_customers": {a: -t.get(a, ZERO) for a in ("2000", "2100", "2200")},
                    "stock_value": stock_value,
                    "stock_boxes": boxes,
                    "uncosted_boxes": uncosted,
                    "days_of_stock": int(stock_value / (cogs_90 / 90)) if cogs_90 > 0 else None,
                    "slow_value": slow_value,
                    "slow_boxes": slow_boxes,
                    "slow": sorted(slow.values(), key=lambda s: (-s["value"], -s["boxes"]))[:10],
                    "expiring_value": expiring_value,
                    "expiring_boxes": expiring_boxes,
                }
            ).data
        )
