"""Accounts > Analytics: marketing (where orders come from, what each campaign cost and brought in, the shop funnel,
the try-on), operations (delivery speed and promises kept, return rates and reasons, where customers live, bags left
behind) and what to reorder. One function per view feeds its screen, its CSV downloads and the weekly email.

Marketing counts orders when they're taken (as the Dashboard does: demand); operations and areas use deliveries
(as the books do). Each figure's help text in the admin says which.
"""

from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from statistics import median, quantiles

from django.db.models import Count, F, Max, Min, Q, Sum
from django.db.models.functions import Greatest
from django.utils import timezone
from django.utils.translation import get_language
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from accounting import ledger as books
from accounting.analytics import delivered_between
from accounting.models import Bill, Expense
from accounting.views import READ, WRITE, _range, money
from administration import store_settings
from administration.dashboard import REFUNDED, SOLD
from administration.reports import _csv
from administration.staff import StaffView
from catalog.models import Product, SkuAttributeValue
from core.errors import ApiError
from core.i18n import localized
from engagement.models import DailyCount
from orders.models import Order, OrderAddress, OrderItem
from payments.models import Refund
from shipping.models import ReturnItem
from shopping.models import Cart

ZERO = Decimal(0)
TOP = 12  # rows in a ranked list; the rest fold into "Other" (key "*")
OPEN = ["paid", "processing", "packed", "shipped"]  # taken, not with the customer yet


def _taken(start: date, end: date):
    """Orders taken (paid, or accepted for cash on delivery) in [start, end], the Dashboard's sales."""
    return Order.objects.filter(books._between(start, end, "placed_at"), order_status__in=SOLD)


def _net_by(orders, *keys: str) -> dict:
    """{key value(s): (orders, totals less their refunds)}, grouped by Order fields."""
    gross = {
        tuple(r[k] for k in keys): (r["n"], r["s"])
        for r in orders.values(*keys).annotate(n=Count("pk"), s=Sum("total_amount"))
    }
    back: dict = defaultdict(lambda: ZERO)
    for *k, s in (
        Refund.objects.filter(order__in=orders.values("pk"), refund_status__in=REFUNDED, paid_back_from__isnull=True)
        .values_list(*(f"order__{k}" for k in keys))
        .annotate(s=Sum("refund_amount"))
    ):
        back[tuple(k)] += s
    return {(k[0] if len(k) == 1 else k): (n, s - back[k]) for k, (n, s) in gross.items()}


def _ratio(a: Decimal | int, b: Decimal | int, places: str = "0.01") -> Decimal | None:
    return (Decimal(a) / Decimal(b)).quantize(Decimal(places)) if b else None


def _pct(a: Decimal | int, b: Decimal | int) -> Decimal | None:
    return (Decimal(a) * 100 / Decimal(b)).quantize(Decimal("0.1")) if b else None


def _fold(rows: list[dict], sums: tuple[str, ...]) -> list[dict]:
    """The first TOP rows, the rest added up into one "Other" row (key "*")."""
    if len(rows) <= TOP:
        return rows
    rest = rows[TOP:]
    other = {"key": "*", **{k: sum((r[k] for r in rest), type(rest[0][k])(0)) for k in sums}}
    return [*rows[:TOP], other]


# ------------------------------------------------------------------ marketing


class Step(serializers.Serializer):
    key = serializers.CharField(help_text="visit, product_view, bag_add, checkout, order")
    count = serializers.IntegerField()


class TryOnUse(serializers.Serializer):
    opens = serializers.IntegerField(help_text="Try-ons opened on a device that can run them")
    adds = serializers.IntegerField(help_text="Shades added to the bag from the try-on")
    orders = serializers.IntegerField(help_text="Orders taken with at least one try-on shade")
    sales = money(help_text="What the try-on shades in those orders came to")
    share = serializers.DecimalField(
        max_digits=5, decimal_places=1, allow_null=True, help_text="% of all lens sales taken"
    )


class Source(serializers.Serializer):
    key = serializers.CharField(help_text="channel, source / medium or campaign; '' = not known; '*' = the rest")
    orders = serializers.IntegerField()
    sales = money(help_text="Order totals taken, less their refunds")
    new_customers = serializers.IntegerField()


class Campaign(Source):
    spend = money(help_text="Marketing expenses and bills tagged with this campaign, dated in these days")
    per_qar = serializers.DecimalField(
        max_digits=10, decimal_places=2, allow_null=True, help_text="Sales for each QAR spent"
    )
    cost_per_new = money(allow_null=True, help_text="Spend for each new customer it brought")


class ProductInterest(serializers.Serializer):
    product_id = serializers.IntegerField()
    product_name = serializers.CharField()
    views = serializers.IntegerField()
    bag_adds = serializers.IntegerField()
    boxes = serializers.IntegerField(help_text="Boxes in orders taken")


class Marketing(serializers.Serializer):
    counting_since = serializers.DateField(allow_null=True, help_text="First day the shop counted visits")
    funnel = Step(many=True)
    funnel_by_channel = serializers.DictField(child=Step(many=True), help_text="web / app: the same steps apart")
    checkout_steps = Step(many=True)
    missed = serializers.DictField(
        child=serializers.IntegerField(), help_text="search_empty, power_sold_out: demand the shop couldn't meet"
    )
    tryon = TryOnUse()
    channels = Source(many=True)
    sources = Source(many=True)
    campaigns = Campaign(many=True)
    spend = money(help_text="All marketing in the books for these days (account 6020)")
    untagged_spend = money(help_text="Marketing not tagged with a campaign")
    sales_per_qar = serializers.DecimalField(max_digits=10, decimal_places=2, allow_null=True)
    products = ProductInterest(many=True)


def _ranked(rows: dict, firsts: Counter) -> list[dict]:
    """{key: (orders, sales)} -> rows by sales, the long tail folded into "Other"."""
    ordered = sorted(rows.items(), key=lambda kv: (-kv[1][1], str(kv[0])))
    return _fold(
        [{"key": k or "", "orders": n, "sales": s, "new_customers": firsts[k]} for k, (n, s) in ordered],
        ("orders", "sales", "new_customers"),
    )


def campaign_spend(start: date, end: date) -> dict[str, Decimal]:
    """{campaign: marketing expenses and bills dated in [start, end]} ('' = not tagged)."""
    spend: dict[str, Decimal] = defaultdict(lambda: ZERO)
    for model, on in ((Expense, "spent_on"), (Bill, "bill_date")):
        for key, s in (
            model.objects.filter(category="marketing", **{f"{on}__gte": start, f"{on}__lte": end})
            .values_list("campaign")
            .annotate(s=Sum("amount"))
        ):
            spend[key] += s
    return spend


def marketing(start: date, end: date) -> dict:
    taken = _taken(start, end)
    counts = DailyCount.objects.filter(day__gte=start, day__lte=end)
    events = dict(counts.values_list("event").annotate(n=Sum("count")))
    funnel = [{"key": k, "count": events.get(k, 0)} for k in ("visit", "product_view", "bag_add", "checkout")] + [
        {"key": "order", "count": taken.count()}
    ]
    # The same steps for the website and the app apart: an app "visit" is each time it opens, so compare each with
    # itself rather than with the other.
    per_channel: dict[tuple[str, str], int] = {
        (e, c): n for e, c, n in counts.values_list("event", "channel").annotate(n=Sum("count"))
    }
    orders_by = dict(taken.values_list("channel").annotate(n=Count("pk")))
    funnel_by_channel = {
        ch: [{"key": k, "count": per_channel.get((k, ch), 0)} for k in ("visit", "product_view", "bag_add", "checkout")]
        + [{"key": "order", "count": orders_by.get(ch, 0)}]
        for ch in ("web", "app")
    }
    checkout_steps = [
        {"key": k, "count": events.get(k, 0)}
        for k in ("checkout", "otp_sent", "otp_verified", "payment_opened", "payment_failed")
    ]

    lines = OrderItem.objects.filter(order__in=taken.values("pk"))
    all_lines = lines.aggregate(s=Sum("line_total_amount"))["s"] or ZERO
    tried = lines.filter(from_tryon=True).aggregate(s=Sum("line_total_amount"), n=Count("order", distinct=True))
    tryon = {
        "opens": events.get("tryon_open", 0),
        "adds": events.get("tryon_add", 0),
        "orders": tried["n"],
        "sales": tried["s"] or ZERO,
        "share": _pct(tried["s"] or ZERO, all_lines),
    }

    # A customer's first order ever (by phone), and which channel / source / campaign brought it.
    rows = list(
        taken.values_list("pk", "customer_phone", "placed_at", "channel", "utm_source", "utm_medium", "utm_campaign")
    )
    earlier = set(
        Order.objects.filter(
            order_status__in=SOLD, placed_at__lt=books._local(start), customer_phone__in={r[1] for r in rows}
        ).values_list("customer_phone", flat=True)
    )
    first: dict[str, tuple] = {}
    for r in sorted(rows, key=lambda r: (r[2], r[0])):
        if r[1] not in earlier:
            first.setdefault(r[1], r)
    firsts: dict[str, Counter] = {"channel": Counter(), "source": Counter(), "campaign": Counter()}
    for _pk, _phone, _at, channel, source, medium, campaign in first.values():
        firsts["channel"][channel] += 1
        firsts["source"][f"{source} / {medium}" if source else ""] += 1
        firsts["campaign"][campaign] += 1

    by_source: dict[str, tuple[int, Decimal]] = defaultdict(lambda: (0, ZERO))
    for (source, medium), (n, s) in _net_by(taken, "utm_source", "utm_medium").items():
        k = f"{source} / {medium}" if source else ""
        by_source[k] = (by_source[k][0] + n, by_source[k][1] + s)

    # Campaigns: what they brought in against what they cost (tagged marketing expenses and bills).
    spend = campaign_spend(start, end)
    sold = {k: v for k, v in _net_by(taken, "utm_campaign").items() if k}
    names = sorted(
        set(sold) | {k for k in spend if k}, key=lambda k: (-sold.get(k, (0, ZERO))[1], -spend.get(k, ZERO), k)
    )
    campaigns = []
    for k in names:
        n, s = sold.get(k, (0, ZERO))
        cost = spend.get(k, ZERO)
        campaigns.append(
            {
                "key": k,
                "orders": n,
                "sales": s,
                "new_customers": firsts["campaign"][k],
                "spend": cost,
                "per_qar": _ratio(s, cost) if cost else None,
                "cost_per_new": _ratio(cost, firsts["campaign"][k], "0.001") if cost else None,
            }
        )
    total_spend = books.Reader().net(start, end).get("6020", ZERO)
    by_channel = _net_by(taken, "channel")

    views = dict(counts.filter(event="product_view").values_list("product").annotate(n=Sum("count")))
    adds = dict(counts.filter(event="bag_add").values_list("product").annotate(n=Sum("count")))
    boxes = dict(lines.values_list("sku__variant__product").annotate(n=Sum("quantity")))
    top = sorted(set(views) | set(adds), key=lambda p: (-views.get(p, 0), -adds.get(p, 0)))[:TOP]
    product_names = {p.pk: localized(p, "product_name") for p in Product.objects.filter(pk__in=top)}
    return {
        "counting_since": DailyCount.objects.aggregate(d=Min("day"))["d"],
        "funnel": funnel,
        "funnel_by_channel": funnel_by_channel,
        "checkout_steps": checkout_steps,
        "missed": {"search_empty": events.get("search_empty", 0), "power_sold_out": events.get("power_sold_out", 0)},
        "tryon": tryon,
        "channels": _ranked(by_channel, firsts["channel"]),
        "sources": _ranked(dict(by_source), firsts["source"]),
        "campaigns": campaigns,
        "spend": total_spend,
        "untagged_spend": total_spend - sum((v for k, v in spend.items() if k), ZERO),
        "sales_per_qar": _ratio(sum((s for _n, s in by_channel.values()), ZERO), total_spend),
        "products": [
            {
                "product_id": p,
                "product_name": product_names[p],
                "views": views.get(p, 0),
                "bag_adds": adds.get(p, 0),
                "boxes": boxes.get(p, 0),
            }
            for p in top
            if p in product_names
        ],
    }


# ------------------------------------------------------------------ operations


class Speed(serializers.Serializer):
    method = serializers.CharField()
    name = serializers.CharField()
    orders = serializers.IntegerField()
    on_time = serializers.DecimalField(
        max_digits=5, decimal_places=1, allow_null=True, help_text="% with the customer by the time promised"
    )
    late = serializers.IntegerField()
    median_hours = serializers.DecimalField(max_digits=8, decimal_places=1, help_text="Order taken to arrived")
    slowest_hours = serializers.DecimalField(
        max_digits=8, decimal_places=1, help_text="9 in 10 orders arrive within this"
    )
    packing_hours = serializers.DecimalField(
        max_digits=8, decimal_places=1, allow_null=True, help_text="Median, taken to handed to the courier"
    )
    road_hours = serializers.DecimalField(
        max_digits=8, decimal_places=1, allow_null=True, help_text="Median, handed over to delivered"
    )


class LateOrder(serializers.Serializer):
    order_number = serializers.CharField()
    order_status = serializers.CharField()
    method = serializers.CharField()
    promised_by = serializers.DateTimeField()


class Reason(serializers.Serializer):
    reason = serializers.CharField()
    returns = serializers.IntegerField()
    boxes = serializers.IntegerField()


class Returned(serializers.Serializer):
    product_name = serializers.CharField()
    delivered = serializers.IntegerField(help_text="Boxes delivered in these days")
    returned = serializers.IntegerField(help_text="Of those, boxes asked back so far (not turned down)")
    rate = serializers.DecimalField(max_digits=5, decimal_places=1, allow_null=True)
    reason = serializers.CharField(help_text="The most common reason")


class Area(serializers.Serializer):
    key = serializers.CharField(help_text="City or zone number; '' = collected from a pickup point; '*' = the rest")
    orders = serializers.IntegerField()
    sales = money()


class LeftBag(serializers.Serializer):
    last_active = serializers.DateTimeField()
    boxes = serializers.IntegerField()
    value = money()
    user_id = serializers.IntegerField(allow_null=True, help_text="Signed in: the customer's page")
    customer = serializers.CharField(help_text="Name or email when signed in; empty for a guest")


class Bags(serializers.Serializer):
    left = serializers.IntegerField(help_text="Bags with boxes, untouched for a day, never ordered")
    left_value = money()
    left_signed_in = serializers.IntegerField()
    ordered = serializers.IntegerField(help_text="Bags that became an order in these days")
    recent = LeftBag(many=True)


class Operations(serializers.Serializer):
    on_time = serializers.DecimalField(max_digits=5, decimal_places=1, allow_null=True)
    late = serializers.IntegerField(help_text="Arrived after the time promised")
    late_now = LateOrder(many=True, help_text="Not with the customer yet and already past the time promised")
    speed = Speed(many=True)
    delivered_boxes = serializers.IntegerField()
    returned_boxes = serializers.IntegerField()
    return_rate = serializers.DecimalField(max_digits=5, decimal_places=1, allow_null=True)
    return_window_days = serializers.IntegerField(help_text="Returns can still come in for this long")
    reasons = Reason(many=True)
    returned = Returned(many=True)
    cities = Area(many=True)
    zones = Area(many=True)
    bags = Bags()


def promised_by(
    placed: datetime, days_max: int, delivery_date: date | None, slot_end: time | None, day: date | None = None
) -> datetime:
    """When the shop told the shopper it would arrive: the end of the delivery window they picked, else the end of
    the day promised at checkout (stored on the order, so days off count as they did then), else the end of the last
    day the method promises (older orders), in Doha time."""
    if delivery_date and slot_end:
        return timezone.make_aware(datetime.combine(delivery_date, slot_end))
    day = day or timezone.localtime(placed).date() + timedelta(days=days_max)
    return timezone.make_aware(datetime.combine(day + timedelta(days=1), time.min))


def _hours(seconds: list[float]) -> tuple[Decimal | None, Decimal | None]:
    """Median and 90th percentile in hours."""
    if not seconds:
        return None, None
    hours = [s / 3600 for s in seconds]
    p90 = quantiles(hours, n=10)[-1] if len(hours) > 1 else hours[0]
    return Decimal(str(round(median(hours), 1))), Decimal(str(round(p90, 1)))


def _areas(rows: list[tuple[str, Decimal]]) -> list[dict]:
    totals: dict[str, list] = defaultdict(lambda: [0, ZERO])
    for key, total in rows:
        totals[key][0] += 1
        totals[key][1] += total
    ordered = sorted(totals.items(), key=lambda kv: (-kv[1][1], kv[0]))
    return _fold([{"key": k, "orders": n, "sales": s} for k, (n, s) in ordered], ("orders", "sales"))


PROMISE = (
    "shipping_method__method_code",
    "shipping_method__method_name",
    "shipping_method__method_name_ar",
    "shipping_method__carrier_code",
    "shipping_method__estimated_days_max",
    "placed_at",
    "delivery_date",
    "delivery_slot__end_time",
    "promised_by",
)


def operations(start: date, end: date) -> dict:
    delivered = delivered_between(start, end)
    ar = get_language() == "ar"

    # Speed and promises kept, by method. "Arrived" is delivered, or ready to collect for a pickup point (the
    # customer chooses when to collect).
    timing = (
        Order.objects.filter(pk__in=list(delivered))
        .annotate(
            at=Min("status_history__created_at", filter=Q(status_history__to_status="delivered")),
            shipped=Min("shipments__shipped_at"),
        )
        .values_list(*PROMISE, "shipped", "at")
    )
    by_method: dict[str, dict] = {}
    for code, name, name_ar, carrier, days, placed, on, slot_end, promised, shipped, at in timing:
        m = by_method.setdefault(
            code, {"name": (ar and name_ar) or name, "total": [], "pack": [], "road": [], "late": 0}
        )
        arrived = shipped if carrier == "pickup" and shipped else at
        m["total"].append((arrived - placed).total_seconds())
        m["late"] += arrived > promised_by(placed, days, on, slot_end, promised)
        if shipped and carrier != "pickup":
            m["pack"].append((shipped - placed).total_seconds())
            m["road"].append((at - shipped).total_seconds())
    speed = []
    for code, m in sorted(by_method.items(), key=lambda kv: -len(kv[1]["total"])):
        mid, slow = _hours(m["total"])
        n = len(m["total"])
        speed.append(
            {
                "method": code,
                "name": m["name"],
                "orders": n,
                "on_time": _pct(n - m["late"], n),
                "late": m["late"],
                "median_hours": mid,
                "slowest_hours": slow,
                "packing_hours": _hours(m["pack"])[0],
                "road_hours": _hours(m["road"])[0],
            }
        )
    total, late = sum(s["orders"] for s in speed), sum(s["late"] for s in speed)

    # Late now: taken, not with the customer yet, past the time promised (most overdue first).
    now = timezone.now()
    late_now = []
    for number, status, *promise in (
        Order.objects.filter(order_status__in=OPEN)
        .exclude(order_status="shipped", shipping_method__carrier_code="pickup")  # ready and waiting: not late
        .values_list("order_number", "order_status", *PROMISE)
    ):
        _code, name, name_ar, _carrier, days, placed, on, slot_end, promised = promise
        by = promised_by(placed, days, on, slot_end, promised)
        if by < now:
            late_now.append(
                {"order_number": number, "order_status": status, "method": (ar and name_ar) or name, "promised_by": by}
            )
    late_now.sort(key=lambda r: r["promised_by"])

    # Returns, for the boxes delivered in these days: how many came back (so far) and why.
    sent: Counter = Counter()
    for name, n in OrderItem.objects.filter(order_id__in=list(delivered)).values_list("product_name", "quantity"):
        sent[name] += n
    back: dict[str, Counter] = defaultdict(Counter)
    reasons: dict[str, dict] = defaultdict(lambda: {"returns": set(), "boxes": 0})
    for name, reason, n, ret in (
        ReturnItem.objects.filter(order_item__order_id__in=list(delivered))
        .exclude(return_request__return_status="rejected")
        .values_list("order_item__product_name", "return_request__reason_code", "quantity", "return_request_id")
    ):
        back[name][reason] += n
        reasons[reason]["returns"].add(ret)
        reasons[reason]["boxes"] += n
    returned = sorted(
        (
            {
                "product_name": k,
                "delivered": sent[k],
                "returned": sum(c.values()),
                "rate": _pct(sum(c.values()), sent[k]),
                "reason": c.most_common(1)[0][0],
            }
            for k, c in back.items()
        ),
        key=lambda r: (-r["returned"], -(r["rate"] or 0), r["product_name"]),
    )[:TOP]
    boxes_out, boxes_back = sum(sent.values()), sum(sum(c.values()) for c in back.values())

    # Where they live: delivered orders by city and by zone (Qatar's area numbers).
    cities, zones = [], []
    for order_id, city, zone in OrderAddress.objects.filter(
        order_id__in=list(delivered), address_type="shipping"
    ).values_list("order_id", "city", "zone_number"):
        total_amount = delivered[order_id][1]
        cities.append((" ".join(city.split()).title(), total_amount))
        zones.append((zone.strip(), total_amount))

    # Bags left behind: boxes in, untouched for a day, never ordered (guest bags merged at sign-in excluded).
    cutoff = min(now - timedelta(days=1), books._local(end, 1))
    bags = Cart.objects.annotate(last=Greatest("updated_at", Max("items__updated_at")))
    left = bags.filter(
        cart_status="active", items__isnull=False, last__gte=books._local(start), last__lt=cutoff
    ).distinct()
    worth = {
        r["pk"]: (r["boxes"], r["value"])
        for r in Cart.objects.filter(pk__in=left.values("pk"))
        .values("pk")
        .annotate(boxes=Sum("items__quantity"), value=Sum(F("items__quantity") * F("items__sku__price_amount")))
    }
    return {
        "on_time": _pct(total - late, total),
        "late": late,
        "late_now": late_now,
        "speed": speed,
        "delivered_boxes": boxes_out,
        "returned_boxes": boxes_back,
        "return_rate": _pct(boxes_back, boxes_out),
        "return_window_days": int(store_settings.get("return_window_days")),
        "reasons": sorted(
            ({"reason": k, "returns": len(v["returns"]), "boxes": v["boxes"]} for k, v in reasons.items()),
            key=lambda r: (-r["boxes"], r["reason"]),
        ),
        "returned": returned,
        "cities": _areas(cities),
        "zones": _areas(zones),
        "bags": {
            "left": len(worth),
            "left_value": sum((v for _b, v in worth.values()), ZERO),
            "left_signed_in": left.filter(user__isnull=False).count(),
            "ordered": bags.filter(
                cart_status="converted", updated_at__gte=books._local(start), updated_at__lt=books._local(end, 1)
            ).count(),
            "recent": [
                {
                    "last_active": c.last,
                    "boxes": worth.get(c.pk, (0, ZERO))[0],
                    "value": worth.get(c.pk, (0, ZERO))[1],
                    "user_id": c.user_id,
                    "customer": (f"{c.user.first_name} {c.user.last_name}".strip() or c.user.email or "")
                    if c.user
                    else "",
                }
                for c in left.select_related("user").order_by("-last")[:10]
            ],
        },
    }


# ------------------------------------------------------------------ reorder


class Suggestion(serializers.Serializer):
    sku_id = serializers.IntegerField()
    sku_code = serializers.CharField()
    product_name = serializers.CharField()
    variant_name = serializers.CharField()
    lens_power = serializers.CharField()
    sold = serializers.IntegerField(help_text="Boxes ordered in the last 90 days")
    available = serializers.IntegerField(
        help_text="Boxes that will sell before their sell-by date at this pace, less those held for orders"
    )
    wont_sell = serializers.IntegerField(help_text="Boxes in stock that will pass their sell-by date first")
    on_order = serializers.IntegerField(help_text="Boxes on purchase orders not delivered yet (drafts too)")
    days_left = serializers.IntegerField(allow_null=True, help_text="At the last 90 days' pace")
    lead_time_days = serializers.IntegerField(help_text="The supplier's delivery time (0 with no supplier price)")
    order = serializers.IntegerField(help_text="Boxes to order to last the delivery time plus the chosen days")
    supplier_id = serializers.IntegerField(allow_null=True)
    supplier = serializers.CharField(allow_null=True, help_text="Who to buy it from: the cheapest, then quickest")
    unit_cost = serializers.DecimalField(max_digits=12, decimal_places=3, allow_null=True)
    currency_code = serializers.CharField(allow_null=True, help_text="The supplier's currency for unit_cost")


class Reorder(serializers.Serializer):
    cover_days = serializers.IntegerField()
    rows = Suggestion(many=True)


def reorder(cover: int) -> dict:
    """What to order, per item (shade x power): see inventory.purchasing.reorder."""
    from inventory.purchasing import reorder as plan

    rows = plan(cover)
    powers = dict(
        SkuAttributeValue.objects.filter(
            sku__in=[r["sku"] for r in rows], attribute__attribute_code="lens_power"
        ).values_list("sku_id", "value_number")
    )
    return {
        "cover_days": cover,
        "rows": [
            {
                **{k: v for k, v in r.items() if k not in ("sku", "price")},
                "sku_id": r["sku"].pk,
                "sku_code": r["sku"].sku_code,
                "product_name": localized(r["sku"].variant.product, "product_name"),
                "variant_name": localized(r["sku"].variant, "variant_name"),
                "lens_power": str(powers.get(r["sku"].pk, "")),
                "supplier_id": r["price"].supplier_id if r["price"] else None,
                "supplier": r["price"].supplier.name if r["price"] else None,
                "unit_cost": r["price"].unit_cost if r["price"] else None,
                "currency_code": r["price"].supplier.currency_code if r["price"] else None,
            }
            for r in rows
        ],
    }


# ------------------------------------------------------------------ views and downloads


def _key(k: str) -> str:
    return {"": "Not known", "*": "Other"}.get(k, k)


def _export(request, name: str, tables: dict) -> object | None:
    """?export=<table>: that table as CSV; None when no export was asked for."""
    which = request.query_params.get("export")
    if not which:
        return None
    if which not in tables:
        raise ApiError(
            "invalid_export",
            _("Download one of: %(list)s.") % {"list": ", ".join(tables)},
            fields={"export": ["invalid"]},
        )
    header, rows = tables[which]()
    return _csv(f"primzee-{name}-{which}", header, rows)


class MarketingView(StaffView):
    """Where the orders came from (web or app, which site or campaign) and what each campaign cost and brought in,
    how shoppers move from a visit to an order, and what the virtual try-on brings in. ?export=<table> downloads."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("from", date),
            OpenApiParameter("to", date),
            OpenApiParameter("export", str, enum=["funnel", "channels", "sources", "campaigns", "products"]),
        ],
        responses=Marketing,
    )
    def get(self, request):
        start, end = _range(request)
        m = marketing(start, end)

        def source(rows):
            return [[_key(r["key"]), r["orders"], r["sales"], r["new_customers"]] for r in rows]

        head = ["From", "Orders", "Sales (QAR)", "New customers"]
        csv = _export(
            request,
            f"marketing-{start}-{end}",
            {
                "funnel": lambda: (["Step", "Count"], [[s["key"], s["count"]] for s in m["funnel"]]),
                "channels": lambda: (head, source(m["channels"])),
                "sources": lambda: (head, source(m["sources"])),
                "campaigns": lambda: (
                    [*head, "Spend (QAR)", "Sales per QAR", "Cost per new customer (QAR)"],
                    [
                        [
                            r["key"],
                            r["orders"],
                            r["sales"],
                            r["new_customers"],
                            r["spend"],
                            r["per_qar"],
                            r["cost_per_new"],
                        ]
                        for r in m["campaigns"]
                    ],
                ),
                "products": lambda: (
                    ["Product", "Views", "Added to bag", "Boxes ordered"],
                    [[p["product_name"], p["views"], p["bag_adds"], p["boxes"]] for p in m["products"]],
                ),
            },
        )
        return csv or Response(Marketing(m).data)


class OperationsView(StaffView):
    """Delivery speed and promises kept, return rates and reasons, where customers live, and bags left behind.
    ?export=<table> downloads."""

    permissions = {"GET": READ}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("from", date),
            OpenApiParameter("to", date),
            OpenApiParameter("export", str, enum=["speed", "late", "returns", "reasons", "cities", "zones", "bags"]),
        ],
        responses=Operations,
    )
    def get(self, request):
        start, end = _range(request)
        o = operations(start, end)

        def area(rows):
            return ["Area", "Orders", "Sales (QAR)"], [
                [_key(r["key"]) if r["key"] else "Pickup", r["orders"], r["sales"]] for r in rows
            ]

        csv = _export(
            request,
            f"operations-{start}-{end}",
            {
                "speed": lambda: (
                    [
                        "Delivery",
                        "Orders",
                        "On time %",
                        "Late",
                        "Usually (h)",
                        "9 in 10 within (h)",
                        "Packing (h)",
                        "On the road (h)",
                    ],
                    [
                        [
                            s["name"],
                            s["orders"],
                            s["on_time"],
                            s["late"],
                            s["median_hours"],
                            s["slowest_hours"],
                            s["packing_hours"],
                            s["road_hours"],
                        ]
                        for s in o["speed"]
                    ],
                ),
                "late": lambda: (
                    ["Order", "Status", "Delivery", "Promised by"],
                    [
                        [
                            r["order_number"],
                            r["order_status"],
                            r["method"],
                            timezone.localtime(r["promised_by"]).strftime("%Y-%m-%d %H:%M"),
                        ]
                        for r in o["late_now"]
                    ],
                ),
                "returns": lambda: (
                    ["Product", "Delivered", "Returned", "Rate %", "Mostly"],
                    [[r["product_name"], r["delivered"], r["returned"], r["rate"], r["reason"]] for r in o["returned"]],
                ),
                "reasons": lambda: (
                    ["Reason", "Returns", "Boxes"],
                    [[r["reason"], r["returns"], r["boxes"]] for r in o["reasons"]],
                ),
                "cities": lambda: area(o["cities"]),
                "zones": lambda: area(o["zones"]),
                "bags": lambda: (
                    ["Last active", "Customer", "Boxes", "Worth (QAR)"],
                    [
                        [
                            timezone.localtime(b["last_active"]).strftime("%Y-%m-%d %H:%M"),
                            b["customer"] or "Guest",
                            b["boxes"],
                            b["value"],
                        ]
                        for b in o["bags"]["recent"]
                    ],
                ),
            },
        )
        return csv or Response(Operations(o).data)


class ReorderView(StaffView):
    """What to order, per box size and power. ?export=csv downloads the list."""

    permissions = {"GET": (READ, "inventory.view")}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("cover", int, description="Days the stock should last (14 to 180, default 60)"),
            OpenApiParameter("export", str, enum=["csv"]),
        ],
        responses=Reorder,
    )
    def get(self, request):
        try:
            cover = min(180, max(14, int(request.query_params.get("cover", 60))))
        except ValueError:
            cover = 60
        r = reorder(cover)
        csv = _export(
            request,
            f"reorder-{cover}-days",
            {
                "csv": lambda: (
                    [
                        "SKU",
                        "Product",
                        "Shade",
                        "Power",
                        "Sold in 90 days",
                        "Free to sell",
                        "Lasts (days)",
                        "Order (boxes)",
                    ],
                    [
                        [
                            x["sku_code"],
                            x["product_name"],
                            x["variant_name"],
                            x["lens_power"],
                            x["sold"],
                            x["available"],
                            x["days_left"],
                            x["order"],
                        ]
                        for x in r["rows"]
                    ],
                ),
            },
        )
        return csv or Response(Reorder(r).data)


class CampaignsView(StaffView):
    """Campaign names already in use (from shoppers' links and tagged costs), to tag a marketing cost the same way."""

    permissions = {"GET": (READ, WRITE)}

    @extend_schema(tags=["admin"], responses={200: {"type": "array", "items": {"type": "string"}}})
    def get(self, request):
        since = books._local(timezone.localdate() - timedelta(days=365))
        names = set(
            Order.objects.filter(placed_at__gte=since).exclude(utm_campaign="").values_list("utm_campaign", flat=True)
        )
        for model in (Expense, Bill):
            names |= set(model.objects.exclude(campaign="").values_list("campaign", flat=True))
        return Response(sorted(names))
