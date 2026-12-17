"""PRIMZEE Admin: customers' wallets (customers.view to see; wallet.adjust to add credit or take back promo and
goodwill credit; orders.refund to pay refund or top-up credit back to how the customer paid) and the wallet report
(reports.finance)."""

from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Count, F, Min, OuterRef, Q, Subquery, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_field
from rest_framework import serializers
from rest_framework.response import Response

from administration.people import _page
from administration.reports import _csv, _period
from administration.search import phone_part
from administration.staff import StaffView, audit, permission_codes
from core.errors import ApiError
from identity.models import User
from payments.models import Refund
from wallet import services
from wallet.models import GIVEN, SPEND_ORDER, CreditRequest, WalletLot, WalletTransaction


class WalletLotSerializer(serializers.ModelSerializer):
    can_pay_back = serializers.SerializerMethodField(help_text="Refund or top-up credit left, paid by card or cash")
    pays_back_by_bank = serializers.SerializerMethodField(help_text="From a cash order: paying back needs a bank IBAN")

    class Meta:
        model = WalletLot
        fields = [
            "id",
            "source",
            "lot_status",
            "initial_amount",
            "balance_amount",
            "expires_on",
            "note",
            "created_at",
            "can_pay_back",
            "pays_back_by_bank",
        ]

    def get_can_pay_back(self, lot) -> bool:
        return lot.lot_status == "active" and lot.balance_amount > 0 and services.paid_with(lot) is not None

    def get_pays_back_by_bank(self, lot) -> bool:
        payment = services.paid_with(lot)
        return payment is not None and payment.payment_method == "cash_on_delivery"


class TransactionSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    entry_type = serializers.CharField()
    lot_source = serializers.CharField(source="lot.source")  # not "source": that name belongs to DRF's Field
    order_number = serializers.CharField(source="order.order_number", allow_null=True, default=None)
    note = serializers.CharField()
    by = serializers.EmailField(source="created_by.email", allow_null=True, default=None)
    created_at = serializers.DateTimeField()


class CreditRequestSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    user_id = serializers.IntegerField()
    customer = serializers.SerializerMethodField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    note = serializers.CharField()
    expires_on = serializers.DateField(allow_null=True)
    requested_by = serializers.EmailField(source="requested_by.email", allow_null=True, default=None)
    created_at = serializers.DateTimeField()

    def get_customer(self, r) -> str:
        u = r.user
        return " ".join(filter(None, [u.first_name, u.last_name])) or u.email or u.phone_number or ""


class CustomerWalletSerializer(serializers.Serializer):
    balance = serializers.DecimalField(max_digits=12, decimal_places=3)
    removable = serializers.DecimalField(
        max_digits=12, decimal_places=3, help_text="Promo and goodwill credit: the most staff can take back"
    )
    expiring_amount = serializers.DecimalField(max_digits=12, decimal_places=3, help_text="Expires within 7 days")
    expiring_on = serializers.DateField(allow_null=True)
    by_source = serializers.DictField(child=serializers.DecimalField(max_digits=12, decimal_places=3))
    lots = WalletLotSerializer(many=True)
    transactions = TransactionSerializer(many=True)
    waiting = serializers.SerializerMethodField(help_text="Credit added by staff, waiting for a second person")

    @extend_schema_field(CreditRequestSerializer(many=True))
    def get_waiting(self, w) -> list[dict]:
        return list(CreditRequestSerializer(w["waiting"], many=True).data)


def second_approval_from() -> Decimal:
    from administration import store_settings

    return Decimal(str(store_settings.get("second_approval_from")))


def needs_second_person(amount: Decimal) -> bool:
    limit = second_approval_from()
    return bool(limit) and amount >= limit


def _wallet(user) -> dict:
    return {
        **services.breakdown(user),
        "removable": services.removable(user),
        "lots": WalletLot.objects.filter(user=user)
        .exclude(lot_status="pending")
        .select_related("refund__payment")
        .prefetch_related("top_up_payments")
        .order_by("-created_at")[:50],
        "transactions": WalletTransaction.objects.filter(lot__user=user)
        .select_related("lot", "order", "created_by")
        .order_by("-created_at", "-pk")[:50],
        "waiting": CreditRequest.objects.filter(user=user, decided_at__isnull=True).select_related("requested_by"),
    }


class WalletAdjustInput(serializers.Serializer):
    amount = serializers.DecimalField(  # whole dirhams: a card gateway can't refund or charge less
        max_digits=11, decimal_places=2, help_text="Positive adds; negative takes back promo and goodwill credit"
    )
    note = serializers.CharField(max_length=255, help_text="Why: the customer sees it.")
    expires_on = serializers.DateField(required=False, allow_null=True, help_text="Added credit only")

    def validate_amount(self, value: Decimal) -> Decimal:
        if value == 0:
            raise serializers.ValidationError(_("Enter an amount to add (e.g. 50) or remove (e.g. -50)."))
        return value

    def validate_expires_on(self, value):
        if value is not None and value <= timezone.localdate():  # it would be gone before the customer saw it
            raise serializers.ValidationError(_("Pick a day after today, or leave it empty."))
        return value


def closed(user) -> None:
    """Credit or points for an account that's closed (erased or switched off) could never be used."""
    if not user.is_active:
        raise ApiError("account_closed", _("This customer's account is closed, so nothing can be added to it."), 409)


class CustomerWalletView(StaffView):
    permissions = {"GET": "customers.view", "POST": "wallet.adjust"}

    @extend_schema(responses=CustomerWalletSerializer, tags=["admin"])
    def get(self, request, user_id: int):
        return Response(CustomerWalletSerializer(_wallet(get_object_or_404(User, pk=user_id, is_staff=False))).data)

    @extend_schema(request=WalletAdjustInput, responses=CustomerWalletSerializer, tags=["admin"])
    def post(self, request, user_id: int):
        """Add credit (goodwill, with an optional expiry) or take back promo and goodwill credit. Audited."""
        data = WalletAdjustInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        with transaction.atomic():
            # The customer row is locked, so credit split into pieces sent at once is counted one after the other.
            user = get_object_or_404(User.objects.select_for_update(), pk=user_id, is_staff=False)
            if v["amount"] > 0:
                closed(user)
            # Credit split into small pieces still adds up: what this customer was given, or is waiting for a second
            # person, in the last day counts too.
            since = timezone.now() - timedelta(days=1)
            given = WalletLot.objects.filter(user=user, source="goodwill", created_at__gte=since).aggregate(
                n=Sum("initial_amount")
            )["n"] or Decimal(0)
            waiting = CreditRequest.objects.filter(user=user, decided_at__isnull=True, created_at__gte=since).aggregate(
                n=Sum("amount")
            )["n"] or Decimal(0)
            if v["amount"] > 0 and needs_second_person(v["amount"] + given + waiting):
                asked = CreditRequest.objects.create(
                    user=user,
                    amount=v["amount"],
                    note=v["note"],
                    expires_on=v.get("expires_on"),
                    requested_by=request.user,
                )
                audit(request, "wallet.credit_requested", user, {"amount": str(v["amount"]), "request": asked.pk})
                return Response(CustomerWalletSerializer(_wallet(user)).data, status=202)
            if v["amount"] > 0:
                services.credit(
                    user, "goodwill", v["amount"], expires_on=v.get("expires_on"), note=v["note"], by=request.user
                )
            else:
                services.adjust(user, -v["amount"], v["note"], request.user)
            audit(request, "wallet.adjust", user, {"amount": str(v["amount"]), "note": v["note"]})
        return Response(CustomerWalletSerializer(_wallet(user)).data)


class PayBackInput(serializers.Serializer):
    refund_account_name = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    refund_iban = serializers.CharField(
        max_length=40, required=False, allow_blank=True, default="", help_text="Needed for credit from a cash order"
    )


class PayBackView(StaffView):
    """Pay what's left of a refund or a top-up back to how the customer paid: a refund finance sends like any
    other (card at once, cash orders by bank transfer)."""

    permissions = {"POST": "orders.refund"}

    @extend_schema(request=PayBackInput, responses=CustomerWalletSerializer, tags=["admin"])
    def post(self, request, lot_id: int):
        from orders.views import valid_iban

        lot = get_object_or_404(WalletLot, pk=lot_id)
        data = PayBackInput(data=request.data)
        data.is_valid(raise_exception=True)
        name, typed = " ".join(data.validated_data["refund_account_name"].split()), data.validated_data["refund_iban"]
        iban = valid_iban(typed)
        if typed and not iban:
            raise serializers.ValidationError(
                {"refund_iban": [_("Enter a valid IBAN, like QA58 DOHB 0000 1234 5678 90AB CDEF G.")]}
            )
        refund = services.pay_back(lot, request.user, (name, iban))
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


# ---------------------------------------------------------------- every wallet at once (Customers > Wallets)

SOON = timedelta(days=7)


class WalletHolderSerializer(serializers.Serializer):
    user_id = serializers.IntegerField(source="user")
    first_name = serializers.CharField(source="user__first_name")
    last_name = serializers.CharField(source="user__last_name")
    email = serializers.CharField(source="user__email", allow_null=True)
    phone_number = serializers.CharField(source="user__phone_number", allow_null=True)
    balance = serializers.DecimalField(max_digits=12, decimal_places=3)
    given = serializers.DecimalField(max_digits=12, decimal_places=3, help_text="Promo and goodwill credit")
    own = serializers.DecimalField(max_digits=12, decimal_places=3, help_text="Refunds, top-ups and gift cards")
    expiring = serializers.DecimalField(max_digits=12, decimal_places=3, help_text="Expires within 7 days")
    expiring_on = serializers.DateField(allow_null=True)
    last_activity_at = serializers.DateTimeField(allow_null=True)


class WalletsSummarySerializer(serializers.Serializer):
    held = serializers.DecimalField(max_digits=14, decimal_places=3, help_text="Owed to customers now")
    given = serializers.DecimalField(max_digits=14, decimal_places=3)
    own = serializers.DecimalField(max_digits=14, decimal_places=3)
    customers = serializers.IntegerField(help_text="Customers holding credit")
    expiring = serializers.DecimalField(max_digits=14, decimal_places=3)
    expiring_customers = serializers.IntegerField()
    paybacks_waiting = serializers.DecimalField(max_digits=14, decimal_places=3)
    paybacks_waiting_count = serializers.IntegerField()


class WalletsPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = WalletHolderSerializer(many=True)
    summary = WalletsSummarySerializer(allow_null=True, help_text="Finance only: the shop's totals")


def _holders():
    """One row per customer holding spendable credit: balance, how much PRIMZEE gave, what expires soon."""
    soon = services.today() + SOON
    last = WalletTransaction.objects.filter(lot__user=OuterRef("user")).order_by("-created_at").values("created_at")
    return (
        services.usable()
        .values("user", "user__first_name", "user__last_name", "user__email", "user__phone_number")
        .annotate(
            balance=Sum("balance_amount"),
            given=Sum("balance_amount", filter=Q(source__in=GIVEN), default=Decimal(0)),
            expiring=Sum("balance_amount", filter=Q(expires_on__lte=soon), default=Decimal(0)),
            expiring_on=Min("expires_on", filter=Q(expires_on__lte=soon)),
            last_activity_at=Subquery(last[:1]),
        )
        .annotate(own=F("balance") - F("given"))
    )


def _summary() -> dict:
    soon = Q(expires_on__lte=services.today() + SOON)
    totals = services.usable().aggregate(
        held=Sum("balance_amount", default=Decimal(0)),
        given=Sum("balance_amount", filter=Q(source__in=GIVEN), default=Decimal(0)),
        customers=Count("user", distinct=True),
        expiring=Sum("balance_amount", filter=soon, default=Decimal(0)),
        expiring_customers=Count("user", filter=soon, distinct=True),
    )
    waiting = Refund.objects.filter(
        Q(paid_back_from__isnull=False) | Q(payment__wallet_lot__isnull=False),
        refund_status__in=["requested", "processing"],
    ).aggregate(n=Sum("refund_amount", default=Decimal(0)), count=Count("pk"))
    return {
        **totals,
        "own": totals["held"] - totals["given"],
        "paybacks_waiting": waiting["n"],
        "paybacks_waiting_count": waiting["count"],
    }


SORTS: dict[str, list] = {
    "balance": [F("balance").desc(), "user"],
    "expiring": [F("expiring_on").asc(nulls_last=True), F("balance").desc()],
    "recent": [F("last_activity_at").desc(nulls_last=True), "user"],
}


class WalletsView(StaffView):
    """Customers holding wallet credit, biggest first. The shop's totals (and the CSV) are for finance only."""

    permissions = {"GET": "customers.view"}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("q", str, description="Name, email or phone"),
            OpenApiParameter("source", str, enum=SPEND_ORDER, description="Holds credit from this source"),
            OpenApiParameter("expiring", str, enum=["1"], description="Only credit expiring within 7 days"),
            OpenApiParameter("sort", str, enum=list(SORTS)),
            OpenApiParameter("page", int),
            OpenApiParameter("export", str, enum=["csv"], description="Finance only"),
        ],
        responses=WalletsPage,
    )
    def get(self, request):
        rows = _holders()
        p = request.query_params
        if q := p.get("q", "").strip():
            rows = rows.filter(
                Q(user__first_name__icontains=q)
                | Q(user__last_name__icontains=q)
                | Q(user__email__icontains=q)
                | Q(user__phone_number__contains=phone_part(q))
            )
        if (source := p.get("source")) in SPEND_ORDER:
            rows = rows.filter(user__in=services.usable().filter(source=source).values("user"))
        if p.get("expiring") == "1":
            rows = rows.filter(expiring__gt=0)
        rows = rows.order_by(*SORTS.get(p.get("sort", ""), SORTS["balance"]))
        finance = "reports.finance" in permission_codes(request.user)
        if p.get("export") == "csv":
            if not finance:
                self.permission_denied(request)
            return _csv(
                f"primzee-wallets-{services.today()}",
                ["Customer", "Phone", "Email", "Balance", "Given by PRIMZEE", "Own money", "Expiring in 7 days"],
                [
                    [
                        " ".join(filter(None, [r["user__first_name"], r["user__last_name"]])),
                        r["user__phone_number"] or "",
                        r["user__email"] or "",
                        r["balance"],
                        r["given"],
                        r["own"],
                        r["expiring"],
                    ]
                    for r in rows
                ],
            )
        page = _page(rows, request, self, WalletHolderSerializer)
        page.data["summary"] = WalletsSummarySerializer(_summary()).data if finance else None
        return page


ACTIVITY = {
    "added": Q(entry_type="credited"),
    "spent": Q(entry_type="spent"),
    "back": Q(entry_type__in=["restored", "refunded"]),
    "expired": Q(entry_type="expired"),
    "paid_back": Q(entry_type="withdrawn"),
    "staff": Q(created_by__isnull=False),
}


class WalletActivitySerializer(TransactionSerializer):
    user_id = serializers.IntegerField(source="lot.user_id")
    customer = serializers.SerializerMethodField()

    def get_customer(self, t) -> str:
        u = t.lot.user
        return " ".join(filter(None, [u.first_name, u.last_name])) or u.phone_number or u.email or f"#{u.pk}"


class WalletActivityPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = WalletActivitySerializer(many=True)


class WalletActivityView(StaffView):
    """Every wallet movement across customers, newest first: what staff added or took back, spends, expiries."""

    permissions = {"GET": "customers.view"}

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("kind", str, enum=list(ACTIVITY)),
            OpenApiParameter("customer", int, description="One customer's wallet"),
            OpenApiParameter("page", int),
        ],
        responses=WalletActivityPage,
    )
    def get(self, request):
        rows = WalletTransaction.objects.select_related("lot__user", "order", "created_by").order_by(
            "-created_at", "-pk"
        )
        if kind := ACTIVITY.get(request.query_params.get("kind", "")):
            rows = rows.filter(kind)
        if (customer := request.query_params.get("customer", "")).isdigit():
            rows = rows.filter(lot__user_id=int(customer))
        return _page(rows, request, self, WalletActivitySerializer)


class ApprovalsView(StaffView):
    """Wallet credit waiting for a second person, oldest first."""

    permissions = {"GET": "wallet.adjust"}

    @extend_schema(tags=["admin"], responses=CreditRequestSerializer(many=True))
    def get(self, request):
        rows = CreditRequest.objects.filter(decided_at__isnull=True).select_related("user", "requested_by")
        return Response(CreditRequestSerializer(rows.order_by("created_at"), many=True).data)


class DecideInput(serializers.Serializer):
    approve = serializers.BooleanField()


class DecideView(StaffView):
    """Approve (the credit is added now, as the requester's) or turn it down. Never your own request."""

    permissions = {"POST": "wallet.adjust"}

    @extend_schema(tags=["admin"], request=DecideInput, responses=CreditRequestSerializer)
    def post(self, request, request_id: int):
        from django.db import transaction

        data = DecideInput(data=request.data)
        data.is_valid(raise_exception=True)
        with transaction.atomic():
            asked = get_object_or_404(
                CreditRequest.objects.select_for_update(of=("self",)).select_related("user", "requested_by"),
                pk=request_id,
            )
            if asked.decided_at:
                raise ApiError("already_decided", _("Someone has already decided this one."), 409)
            if asked.requested_by_id == request.user.pk:
                raise ApiError(
                    "needs_second_person",
                    _("You asked for this credit, so someone else must approve it."),
                    409,
                )
            if data.validated_data["approve"]:
                closed(asked.user)
                if asked.expires_on and asked.expires_on <= timezone.localdate():
                    raise ApiError(
                        "expiry_passed",
                        _("This credit's expiry date has passed. Reject it and ask again with a later date."),
                        409,
                    )
            asked.approved, asked.decided_by, asked.decided_at = (
                data.validated_data["approve"],
                request.user,
                timezone.now(),
            )
            asked.save(update_fields=["approved", "decided_by", "decided_at"])
            if asked.approved:
                services.credit(
                    asked.user,
                    "goodwill",
                    asked.amount,
                    expires_on=asked.expires_on,
                    note=asked.note,
                    by=asked.requested_by,
                )
        audit(
            request,
            "wallet.credit_approved" if asked.approved else "wallet.credit_rejected",
            asked.user,
            {"amount": str(asked.amount), "request": asked.pk},
        )
        return Response(CreditRequestSerializer(asked).data)
