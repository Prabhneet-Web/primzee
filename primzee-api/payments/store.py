"""Gift cards in the shop: buy one (pay on the gateway's page), see it go through, check a card's balance."""

from datetime import timedelta

from django.utils.translation import get_language
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from administration import store_settings
from core.errors import ApiError
from payments import giftcards
from payments.models import GiftCardStatus


class BuyInput(serializers.Serializer):
    amount = serializers.IntegerField()
    recipient_name = serializers.CharField(max_length=120)
    recipient_email = serializers.EmailField(max_length=254)
    gift_message = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")
    send_on = serializers.DateField(help_text="Today, or a later day (up to a year ahead)")
    purchaser_name = serializers.CharField(max_length=120)
    purchaser_email = serializers.EmailField(max_length=254)
    payment_method = serializers.ChoiceField(["card", "apple_pay", "google_pay"])
    return_url = serializers.URLField()

    def validate_amount(self, value: int) -> int:
        offered = store_settings.get("gift_card_amounts")
        if value not in offered:
            raise serializers.ValidationError(
                _("Choose one of the gift card values: %(v)s.") % {"v": ", ".join(f"QAR {a}" for a in offered)}
            )
        return value

    def validate_send_on(self, value):
        if not giftcards.today() <= value <= giftcards.today() + timedelta(days=365):
            raise serializers.ValidationError(_("Choose today or a day within the next year."))
        return value


Purchase = inline_serializer(
    "GiftCardPurchase", {"redirect_url": serializers.URLField(), "purchase_token": serializers.CharField()}
)
PurchaseStatus = inline_serializer(
    "GiftCardPurchaseStatus",
    {
        "card_status": serializers.ChoiceField(GiftCardStatus.choices),
        "amount": serializers.DecimalField(max_digits=12, decimal_places=3),
        "recipient_name": serializers.CharField(),
        "send_on": serializers.DateField(),
        "sent": serializers.BooleanField(),
    },
)
Balance = inline_serializer(
    "GiftCardBalance",
    {
        "balance": serializers.DecimalField(max_digits=12, decimal_places=3),
        "currency_code": serializers.CharField(),
        "expires_on": serializers.DateField(allow_null=True),
    },
)


class BuyGiftCardView(APIView):
    """Signed in or not; paid by card, Apple Pay or Google Pay (not cash on delivery)."""

    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "contact"

    @extend_schema(request=BuyInput, responses={201: Purchase}, tags=["gift cards"])
    def post(self, request):
        data = BuyInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if v["payment_method"] not in store_settings.get("payment_methods"):
            raise ApiError(
                "payment_method_unavailable",
                _("That payment method isn't available right now. Choose another."),
                fields={"payment_method": ["unavailable"]},
            )
        card, url = giftcards.buy(
            amount=v["amount"],
            buyer=request.user if request.user.is_authenticated else None,
            purchaser_name=v["purchaser_name"],
            purchaser_email=v["purchaser_email"].lower(),
            recipient_name=v["recipient_name"],
            recipient_email=v["recipient_email"].lower(),
            gift_message=v["gift_message"],
            send_on=v["send_on"],
            language="ar" if (get_language() or "").startswith("ar") else "en",
            method=v["payment_method"],
            return_url=v["return_url"],
            api_base=request.build_absolute_uri("/").rstrip("/"),
        )
        return Response({"redirect_url": url, "purchase_token": giftcards.purchase_token(card)}, status=201)


class PurchaseStatusView(APIView):
    """After the payment page: has the card been paid (and sent)? The token came back from the purchase."""

    permission_classes = [AllowAny]

    @extend_schema(responses=PurchaseStatus, tags=["gift cards"])
    def get(self, request, token: str):
        card = giftcards.card_from_token(token)
        if card is None:
            raise ApiError("not_found", _("We couldn't find that gift card purchase."), 404)
        return Response(
            {
                "card_status": card.card_status,
                "amount": f"{card.initial_amount:.3f}",
                "recipient_name": card.recipient_name,
                "send_on": card.send_on,
                "sent": card.sent_at is not None,
            }
        )


class BalanceView(APIView):
    """How much is left on a card. Throttled: codes must not be guessable by trying many."""

    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "gift_card"

    @extend_schema(
        request=inline_serializer("GiftCardCode", {"code": serializers.CharField(max_length=24)}),
        responses=Balance,
        tags=["gift cards"],
    )
    def post(self, request):
        card, why = giftcards.usable(str(request.data.get("code", "")))
        if card is None:
            raise ApiError("gift_card_unavailable", why, fields={"code": ["unavailable"]})
        return Response(
            {
                "balance": f"{card.balance_amount:.3f}",
                "currency_code": card.currency_code,
                "expires_on": card.expires_on,
            }
        )
