"""PRIMZEE Admin: gift cards. Marketing sees and resends them; voiding one (money) needs orders.refund."""

from django.db.models import Q, Sum
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration.staff import StaffView, audit
from core.errors import ApiError
from core.pagination import PagePagination
from payments import giftcards
from payments.models import GiftCard


class GiftCardRowSerializer(serializers.ModelSerializer):
    # Never the whole code: anyone holding it can spend the card. Staff search by it here and resend it by email.
    code = serializers.SerializerMethodField(help_text="Last 4 characters only")

    class Meta:
        model = GiftCard
        fields = [
            "id",
            "code",
            "initial_amount",
            "balance_amount",
            "card_status",
            "recipient_name",
            "recipient_email",
            "purchaser_name",
            "purchaser_email",
            "gift_message",
            "send_on",
            "sent_at",
            "expires_on",
            "created_at",
        ]

    def get_code(self, card) -> str:
        return f"…{card.code[-4:]}"


class GiftCardTransactionSerializer(serializers.Serializer):
    amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    entry_type = serializers.CharField()
    order_number = serializers.CharField(source="order.order_number", allow_null=True, default=None)
    created_at = serializers.DateTimeField()


class GiftCardDetailSerializer(GiftCardRowSerializer):
    transactions = GiftCardTransactionSerializer(many=True)

    class Meta(GiftCardRowSerializer.Meta):
        fields = [*GiftCardRowSerializer.Meta.fields, "transactions"]


class GiftCardPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    outstanding = serializers.DecimalField(max_digits=14, decimal_places=3, help_text="Unspent on active cards")
    results = GiftCardRowSerializer(many=True)


class GiftCardsView(StaffView):
    permissions = {"GET": "marketing.view"}

    @extend_schema(
        tags=["admin"],
        operation_id="admin_gift_cards_list",
        parameters=[
            OpenApiParameter("q", str, description="Code, recipient or buyer email"),
            OpenApiParameter("status", str, enum=["pending_payment", "active", "void"]),
            OpenApiParameter("page", int),
        ],
        responses=GiftCardPage,
    )
    def get(self, request):
        rows = GiftCard.objects.order_by("-created_at", "-pk")
        if q := request.query_params.get("q", "").strip():
            rows = rows.filter(Q(code__icontains=q) | Q(recipient_email__icontains=q) | Q(purchaser_email__icontains=q))
        if status := request.query_params.get("status"):
            rows = rows.filter(card_status=status)
        pager = PagePagination()
        page = pager.paginate_queryset(rows, request, view=self)
        response = pager.get_paginated_response(GiftCardRowSerializer(page, many=True).data)
        outstanding = GiftCard.objects.filter(card_status="active").aggregate(n=Sum("balance_amount"))["n"] or 0
        response.data = {**response.data, "outstanding": f"{outstanding:.3f}"}
        return response


def _detail(card_id: int) -> dict:
    card = get_object_or_404(GiftCard.objects.prefetch_related("transactions__order"), pk=card_id)
    return GiftCardDetailSerializer(card).data


class GiftCardView(StaffView):
    permissions = {"GET": "marketing.view"}

    @extend_schema(responses=GiftCardDetailSerializer, tags=["admin"])
    def get(self, request, card_id: int):
        return Response(_detail(card_id))


class ResendView(StaffView):
    """Email the code to the recipient again (e.g. it went to spam)."""

    permissions = {"POST": "marketing.update"}

    @extend_schema(request=None, responses=GiftCardDetailSerializer, tags=["admin"])
    def post(self, request, card_id: int):
        card = get_object_or_404(GiftCard, pk=card_id, card_status="active")
        if not card.recipient_email:
            raise ApiError(
                "no_recipient_email",
                _("This card has no recipient email: the buyer has the code in their account and passes it on."),
            )
        GiftCard.objects.filter(pk=card.pk).update(sent_at=None)
        giftcards.deliver(card.pk)
        audit(request, "gift_card.resend", card, {"to": card.recipient_email})
        return Response(_detail(card_id))


class VoidView(StaffView):
    """Cancel a card (e.g. its payment was refunded in the gateway): what's left can't be spent."""

    permissions = {"POST": "orders.refund"}

    @extend_schema(request=None, responses=GiftCardDetailSerializer, tags=["admin"])
    def post(self, request, card_id: int):
        card = get_object_or_404(GiftCard, pk=card_id)
        audit(request, "gift_card.void", card, {"balance": str(card.balance_amount)})
        giftcards.void(card, by=request.user)
        return Response(_detail(card_id))
