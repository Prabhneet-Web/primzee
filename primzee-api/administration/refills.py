"""PRIMZEE Admin: Customers > Refills due. Who should be running out of lenses about now, from their last delivered
order: the lenses bought, both eyes, a day each (daily lenses) or 30 (monthly), counted from delivery. One tap opens
WhatsApp with a message the owner words (Settings > Orders and stock); no WhatsApp Business account needed.

ponytail: assumes lenses worn every day; occasional wearers run out later. Good enough to decide whom to message."""

from datetime import date, datetime, timedelta
from urllib.parse import quote

from django.db.models import Max
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration import store_settings
from administration.staff import StaffView, audit

PERM = "customers.view"
WEAR_DAYS = {"daily": 1, "biweekly": 14, "monthly": 30, "quarterly": 90, "semiannual": 180, "annual": 365}
LOOK_BACK = timedelta(days=400)


class RefillRow(serializers.Serializer):
    order_number = serializers.CharField()
    customer = serializers.CharField()
    phone_number = serializers.CharField()
    user_id = serializers.IntegerField(allow_null=True)
    items = serializers.CharField(help_text="What they bought last, in words")
    delivered_on = serializers.DateField()
    runs_out_on = serializers.DateField()
    days_left = serializers.IntegerField(help_text="Negative: already out")
    whatsapp_url = serializers.CharField(help_text="wa.me link with the refill message ready to send")
    whatsapp_offers = serializers.BooleanField(help_text="The customer agreed to offers on WhatsApp")


class Refills(serializers.Serializer):
    rows = RefillRow(many=True)


def _wear(order_ids) -> tuple[dict, dict]:
    """sku id -> lenses in a box; product id -> days one lens is worn."""
    from catalog.models import ProductAttributeValue, SkuAttributeValue
    from orders.models import OrderItem

    skus = set(OrderItem.objects.filter(order_id__in=order_ids).values_list("sku_id", flat=True))
    pack = dict(
        SkuAttributeValue.objects.filter(sku_id__in=skus, attribute__attribute_code="pack_quantity").values_list(
            "sku_id", "value_number"
        )
    )
    schedule = {
        product: WEAR_DAYS.get(code or "", 0)
        for product, code in ProductAttributeValue.objects.filter(
            attribute__attribute_code="replacement_schedule"
        ).values_list("product_id", "option__option_code")
    }
    return pack, schedule


def due(today: date, window: int = 7) -> list[dict]:
    """Customers (by phone) whose last delivered order runs out within `window` days either side of today, who
    haven't ordered since and haven't been contacted about it."""
    from orders.models import Order
    from shipping.models import Shipment

    delivered = dict(
        Shipment.objects.filter(shipment_status="delivered", delivered_at__gte=timezone.now() - LOOK_BACK)
        .values_list("order_id")
        .annotate(at=Max("delivered_at"))
        .values_list("order_id", "at")
    )
    orders = (
        Order.objects.filter(pk__in=delivered, order_status__in=("delivered", "partially_returned"))
        .select_related("user")
        .prefetch_related("items__sku__variant", "addresses")
    )
    last: dict[str, Order] = {}
    for order in orders:  # the newest delivered order per phone
        if order.customer_phone not in last or delivered[order.pk] > delivered[last[order.customer_phone].pk]:
            last[order.customer_phone] = order
    if not last:
        return []
    since = min(o.placed_at for o in last.values())
    later = (
        Order.objects.filter(customer_phone__in=list(last), placed_at__gt=since)
        .exclude(order_status__in=("cancelled", "payment_failed"))
        .values_list("customer_phone", "placed_at")
    )
    reordered = {phone for phone, at in later if at > last[phone].placed_at}
    pack, schedule = _wear([o.pk for o in last.values()])
    rows = []
    for phone, order in last.items():
        if phone in reordered or order.refill_contacted_at:
            continue
        lenses_days = sum(
            int(pack.get(line.sku_id, 0)) * line.quantity * schedule.get(line.sku.variant.product_id, 0)
            for line in order.items.all()
        )
        if not lenses_days:
            continue  # nothing we can time (no pack size or schedule recorded)
        on: datetime = delivered[order.pk]
        runs_out = timezone.localtime(on).date() + timedelta(days=lenses_days // 2)  # both eyes
        if abs((runs_out - today).days) <= window:
            rows.append(_row(order, timezone.localtime(on).date(), runs_out, today))
    return sorted(rows, key=lambda r: r["runs_out_on"])


def _row(order, delivered_on: date, runs_out: date, today: date) -> dict:
    user = order.user
    address = next((a for a in order.addresses.all() if a.address_type == "shipping"), None)
    name = (user.first_name if user and user.first_name else "") or (
        (address.recipient_name or "").split(" ")[0] if address else ""
    )
    items = ", ".join(dict.fromkeys(f"{line.product_name} {line.variant_name}" for line in order.items.all()))
    arabic = bool(user and user.preferred_language == "ar")
    text = str(store_settings.get("refill_message_ar" if arabic else "refill_message_en"))
    text = text.replace("{name}", name).replace("{items}", items).replace("  ", " ")
    digits = "".join(c for c in order.customer_phone if c.isdigit())
    return {
        "order_number": order.order_number,
        "customer": (" ".join(filter(None, [user.first_name, user.last_name])) if user else "")
        or (address.recipient_name if address else "")
        or order.customer_phone,
        "phone_number": order.customer_phone,
        "user_id": order.user_id,
        "items": items,
        "delivered_on": delivered_on,
        "runs_out_on": runs_out,
        "days_left": (runs_out - today).days,
        "whatsapp_url": f"https://wa.me/{digits}?text={quote(text)}",
        # PDPPL: if a refill message counts as marketing (owner and lawyer to decide), only these may get one.
        "whatsapp_offers": bool(user and user.whatsapp_opt_in_at),
    }


class RefillsView(StaffView):
    """Customers running out about now (a week either side), soonest first."""

    permissions = {"GET": PERM}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("days", int, description="How far either side of today (1 to 30, default 7)")],
        responses=Refills,
    )
    def get(self, request):
        try:
            window = min(30, max(1, int(request.query_params.get("days", 7))))
        except ValueError:
            window = 7
        return Response(Refills({"rows": due(timezone.localdate(), window)}).data)


class RefillContactedView(StaffView):
    """Mark a customer contacted about a refill: off the list until their next order is delivered."""

    permissions = {"POST": PERM}

    @extend_schema(tags=["admin"], request=None, responses={204: None})
    def post(self, request, order_number: str):
        from orders.models import Order

        order = get_object_or_404(Order, order_number=order_number)
        order.refill_contacted_at = timezone.now()
        order.save(update_fields=["refill_contacted_at"])
        audit(request, "order.refill_contacted", order)
        return Response(status=204)
