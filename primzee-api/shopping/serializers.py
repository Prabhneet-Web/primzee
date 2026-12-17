from django.db.models import Prefetch
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from catalog.models import ProductKind, ProductMedia, SkuAttributeValue, VariantAttributeValue
from catalog.serializers import attribute_value
from catalog.services import AVAILABILITY_CAP, _available_stock, line_photo
from core.i18n import localized
from shopping.models import Cart
from shopping.pricing import Quote


def cart_items(cart: Cart):
    """Everything a bag line shows, in a fixed number of queries."""
    return (
        cart.items.select_related(
            "sku__variant__product__brand", "sku__variant__product__category", "lens_package", "prescription"
        )
        .prefetch_related(
            "lens_package__included",
            "lens_package__extras",
            "lens_extras",
            Prefetch("sku__attribute_values", queryset=SkuAttributeValue.objects.select_related("attribute", "option")),
            Prefetch(
                "sku__variant__attribute_values",
                queryset=VariantAttributeValue.objects.select_related("attribute", "option"),
            ),
            Prefetch("sku__variant__product__media", queryset=ProductMedia.objects.order_by("sort_order", "pk")),
        )
        .annotate(available=_available_stock("sku"))
        .order_by("pk")
    )


class LineLensesSerializer(serializers.Serializer):
    """A frame's prescription lenses on a bag line; their price is inside the line's unit_price."""

    use = serializers.CharField(source="lens_use")
    package_id = serializers.IntegerField(source="lens_package.pk")
    package_name = serializers.SerializerMethodField()
    vision_type = serializers.CharField(source="lens_package.vision_type")
    lens_index = serializers.DecimalField(source="lens_package.lens_index", max_digits=3, decimal_places=2)
    extra_ids = serializers.SerializerMethodField()
    extras = serializers.SerializerMethodField(help_text="Included ones and the ones added, by name")
    prescription_id = serializers.IntegerField(source="prescription.pk", allow_null=True, default=None)
    prescription_name = serializers.CharField(source="prescription.profile_name", default="")
    price = serializers.DecimalField(source="lens_price", max_digits=12, decimal_places=3, help_text="Per pair")
    days_to_make = serializers.IntegerField(source="lens_package.days_to_make")
    problem = serializers.SerializerMethodField(help_text="Why they can't be ordered as they are; empty when fine")

    def get_package_name(self, item) -> str:
        return localized(item.lens_package, "package_name")

    def get_extra_ids(self, item) -> list[int]:
        return [e.pk for e in item.lens_extras.all()]

    def get_extras(self, item) -> list[str]:
        chosen = [*item.lens_package.included.all(), *item.lens_extras.all()]
        return list(dict.fromkeys(localized(e, "extra_name") for e in chosen))

    def get_problem(self, item) -> str:
        from optical.services import line_problem

        # ponytail: a few queries per glasses line (the frame's details, the settings); prefetch if bags hold many
        return line_problem(item)


class CartLineSerializer(serializers.Serializer):
    line_key = serializers.CharField(source="item.line_key", help_text="Names the line in /cart/items/{sku_code}")
    sku_code = serializers.CharField(source="item.sku.sku_code")
    quantity = serializers.IntegerField()
    reorder_every_days = serializers.IntegerField(source="item.reorder_every_days", allow_null=True)
    unit_price = serializers.DecimalField(max_digits=12, decimal_places=3)
    compare_at_amount = serializers.DecimalField(
        source="item.sku.compare_at_amount", allow_null=True, max_digits=12, decimal_places=3
    )
    discount = serializers.DecimalField(max_digits=12, decimal_places=3)
    line_total = serializers.DecimalField(source="total", max_digits=12, decimal_places=3)
    quantity_available = serializers.SerializerMethodField()
    product_slug = serializers.CharField(source="item.sku.variant.product.product_slug")
    product_name = serializers.SerializerMethodField()
    brand_name = serializers.CharField(source="item.sku.variant.product.brand.brand_name")
    variant_code = serializers.CharField(source="item.sku.variant.variant_code")
    variant_name = serializers.SerializerMethodField()
    color_hex = serializers.SerializerMethodField()
    attributes = serializers.SerializerMethodField()
    item_label = serializers.CharField(source="item.sku.item_label")
    product_kind = serializers.ChoiceField(ProductKind.choices, source="item.sku.variant.product.category.product_kind")
    can_reorder = serializers.BooleanField(source="item.sku.variant.product.category.can_reorder")
    image_url = serializers.SerializerMethodField()
    lenses = serializers.SerializerMethodField()

    @extend_schema_field(LineLensesSerializer(allow_null=True))
    def get_lenses(self, line) -> dict | None:
        return LineLensesSerializer(line.item).data if line.item.lens_package_id else None

    def get_quantity_available(self, line) -> int:
        from shopping.services import sellable

        # Switched off or archived by staff since it went in the bag: shown as sold out, and checkout refuses it.
        return max(0, min(line.item.available, AVAILABILITY_CAP)) if sellable(line.item.sku) else 0

    def get_product_name(self, line) -> str:
        return localized(line.item.sku.variant.product, "product_name")

    def get_variant_name(self, line) -> str:
        return localized(line.item.sku.variant, "variant_name")

    def get_color_hex(self, line) -> str:
        return next(
            (
                r.option.color_hex
                for r in line.item.sku.variant.attribute_values.all()
                if r.option_id and r.option.color_hex
            ),
            "",
        )

    @extend_schema_field({"type": "object", "additionalProperties": {"type": "string"}})
    def get_attributes(self, line) -> dict[str, str]:
        return {r.attribute.attribute_code: attribute_value(r)[0] for r in line.item.sku.attribute_values.all()}

    def get_image_url(self, line) -> str:
        return line_photo(line.item.sku.variant)


class ShippingOptionSerializer(serializers.Serializer):
    method_code = serializers.CharField(source="method.method_code")
    method_name = serializers.SerializerMethodField()
    carrier_code = serializers.CharField(source="method.carrier_code")
    amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    estimated_days_min = serializers.SerializerMethodField(
        help_text="Working days to arrive, including the days to make prescription glasses in the bag"
    )
    estimated_days_max = serializers.SerializerMethodField()
    available = serializers.BooleanField()
    note = serializers.CharField()

    def get_method_name(self, option) -> str:
        return localized(option.method, "method_name")

    def get_estimated_days_min(self, option) -> int:
        return option.method.estimated_days_min + option.making_days

    def get_estimated_days_max(self, option) -> int:
        return option.method.estimated_days_max + option.making_days


class QuoteSerializer(serializers.Serializer):
    currency_code = serializers.CharField(source="currency")
    lines = CartLineSerializer(many=True)
    item_count = serializers.SerializerMethodField()
    subtotal = serializers.DecimalField(max_digits=12, decimal_places=3)
    discount = serializers.DecimalField(max_digits=12, decimal_places=3)
    shipping = serializers.DecimalField(max_digits=12, decimal_places=3)
    total = serializers.DecimalField(max_digits=12, decimal_places=3)
    coupon_code = serializers.SerializerMethodField()
    coupon_error = serializers.CharField()
    points_used = serializers.IntegerField(help_text="Points spent on this order; their value is in `discount`.")
    points_discount = serializers.DecimalField(max_digits=12, decimal_places=3)
    points_error = serializers.CharField()
    gift_card_code = serializers.CharField(help_text="The card paying part or all of the total ('' if none)")
    gift_card_amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    gift_card_error = serializers.CharField()
    wallet_amount = serializers.DecimalField(max_digits=12, decimal_places=3, help_text="Paid from the wallet")
    wallet_error = serializers.CharField()
    cod_fee = serializers.DecimalField(
        max_digits=12, decimal_places=3, help_text="Cash on delivery fee, already inside `shipping`"
    )
    amount_due = serializers.SerializerMethodField(help_text="Left to pay after the gift card and the wallet")
    shipping_options = ShippingOptionSerializer(source="options", many=True)
    shipping_method_code = serializers.SerializerMethodField()
    cod_available = serializers.BooleanField()
    cod_unavailable_reason = serializers.CharField(help_text="Why cash on delivery isn't offered, in plain words")
    payment_methods = serializers.ListField(
        child=serializers.ChoiceField(["card", "apple_pay", "google_pay", "cash_on_delivery"]),
        help_text="Offered at checkout, in order (set in PRIMZEE Admin)",
    )
    free_shipping_from = serializers.DecimalField(allow_null=True, max_digits=12, decimal_places=3)
    making_days = serializers.IntegerField(help_text="Working days to make prescription glasses before they can leave")

    def get_item_count(self, quote: Quote) -> int:
        return sum(line.quantity for line in quote.lines)

    @extend_schema_field(serializers.DecimalField(max_digits=12, decimal_places=3))
    def get_amount_due(self, quote: Quote) -> str:
        return f"{quote.total - quote.gift_card_amount - quote.wallet_amount:.3f}"

    def get_coupon_code(self, quote: Quote) -> str | None:
        return quote.coupon.coupon_code if quote.coupon else None

    def get_shipping_method_code(self, quote: Quote) -> str | None:
        return quote.method.method_code if quote.method else None


class CartSerializer(QuoteSerializer):
    cart_token = serializers.UUIDField(allow_null=True)


class PickupPointSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    point_name = serializers.SerializerMethodField()
    address_text = serializers.SerializerMethodField()
    opening_hours = serializers.SerializerMethodField()
    map_url = serializers.CharField()

    def get_point_name(self, point) -> str:
        return localized(point, "point_name")

    def get_address_text(self, point) -> str:
        return localized(point, "address_text")

    def get_opening_hours(self, point) -> str:
        return localized(point, "opening_hours")


class SlotSerializer(serializers.Serializer):
    slot_id = serializers.IntegerField(source="slot.pk")
    slot_label = serializers.SerializerMethodField()  # not "label": that name belongs to DRF's Field
    start_time = serializers.TimeField(source="slot.start_time", format="%H:%M")
    end_time = serializers.TimeField(source="slot.end_time", format="%H:%M")
    available = serializers.BooleanField()

    def get_slot_label(self, option) -> str:
        return localized(option["slot"], "slot_label")


class DeliveryDaySerializer(serializers.Serializer):
    date = serializers.DateField()
    slots = SlotSerializer(many=True)


class CheckoutRewardsSerializer(serializers.Serializer):
    balance = serializers.IntegerField()
    point_value = serializers.DecimalField(max_digits=8, decimal_places=3, help_text="QAR per point")
    min_redeem = serializers.IntegerField()
    max_percent = serializers.IntegerField(help_text="Most of the order payable with points (%)")


class CheckoutWalletSerializer(serializers.Serializer):
    balance = serializers.DecimalField(max_digits=12, decimal_places=3)
    step_up_needed = serializers.BooleanField(help_text="The wallet amount chosen needs a WhatsApp code first")
    step_up_amount = serializers.DecimalField(
        max_digits=12, decimal_places=3, help_text="Up to this much needs no code: what checkout applies by itself"
    )
    min_use = serializers.DecimalField(
        max_digits=12, decimal_places=3, help_text="A balance below this can't pay yet (0: any balance)"
    )


class CheckoutQuoteSerializer(QuoteSerializer):
    """The quote plus what the chosen method needs: delivery windows, or where to collect from."""

    delivery_days = serializers.SerializerMethodField(help_text="Empty: the chosen method takes no window.")
    rewards = serializers.SerializerMethodField(
        help_text="The signed-in shopper's points; null when off or signed out."
    )
    wallet = serializers.SerializerMethodField(help_text="The signed-in shopper's wallet; null when off or signed out.")
    pickup_points = serializers.SerializerMethodField(help_text="Filled when the chosen method is a pickup.")

    @extend_schema_field(DeliveryDaySerializer(many=True))
    def get_delivery_days(self, quote: Quote) -> list:
        from shipping.delivery import delivery_days

        return list(DeliveryDaySerializer(delivery_days(quote.method, making_days=quote.making_days), many=True).data)

    @extend_schema_field(CheckoutWalletSerializer(allow_null=True))
    def get_wallet(self, quote: Quote) -> dict | None:
        from wallet import services as wallet

        user = self.context.get("user")
        if user is None or not wallet.enabled():
            return None
        return {
            "balance": f"{wallet.balance(user):.3f}",
            "step_up_needed": wallet.needs_step_up(user, quote.wallet_amount),
            "step_up_amount": f"{wallet.step_up_amount():.3f}",
            "min_use": f"{wallet.min_use():.3f}",
        }

    @extend_schema_field(CheckoutRewardsSerializer(allow_null=True))
    def get_rewards(self, quote: Quote) -> dict | None:
        from administration import store_settings
        from shopping import rewards

        user = self.context.get("user")
        if user is None or not rewards.enabled():
            return None
        return {
            "balance": rewards.balance(user),
            "point_value": store_settings.get("point_value"),
            "min_redeem": store_settings.get("points_min_redeem"),
            "max_percent": store_settings.get("points_max_percent"),
        }

    @extend_schema_field(PickupPointSerializer(many=True))
    def get_pickup_points(self, quote: Quote) -> list:
        from shipping.delivery import is_pickup, pickup_points

        return list(PickupPointSerializer(pickup_points(), many=True).data) if is_pickup(quote.method) else []
