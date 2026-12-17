"""PRIMZEE Admin: return requests (returns.*) and refunds (orders.refund)."""

from django.db.models import Count, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_field, inline_serializer
from rest_framework import serializers
from rest_framework.response import Response

from administration.search import phone_part
from administration.staff import StaffView, audit, permission_codes
from core.errors import ApiError
from core.pagination import PagePagination
from payments import services as payments
from payments.models import Refund
from shipping import returns
from shipping.models import ItemCondition, Return


class ReturnRowSerializer(serializers.Serializer):
    return_number = serializers.CharField()
    order_number = serializers.CharField(source="order.order_number")
    customer_phone = serializers.CharField(source="order.customer_phone")
    return_status = serializers.CharField()
    reason_code = serializers.CharField(
        help_text="colour, comfort, wrong_power, damaged, wrong_item, changed_mind, other"
    )
    return_reason = serializers.CharField(help_text="The shopper's own words (may be empty)")
    boxes = serializers.IntegerField()
    requested_at = serializers.DateTimeField()


class ReturnPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = ReturnRowSerializer(many=True)


class ReturnItemSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    sku_code = serializers.CharField(source="order_item.sku_code")
    product_name = serializers.CharField(source="order_item.product_name")
    variant_name = serializers.CharField(source="order_item.variant_name")
    quantity = serializers.IntegerField()
    item_condition = serializers.CharField()


class RefundSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    bank = serializers.SerializerMethodField(help_text="Where a cash order's refund goes: account name and IBAN")
    order_number = serializers.CharField(source="order.order_number", allow_null=True, default=None)
    return_number = serializers.CharField(source="return_request.return_number", allow_null=True, default=None)
    refund_to = serializers.CharField(help_text="original | wallet")
    paid_back = serializers.SerializerMethodField(help_text="Wallet credit (a refund or top-up) paid back")
    payment_method = serializers.CharField(source="payment.payment_method")
    refund_amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    refund_status = serializers.CharField()
    refund_reason = serializers.CharField()
    provider_refund_reference = serializers.CharField()
    created_at = serializers.DateTimeField()
    completed_at = serializers.DateTimeField(allow_null=True)

    @extend_schema_field(
        inline_serializer(
            "RefundBank", {"name": serializers.CharField(), "iban": serializers.CharField()}, allow_null=True
        )
    )
    def get_bank(self, refund) -> dict | None:
        ret = refund.return_request
        # A pay-back of cash credit keeps its own; a return's refund uses the return's.
        own = refund if refund.refund_iban else ret if ret and ret.refund_iban else None
        if own is None:
            return None
        return {"name": own.refund_account_name, "iban": _iban(own.refund_iban, self.context.get("full_iban", True))}

    def get_paid_back(self, refund) -> bool:
        return refund.paid_back_from_id is not None or refund.payment.wallet_lot_id is not None


class ReturnSerializer(ReturnRowSerializer):
    items = ReturnItemSerializer(many=True)
    refunds = RefundSerializer(many=True)
    resolved_at = serializers.DateTimeField(allow_null=True)
    collect_on = serializers.DateField(allow_null=True, help_text="The day staff collect the boxes")
    refund_account_name = serializers.CharField(help_text="A cash order's refund: the bank account's name")
    refund_iban = serializers.CharField(help_text="…and its IBAN; erased once the transfer is confirmed")


def _iban(iban: str, full: bool) -> str:
    """Whole for the people who pay refunds (orders.refund); else its last four, enough to match a call (round 4)."""
    return iban if full or not iban else f"•••• {iban[-4:]}"


def _detail(number: str, request) -> Response:
    ret = get_object_or_404(
        Return.objects.select_related("order")
        .prefetch_related("items__order_item", "refunds__payment", "refunds__order")
        .annotate(boxes=Sum("items__quantity")),
        return_number=number,
    )
    full = "orders.refund" in permission_codes(request.user)
    data = ReturnSerializer(ret, context={"full_iban": full}).data
    data["refund_iban"] = _iban(data["refund_iban"], full)
    return Response(data)


class ReturnsView(StaffView):
    permissions = {"GET": "returns.view"}

    @extend_schema(
        tags=["admin"],
        operation_id="admin_returns_list",
        parameters=[OpenApiParameter("status", str), OpenApiParameter("q", str), OpenApiParameter("page", int)],
        responses=ReturnPage,
    )
    def get(self, request):
        rows = Return.objects.select_related("order").annotate(boxes=Sum("items__quantity")).order_by("-requested_at")
        if status := request.query_params.get("status"):
            rows = rows.filter(return_status=status)
        if q := request.query_params.get("q", "").strip():
            rows = rows.filter(
                Q(return_number__icontains=q)
                | Q(order__order_number__icontains=q)
                | Q(order__customer_phone__contains=phone_part(q))
            )
        pager = PagePagination()
        return pager.get_paginated_response(
            ReturnRowSerializer(pager.paginate_queryset(rows, request, view=self), many=True).data
        )


class ReturnCounts(StaffView):
    permissions = {"GET": "returns.view"}

    @extend_schema(tags=["admin"], responses={200: {"type": "object", "additionalProperties": {"type": "integer"}}})
    def get(self, request):
        return Response(
            dict(Return.objects.values_list("return_status").annotate(n=Count("pk")).values_list("return_status", "n"))
        )


class ReturnView(StaffView):
    permissions = {"GET": "returns.view"}

    @extend_schema(responses=ReturnSerializer, tags=["admin"])
    def get(self, request, return_number: str):
        return _detail(return_number, request)


class ConditionInput(serializers.Serializer):
    id = serializers.IntegerField()
    item_condition = serializers.ChoiceField(ItemCondition.choices)


class ReceiveInput(serializers.Serializer):
    items = serializers.ListField(child=ConditionInput(), min_length=1, max_length=100)


class CollectInput(serializers.Serializer):
    collect_on = serializers.DateField(required=False, allow_null=True, help_text="The day staff collect the boxes")

    def validate_collect_on(self, day):
        from shipping.delivery import DOHA

        if day and day < timezone.now().astimezone(DOHA).date():  # the shopper is shown this day (round 4)
            raise serializers.ValidationError(_("Pick today or a later day."))
        return day


class RejectInput(serializers.Serializer):
    reason = serializers.CharField(max_length=255, help_text="Kept in the audit log; the customer gets an email")


class _ReturnAction(StaffView):
    """POST, returns the return. Subclasses name the step and its permission."""

    action = ""
    form: type[serializers.Serializer] | None = None

    def post(self, request, return_number: str):
        ret = get_object_or_404(Return.objects.select_related("order"), return_number=return_number)
        data: dict = {}
        if self.form:
            parsed = self.form(data=request.data)
            parsed.is_valid(raise_exception=True)
            data = parsed.validated_data
        if self.action == "approve":
            returns.approve(ret, data.get("collect_on"))
        elif self.action == "collect":
            returns.collect_on(ret, data.get("collect_on"))
        elif self.action == "reject":
            returns.reject(ret)
        elif self.action == "receive":
            returns.receive(ret, {i["id"]: i["item_condition"] for i in data["items"]}, by=request.user)
        else:
            from administration.wallet import needs_second_person

            for made in returns.refund(ret, by=request.user):
                if not needs_second_person(made.refund_amount):  # a large one waits in Refunds for a colleague
                    payments.issue_refund(made)
        audit(request, f"return.{self.action}", ret, request.data or None)
        return _detail(return_number, request)


class ApproveView(_ReturnAction):
    """Tell the customer the return is accepted, with the day the boxes are collected if it's known."""

    permissions, action, form = {"POST": "returns.update"}, "approve", CollectInput

    @extend_schema(request=CollectInput, responses=ReturnSerializer, tags=["admin"])
    def post(self, request, return_number: str):
        return super().post(request, return_number)


class CollectOnView(_ReturnAction):
    """Set or change the collection day of an approved return (the shopper sees it on the order)."""

    permissions, action, form = {"POST": "returns.update"}, "collect", CollectInput

    @extend_schema(request=CollectInput, responses=ReturnSerializer, tags=["admin"])
    def post(self, request, return_number: str):
        return super().post(request, return_number)


class RejectView(_ReturnAction):
    permissions, action, form = {"POST": "returns.update"}, "reject", RejectInput

    @extend_schema(request=RejectInput, responses=ReturnSerializer, tags=["admin"])
    def post(self, request, return_number: str):
        return super().post(request, return_number)


class ReceiveView(_ReturnAction):
    """The boxes arrived: record each line's condition; unopened ones go back on the shelf."""

    permissions, action, form = {"POST": "returns.update"}, "receive", ReceiveInput

    @extend_schema(request=ReceiveInput, responses=ReturnSerializer, tags=["admin"])
    def post(self, request, return_number: str):
        return super().post(request, return_number)


class RefundView(_ReturnAction):
    """Refund the returned boxes: card payments at once, cash on delivery by bank transfer."""

    permissions, action = {"POST": "orders.refund"}, "refund"

    @extend_schema(request=None, responses=ReturnSerializer, tags=["admin"])
    def post(self, request, return_number: str):
        return super().post(request, return_number)


class RefundsView(StaffView):
    """Refunds finance still has to complete, then the last 100 done."""

    permissions = {"GET": "orders.refund"}

    @extend_schema(responses=RefundSerializer(many=True), tags=["admin"], parameters=[OpenApiParameter("status", str)])
    def get(self, request):
        rows = Refund.objects.select_related("order", "payment", "return_request").order_by("-created_at")
        if status := request.query_params.get("status"):
            rows = rows.filter(refund_status=status)
        return Response(RefundSerializer(rows[:200], many=True).data)


class ConfirmInput(serializers.Serializer):
    provider_refund_reference = serializers.CharField(max_length=100, help_text="Bank transfer or gateway reference")


class RefundActionView(StaffView):
    permissions = {"POST": "orders.refund"}
    action = ""

    def post(self, request, refund_id: int):
        refund = get_object_or_404(Refund.objects.select_related("payment", "order", "return_request"), pk=refund_id)
        from administration.wallet import needs_second_person

        if needs_second_person(refund.refund_amount) and refund.requested_by_user_id == request.user.pk:
            raise ApiError(
                "needs_second_person",
                _("You asked for this refund, and it's large enough to need a second person. Ask a colleague."),
                409,
            )
        if self.action == "issue":
            payments.issue_refund(refund)
        else:
            data = ConfirmInput(data=request.data)
            data.is_valid(raise_exception=True)
            payments.confirm_refund(refund, data.validated_data["provider_refund_reference"])
            if (ret := refund.return_request) and ret.refund_iban:  # paid: the bank details aren't kept
                ret.refund_account_name = ret.refund_iban = ""
                ret.save(update_fields=["refund_account_name", "refund_iban"])
            if refund.refund_iban:
                refund.refund_account_name = refund.refund_iban = ""
                refund.save(update_fields=["refund_account_name", "refund_iban"])
        audit(request, f"refund.{self.action}", refund, request.data or None)
        return Response(RefundSerializer(refund).data)


class IssueRefundView(RefundActionView):
    """Send it: through the gateway for card payments; marks cash refunds as awaiting the transfer."""

    action = "issue"

    @extend_schema(request=None, responses=RefundSerializer, tags=["admin"])
    def post(self, request, refund_id: int):
        return super().post(request, refund_id)


class ConfirmRefundView(RefundActionView):
    """The money has gone (e.g. bank transfer for cash on delivery): record its reference."""

    action = "confirm"

    @extend_schema(request=ConfirmInput, responses=RefundSerializer, tags=["admin"])
    def post(self, request, refund_id: int):
        return super().post(request, refund_id)
