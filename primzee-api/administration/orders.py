"""PRIMZEE Admin, Orders: find, open, pack (a lot per box), ship, deliver, cancel."""

from datetime import date

from django.db.models import Count, OuterRef, Prefetch, Q, Subquery, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import get_language
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_field
from rest_framework import serializers
from rest_framework.response import Response

from administration.search import phone_part
from administration.staff import StaffView, audit, permission_codes
from core.pagination import PagePagination
from core.parsers import query_date, query_int
from inventory.models import InventoryLot
from inventory.services import pickable_lots, sellable_from
from optical.models import DONE, LabJob
from orders import services
from orders.models import Order, OrderAddress, OrderItem, OrderStatus
from orders.serializers import OrderItemSerializer, OrderSerializer, ShipmentSerializer, orders_with_details
from payments.models import Payment
from shipping import services as fulfilment
from shipping.models import ShipmentItem

# What staff can do next, by status; shown only with orders.update.
NEXT_ACTIONS = {"processing": ["pack", "cancel"], "packed": ["ship", "cancel"], "shipped": ["deliver", "cancel"]}
NEXT_ACTIONS |= {s: ["cancel"] for s in ("pending_payment", "paid")}


class StaffOrderRowSerializer(serializers.Serializer):
    order_number = serializers.CharField()
    placed_at = serializers.DateTimeField()
    order_status = serializers.CharField()
    payment_status = serializers.CharField()
    payment_method = serializers.CharField(allow_null=True)
    recipient_name = serializers.CharField(allow_null=True)
    customer_phone = serializers.CharField()
    customer_email = serializers.CharField()
    item_count = serializers.IntegerField()
    channel = serializers.CharField(help_text="web or app ('' for orders placed before it was recorded)")
    total = serializers.DecimalField(source="total_amount", max_digits=12, decimal_places=3)
    shipping_method_code = serializers.CharField(source="shipping_method.method_code")
    shipping_method_name = serializers.CharField(source="shipping_method.method_name")
    shipping_method_name_ar = serializers.CharField(source="shipping_method.method_name_ar")
    delivery_date = serializers.DateField(allow_null=True)
    delivery_window = serializers.SerializerMethodField()
    pickup_point_name = serializers.SerializerMethodField()
    promised_by = serializers.DateField(allow_null=True, help_text="The day it should arrive")

    def get_delivery_window(self, order) -> str:
        return order.delivery_slot.slot_label if order.delivery_slot_id else ""

    def get_pickup_point_name(self, order) -> str:
        return order.pickup_point.point_name if order.pickup_point_id else ""


class OrderGroupSerializer(serializers.Serializer):
    key = serializers.CharField(help_text="The value to filter by (empty: not known)")
    name = serializers.CharField(help_text="The key in words, where it isn't already (delivery options, days)")
    count = serializers.IntegerField()
    total = serializers.DecimalField(max_digits=14, decimal_places=3)


class StaffOrderPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = StaffOrderRowSerializer(many=True)
    groups = OrderGroupSerializer(many=True, required=False, help_text="With ?group=: every order matching, grouped")


GROUPS = ("status", "payment", "delivery", "city", "day")


def _groups(orders, by: str) -> list[dict]:
    """The filtered orders (all pages) counted and summed by one field, biggest first (by day: newest first)."""
    from django.db.models.functions import TruncDate

    from core.i18n import localized
    from shipping.models import ShippingMethod

    rows = Order.objects.filter(pk__in=Subquery(orders.values("pk")))
    field = {
        "status": "order_status",
        "payment": "pay",
        "delivery": "shipping_method_id",
        "city": "town",
        "day": "placed_on",
    }[by]
    if by == "payment":
        rows = rows.annotate(
            pay=Subquery(Payment.objects.filter(order=OuterRef("pk")).order_by("-pk").values("payment_method")[:1])
        )
    if by == "city":
        rows = rows.annotate(
            town=Subquery(OrderAddress.objects.filter(order=OuterRef("pk"), address_type="shipping").values("city")[:1])
        )
    if by == "day":
        rows = rows.annotate(placed_on=TruncDate("placed_at"))
    grouped = rows.values(field).annotate(n=Count("pk"), total=Sum("total_amount"))
    grouped = grouped.order_by(f"-{field}") if by == "day" else grouped.order_by("-n", field)
    methods = {}
    if by == "delivery":
        methods = {m.pk: localized(m, "method_name") for m in ShippingMethod.objects.all()}
    out = []
    for g in grouped[:60]:
        key = g[field]
        name = methods.get(key, "") if by == "delivery" else (key.isoformat() if by == "day" and key else key)
        out.append({"key": "" if key is None else str(key), "name": name or "", "count": g["n"], "total": g["total"]})
    return out


class LotSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    lot_number = serializers.CharField()
    expiry_date = serializers.DateField()
    quantity_on_hand = serializers.IntegerField()
    warehouse_id = serializers.IntegerField(source="inventory_item.warehouse_id")
    warehouse_name = serializers.CharField(source="inventory_item.warehouse.warehouse_name")
    shelf_code = serializers.CharField(source="shelf.code", allow_null=True, default=None)


class StaffOrderItemSerializer(OrderItemSerializer):
    id = serializers.IntegerField()
    pickable_lots = serializers.SerializerMethodField(
        help_text="Every warehouse's, first-expiring first, then in shelf order; only while the order is to pack."
    )

    def to_representation(self, item):
        data = super().to_representation(item)
        if get_language() == "ar":  # staff using the admin in Arabic: today's Arabic names (the snapshot stays English)
            data["product_name"] = item.sku.variant.product.product_name_ar or data["product_name"]
            data["variant_name"] = item.sku.variant.variant_name_ar or data["variant_name"]
        return data

    @extend_schema_field(LotSerializer(many=True))
    def get_pickable_lots(self, item) -> list[dict]:
        if not self.context.get("to_pack"):
            return []
        return list(LotSerializer(pickable_lots(item.sku_id)[:50], many=True).data)  # ponytail: a query per line


class PickedSerializer(serializers.Serializer):
    sku_code = serializers.CharField(source="order_item.sku_code")
    lot_number = serializers.CharField(source="inventory_lot.lot_number", allow_null=True)
    expiry_date = serializers.DateField(source="inventory_lot.expiry_date", allow_null=True)
    warehouse_name = serializers.CharField(
        source="inventory_lot.inventory_item.warehouse.warehouse_name", allow_null=True, default=None
    )
    shelf_code = serializers.CharField(source="inventory_lot.shelf.code", allow_null=True, default=None)
    quantity = serializers.IntegerField()


class StaffShipmentSerializer(ShipmentSerializer):
    cod_amount = serializers.DecimalField(max_digits=12, decimal_places=3, allow_null=True)
    items = PickedSerializer(many=True)


class StaffHistorySerializer(serializers.Serializer):
    from_status = serializers.CharField()
    to_status = serializers.CharField()
    note = serializers.CharField()
    by = serializers.CharField(source="changed_by_user.email", allow_null=True, default=None)
    by_customer = serializers.SerializerMethodField(help_text="The shopper did it (e.g. cancelled their own order)")
    at = serializers.DateTimeField(source="created_at")

    def get_by_customer(self, row) -> bool:
        return bool(row.changed_by_user_id and not row.changed_by_user.is_staff)


class StaffPaymentSerializer(serializers.Serializer):
    payment_method = serializers.CharField()
    payment_provider = serializers.CharField()
    payment_status = serializers.CharField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    provider_payment_reference = serializers.CharField(allow_null=True)
    failure_message = serializers.CharField()
    captured_at = serializers.DateTimeField(allow_null=True)
    created_at = serializers.DateTimeField()


class StaffRefundSerializer(serializers.Serializer):
    refund_amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    refund_status = serializers.CharField()
    refund_reason = serializers.CharField()
    created_at = serializers.DateTimeField()


class StaffOrderSerializer(OrderSerializer):
    items = StaffOrderItemSerializer(many=True)  # type: ignore[assignment]
    shipments = StaffShipmentSerializer(many=True)  # type: ignore[assignment]
    history = StaffHistorySerializer(source="status_history", many=True)  # type: ignore[assignment]
    payments = StaffPaymentSerializer(many=True)
    refunds = StaffRefundSerializer(many=True)  # type: ignore[assignment]
    customer_note = serializers.CharField()
    cancellation_reason = serializers.CharField()
    channel = serializers.CharField(help_text="web or app")
    is_guest = serializers.SerializerMethodField()
    customer_id = serializers.IntegerField(source="user_id", allow_null=True, help_text="Null for a guest")
    actions = serializers.SerializerMethodField(help_text="What this staff member can do next.")
    cod_refusals = serializers.SerializerMethodField(
        help_text="Cash deliveries this phone refused before (orders sent back unpaid), this one excluded"
    )
    buyer_name = serializers.SerializerMethodField(help_text="The account holder's name; empty for a guest")
    map_url = serializers.SerializerMethodField(help_text="Google Maps at the delivery pin, when they dropped one")

    def get_buyer_name(self, order) -> str:
        return f"{order.user.first_name} {order.user.last_name}".strip() if order.user_id else ""

    def get_map_url(self, order) -> str | None:
        a = next((a for a in order.addresses.all() if a.address_type == "shipping"), None)
        if a is None or a.latitude is None or a.longitude is None:
            return None
        return f"https://maps.google.com/?q={a.latitude},{a.longitude}"

    def get_cod_refusals(self, order) -> int:
        from shopping.pricing import cod_refusals

        came_back = order.shipments.filter(shipment_status="returned_to_sender").exists()
        return cod_refusals(order.customer_phone) - (
            1 if came_back and order.payments.filter(payment_method="cash_on_delivery").exists() else 0
        )

    def get_is_guest(self, order) -> bool:
        return order.user_id is None

    @extend_schema_field(serializers.ListField(child=serializers.ChoiceField(["pack", "ship", "deliver", "cancel"])))
    def get_actions(self, order) -> list[str]:
        allowed = "orders.update" in permission_codes(self.context["request"].user)
        actions = NEXT_ACTIONS.get(order.order_status, []) if allowed else []
        making = any(i.lab_job.job_status not in DONE for i in order.items.all() if hasattr(i, "lab_job"))
        return [a for a in actions if a != "pack"] if making else actions  # glasses are packed after their check


def staff_orders():
    return (
        orders_with_details()
        .select_related("user")
        .prefetch_related(
            Prefetch(
                "shipments__items",
                queryset=ShipmentItem.objects.select_related(
                    "order_item", "inventory_lot__shelf", "inventory_lot__inventory_item__warehouse"
                ).order_by("pk"),
            ),
            "status_history__changed_by_user",
            "refunds",
        )
    )


def packable_in(warehouse_id: int) -> list[int]:
    """Orders to pack whose every box can be picked in this warehouse (its pickable batches cover each line).
    ponytail: worked out in Python over the open orders; fine until there are hundreds of them."""
    need: dict[int, dict[int, int]] = {}
    making = LabJob.objects.exclude(job_status__in=DONE).values("order_item__order")
    for order_id, sku_id, quantity in (
        OrderItem.objects.filter(order__order_status="processing")
        .exclude(order__in=making)
        .values_list("order_id", "sku_id", "quantity")
    ):
        line = need.setdefault(order_id, {})
        line[sku_id] = line.get(sku_id, 0) + quantity
    skus = {sku for lines in need.values() for sku in lines}
    have = dict(
        InventoryLot.objects.filter(
            inventory_item__warehouse_id=warehouse_id,
            inventory_item__sku_id__in=skus,
            quantity_on_hand__gt=0,
            expiry_date__gte=sellable_from(),
            recalled_at__isnull=True,
        )
        .values("inventory_item__sku_id")
        .annotate(n=Sum("quantity_on_hand"))
        .values_list("inventory_item__sku_id", "n")
    )
    return [order for order, lines in need.items() if all(have.get(s, 0) >= q for s, q in lines.items())]


def staff_order(request, order_number: str) -> Order:
    return get_object_or_404(staff_orders(), order_number=order_number)


def detail(request, order_number: str) -> Response:
    order = staff_order(request, order_number)
    context = {"request": request, "to_pack": order.order_status == "processing"}
    return Response(StaffOrderSerializer(order, context=context).data)


class StaffOrdersView(StaffView):
    permissions = {"GET": "orders.view"}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("status", str, description="One status, or several separated by commas"),
            OpenApiParameter("q", str, description="Order number, phone or email"),
            OpenApiParameter("placed_from", date),
            OpenApiParameter("placed_to", date),
            OpenApiParameter("payment_method", str),
            OpenApiParameter("delivery_date", date, description="Orders booked into a window on this day"),
            OpenApiParameter("ordering", str, enum=["placed_at", "-placed_at", "total", "-total", "delivery_date"]),
            OpenApiParameter("group", str, enum=list(GROUPS), description="Also count and sum the orders by this"),
            OpenApiParameter("shipping_method", int, description="A delivery option's id"),
            OpenApiParameter("city", str),
            OpenApiParameter("pack_in", int, description="Orders to pack whose boxes are all in this warehouse"),
            OpenApiParameter("due", bool, description="Only orders promised for today or earlier"),
            OpenApiParameter("page", int),
            OpenApiParameter("page_size", int),
        ],
        responses=StaffOrderPage,
        operation_id="admin_orders_list",
    )
    def get(self, request):
        p = request.query_params
        orders = Order.objects.select_related("shipping_method", "delivery_slot", "pickup_point").annotate(
            item_count=Sum("items__quantity"),
            recipient_name=Subquery(
                OrderAddress.objects.filter(order=OuterRef("pk"), address_type="shipping").values("recipient_name")[:1]
            ),
            payment_method=Subquery(
                Payment.objects.filter(order=OuterRef("pk")).order_by("-pk").values("payment_method")[:1]
            ),
        )
        if p.get("status"):
            orders = orders.filter(order_status__in=p["status"].split(","))
        if q := p.get("q", "").strip():
            orders = orders.filter(
                Q(order_number__icontains=q)
                | Q(customer_phone__contains=phone_part(q))
                | Q(customer_email__icontains=q)
            )
        if placed_from := query_date(request, "placed_from"):
            orders = orders.filter(placed_at__date__gte=placed_from)
        if placed_to := query_date(request, "placed_to"):
            orders = orders.filter(placed_at__date__lte=placed_to)
        if p.get("payment_method"):
            orders = orders.filter(payment_method=p["payment_method"])
        if delivery_date := query_date(request, "delivery_date"):
            orders = orders.filter(delivery_date=delivery_date)
        if (method := p.get("shipping_method", "")).isdigit():
            orders = orders.filter(shipping_method_id=int(method))
        if city := p.get("city", "").strip():
            orders = orders.filter(addresses__address_type="shipping", addresses__city__iexact=city)
        if warehouse := query_int(request, "pack_in", 0, 10**9):
            orders = orders.filter(pk__in=packable_in(warehouse))
        if p.get("due") in ("1", "true"):  # must leave now: promised for today, or already late
            orders = orders.filter(promised_by__lte=timezone.localdate())
        ordering = {
            "placed_at": "placed_at",
            "total": "total_amount",
            "-total": "-total_amount",
            "delivery_date": "delivery_date",
        }
        orders = orders.order_by(ordering.get(p.get("ordering", ""), "-placed_at"), "-pk")
        pager = PagePagination()
        page = pager.paginate_queryset(orders, request, view=self)
        response = pager.get_paginated_response(StaffOrderRowSerializer(page, many=True).data)
        if (by := p.get("group")) in GROUPS:
            response.data["groups"] = OrderGroupSerializer(_groups(orders, by), many=True).data
        return response


class StaffOrderCountsView(StaffView):
    """Numbers on the status tabs."""

    permissions = {"GET": "orders.view"}

    @extend_schema(
        tags=["admin"],
        responses={200: {"type": "object", "additionalProperties": {"type": "integer"}}},  # order_status -> count
    )
    def get(self, request):
        counts = dict(
            Order.objects.values_list("order_status").annotate(n=Count("pk")).values_list("order_status", "n")
        )
        return Response({status: counts.get(status, 0) for status in OrderStatus.values})


class StaffOrderView(StaffView):
    permissions = {"GET": "orders.view"}

    @extend_schema(tags=["admin"], responses=StaffOrderSerializer)
    def get(self, request, order_number: str):
        return detail(request, order_number)


class PickInput(serializers.Serializer):
    order_item_id = serializers.IntegerField()
    lot_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1, max_value=100)


class PackInput(serializers.Serializer):
    picks = serializers.ListField(child=PickInput(), allow_empty=False, max_length=200)


class ShipInput(serializers.Serializer):
    tracking_number = serializers.CharField(max_length=60, required=False, allow_blank=True)


class CancelInput(serializers.Serializer):
    reason = serializers.CharField(max_length=255)


class _OrderAction(StaffView):
    """POST, returns the updated order. Subclasses name the input and the service call."""

    permissions = {"POST": "orders.update"}
    action = ""
    form: type[serializers.Serializer] | None = None

    def run(self, request, order: Order, data: dict) -> None:
        raise NotImplementedError

    def post(self, request, order_number: str):
        order = get_object_or_404(Order, order_number=order_number)
        data: dict = {}
        if self.form:
            parsed = self.form(data=request.data)
            parsed.is_valid(raise_exception=True)
            data = parsed.validated_data
        self.run(request, order, data)
        audit(request, f"order.{self.action}", order, request.data or None)
        return detail(request, order_number)


class PackView(_OrderAction):
    """Every box from a named lot (recall traceability). Stock leaves the shelf here."""

    action, form = "pack", PackInput

    @extend_schema(tags=["admin"], request=PackInput, responses=StaffOrderSerializer)
    def post(self, request, order_number: str):
        return super().post(request, order_number)

    def run(self, request, order, data):
        picks = [(p["order_item_id"], p["lot_id"], p["quantity"]) for p in data["picks"]]
        fulfilment.pack(order, picks, by=request.user)


class ShipView(_OrderAction):
    action, form = "ship", ShipInput

    @extend_schema(tags=["admin"], request=ShipInput, responses=StaffOrderSerializer)
    def post(self, request, order_number: str):
        return super().post(request, order_number)

    def run(self, request, order, data):
        fulfilment.ship(order, data.get("tracking_number", ""), by=request.user)


class DeliverView(_OrderAction):
    """Handed over; cash on delivery is recorded as collected."""

    action = "deliver"

    @extend_schema(tags=["admin"], request=None, responses=StaffOrderSerializer)
    def post(self, request, order_number: str):
        return super().post(request, order_number)

    def run(self, request, order, data):
        fulfilment.deliver(order, by=request.user)


class CancelView(_OrderAction):
    """Before delivery. Packed boxes go back to their lots; paid orders get a refund request for finance."""

    action, form = "cancel", CancelInput

    @extend_schema(tags=["admin"], request=CancelInput, responses=StaffOrderSerializer)
    def post(self, request, order_number: str):
        return super().post(request, order_number)

    def run(self, request, order, data):
        services.cancel(order, by=request.user, reason=data["reason"])
