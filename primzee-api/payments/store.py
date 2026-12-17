"""Gift cards in the shop: buy one (signed in, pay on the gateway's page), see it go through with its code, the
cards you bought, check a card's balance."""

from datetime import timedelta

from django.utils.translation import get_language
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from administration import store_settings
from core.errors import ApiError
from payments import giftcards
from payments.models import GiftCard, GiftCardStatus


class BuyInput(serializers.Serializer):
    amount = serializers.IntegerField()
    recipient_name = serializers.CharField(max_length=120)
    recipient_email = serializers.EmailField(
        max_length=254, required=False, allow_blank=True, default="", help_text="Optional: we email the code too"
    )
    gift_message = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")
    send_on = serializers.DateField(help_text="The day it's emailed: today, or a later day (up to a year ahead)")
    purchaser_name = serializers.CharField(max_length=120)
    purchaser_email = serializers.EmailField(max_length=254, required=False, allow_blank=True, default="")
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
        "recipient_email": serializers.CharField(),
        "code": serializers.CharField(allow_null=True, help_text="Only to the buyer, once paid"),
        "expires_on": serializers.DateField(allow_null=True),
        "failed": serializers.BooleanField(help_text="The card payment was declined: stop waiting"),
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
    """Signed in only, so the code stays in the buyer's account to pass on, whatever happens to an email. Paid by
    card, Apple Pay or Google Pay (not cash on delivery)."""

    permission_classes = [IsAuthenticated]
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
            buyer=request.user,
            purchaser_name=v["purchaser_name"],
            purchaser_email=(v["purchaser_email"] or request.user.email or "").lower(),
            recipient_name=v["recipient_name"],
            recipient_email=v["recipient_email"].lower(),
            gift_message=v["gift_message"],
            send_on=v["send_on"] if v["recipient_email"] else giftcards.today(),  # no email: the buyer passes it on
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
        buyer = request.user.is_authenticated and card.purchaser_user_id == request.user.pk
        return Response(
            {
                "card_status": card.card_status,
                "amount": f"{card.initial_amount:.3f}",
                "recipient_name": card.recipient_name,
                "send_on": card.send_on,
                "sent": card.sent_at is not None,
                "recipient_email": card.recipient_email,
                "code": card.code if buyer and card.card_status == GiftCardStatus.ACTIVE else None,
                "expires_on": card.expires_on,
                "failed": card.purchase_payments.filter(payment_status="failed").exists(),
            }
        )


class BoughtCardSerializer(serializers.ModelSerializer):
    sent = serializers.SerializerMethodField()
    state = serializers.SerializerMethodField(help_text="active, used_up, expired or void")

    class Meta:
        model = GiftCard
        fields = [
            "code",
            "initial_amount",
            "balance_amount",
            "currency_code",
            "state",
            "recipient_name",
            "recipient_email",
            "gift_message",
            "send_on",
            "sent",
            "expires_on",
            "created_at",
        ]
        read_only_fields = fields

    def get_sent(self, card: GiftCard) -> bool:
        return card.sent_at is not None

    def get_state(self, card: GiftCard) -> str:
        if card.card_status == GiftCardStatus.VOID:
            return "void"
        if not card.balance_amount:
            return "used_up"
        return "expired" if card.expires_on and card.expires_on < giftcards.today() else "active"


class BoughtCardsView(APIView):
    """The cards this shopper bought, paid ones only, each with its whole code: theirs to pass on."""

    permission_classes = [IsAuthenticated]

    @extend_schema(responses=BoughtCardSerializer(many=True), tags=["gift cards"])
    def get(self, request):
        cards = GiftCard.objects.filter(purchaser_user=request.user).exclude(card_status=GiftCardStatus.PENDING_PAYMENT)
        return Response(BoughtCardSerializer(cards.order_by("-created_at", "-pk"), many=True).data)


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
