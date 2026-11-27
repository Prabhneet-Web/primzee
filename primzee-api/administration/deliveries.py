"""PRIMZEE Admin: Sales > Deliveries. The orders booked for one day with PRIMZEE's own drivers, by time window:
where to go, what to collect, who takes each one; a run sheet per driver to print."""

from datetime import date
from decimal import Decimal

from django.db.models import Prefetch, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration.staff import StaffView, audit
from core.i18n import localized
from core.parsers import query_date

ON_THE_DAY = ("processing", "packed", "shipped", "delivered")


class DeliveryWindowSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()


class DeliveryRow(serializers.Serializer):
    order_number = serializers.CharField()
    order_status = serializers.CharField()
    slot_id = serializers.IntegerField(allow_null=True)
    recipient = serializers.CharField()
    phone_number = serializers.CharField()
    address = serializers.CharField(help_text="Zone, street, building, unit and the line they typed")
    map_url = serializers.CharField(allow_null=True, help_text="Google Maps at their pin, when they dropped one")
    collect = serializers.DecimalField(
        max_digits=12, decimal_places=3, allow_null=True, help_text="Cash to collect at the door; null if paid"
    )
    boxes = serializers.IntegerField()
    driver_name = serializers.CharField()
    customer_note = serializers.CharField()


class Deliveries(serializers.Serializer):
    day = serializers.DateField()
    slots = DeliveryWindowSerializer(many=True)
    rows = DeliveryRow(many=True)
    drivers = serializers.ListField(child=serializers.CharField(), help_text="Names used lately, to pick from")


def _address(a) -> str:
    if a is None:
        return ""
    parts = [
        f"Zone {a.zone_number}" if a.zone_number else "",
        f"Street {a.street_number}" if a.street_number else "",
        f"Building {a.building_number}" if a.building_number else "",
        f"Unit {a.unit_number}" if a.unit_number else "",
        a.address_line,
        a.city,
    ]
    return ", ".join(p for p in parts if p)


class DeliveriesView(StaffView):
    """One day's own-driver deliveries (today by default), by time window."""

    permissions = {"GET": "orders.view"}

    @extend_schema(tags=["admin"], parameters=[OpenApiParameter("date", date)], responses=Deliveries)
    def get(self, request):
        from orders.models import Order, OrderAddress
        from payments.models import Payment
        from shipping.models import DeliverySlot

        day = query_date(request, "date") or timezone.localdate()
        orders = (
            Order.objects.filter(delivery_date=day, order_status__in=ON_THE_DAY)
            .select_related("delivery_slot")
            .annotate(boxes=Sum("items__quantity"))
            .prefetch_related(
                Prefetch("addresses", queryset=OrderAddress.objects.filter(address_type="shipping")),
                Prefetch(
                    "payments",
                    queryset=Payment.objects.filter(
                        payment_method="cash_on_delivery", payment_status__in=["initiated", "authorized"]
                    ),
                    to_attr="cash_due",
                ),
            )
            .order_by("delivery_slot__start_time", "pk")
        )
        rows = []
        for o in orders:
            a = next(iter(o.addresses.all()), None)
            pin = a and a.latitude is not None and a.longitude is not None
            rows.append(
                {
                    "order_number": o.order_number,
                    "order_status": o.order_status,
                    "slot_id": o.delivery_slot_id,
                    "recipient": a.recipient_name if a else "",
                    "phone_number": (a.phone_number if a else "") or o.customer_phone,
                    "address": _address(a),
                    "map_url": f"https://maps.google.com/?q={a.latitude},{a.longitude}" if pin and a else None,
                    "collect": sum((p.amount for p in o.cash_due), Decimal(0)) if o.cash_due else None,
                    "boxes": o.boxes or 0,
                    "driver_name": o.driver_name,
                    "customer_note": o.customer_note,
                }
            )
        slots = [{"id": s.pk, "name": localized(s, "slot_label")} for s in DeliverySlot.objects.order_by("start_time")]
        drivers = list(
            Order.objects.exclude(driver_name="")
            .order_by("-delivery_date")
            .values_list("driver_name", flat=True)
            .distinct()[:30]
        )
        return Response(Deliveries({"day": day, "slots": slots, "rows": rows, "drivers": sorted(set(drivers))}).data)


class DriverInput(serializers.Serializer):
    driver_name = serializers.CharField(max_length=60, allow_blank=True)


class DriverView(StaffView):
    """Who takes this order out (empty: nobody yet)."""

    permissions = {"PUT": "orders.update"}

    @extend_schema(tags=["admin"], request=DriverInput, responses={204: None})
    def put(self, request, order_number: str):
        from orders.models import Order

        data = DriverInput(data=request.data)
        data.is_valid(raise_exception=True)
        order = get_object_or_404(Order, order_number=order_number)
        order.driver_name = data.validated_data["driver_name"].strip()
        order.save(update_fields=["driver_name"])
        audit(request, "order.driver", order, {"driver": order.driver_name})
        return Response(status=204)
