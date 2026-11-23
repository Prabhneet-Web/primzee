"""PRIMZEE Admin: customers' wallets (customers.view to see; wallet.adjust to add or remove credit;
orders.refund to pay back an unused top-up) and the wallet report (reports.finance)."""

from decimal import Decimal

from django.db.models import Q, Sum
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration.reports import _csv, _period
from administration.staff import StaffView, audit
from identity.models import User
from wallet import services
from wallet.models import SPEND_ORDER, WalletLot, WalletTransaction


class WalletLotSerializer(serializers.ModelSerializer):
    class Meta:
        model = WalletLot
        fields = ["id", "source", "lot_status", "initial_amount", "balance_amount", "expires_on", "note", "created_at"]


class TransactionSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    entry_type = serializers.CharField()
    lot_source = serializers.CharField(source="lot.source")  # not "source": that name belongs to DRF's Field
    order_number = serializers.CharField(source="order.order_number", allow_null=True, default=None)
    note = serializers.CharField()
    by = serializers.EmailField(source="created_by.email", allow_null=True, default=None)
    created_at = serializers.DateTimeField()


class CustomerWalletSerializer(serializers.Serializer):
    balance = serializers.DecimalField(max_digits=12, decimal_places=3)
    by_source = serializers.DictField(child=serializers.DecimalField(max_digits=12, decimal_places=3))
    lots = WalletLotSerializer(many=True)
    transactions = TransactionSerializer(many=True)


def _wallet(user) -> dict:
    return {
        **services.breakdown(user),
        "lots": WalletLot.objects.filter(user=user).exclude(lot_status="pending").order_by("-created_at")[:50],
        "transactions": WalletTransaction.objects.filter(lot__user=user)
        .select_related("lot", "order", "created_by")
        .order_by("-created_at", "-pk")[:50],
    }


class WalletAdjustInput(serializers.Serializer):
    amount = serializers.DecimalField(max_digits=12, decimal_places=3, help_text="Positive adds, negative removes")
    note = serializers.CharField(max_length=255, help_text="Why: the customer sees it.")
    expires_on = serializers.DateField(required=False, allow_null=True, help_text="Added credit only")

    def validate_amount(self, value: Decimal) -> Decimal:
        if value == 0:
            raise serializers.ValidationError("Enter an amount to add (e.g. 50) or remove (e.g. -50).")
        return value


class CustomerWalletView(StaffView):
    permissions = {"GET": "customers.view", "POST": "wallet.adjust"}

    @extend_schema(responses=CustomerWalletSerializer, tags=["admin"])
    def get(self, request, user_id: int):
        return Response(CustomerWalletSerializer(_wallet(get_object_or_404(User, pk=user_id, is_staff=False))).data)

    @extend_schema(request=WalletAdjustInput, responses=CustomerWalletSerializer, tags=["admin"])
    def post(self, request, user_id: int):
        """Add credit (goodwill, with an optional expiry) or remove some (taken like a purchase). Audited."""
        user = get_object_or_404(User, pk=user_id, is_staff=False)
        data = WalletAdjustInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if v["amount"] > 0:
            services.credit(
                user, "goodwill", v["amount"], expires_on=v.get("expires_on"), note=v["note"], by=request.user
            )
        else:
            services.adjust(user, -v["amount"], v["note"], request.user)
        audit(request, "wallet.adjust", user, {"amount": str(v["amount"]), "note": v["note"]})
        return Response(CustomerWalletSerializer(_wallet(user)).data)


class WithdrawTopUpView(StaffView):
    """Pay back what's left of a top-up to its card: a refund finance issues like any other."""

    permissions = {"POST": "orders.refund"}

    @extend_schema(request=None, responses=CustomerWalletSerializer, tags=["admin"])
    def post(self, request, lot_id: int):
        lot = get_object_or_404(WalletLot, pk=lot_id)
        refund = services.withdraw_top_up(lot, request.user)
        audit(request, "wallet.withdraw", lot, {"refund": refund.pk, "amount": str(refund.refund_amount)})
        return Response(CustomerWalletSerializer(_wallet(lot.user)).data)


class WalletReportRow(serializers.Serializer):
    lot_source = serializers.CharField()
    held = serializers.DecimalField(max_digits=14, decimal_places=3, help_text="Unspent now (what PRIMZEE owes)")
    added = serializers.DecimalField(max_digits=14, decimal_places=3)
    spent = serializers.DecimalField(max_digits=14, decimal_places=3)
    expired = serializers.DecimalField(max_digits=14, decimal_places=3)
    paid_back = serializers.DecimalField(max_digits=14, decimal_places=3)


class WalletReportSerializer(serializers.Serializer):
    start = serializers.DateField()
    end = serializers.DateField()
    rows = WalletReportRow(many=True)


class WalletReportView(StaffView):
    """What customers' wallets hold (by source), and what came in and went out in the period."""

    permissions = {"GET": "reports.finance"}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("from", str),
            OpenApiParameter("to", str),
            OpenApiParameter("export", str, enum=["csv"]),
        ],
        responses=WalletReportSerializer,
    )
    def get(self, request):
        start, end = _period(request)
        held = dict(
            WalletLot.objects.filter(lot_status="active").values_list("source").annotate(n=Sum("balance_amount"))
        )
        moves = WalletTransaction.objects.filter(created_at__date__gte=start, created_at__date__lte=end)

        def total(source: str, kinds: list[str]) -> Decimal:
            n = moves.filter(Q(lot__source=source), entry_type__in=kinds).aggregate(n=Sum("amount"))["n"]
            return abs(n or Decimal(0))

        rows = [
            {
                "lot_source": s,
                "held": held.get(s) or Decimal(0),
                "added": total(s, ["credited"]),
                "spent": total(s, ["spent"]) - total(s, ["restored", "refunded"]),
                "expired": total(s, ["expired"]),
                "paid_back": total(s, ["withdrawn"]),
            }
            for s in SPEND_ORDER
        ]
        if request.query_params.get("export") == "csv":
            return _csv(
                f"primzee-wallet-{start}-{end}",
                ["Source", "Held now", "Added", "Spent", "Expired", "Paid back"],
                [[r["lot_source"], r["held"], r["added"], r["spent"], r["expired"], r["paid_back"]] for r in rows],
            )
        return Response(WalletReportSerializer({"start": start, "end": end, "rows": rows}).data)
