"""/store/me/wallet: balance, history, statement, codes (gift cards, promo credit) and card top-ups."""

from datetime import date
from decimal import Decimal
from typing import Any

from django.db.models import Sum
from django.utils import timezone
from django.utils.translation import gettext as _
from django.utils.translation import gettext_lazy
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from administration import store_settings
from core.errors import ApiError
from core.pagination import PagePagination
from core.parsers import query_date
from wallet import services
from wallet.models import PAID_IN, WalletLot, WalletTransaction

# History filters (shopper words) -> which transactions.
FILTERS: dict[str, dict[str, Any]] = {
    "added": {"entry_type": "credited"},
    "spent": {"entry_type": "spent"},
    "refunds": {"entry_type__in": ["restored", "refunded"], "lot__source": "refund"},
    "top_ups": {"lot__source": "top_up"},
}


class WalletSerializer(serializers.Serializer):
    enabled = serializers.BooleanField()
    balance = serializers.DecimalField(max_digits=12, decimal_places=3)
    by_source = serializers.DictField(child=serializers.DecimalField(max_digits=12, decimal_places=3))
    expiring_amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    expiring_on = serializers.DateField(allow_null=True)
    top_ups_enabled = serializers.BooleanField()
    top_up_amounts = serializers.ListField(child=serializers.IntegerField())
    top_up_min = serializers.DecimalField(max_digits=12, decimal_places=3)
    top_up_max = serializers.DecimalField(max_digits=12, decimal_places=3)
    min_use = serializers.DecimalField(
        max_digits=12, decimal_places=3, help_text="A balance below this can't pay at checkout yet (0: any)"
    )
    bonus_percent = serializers.DecimalField(
        max_digits=5, decimal_places=2, help_text="Top-ups kept bonus_days earn this share as credit (0: no bonus)"
    )
    bonus_days = serializers.IntegerField()


class WalletRowSerializer(serializers.Serializer):
    reference = serializers.SerializerMethodField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    entry_type = serializers.CharField()
    lot_source = serializers.CharField(source="lot.source")  # not "source": that name belongs to DRF's Field
    order_number = serializers.CharField(source="order.order_number", allow_null=True, default=None)
    note = serializers.CharField()
    expires_on = serializers.DateField(source="lot.expires_on", allow_null=True)
    created_at = serializers.DateTimeField()

    def get_reference(self, row) -> str:
        return f"W-{row.pk:06d}"


class WalletPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = WalletRowSerializer(many=True)


def _rows(user, kind: str | None):
    rows = WalletTransaction.objects.filter(lot__user=user).exclude(lot__lot_status="pending")
    rows = rows.select_related("lot", "order").order_by("-created_at", "-pk")
    return rows.filter(**FILTERS[kind]) if kind in FILTERS else rows


def _off():
    if not services.enabled():
        raise ApiError("wallet_unavailable", _("The wallet isn't available right now."), 503)


class WalletView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=WalletSerializer, tags=["wallet"])
    def get(self, request):
        get = store_settings.get
        return Response(
            WalletSerializer(
                {
                    "enabled": services.enabled(),
                    **services.breakdown(request.user),
                    "top_ups_enabled": bool(get("wallet_top_ups_enabled")),
                    "top_up_amounts": get("wallet_top_up_amounts"),
                    "top_up_min": Decimal(str(get("wallet_top_up_min"))),
                    "top_up_max": Decimal(str(get("wallet_top_up_max"))),
                    "min_use": services.min_use(),
                    "bonus_percent": Decimal(str(get("wallet_bonus_percent"))),
                    "bonus_days": get("wallet_bonus_days"),
                }
            ).data
        )


class TransactionsView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        responses=WalletPage,
        tags=["wallet"],
        parameters=[OpenApiParameter("type", str, enum=list(FILTERS)), OpenApiParameter("page", int)],
    )
    def get(self, request):
        pager = PagePagination()
        rows = _rows(request.user, request.query_params.get("type"))
        page: list | None = pager.paginate_queryset(rows, request, view=self)
        return pager.get_paginated_response(WalletRowSerializer(page, many=True).data)


class StatementView(APIView):
    """A CSV of every wallet movement in a period (opens in Excel with Arabic intact)."""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        responses={(200, "text/csv"): str},
        tags=["wallet"],
        parameters=[OpenApiParameter("from", date), OpenApiParameter("to", date)],
    )
    def get(self, request):
        from administration.reports import _csv

        rows = _rows(request.user, None)
        if start := query_date(request, "from"):
            rows = rows.filter(created_at__date__gte=start)
        if end := query_date(request, "to"):
            rows = rows.filter(created_at__date__lte=end)
        return _csv(
            "primzee-wallet-statement",
            ["Reference", "Date", "What", "From", "Order", "Note", "Amount (QAR)", "Expires"],
            [
                [
                    f"W-{r.pk:06d}",
                    timezone.localdate(r.created_at).isoformat(),
                    r.entry_type,
                    r.lot.source,
                    r.order.order_number if r.order else "",
                    r.note,
                    f"{r.amount:.2f}",
                    r.lot.expires_on.isoformat() if r.lot.expires_on else "",
                ]
                for r in rows
            ],
        )


class RedeemView(APIView):
    """A gift card code (moves its balance in) or a "wallet credit" promotion code."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "gift_card"

    @extend_schema(
        request=inline_serializer("WalletCode", {"code": serializers.CharField(max_length=30)}),
        responses=WalletSerializer,
        tags=["wallet"],
    )
    def post(self, request):
        _off()
        code = str(request.data.get("code", "")).strip()
        if not code:
            raise ApiError("validation_failed", _("Enter the code."), fields={"code": ["required"]})
        if code.upper().replace(" ", "").startswith("PRZG"):
            services.redeem_gift_card(request.user, code)
        else:
            services.redeem_promo(request.user, code)
        return WalletView().get(request)


class TopUpInput(serializers.Serializer):
    amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=1,
        error_messages={"max_decimal_places": gettext_lazy("Enter riyals with up to 2 decimals, like 150 or 150.50.")},
    )
    payment_method = serializers.ChoiceField(["card", "apple_pay", "google_pay"])
    return_url = serializers.URLField()


class TopUpsView(APIView):
    """Add money by card (only once top-ups are switched on: stored value, legal approval first)."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "wallet_top_up"

    @extend_schema(
        request=TopUpInput,
        responses={
            201: inline_serializer(
                "TopUpSession", {"redirect_url": serializers.URLField(), "top_up_token": serializers.CharField()}
            )
        },
        tags=["wallet"],
    )
    def post(self, request):
        _off()
        data = TopUpInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if v["payment_method"] not in store_settings.get("payment_methods"):
            raise ApiError(
                "payment_method_unavailable",
                _("That payment method isn't available right now. Choose another."),
                fields={"payment_method": ["unavailable"]},
            )
        lot, url = services.top_up_start(
            request.user, v["amount"], v["payment_method"], v["return_url"], request.build_absolute_uri("/").rstrip("/")
        )
        return Response({"redirect_url": url, "top_up_token": services.top_up_token(lot)}, status=201)


class TopUpView(APIView):
    """After the payment page: has the top-up arrived?"""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        responses=inline_serializer(
            "TopUpStatus",
            {
                "lot_status": serializers.ChoiceField(["pending", "active", "closed"]),
                "amount": serializers.DecimalField(max_digits=12, decimal_places=3),
                "failed": serializers.BooleanField(),
            },
        ),
        tags=["wallet"],
    )
    def get(self, request, token: str):
        lot: WalletLot | None = services.lot_from_token(token, request.user)
        if lot is None:
            raise ApiError("not_found", _("We couldn't find that top-up."), 404)
        failed = lot.top_up_payments.filter(payment_status="failed").exists()
        return Response({"lot_status": lot.lot_status, "amount": f"{lot.initial_amount:.3f}", "failed": failed})


class PayBackView(APIView):
    """ "Ask us to pay it back": refunds and top-ups are the shopper's own money. A request lands in Admin >
    Messages for staff, who pay it back from the customer's wallet; one open request at a time."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "contact"

    @extend_schema(
        request=None,
        responses=inline_serializer("PayBackRequested", {"amount": serializers.DecimalField(12, 3)}),
        tags=["wallet"],
    )
    def post(self, request):
        from engagement.models import ContactMessage

        user = request.user
        own = services.usable().filter(user=user, source__in=PAID_IN).aggregate(n=Sum("balance_amount"))["n"] or 0
        if own <= 0:
            raise ApiError("nothing_to_pay_back", _("There are no refunds or top-ups in your wallet to pay back."))
        ContactMessage.objects.get_or_create(
            user=user,
            topic="wallet_pay_back",
            message_status="new",
            defaults={
                "name": " ".join(filter(None, [user.first_name, user.last_name])) or (user.phone_number or ""),
                "email": user.email or "",
                "phone_number": user.phone_number or "",
                "topic_label": "Wallet pay-back request",
                "message": f"Please pay back QAR {own:,.2f} of refunds and top-ups from my wallet.",
            },
        )
        return Response({"amount": own})
