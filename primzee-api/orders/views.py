import re
from decimal import Decimal

from django.core.cache import cache
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from administration.store_settings import PAYMENT_METHODS
from core.errors import ApiError
from core.i18n import localized
from identity.services import normalize_phone
from orders import services
from orders.models import Order
from orders.serializers import OrderSerializer, PlacedOrderSerializer, orders_with_details
from payments import services as payments
from shipping.delivery import one_doha
from shipping.models import ReturnReason
from shopping.views import StoreView

ORDER_TOKEN = "X-Order-Token"  # noqa: S105 (a header name, not a secret)


class PlaceOrderInput(serializers.Serializer):
    phone_number = serializers.CharField(max_length=20)
    email = serializers.EmailField(required=False, allow_blank=True)
    recipient_name = serializers.CharField(max_length=120)
    recipient_phone = serializers.CharField(
        max_length=20, required=False, allow_blank=True, help_text="Someone else receives it: the courier calls them"
    )
    city = serializers.CharField(max_length=80, required=False, allow_blank=True, help_text="Not needed for pickup.")
    zone_number = serializers.CharField(max_length=10, required=False, allow_blank=True)
    street_number = serializers.CharField(max_length=10, required=False, allow_blank=True)
    building_number = serializers.CharField(max_length=10, required=False, allow_blank=True)
    unit_number = serializers.CharField(max_length=20, required=False, allow_blank=True)
    address_line = serializers.CharField(max_length=255, required=False, allow_blank=True)
    latitude = serializers.DecimalField(max_digits=9, decimal_places=6, required=False, allow_null=True)
    longitude = serializers.DecimalField(max_digits=9, decimal_places=6, required=False, allow_null=True)
    shipping_method_code = serializers.CharField(max_length=20)
    pickup_point_id = serializers.IntegerField(required=False, allow_null=True, help_text="For a pickup method.")
    delivery_date = serializers.DateField(required=False, allow_null=True, help_text="With delivery_slot_id.")
    delivery_slot_id = serializers.IntegerField(
        required=False, allow_null=True, help_text="When the quote offers delivery_days."
    )
    payment_method = serializers.ChoiceField(choices=PAYMENT_METHODS)
    customer_note = serializers.CharField(max_length=500, required=False, allow_blank=True)
    use_points = serializers.IntegerField(min_value=0, default=0, help_text="Rewards points to spend (signed in).")
    gift_card_code = serializers.CharField(max_length=24, required=False, allow_blank=True, default="")
    use_wallet = serializers.DecimalField(
        max_digits=12, decimal_places=3, min_value=0, default=Decimal(0), help_text="QAR from the wallet (signed in)"
    )
    marketing_opt_in = serializers.BooleanField(default=False)
    accept_terms = serializers.BooleanField()
    expected_amount_due = serializers.DecimalField(
        max_digits=12,
        decimal_places=3,
        required=False,
        allow_null=True,
        help_text="The amount due the shopper saw; a different total now is refused (409 total_changed)",
    )
    expected_total = serializers.DecimalField(
        max_digits=12,
        decimal_places=3,
        required=False,
        allow_null=True,
        help_text="The order total the shopper saw, before gift card and wallet; checked like expected_amount_due",
    )
    # Where the shopper came from: never a reason to refuse an order, so any length is taken and trimmed to 80.
    utm_source = serializers.CharField(required=False, allow_blank=True, default="", help_text="Only with consent")
    utm_medium = serializers.CharField(required=False, allow_blank=True, default="")
    utm_campaign = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_accept_terms(self, value: bool) -> bool:
        if not value:
            raise serializers.ValidationError(
                _("Accept the terms and returns policy to place your order."), code="required"
            )
        return value


def channel_of(request) -> str:
    """web or app, from the X-Client header our shop and app send ("" when it's someone else)."""
    client = request.headers.get("X-Client", "")
    return "app" if client.startswith("primzee-app") else "web" if client.startswith("primzee-web") else ""


def _owned_order(request, number: str) -> Order:
    """The owner, or a guest holding the order token. Anyone else gets a 404 (no hint that it exists)."""
    order = orders_with_details().filter(order_number=number).first()
    token = request.headers.get(ORDER_TOKEN) or request.query_params.get("token", "")
    owner = request.user.is_authenticated and order is not None and order.user_id == request.user.pk
    if order is None or not (owner or services.order_from_token(token) == number):
        raise ApiError("not_found", _("We couldn't find that order. Check the number and try again."), 404)
    return order


@extend_schema(tags=["orders"])
class OrdersView(StoreView):
    def get_permissions(self):
        return [IsAuthenticated()] if self.request.method == "GET" else [AllowAny()]

    @extend_schema(responses=OrderSerializer(many=True))
    def get(self, request):
        mine = orders_with_details().filter(user=request.user).order_by("-placed_at")[:50]
        return Response(OrderSerializer(mine, many=True).data)

    @extend_schema(
        request=PlaceOrderInput,
        responses={201: PlacedOrderSerializer},
        parameters=[OpenApiParameter("Idempotency-Key", str, OpenApiParameter.HEADER, required=True)],
    )
    def post(self, request):
        key = request.headers.get("Idempotency-Key", "")
        if not 8 <= len(key) <= 64:
            raise ApiError("idempotency_key_required", _("Something went wrong. Refresh the page and try again."), 400)
        # Scoped to this shopper, so a leaked key can't be replayed to read someone else's order.
        owner = f"u{request.user.pk}" if request.user.is_authenticated else request.headers.get("X-Cart-Token", "anon")
        slot = f"idem:order:{owner}:{key}"
        if not cache.add(slot, "pending", timeout=86400):  # a retry of the same submit returns the same order
            done = cache.get(slot)
            if done and done != "pending":
                order = orders_with_details().get(order_number=done)
                return Response({**OrderSerializer(order).data, "order_token": services.order_token(order)}, status=200)
            raise ApiError("order_in_progress", _("Your order is being placed. One moment."), 409)
        try:
            data = PlaceOrderInput(data=request.data)
            data.is_valid(raise_exception=True)
            v = data.validated_data
            cart = self.cart()
            if cart is None:
                raise ApiError("empty_cart", _("Your bag is empty. Add something to continue."))
            phone = normalize_phone(v["phone_number"])
            receiver = phone  # the courier calls the buyer, or the person receiving it when they gave their mobile
            if v.get("recipient_phone", "").strip():
                try:
                    receiver = normalize_phone(v["recipient_phone"])
                except ApiError:
                    raise ApiError(
                        "invalid_phone_number",
                        _("Enter a valid mobile number, for example +974 5555 1234."),
                        fields={"recipient_phone": ["invalid"]},
                    ) from None
            address = {
                "recipient_name": v["recipient_name"],
                "phone_number": receiver,
                "country_code": "QA",
                "city": one_doha(v.get("city", "")),
                **{
                    k: v.get(k, "")
                    for k in ("zone_number", "street_number", "building_number", "unit_number", "address_line")
                },
                "latitude": v.get("latitude"),
                "longitude": v.get("longitude"),
            }
            user = request.user if request.user.is_authenticated else None
            order = services.place_order(
                cart,
                user=user,
                phone=phone,
                email=(v.get("email") or (user.email if user else "") or "").lower(),
                address=address,
                method_code=v["shipping_method_code"],
                payment_method=v["payment_method"],
                customer_note=v.get("customer_note", ""),
                marketing_opt_in=v["marketing_opt_in"],
                pickup_point_id=v.get("pickup_point_id"),
                delivery_date=v.get("delivery_date"),
                delivery_slot_id=v.get("delivery_slot_id"),
                use_points=v["use_points"],
                gift_card=v["gift_card_code"],
                use_wallet=v["use_wallet"],
                channel=channel_of(request),
                expected_amount_due=v.get("expected_amount_due"),
                expected_total=v.get("expected_total"),
                utm=(
                    v["utm_source"].strip().lower()[:80],
                    v["utm_medium"].strip().lower()[:80],
                    v["utm_campaign"].strip().lower()[:80],
                ),
            )
        except Exception:
            cache.delete(slot)
            raise
        cache.set(slot, order.order_number, timeout=86400)
        order = orders_with_details().get(pk=order.pk)
        return Response({**OrderSerializer(order).data, "order_token": services.order_token(order)}, status=201)


class OrderDetailView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        responses=OrderSerializer,
        tags=["orders"],
        parameters=[OpenApiParameter(ORDER_TOKEN, str, OpenApiParameter.HEADER, required=False)],
    )
    def get(self, request, order_number: str):
        from engagement.models import ProductReview
        from shopping import rewards

        order = _owned_order(request, order_number)
        context: dict = {"reviewed": set(), "points_on_the_way": None}
        if request.user.is_authenticated and order.user_id == request.user.pk:
            # Lenses are bought again and again: a shade reviewed from an earlier order shows "Reviewed", not a form.
            context["reviewed"] = set(
                ProductReview.objects.filter(user=request.user).values_list("product_id", flat=True)
            )
            context["points_on_the_way"] = rewards.on_the_way(order)
        return Response(OrderSerializer(order, context=context).data)


class StartPaymentView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["orders"],
        request=inline_serializer(
            "StartPayment",
            {
                "payment_method": serializers.ChoiceField(choices=["card", "apple_pay", "google_pay"]),
                "return_url": serializers.URLField(),
            },
        ),
        responses=inline_serializer("PaymentSession", {"redirect_url": serializers.URLField()}),
    )
    def post(self, request, order_number: str):
        order = _owned_order(request, order_number)
        method = request.data.get("payment_method", "card")
        if method not in ("card", "apple_pay", "google_pay"):
            raise ApiError(
                "validation_failed",
                _("Choose card, Apple Pay or Google Pay."),
                fields={"payment_method": ["invalid_choice"]},
            )
        url = payments.start_payment(
            order, method, str(request.data.get("return_url", "")), request.build_absolute_uri("/").rstrip("/")
        )
        return Response({"redirect_url": url})


class CancelOrderView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["orders"],
        request=inline_serializer(
            "CancelOrder",
            {
                "reason": serializers.CharField(required=False),
                "refund_to": serializers.ChoiceField(["original", "wallet"], required=False),
            },
        ),
        responses=OrderSerializer,
    )
    def post(self, request, order_number: str):
        order = _owned_order(request, order_number)
        if not services.shopper_can_cancel(order):
            raise services.not_cancellable(order)
        services.cancel(
            order,
            by=request.user if request.user.is_authenticated else None,
            reason=str(request.data.get("reason", ""))[:255],
            refund_to="wallet" if request.data.get("refund_to") == "wallet" else "original",
        )
        return Response(OrderSerializer(orders_with_details().get(pk=order.pk)).data)


class OrderLookupView(APIView):
    """Track an order as a guest: order number + the phone it was placed with."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @extend_schema(
        tags=["orders"],
        responses=PlacedOrderSerializer,
        request=inline_serializer(
            "OrderLookup", {"order_number": serializers.CharField(), "phone_number": serializers.CharField()}
        ),
    )
    def post(self, request):
        number = str(request.data.get("order_number", "")).strip().upper()
        try:
            phone = normalize_phone(str(request.data.get("phone_number", "")))
        except ApiError:
            phone = ""
        order = orders_with_details().filter(order_number=number, customer_phone=phone).first() if phone else None
        if order is None:
            raise ApiError(
                "not_found", _("We couldn't find an order with that number and phone. Check both and try again."), 404
            )
        return Response({**OrderSerializer(order).data, "order_token": services.order_token(order)})


class ReturnItemInput(serializers.Serializer):
    sku_code = serializers.CharField(max_length=80, help_text="The item's line_key (or its SKU code)")
    quantity = serializers.IntegerField(min_value=1)


class ReturnInput(serializers.Serializer):
    items = serializers.ListField(child=ReturnItemInput(), allow_empty=False, max_length=20)
    reason_code = serializers.ChoiceField(ReturnReason.choices, default="other")
    reason = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    unopened = serializers.BooleanField(help_text="The shopper confirms each item's return_condition")
    refund_to = serializers.ChoiceField(
        ["original", "wallet"], default="original", help_text="wallet: instant store credit (account holders)"
    )
    refund_account_name = serializers.CharField(
        max_length=120, required=False, allow_blank=True, default="", help_text="Cash orders refunded to a bank"
    )
    refund_iban = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")


def valid_iban(value: str) -> str:
    """An IBAN without its spaces and dashes (Arabic digits read as 0-9), if its check digits add up (ISO 13616: the
    number mod 97 is 1); else ""."""
    from identity.services import latin_digits

    iban = re.sub(r"[\s\-]", "", latin_digits(value)).upper()
    if not re.fullmatch(r"[A-Z]{2}\d{2}[A-Z0-9]{11,30}", iban):
        return ""
    digits = "".join(str(int(c, 36)) for c in iban[4:] + iban[:4])
    return iban if int(digits) % 97 == 1 else ""


class ReturnRequestView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        request=ReturnInput,
        tags=["orders"],
        responses=inline_serializer("ReturnRequested", {"return_number": serializers.CharField()}),
    )
    def post(self, request, order_number: str):
        order = _owned_order(request, order_number)
        data = ReturnInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if not v["unopened"]:  # each category has its own condition (Admin > Categories)
            codes = {i["sku_code"].partition("~")[0] for i in v["items"]}
            sent = [i.sku.variant.product.category for i in order.items.all() if i.sku_code in codes]
            raise ApiError(
                "return_not_allowed",
                " ".join(dict.fromkeys(filter(None, (localized(c, "return_condition") for c in sent))))
                or _("Only unused items in their own packaging can be returned."),
                fields={"unopened": ["required"]},
            )
        if not OrderSerializer().get_can_return(order):
            raise ApiError(
                "return_window_closed",
                _("This order can no longer be returned. Contact us if something is wrong."),
                409,
            )
        bank = ("", "")
        cash = order.payments.filter(payment_method="cash_on_delivery", payment_status="captured").exists()
        if cash and v["refund_to"] == "original":  # paid in cash: the refund is a bank transfer, so where to
            iban, name = valid_iban(v["refund_iban"]), " ".join(v["refund_account_name"].split())
            fields = {
                **({"refund_account_name": [_("Enter the name on the bank account.")]} if not name else {}),
                **(
                    {"refund_iban": [_("Enter a valid IBAN, like QA58 DOHB 0000 1234 5678 90AB CDEF G.")]}
                    if not iban
                    else {}
                ),
            }
            if fields:
                raise serializers.ValidationError(fields)
            bank = (name, iban)
        ret = services.request_return(
            order,
            [(i["sku_code"], i["quantity"]) for i in v["items"]],
            v["reason"],
            request.user if request.user.is_authenticated else None,
            refund_to=v["refund_to"],
            reason_code=v["reason_code"],
            bank=bank,
        )
        return Response({"return_number": ret.return_number}, status=201)


class ReviewInput(serializers.Serializer):
    sku_code = serializers.CharField(max_length=80, help_text="Any item of the order: the review is for its product")
    rating = serializers.IntegerField(min_value=1, max_value=5)
    review_title = serializers.CharField(max_length=120, allow_blank=True, required=False, default="")
    review_body = serializers.CharField(max_length=2000, allow_blank=True, required=False, default="")


class ReviewView(APIView):
    """A verified-buyer review, from a delivered order of the signed-in shopper. Shown once staff approve it."""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        request=ReviewInput,
        tags=["orders"],
        responses={201: inline_serializer("ReviewReceived", {"review_status": serializers.CharField()})},
    )
    def post(self, request, order_number: str):
        from engagement.models import ProductReview

        data = ReviewInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        order = _owned_order(request, order_number)
        if order.user_id != request.user.pk or order.order_status not in ("delivered", "partially_returned"):
            raise ApiError("not_reviewable", _("You can review products once your order has been delivered."), 409)
        item = next((i for i in order.items.all() if i.sku_code == v["sku_code"].partition("~")[0]), None)
        if item is None:
            raise ApiError("not_in_order", _("That item isn't in this order."), fields={"sku_code": ["unknown"]})
        product = item.sku.variant.product
        if ProductReview.objects.filter(product=product, user=request.user).exists():
            raise ApiError("already_reviewed", _("You've already reviewed this product. Thank you!"), 409)
        ProductReview.objects.create(
            product=product,
            user=request.user,
            order_item=item,
            rating=v["rating"],
            review_title=v["review_title"],
            review_body=v["review_body"],
        )
        return Response({"review_status": "pending"}, status=201)
