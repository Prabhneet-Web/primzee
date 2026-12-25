from datetime import date, timedelta

from django.utils import timezone
from django.utils.translation import get_language
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from administration import store_settings
from catalog.models import ProductKind
from catalog.serializers import LocalizedCharField, attribute_value
from catalog.services import line_photo
from core.i18n import localized
from optical.models import JobStatus
from orders.models import Order
from orders.services import shopper_can_cancel
from shipping.delivery import shown_city


class OrderLensesSerializer(serializers.Serializer):
    """A frame's prescription lenses, as ordered (copied when the order was placed), and how they're getting on."""

    job_id = serializers.IntegerField(source="pk")
    use = serializers.CharField(source="lens_use")
    package_id = serializers.IntegerField(help_text="With extra_ids and prescription_id: Buy again adds the same pair")
    extra_ids = serializers.SerializerMethodField()
    package_name = serializers.SerializerMethodField()
    lens_index = serializers.DecimalField(max_digits=3, decimal_places=2)
    material = serializers.CharField()
    extras = serializers.SerializerMethodField()
    price = serializers.DecimalField(
        source="lens_price_amount", max_digits=12, decimal_places=3, help_text="Per pair, inside unit_price"
    )
    wearer_name = serializers.CharField()
    status = serializers.ChoiceField(JobStatus.choices, source="job_status")
    question = serializers.CharField(help_text="The optician's question; answer it with a corrected prescription")
    prescription_id = serializers.IntegerField(
        allow_null=True, help_text="The saved prescription they were ordered with; null once it's deleted"
    )

    def get_package_name(self, job) -> str:
        return localized(job, "package_name")

    def get_extra_ids(self, job) -> list[int]:
        return [e["id"] for e in job.extras]

    def get_extras(self, job) -> list[str]:
        ar = get_language() == "ar"
        return [(e.get("name_ar") if ar else "") or e["name"] for e in job.extras]


class OrderItemSerializer(serializers.Serializer):
    line_key = serializers.CharField(help_text="Names the line in a return")
    sku_code = serializers.CharField()
    product_name = serializers.SerializerMethodField()
    variant_name = serializers.SerializerMethodField()
    quantity = serializers.IntegerField()
    unit_price = serializers.DecimalField(source="unit_price_amount", max_digits=12, decimal_places=3)
    discount = serializers.DecimalField(source="discount_amount", max_digits=12, decimal_places=3)
    line_total = serializers.DecimalField(source="line_total_amount", max_digits=12, decimal_places=3)
    product_slug = serializers.CharField(source="sku.variant.product.product_slug")
    color_hex = serializers.SerializerMethodField()
    attributes = serializers.SerializerMethodField()
    item_label = serializers.CharField(source="sku.item_label")
    product_kind = serializers.ChoiceField(ProductKind.choices, source="sku.variant.product.category.product_kind")
    image_url = serializers.SerializerMethodField()
    return_condition = LocalizedCharField(
        source="sku.variant.product.category.return_condition", help_text="What the shopper confirms to return it"
    )
    reviewed = serializers.SerializerMethodField(help_text="The signed-in shopper has reviewed this product already")
    lenses = serializers.SerializerMethodField()

    @extend_schema_field(OrderLensesSerializer(allow_null=True))
    def get_lenses(self, item) -> dict | None:
        return OrderLensesSerializer(item.lab_job).data if hasattr(item, "lab_job") else None

    # The names at purchase are English; in Arabic, the catalogue's Arabic name (as the bag showed it).
    def get_product_name(self, item) -> str:
        return (get_language() == "ar" and item.sku.variant.product.product_name_ar) or item.product_name

    def get_variant_name(self, item) -> str:
        return (get_language() == "ar" and item.sku.variant.variant_name_ar) or item.variant_name

    def get_reviewed(self, item) -> bool:
        return item.sku.variant.product_id in self.context.get("reviewed", ())

    def get_color_hex(self, item) -> str:
        return next(
            (r.option.color_hex for r in item.sku.variant.attribute_values.all() if r.option_id and r.option.color_hex),
            "",
        )

    def get_image_url(self, item) -> str:
        return line_photo(item.sku.variant)

    @extend_schema_field({"type": "object", "additionalProperties": {"type": "string"}})
    def get_attributes(self, item) -> dict[str, str]:
        return {r.attribute.attribute_code: attribute_value(r)[0] for r in item.sku.attribute_values.all()}


class OrderAddressSerializer(serializers.Serializer):
    recipient_name = serializers.CharField()
    phone_number = serializers.CharField()
    country_code = serializers.CharField()
    city = serializers.CharField()
    zone_number = serializers.CharField()
    street_number = serializers.CharField()
    building_number = serializers.CharField()
    unit_number = serializers.CharField()
    address_line = serializers.CharField()

    def to_representation(self, address):
        return {**super().to_representation(address), "city": shown_city(address.city)}


class HistorySerializer(serializers.Serializer):
    status = serializers.CharField(source="to_status")
    at = serializers.DateTimeField(source="created_at")


class ShipmentEventSerializer(serializers.Serializer):
    status = serializers.CharField(source="event_status")
    description = serializers.CharField(source="event_description")
    location = serializers.CharField(source="event_location")
    at = serializers.DateTimeField(source="occurred_at")


class ShipmentSerializer(serializers.Serializer):
    carrier_code = serializers.CharField()
    tracking_number = serializers.CharField(allow_null=True)
    status = serializers.CharField(source="shipment_status")
    shipped_at = serializers.DateTimeField(allow_null=True)
    delivered_at = serializers.DateTimeField(allow_null=True)
    events = ShipmentEventSerializer(many=True)


class OrderRefundSerializer(serializers.Serializer):
    refund_amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    refund_to = serializers.CharField(help_text="original | wallet (gift card and wallet payments go back to them)")
    payment_method = serializers.CharField(source="payment.payment_method")
    refund_status = serializers.CharField()
    created_at = serializers.DateTimeField()


class OrderPickupSerializer(serializers.Serializer):
    point_name = serializers.CharField()
    address_text = serializers.CharField()
    opening_hours = serializers.CharField()
    map_url = serializers.CharField()


class PointsComingSerializer(serializers.Serializer):
    points = serializers.IntegerField()
    on = serializers.DateField(allow_null=True, help_text="The day they arrive; empty while a return is open")


class OrderReturnLineSerializer(serializers.Serializer):
    line_key = serializers.CharField()
    quantity = serializers.IntegerField()


class OrderReturnSerializer(serializers.Serializer):
    return_number = serializers.CharField()
    return_status = serializers.CharField(help_text="requested | approved | rejected | received | refunded | closed")
    items = OrderReturnLineSerializer(many=True)


class OrderSerializer(serializers.Serializer):
    order_number = serializers.CharField()
    order_status = serializers.CharField()
    payment_status = serializers.CharField()
    payment_method = serializers.SerializerMethodField()
    placed_at = serializers.DateTimeField()
    currency_code = serializers.CharField()
    subtotal = serializers.DecimalField(source="subtotal_amount", max_digits=12, decimal_places=3)
    discount = serializers.DecimalField(source="discount_amount", max_digits=12, decimal_places=3)
    points_redeemed = serializers.IntegerField()
    points_discount = serializers.DecimalField(
        source="points_discount_amount", max_digits=12, decimal_places=3, help_text="Part of `discount`."
    )
    shipping = serializers.DecimalField(source="shipping_amount", max_digits=12, decimal_places=3)
    cod_fee = serializers.DecimalField(
        source="cod_fee_amount", max_digits=12, decimal_places=3, help_text="Part of `shipping`, on its own line."
    )
    total = serializers.DecimalField(source="total_amount", max_digits=12, decimal_places=3)
    gift_card_amount = serializers.SerializerMethodField(help_text="Paid from a gift card (part of `total`).")
    wallet_amount = serializers.SerializerMethodField(help_text="Paid from the wallet (part of `total`).")
    refunds = serializers.SerializerMethodField(help_text="Money back so far, and where it went.")
    coupon_code = serializers.CharField(
        source="coupon.coupon_code", default=None, allow_null=True, help_text="The code used, if any"
    )
    returns = serializers.SerializerMethodField(help_text="Its return requests, newest first")
    customer_email = serializers.CharField()
    customer_phone = serializers.CharField()
    shipping_method_name = serializers.SerializerMethodField()
    shipping_address = serializers.SerializerMethodField()
    pickup_point = serializers.SerializerMethodField(help_text="Set when the shopper collects the order.")
    delivery_date = serializers.DateField(allow_null=True)
    promised_by = serializers.DateField(allow_null=True, help_text="The day it should arrive, promised when placed")
    delivery_window = serializers.SerializerMethodField(
        help_text="The time window chosen, e.g. Morning, 9 am to 12 pm."
    )
    items = OrderItemSerializer(many=True)
    history = HistorySerializer(source="status_history", many=True)
    shipments = ShipmentSerializer(many=True)
    can_cancel = serializers.SerializerMethodField()
    can_return = serializers.SerializerMethodField()
    collect_on = serializers.SerializerMethodField(
        help_text="An approved return's collection day, once staff set it (the soonest)"
    )
    points_on_the_way = serializers.SerializerMethodField(
        help_text="For its shopper: the points this order brings once it can no longer be returned"
    )

    @extend_schema_field(PointsComingSerializer(allow_null=True))
    def get_points_on_the_way(self, order) -> dict | None:
        coming = self.context.get("points_on_the_way")
        return {"points": coming["points"], "on": coming["on"]} if coming else None

    def get_payment_method(self, order) -> str:
        """How the rest was paid; "gift_card" only when the gift card paid it all."""
        mine = sorted(
            order.payments.all(), key=lambda p: (p.payment_method not in ("gift_card", "wallet"), p.pk), reverse=True
        )
        return mine[0].payment_method if mine else ""

    @extend_schema_field(serializers.DecimalField(max_digits=12, decimal_places=3))
    def get_wallet_amount(self, order) -> str:
        return f"{sum(p.amount for p in order.payments.all() if p.payment_method == 'wallet'):.3f}"

    @extend_schema_field(OrderRefundSerializer(many=True))
    def get_refunds(self, order) -> list:
        rows = [  # wallet credit later paid back to the card shows in the wallet, not as a second refund
            r
            for p in order.payments.all()
            for r in p.refunds.all()
            if r.refund_status != "failed" and not r.paid_back_from_id
        ]
        return list(OrderRefundSerializer(rows, many=True).data)

    @extend_schema_field(serializers.DecimalField(max_digits=12, decimal_places=3))
    def get_gift_card_amount(self, order) -> str:
        return f"{sum(p.amount for p in order.payments.all() if p.payment_method == 'gift_card'):.3f}"

    def get_shipping_method_name(self, order) -> str:
        return localized(order.shipping_method, "method_name")

    @extend_schema_field(OrderAddressSerializer)
    def get_shipping_address(self, order) -> dict:
        address = next((a for a in order.addresses.all() if a.address_type == "shipping"), None)
        return OrderAddressSerializer(address).data if address else {}

    @extend_schema_field(OrderPickupSerializer(allow_null=True))
    def get_pickup_point(self, order) -> dict | None:
        point = order.pickup_point
        if point is None:
            return None
        return {
            "point_name": localized(point, "point_name"),
            "address_text": localized(point, "address_text"),
            "opening_hours": localized(point, "opening_hours"),
            "map_url": point.map_url,
        }

    def get_delivery_window(self, order) -> str:
        return localized(order.delivery_slot, "slot_label") if order.delivery_slot else ""

    def get_can_cancel(self, order) -> bool:
        return shopper_can_cancel(order)

    @extend_schema_field(OrderReturnSerializer(many=True))
    def get_returns(self, order) -> list[dict]:
        keys = {i.pk: i.line_key for i in order.items.all()}
        return [
            {
                "return_number": r.return_number,
                "return_status": r.return_status,
                "items": [{"line_key": keys[i.order_item_id], "quantity": i.quantity} for i in r.items.all()],
            }
            for r in sorted(order.returns.all(), key=lambda r: r.pk, reverse=True)
        ]

    def get_collect_on(self, order) -> date | None:
        days = [r.collect_on for r in order.returns.all() if r.return_status == "approved" and r.collect_on]
        return min(days) if days else None

    def get_can_return(self, order) -> bool:
        delivered = next((s.delivered_at for s in order.shipments.all() if s.delivered_at), None)
        window = timedelta(days=int(store_settings.get("return_window_days")))
        if not (
            order.order_status in ("delivered", "partially_returned")
            and delivered is not None
            and timezone.now() <= delivered + window
        ):
            return False
        # After a first return the rest can still come back inside the window, but only while a box is left: with
        # every box on a return (any not rejected, as request_return counts them) the form would only be refused.
        out = sum(i.quantity for r in order.returns.all() if r.return_status != "rejected" for i in r.items.all())
        return out < sum(i.quantity for i in order.items.all())


class PlacedOrderSerializer(OrderSerializer):
    order_token = serializers.CharField(help_text="Guests open their order with this (X-Order-Token).")


def orders_with_details():
    from django.db.models import Prefetch

    from catalog.models import ProductMedia, SkuAttributeValue, VariantAttributeValue
    from orders.models import OrderItem

    items = (
        OrderItem.objects.select_related("sku__variant__product__category", "lab_job")
        .prefetch_related(
            Prefetch("sku__attribute_values", queryset=SkuAttributeValue.objects.select_related("attribute", "option")),
            Prefetch(
                "sku__variant__attribute_values",
                queryset=VariantAttributeValue.objects.select_related("attribute", "option"),
            ),
            Prefetch("sku__variant__product__media", queryset=ProductMedia.objects.order_by("sort_order", "pk")),
        )
        .order_by("pk")
    )
    return Order.objects.select_related("shipping_method", "pickup_point", "delivery_slot").prefetch_related(
        Prefetch("items", queryset=items),
        "addresses",
        "payments__refunds",
        "status_history",
        "shipments__events",
        "returns__items",
    )
