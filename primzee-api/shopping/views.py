from decimal import Decimal

from django.db import transaction
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from administration import store_settings
from administration.store_settings import PAYMENT_METHODS
from catalog.models import ProductVariant
from catalog.serializers import ProductCardSerializer, attribute_value
from core.errors import ApiError
from core.i18n import localized
from optical.models import LensUse
from shopping import services
from shopping.models import Cart, CartItem, ReorderPlan, Wishlist, WishlistItem
from shopping.pricing import quote
from shopping.serializers import CartSerializer, CheckoutQuoteSerializer, cart_items

CART_HEADER = "X-Cart-Token"


class LensesInput(serializers.Serializer):
    """Prescription lenses for a frame (signed-in shoppers: the prescription is saved in their account)."""

    use = serializers.ChoiceField(LensUse.choices)
    package_id = serializers.IntegerField()
    extra_ids = serializers.ListField(child=serializers.IntegerField(), max_length=10, required=False, default=list)
    prescription_id = serializers.IntegerField()


class CartItemInput(serializers.Serializer):
    sku_code = serializers.CharField(max_length=60)
    quantity = serializers.IntegerField(min_value=1, max_value=services.MAX_PER_LINE)
    lenses = LensesInput(required=False, help_text="Glasses only: made up with prescription lenses, a line of its own")


def _lenses_user(request):
    if not request.user.is_authenticated:
        raise ApiError(
            "sign_in_required", _("Sign in to add prescription lenses: your prescription is kept in your account."), 401
        )
    return request.user


class ReorderInterval(serializers.IntegerField):
    """Days between reorders: one of Settings > Lists > Subscribe & reorder choices."""

    def to_internal_value(self, data):
        days = super().to_internal_value(data)
        if days not in store_settings.get("reorder_intervals"):
            raise serializers.ValidationError(_("Pick one of the reorder intervals offered."))
        return days


class AddItemsInput(serializers.Serializer):
    items = serializers.ListField(child=CartItemInput(), allow_empty=False, max_length=20)
    reorder_every_days = ReorderInterval(
        required=False, allow_null=True, help_text="Subscribe & reorder these lines (days, from app-config)."
    )
    from_tryon = serializers.BooleanField(default=False, help_text="Chosen in the virtual try-on (for Analytics)")


class UpdateItemInput(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=1, max_value=services.MAX_PER_LINE)
    replace_with = serializers.CharField(max_length=60, required=False, help_text="Swap to another SKU (e.g. power).")
    lenses = LensesInput(required=False, help_text="Change a frame's prescription lenses")
    reorder_every_days = ReorderInterval(
        required=False, allow_null=True, help_text="Change or (null) stop subscribe & reorder."
    )


class CouponInput(serializers.Serializer):
    coupon_code = serializers.CharField(max_length=30)


class QuoteInput(serializers.Serializer):
    shipping_method_code = serializers.CharField(max_length=20, required=False)
    payment_method = serializers.ChoiceField(choices=PAYMENT_METHODS, required=False)
    use_points = serializers.IntegerField(min_value=0, required=False, default=0, help_text="Signed-in shoppers.")
    gift_card_code = serializers.CharField(max_length=24, required=False, allow_blank=True, default="")
    use_wallet = serializers.DecimalField(
        max_digits=12,
        decimal_places=3,
        min_value=0,
        required=False,
        default=Decimal(0),
        help_text="QAR from the wallet",
    )


def cart_response(request, cart: Cart | None, status: int = 200) -> Response:
    """The whole priced bag, so every mutation is one round trip; the token rides along for guests."""
    if cart is None:
        empty = Cart(currency_code="QAR")
        return Response(CartSerializer(quote(empty, items=CartItem.objects.none())).data, status=status)
    priced = quote(cart, user=_user(request), items=cart_items(cart))
    priced.cart_token = cart.cart_token
    response = Response(CartSerializer(priced).data, status=status)
    response[CART_HEADER] = str(cart.cart_token)
    return response


def _user(request):
    return request.user if request.user.is_authenticated else None


class StoreView(APIView):
    permission_classes = [AllowAny]  # guests shop with a cart token; signed-in shoppers with their session

    def cart(self) -> Cart | None:
        return services.find_cart(_user(self.request), self.request.headers.get(CART_HEADER))

    def cart_for_write(self) -> Cart:
        cart = services.find_cart(_user(self.request), self.request.headers.get(CART_HEADER), create=True)
        if cart is None:  # create=True always returns a cart; this keeps the type honest without assert
            raise RuntimeError("cart creation failed")
        return cart


class CartView(StoreView):
    @extend_schema(responses=CartSerializer, tags=["cart"])
    def get(self, request):
        return cart_response(request, self.cart())

    @extend_schema(responses=CartSerializer, tags=["cart"])
    def delete(self, request):
        cart = self.cart()
        if cart:
            cart.items.all().delete()
        return cart_response(request, cart)


class CartItemsView(StoreView):
    @extend_schema(request=AddItemsInput, responses={201: CartSerializer}, tags=["cart"])
    def post(self, request):
        data = AddItemsInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        glasses = [i for i in v["items"] if i.get("lenses")]
        user = _lenses_user(request) if glasses else None
        cart = self.cart_for_write()
        with transaction.atomic():
            plain = [(i["sku_code"], i["quantity"]) for i in v["items"] if not i.get("lenses")]
            if plain:
                services.add_items(cart, plain, v.get("reorder_every_days"), v["from_tryon"])
            for i in glasses:
                services.add_glasses(cart, user, i["sku_code"], i["quantity"], i["lenses"], v["from_tryon"])
        return cart_response(request, cart, 201)


class CartItemView(StoreView):
    @extend_schema(
        request=UpdateItemInput,
        responses=CartSerializer,
        tags=["cart"],
        description="`sku_code` is the line's `line_key` (a plain SKU code finds it too).",
    )
    def patch(self, request, sku_code: str):
        data = UpdateItemInput(data=request.data)
        data.is_valid(raise_exception=True)
        cart = self.cart()
        if cart:
            v = data.validated_data
            user = _lenses_user(request) if v.get("lenses") else None
            with transaction.atomic():
                line = services.update_item(cart, sku_code, v["quantity"], v.get("replace_with"), v.get("lenses"), user)
                if "reorder_every_days" in v:
                    services.set_reorder(line, v["reorder_every_days"])
        return cart_response(request, cart)

    @extend_schema(responses=CartSerializer, tags=["cart"])
    def delete(self, request, sku_code: str):
        cart = self.cart()
        if cart:
            services.remove_item(cart, sku_code)
        return cart_response(request, cart)


class CartCouponView(StoreView):
    @extend_schema(request=CouponInput, responses=CartSerializer, tags=["cart"])
    def post(self, request):
        data = CouponInput(data=request.data)
        data.is_valid(raise_exception=True)
        cart = self.cart_for_write()
        services.set_coupon(
            cart, data.validated_data["coupon_code"], request.user if request.user.is_authenticated else None
        )
        return cart_response(request, cart)

    @extend_schema(responses=CartSerializer, tags=["cart"])
    def delete(self, request):
        cart = self.cart()
        if cart:
            services.set_coupon(cart, None)
        return cart_response(request, cart)


class QuoteView(StoreView):
    """Totals, shipping options and coupon result for the current bag (the same maths as placing the order)."""

    @extend_schema(request=QuoteInput, responses=CheckoutQuoteSerializer, tags=["checkout"])
    def post(self, request):
        data = QuoteInput(data=request.data)
        data.is_valid(raise_exception=True)
        cart = self.cart() or Cart(currency_code="QAR")
        items = cart_items(cart) if cart.pk else CartItem.objects.none()
        priced = quote(
            cart,
            method_code=data.validated_data.get("shipping_method_code"),
            payment_method=data.validated_data.get("payment_method"),
            user=_user(request),
            items=items,
            points=data.validated_data["use_points"],
            gift_card=data.validated_data["gift_card_code"],
            use_wallet=data.validated_data["use_wallet"],
        )
        return Response(CheckoutQuoteSerializer(priced, context={"user": _user(request)}).data)


class WishlistInput(serializers.Serializer):
    variant_codes = serializers.ListField(child=serializers.CharField(max_length=40), max_length=100)


WishlistSerializer = inline_serializer(
    "Wishlist",
    {
        "variant_codes": serializers.ListField(child=serializers.CharField()),
        "products": ProductCardSerializer(many=True),
    },
)


class WishlistView(APIView):
    """Saved colours. Guests keep a list in the browser and send it here when they sign in (merge)."""

    permission_classes = [IsAuthenticated]

    def _payload(self, request) -> dict:
        from catalog.services import product_list

        codes = list(
            WishlistItem.objects.filter(wishlist__user=request.user).values_list("variant__variant_code", flat=True)
        )
        products = product_list().filter(variants__variant_code__in=codes).distinct()
        return {"variant_codes": codes, "products": ProductCardSerializer(products, many=True).data}

    @extend_schema(responses=WishlistSerializer, tags=["account"])
    def get(self, request):
        return Response(self._payload(request))

    @extend_schema(request=WishlistInput, responses=WishlistSerializer, tags=["account"])
    def post(self, request):
        data = WishlistInput(data=request.data)
        data.is_valid(raise_exception=True)
        wishlist, _ = Wishlist.objects.get_or_create(user=request.user)
        for variant in ProductVariant.objects.filter(
            variant_code__in=data.validated_data["variant_codes"], variant_status="active"
        ):
            WishlistItem.objects.get_or_create(wishlist=wishlist, variant=variant)
        return Response(self._payload(request))


class WishlistItemView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses={204: None}, tags=["account"])
    def delete(self, request, variant_code: str):
        WishlistItem.objects.filter(wishlist__user=request.user, variant__variant_code=variant_code).delete()
        return Response(status=204)


class ReorderPlanItemSerializer(serializers.Serializer):
    sku_code = serializers.CharField(source="sku.sku_code")
    quantity = serializers.IntegerField()
    product_name = serializers.SerializerMethodField()
    product_slug = serializers.CharField(source="sku.variant.product.product_slug")
    variant_name = serializers.SerializerMethodField()
    lens_power = serializers.SerializerMethodField(help_text="Apps before 1.1 read this; use item_label")
    item_label = serializers.CharField(source="sku.item_label")

    def get_product_name(self, row) -> str:
        return localized(row.sku.variant.product, "product_name")

    def get_variant_name(self, row) -> str:
        return localized(row.sku.variant, "variant_name")

    def get_lens_power(self, row) -> str:
        return next(
            (
                attribute_value(v)[0]
                for v in row.sku.attribute_values.all()
                if v.attribute.attribute_code == "lens_power"
            ),
            "",
        )


class ReorderPlanSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    interval_days = serializers.IntegerField()
    next_due_on = serializers.DateField()
    plan_status = serializers.CharField()
    items = ReorderPlanItemSerializer(many=True)


class ReorderPlanEdit(serializers.Serializer):
    interval_days = ReorderInterval(required=False)
    plan_status = serializers.ChoiceField(["active", "paused", "cancelled"], required=False)


def _plans(user):
    from django.db.models import Prefetch

    from catalog.models import SkuAttributeValue
    from shopping.models import ReorderPlanItem

    rows = ReorderPlanItem.objects.select_related("sku__variant__product").prefetch_related(
        Prefetch("sku__attribute_values", queryset=SkuAttributeValue.objects.select_related("attribute", "option"))
    )
    return (
        ReorderPlan.objects.filter(user=user)
        .exclude(plan_status="cancelled")
        .prefetch_related(Prefetch("items", queryset=rows))
        .order_by("next_due_on", "pk")
    )


class ReorderPlansView(APIView):
    """Subscribe & reorder plans (made at checkout from lines marked "reorder every N days")."""

    permission_classes = [IsAuthenticated]

    @extend_schema(responses=ReorderPlanSerializer(many=True), tags=["account"])
    def get(self, request):
        return Response(ReorderPlanSerializer(_plans(request.user), many=True).data)


class ReorderPlanView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=ReorderPlanEdit, responses=ReorderPlanSerializer, tags=["account"])
    def patch(self, request, plan_id: int):
        from datetime import timedelta

        from shopping.reorders import today

        plan = _owned_plan(request, plan_id)
        data = ReorderPlanEdit(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if "interval_days" in v and v["interval_days"] != plan.interval_days:
            plan.interval_days = v["interval_days"]
            plan.next_due_on = today() + timedelta(days=plan.interval_days)
        if "plan_status" in v:
            plan.plan_status = v["plan_status"]
        plan.save()
        if plan.plan_status == "cancelled":
            return Response(status=204)
        return Response(ReorderPlanSerializer(_plans(request.user).get(pk=plan.pk)).data)


def _owned_plan(request, plan_id: int) -> ReorderPlan:

    from core.errors import ApiError

    plan = ReorderPlan.objects.filter(user=request.user, pk=plan_id).exclude(plan_status="cancelled").first()
    if plan is None:
        raise ApiError("not_found", _("That reorder plan isn't in your account."), 404)
    return plan


class RefillPlanView(StoreView):
    """ "Reorder now": the plan's boxes go in the bag; checkout as usual."""

    permission_classes = [IsAuthenticated]

    @extend_schema(request=None, responses=CartSerializer, tags=["account"])
    def post(self, request, plan_id: int):
        from shopping.reorders import refill

        cart = self.cart_for_write()
        refill(_owned_plan(request, plan_id), cart)
        return cart_response(request, cart)


class ReorderLinkView(StoreView):
    """The one-tap link in a reorder reminder: fills the bag of whoever opens it, then checkout."""

    @extend_schema(request=None, responses=CartSerializer, tags=["cart"])
    def post(self, request, token: str):

        from core.errors import ApiError
        from shopping.reorders import plan_from_token, refill

        plan = plan_from_token(token)
        if plan is None:
            raise ApiError(
                "link_expired", _("This reorder link has expired. Sign in to reorder from your account."), 410
            )
        cart = self.cart_for_write()
        refill(plan, cart)
        return cart_response(request, cart)


class TierSerializer(serializers.Serializer):
    tier_name = serializers.SerializerMethodField()
    min_spend_12m = serializers.DecimalField(max_digits=12, decimal_places=3)
    earn_multiplier = serializers.DecimalField(max_digits=4, decimal_places=2)
    benefits = serializers.SerializerMethodField()

    def get_tier_name(self, tier) -> str:
        return localized(tier, "tier_name")

    def get_benefits(self, tier) -> list[str]:
        return [line.strip() for line in localized(tier, "benefits").splitlines() if line.strip()]


class PointsRowSerializer(serializers.Serializer):
    points = serializers.IntegerField()
    entry_type = serializers.CharField()
    note = serializers.CharField()
    created_at = serializers.DateTimeField()


class ReferralSerializer(serializers.Serializer):
    code = serializers.CharField()
    reward_points = serializers.IntegerField(help_text="What the shopper earns per friend")
    offer_type = serializers.CharField(help_text="What the friend gets: percentage | fixed_amount | free_shipping")
    offer_value = serializers.DecimalField(max_digits=12, decimal_places=3)
    friends = serializers.IntegerField(help_text="Friends whose first order was delivered")


class PointsOnTheWaySerializer(serializers.Serializer):
    order_number = serializers.CharField()
    points = serializers.IntegerField()
    on = serializers.DateField(allow_null=True, help_text="The day they arrive; empty while a return is open")


class RewardsSerializer(serializers.Serializer):
    enabled = serializers.BooleanField()
    balance = serializers.IntegerField()
    balance_value = serializers.DecimalField(max_digits=12, decimal_places=3)
    point_value = serializers.DecimalField(max_digits=8, decimal_places=3)
    points_per_qar = serializers.IntegerField()
    min_redeem = serializers.IntegerField()
    spend_12m = serializers.DecimalField(max_digits=12, decimal_places=3)
    tier = TierSerializer(allow_null=True)
    next_tier = TierSerializer(allow_null=True)
    tiers = TierSerializer(many=True)
    history = PointsRowSerializer(many=True)
    referral = ReferralSerializer(allow_null=True)
    pending = PointsOnTheWaySerializer(many=True, help_text="Delivered orders not final yet, soonest first")
    pending_points = serializers.IntegerField()
    expires_on = serializers.DateField(allow_null=True, help_text="When all the points go unless an order comes first")


class RewardsView(APIView):
    """The shopper's points, tier, history and referral code (made on first visit)."""

    permission_classes = [IsAuthenticated]

    @extend_schema(responses=RewardsSerializer, tags=["account"])
    def get(self, request):
        from decimal import Decimal

        from administration import store_settings
        from shopping import rewards
        from shopping.models import RewardTier

        user = request.user
        have, each = rewards.balance(user), Decimal(str(store_settings.get("point_value")))
        standing = rewards.standing(user)
        coming = rewards.pending(user)
        code = rewards.referral_code(user) if rewards.enabled() else None
        return Response(
            RewardsSerializer(
                {
                    "enabled": rewards.enabled(),
                    "balance": have,
                    "balance_value": max(Decimal(0), have * each),
                    "point_value": each,
                    "points_per_qar": store_settings.get("points_per_qar"),
                    "min_redeem": store_settings.get("points_min_redeem"),
                    "spend_12m": standing.spend,
                    "tier": standing.tier,
                    "next_tier": standing.next_tier,
                    "tiers": RewardTier.objects.order_by("min_spend_12m", "pk"),
                    "history": user.points_entries.order_by("-created_at", "-pk")[:50],
                    "pending": coming,
                    "pending_points": sum(row["points"] for row in coming),
                    "expires_on": rewards.expires_on(user, have),
                    "referral": code
                    and {
                        "code": code.coupon_code,
                        "reward_points": store_settings.get("referral_points"),
                        "offer_type": code.promotion.promotion_type,
                        "offer_value": code.promotion.discount_value,
                        "friends": user.points_entries.filter(entry_type="referral").count(),
                    },
                }
            ).data
        )
