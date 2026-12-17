"""PRIMZEE Admin: customers (and their data requests), staff and roles, the audit log."""

from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Count, F, Max, OuterRef, Q, Subquery, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration import store_settings
from administration.dashboard import SOLD
from administration.models import AuditLog
from administration.reports import _csv
from administration.search import phone_part
from administration.staff import StaffView, audit, permission_codes
from core.errors import ApiError
from core.i18n import localized
from core.pagination import PagePagination
from core.parsers import query_int
from identity import services as identity
from identity.account import erase, export
from identity.models import Role, User
from identity.permissions import PERMISSIONS
from shopping import rewards
from wallet.services import usable


def _page(rows, request, view, serializer):
    pager = PagePagination()
    return pager.get_paginated_response(serializer(pager.paginate_queryset(rows, request, view=view), many=True).data)


# ---------------------------------------------------------------- customers


class CustomerRowSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    first_name = serializers.CharField()
    last_name = serializers.CharField()
    email = serializers.CharField(allow_null=True)
    phone_number = serializers.CharField(allow_null=True)
    is_active = serializers.BooleanField()
    order_count = serializers.IntegerField()
    spent = serializers.DecimalField(max_digits=14, decimal_places=3, allow_null=True)
    wallet_balance = serializers.DecimalField(
        max_digits=12, decimal_places=3, allow_null=True, help_text="Spendable wallet credit; null when none"
    )
    last_order_at = serializers.DateTimeField(allow_null=True)
    created_at = serializers.DateTimeField()


CUSTOMER_FIELDS = [
    "id",
    "first_name",
    "last_name",
    "email",
    "phone_number",
    "is_active",
    "order_count",
    "spent",
    "wallet_balance",
    "last_order_at",
    "created_at",
]


class CustomerPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = CustomerRowSerializer(many=True)


class CustomerMessageSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    topic_label = serializers.CharField()
    message_status = serializers.CharField()
    created_at = serializers.DateTimeField()


class CustomerOrderSerializer(serializers.Serializer):
    order_number = serializers.CharField()
    order_status = serializers.CharField()
    total_amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    placed_at = serializers.DateTimeField()


class CustomerSerializer(CustomerRowSerializer):
    preferred_language = serializers.CharField()
    marketing_opt_in_at = serializers.DateTimeField(allow_null=True)
    phone_verified_at = serializers.DateTimeField(allow_null=True)
    sign_in_methods = serializers.ListField(child=serializers.CharField())
    addresses = serializers.ListField(child=serializers.DictField())
    prescriptions = serializers.ListField(
        child=serializers.DictField(),
        help_text="The values only for staff who may open prescriptions (each look logged)",
    )
    reorder_plans = serializers.ListField(child=serializers.DictField())
    points_balance = serializers.IntegerField()
    points_value = serializers.DecimalField(max_digits=12, decimal_places=3, help_text="What they're worth (QAR)")
    points_on_the_way = serializers.IntegerField(help_text="From delivered orders that can still be returned")
    points_expire_on = serializers.DateField(allow_null=True, help_text="Unless they order before then")
    reward_tier = serializers.CharField(allow_null=True)
    points_history = serializers.ListField(child=serializers.DictField())
    orders = CustomerOrderSerializer(many=True)
    messages = CustomerMessageSerializer(many=True, help_text="Their latest contact messages")


def _customers():
    sold = Q(orders__order_status__in=SOLD)
    wallet = usable().filter(user=OuterRef("pk")).values("user").annotate(n=Sum("balance_amount")).values("n")
    return User.objects.filter(is_staff=False).annotate(
        order_count=Count("orders", distinct=True),
        spent=Sum("orders__total_amount", filter=sold),
        last_order_at=Max("orders__placed_at"),
        wallet_balance=Subquery(wallet[:1]),  # a subquery, so the order joins don't multiply it
    )


def _customer(request, user_id: int) -> dict:
    user = get_object_or_404(_customers(), pk=user_id)
    methods = list(user.identities.values_list("provider", flat=True))
    # Prescriptions are health data: only staff who may open them see the values, and each look is logged.
    rx = user.prescriptions.order_by("-pk")
    if "prescriptions.check" in permission_codes(request.user):
        prescriptions = list(
            rx.values("profile_name", "right_sphere", "left_sphere", "prescriber_name", "expires_on", "created_at")
        )
        if prescriptions:
            audit(request, "prescription.opened", user)
    else:
        prescriptions = list(rx.values("created_at"))
    return {
        **{f: getattr(user, f) for f in CUSTOMER_FIELDS},
        "preferred_language": user.preferred_language,
        "marketing_opt_in_at": user.marketing_opt_in_at,
        "phone_verified_at": user.phone_verified_at,
        "sign_in_methods": methods + (["whatsapp"] if user.phone_verified_at else []),
        "addresses": list(
            user.addresses.values(
                "recipient_name", "phone_number", "city", "zone_number", "street_number", "building_number"
            )
        ),
        "prescriptions": prescriptions,
        "reorder_plans": list(
            user.reorder_plans.exclude(plan_status="cancelled").values("interval_days", "next_due_on", "plan_status")
        ),
        "points_balance": rewards.balance(user),
        "points_value": max(0, rewards.balance(user)) * Decimal(str(store_settings.get("point_value"))),
        "points_on_the_way": sum(row["points"] for row in rewards.pending(user)),
        "points_expire_on": rewards.expires_on(user),
        "reward_tier": getattr(rewards.standing(user).tier, "tier_name", None),
        "points_history": list(
            user.points_entries.order_by("-created_at", "-pk").values("points", "entry_type", "note", "created_at")[:20]
        ),
        "orders": list(user.orders.order_by("-placed_at")[:20]),
        "messages": list(
            user.contact_messages.order_by("-created_at").values("id", "topic_label", "message_status", "created_at")[
                :10
            ]
        ),
    }


def _lapsed() -> Q:
    return Q(order_count__gt=0, last_order_at__lt=timezone.now() - timedelta(days=90))


SEGMENTS = {  # saved under a name with Saved views, these are the shop's customer segments
    "lapsed": _lapsed,  # bought before, nothing for 90 days
    "new": lambda: Q(order_count=1, last_order_at__gte=timezone.now() - timedelta(days=30)),
    "loyal": lambda: Q(order_count__gte=3),
    "never_ordered": lambda: Q(order_count=0),
    "has_credit": lambda: Q(wallet_balance__gt=0),
}
ORDERING = {"spent": F("spent").desc(nulls_last=True), "last_order": F("last_order_at").desc(nulls_last=True)}


class CustomersView(StaffView):
    permissions = {"GET": "customers.view"}

    @extend_schema(
        tags=["admin"],
        operation_id="admin_customers_list",
        parameters=[
            OpenApiParameter("q", str, description="Name, email or phone"),
            OpenApiParameter("segment", str, enum=list(SEGMENTS)),
            OpenApiParameter("min_spent", int, description="Spent at least this much (QAR)"),
            OpenApiParameter("marketing", str, enum=["1"], description="Only those who agreed to marketing"),
            OpenApiParameter("ordering", str, enum=list(ORDERING)),
            OpenApiParameter("export", str, enum=["csv"], description="The whole list as CSV (logged)"),
            OpenApiParameter("page", int),
        ],
        responses=CustomerPage,
    )
    def get(self, request):
        p = request.query_params
        rows = _customers().order_by(ORDERING.get(p.get("ordering", ""), "-created_at"), "-pk")
        if q := p.get("q", "").strip():
            rows = rows.filter(
                Q(first_name__icontains=q)
                | Q(last_name__icontains=q)
                | Q(email__icontains=q)
                | Q(phone_number__contains=phone_part(q))
            )
        if segment := SEGMENTS.get(p.get("segment", "")):
            rows = rows.filter(segment())
        if (spent := p.get("min_spent", "")).isdigit():
            rows = rows.filter(spent__gte=int(spent))
        if p.get("marketing") == "1":
            rows = rows.filter(marketing_opt_in_at__isnull=False)
        if p.get("export") == "csv":
            audit(request, "customer.list_export", request.user, {"query": p.urlencode()})
            return _csv(
                "primzee-customers",
                ["Name", "Email", "Phone", "Orders", "Spent", "Last order", "Wallet", "Marketing", "Language"],
                [
                    [
                        " ".join(filter(None, [u.first_name, u.last_name])),
                        u.email or "",
                        u.phone_number or "",
                        u.order_count,
                        u.spent or 0,
                        timezone.localdate(u.last_order_at) if u.last_order_at else "",  # Doha's day
                        u.wallet_balance or 0,
                        "yes" if u.marketing_opt_in_at else "no",
                        u.preferred_language,
                    ]
                    for u in rows[:50000]
                ],
            )
        return _page(rows, request, self, CustomerRowSerializer)


class CustomerEdit(serializers.Serializer):
    first_name = serializers.CharField(max_length=80, allow_blank=True)
    last_name = serializers.CharField(max_length=80, allow_blank=True)
    preferred_language = serializers.ChoiceField(["en", "ar"])
    is_active = serializers.BooleanField(help_text="Off: can't sign in or order with this account")


class CustomerView(StaffView):
    permissions = {"GET": "customers.view", "PUT": "customers.update"}

    @extend_schema(responses=CustomerSerializer, tags=["admin"])
    def get(self, request, user_id: int):
        return Response(CustomerSerializer(_customer(request, user_id)).data)

    @extend_schema(request=CustomerEdit, responses=CustomerSerializer, tags=["admin"])
    def put(self, request, user_id: int):
        user = get_object_or_404(User, pk=user_id, is_staff=False)
        data = CustomerEdit(data=request.data)
        data.is_valid(raise_exception=True)
        for field, value in data.validated_data.items():
            setattr(user, field, value)
        user.save()
        if not user.is_active:
            identity.revoke_sessions(user)
        audit(request, "customer.update", user, data.validated_data)
        return Response(CustomerSerializer(_customer(request, user_id)).data)


class PointsInput(serializers.Serializer):
    points = serializers.IntegerField(min_value=-100_000, max_value=100_000)
    note = serializers.CharField(max_length=255, help_text="Why: the customer sees it in their history.")

    def validate_points(self, value: int) -> int:
        if value == 0:
            raise serializers.ValidationError(_("Enter points to add (e.g. 200) or take away (e.g. -200)."))
        return value


class CustomerPointsView(StaffView):
    """Add or take away points by hand (goodwill, corrections), with a reason. Audited."""

    permissions = {"POST": "customers.update"}

    @extend_schema(request=PointsInput, responses=CustomerSerializer, tags=["admin"])
    def post(self, request, user_id: int):
        from administration.wallet import closed
        from shopping import rewards
        from shopping.models import PointsEntry

        user = get_object_or_404(User, pk=user_id, is_staff=False)
        data = PointsInput(data=request.data)
        data.is_valid(raise_exception=True)
        points = data.validated_data["points"]
        with transaction.atomic():
            User.objects.select_for_update().filter(pk=user.pk).first()  # two at once: the balance is read in turn
            if points > 0:
                closed(user)
            elif (have := rewards.balance(user)) + points < 0:  # a negative balance would be owed on the next order
                raise ApiError(
                    "not_enough_points",
                    _("They have %(n)s points, so you can take away up to %(n)s.") % {"n": have},
                    fields={"points": ["too_many"]},
                )
            entry = PointsEntry.objects.create(
                user=user, entry_type="adjusted", created_by=request.user, **data.validated_data
            )
        audit(request, "customer.points", user, {"points": entry.points, "note": entry.note})
        return Response(CustomerSerializer(_customer(request, user_id)).data)


class CustomerExportView(StaffView):
    """Answer an access request (PDPPL): everything held about the customer, as JSON to send them."""

    permissions = {"POST": "customers.update"}

    @extend_schema(request=None, responses={200: dict}, tags=["admin"])
    def post(self, request, user_id: int):
        user = get_object_or_404(User, pk=user_id, is_staff=False)
        audit(request, "customer.export", user)
        return Response(export(user))


class CustomerEraseView(StaffView):
    """Answer an erasure request (PDPPL): personal data goes; orders stay for the accounts, anonymously."""

    permissions = {"POST": "customers.update"}

    @extend_schema(request=None, responses={204: None}, tags=["admin"])
    def post(self, request, user_id: int):
        user = get_object_or_404(User, pk=user_id, is_staff=False)
        audit(request, "customer.erase", user)
        erase(user)
        return Response(status=204)


# ---------------------------------------------------------------- staff and roles


class RoleSerializer(serializers.Serializer):
    role_code = serializers.CharField()
    role_name = serializers.CharField()
    permissions = serializers.ListField(child=serializers.CharField())


class PermissionSerializer(serializers.Serializer):
    code = serializers.CharField()
    description = serializers.CharField()


class RolesSerializer(serializers.Serializer):
    roles = RoleSerializer(many=True)
    permissions = PermissionSerializer(many=True)


class RolesView(StaffView):
    """Roles are defined in code (identity/permissions.py); here they're listed so staff can be given them."""

    permissions = {"GET": "staff.manage"}

    @extend_schema(responses=RolesSerializer, tags=["admin"])
    def get(self, request):
        roles = Role.objects.prefetch_related("permissions").order_by("role_name")
        return Response(
            {
                "roles": [
                    {
                        "role_code": r.role_code,
                        "role_name": r.role_name,
                        "permissions": sorted(p.permission_code for p in r.permissions.all()),
                    }
                    for r in roles
                ],
                "permissions": [{"code": code, "description": text} for code, text in PERMISSIONS.items()],
            }
        )


class StaffSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    email = serializers.EmailField()
    first_name = serializers.CharField(max_length=80, allow_blank=True, required=False, default="")
    last_name = serializers.CharField(max_length=80, allow_blank=True, required=False, default="")
    roles = serializers.ListField(child=serializers.CharField(), min_length=1, help_text="role codes")
    is_active = serializers.BooleanField(default=True)
    last_login = serializers.DateTimeField(read_only=True, allow_null=True)
    has_password = serializers.BooleanField(read_only=True, help_text="False: added before passwords were set here")
    must_change_password = serializers.BooleanField(read_only=True, help_text="Will choose their own at next sign-in")
    two_step_on = serializers.BooleanField(read_only=True, help_text="Signs in with an authenticator code too")
    password = serializers.CharField(
        write_only=True, required=False, max_length=128, trim_whitespace=False, help_text="Adding someone: theirs"
    )
    choose_own = serializers.BooleanField(
        write_only=True, default=True, help_text="Adding someone: they choose their own password at first sign-in"
    )

    def validate_roles(self, codes: list[str]) -> list[str]:
        if unknown := set(codes) - set(Role.objects.values_list("role_code", flat=True)):
            raise serializers.ValidationError(_("Unknown role: %(roles)s.") % {"roles": ", ".join(sorted(unknown))})
        return codes


def _staff_row(user: User) -> dict:
    return {
        "id": user.pk,
        "email": user.email,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "roles": [r.role_code for r in user.roles.all()],
        "is_active": user.is_active,
        "last_login": user.last_login,
        "has_password": user.has_usable_password(),
        "must_change_password": user.must_change_password,
        "two_step_on": bool(user.totp_enabled_at),
    }


class StaffListView(StaffView):
    permissions = {"GET": "staff.manage", "POST": "staff.manage"}

    @extend_schema(responses=StaffSerializer(many=True), tags=["admin"])
    def get(self, request):
        # Removed staff have no roles left: off the list, but still named in the Activity log.
        users = User.objects.filter(is_staff=True, roles__isnull=False).distinct().prefetch_related("roles")
        users = users.order_by("email")
        return Response(StaffSerializer([_staff_row(u) for u in users], many=True).data)

    @extend_schema(request=StaffSerializer, responses={201: StaffSerializer}, tags=["admin"])
    def post(self, request):
        """Add someone with a password you give them yourself (no email is sent); with `choose_own` they pick
        their own at their first sign-in."""
        data = StaffSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if not v.get("password"):
            raise ApiError(
                "password_required",
                _("Set a password for them to sign in with."),
                fields={"password": ["required"]},
            )
        user = User.objects.filter(email=v["email"].lower()).first()
        if user and not (user.is_staff and not user.roles.exists()):  # someone removed earlier can come back
            raise ApiError(
                "email_taken", _("Someone already has an account with this email."), fields={"email": ["taken"]}
            )
        with transaction.atomic():
            if user:
                user.first_name, user.last_name, user.is_active = v["first_name"], v["last_name"], v["is_active"]
                user.save(update_fields=["first_name", "last_name", "is_active", "updated_at"])
            else:
                user = User.objects.create_user(
                    email=v["email"],
                    first_name=v["first_name"],
                    last_name=v["last_name"],
                    is_staff=True,
                    is_active=v["is_active"],
                )
            user.roles.set(Role.objects.filter(role_code__in=v["roles"]))
            identity.set_staff_password(user, v["password"], must_change=v["choose_own"])
        audit(request, "staff.add", user, {"email": user.email, "roles": v["roles"], "choose_own": v["choose_own"]})
        return Response(StaffSerializer(_staff_row(user)).data, status=201)


class StaffMemberView(StaffView):
    permissions = {"PUT": "staff.manage", "DELETE": "staff.manage"}

    @extend_schema(responses={204: None}, tags=["admin"])
    def delete(self, request, user_id: int):
        """Remove from staff: no roles, signed out everywhere, can't sign in. The Activity log keeps their name."""
        user = get_object_or_404(User, pk=user_id, is_staff=True)
        if user.pk == request.user.pk:
            raise ApiError("locks_you_out", _("You can't remove yourself. Ask another owner to do it."), 409)
        with transaction.atomic():
            user.roles.clear()
            user.is_active = False
            user.save(update_fields=["is_active", "updated_at"])
            identity.revoke_sessions(user)
        audit(request, "staff.remove", user, {"email": user.email})
        return Response(status=204)

    @extend_schema(request=StaffSerializer, responses=StaffSerializer, tags=["admin"])
    def put(self, request, user_id: int):
        user = get_object_or_404(User, pk=user_id, is_staff=True)
        data = StaffSerializer(data={**request.data, "email": user.email})  # the sign-in email doesn't change here
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if user.pk == request.user.pk and (not v["is_active"] or "staff.manage" not in _codes(v["roles"])):
            raise ApiError("locks_you_out", _("You can't remove your own access to staff management."), 409)
        with transaction.atomic():
            user.first_name, user.last_name, user.is_active = v["first_name"], v["last_name"], v["is_active"]
            user.save(update_fields=["first_name", "last_name", "is_active", "updated_at"])
            user.roles.set(Role.objects.filter(role_code__in=v["roles"]))
            if not user.is_active:
                identity.revoke_sessions(user)
        audit(request, "staff.update", user, {"roles": v["roles"], "is_active": v["is_active"]})
        return Response(StaffSerializer(_staff_row(user)).data)


def _codes(role_codes: list[str]) -> set[str]:
    return set(Role.objects.filter(role_code__in=role_codes).values_list("permissions__permission_code", flat=True))


class StaffPasswordInput(serializers.Serializer):
    password = serializers.CharField(max_length=128, trim_whitespace=False)
    choose_own = serializers.BooleanField(default=True, help_text="They choose their own at next sign-in")


class StaffPasswordView(StaffView):
    """An owner sets a new password for someone (forgotten, or to lock a device out). They're signed out
    everywhere; give them the new one yourself. Your own: change it from your account menu."""

    permissions = {"POST": "staff.manage"}

    @extend_schema(request=StaffPasswordInput, responses={204: None}, tags=["admin"])
    def post(self, request, user_id: int):
        user = get_object_or_404(User, pk=user_id, is_staff=True, roles__isnull=False)
        if user.pk == request.user.pk:
            raise ApiError(
                "use_change_password", _("Change your own password from your account menu, with your current one."), 409
            )
        data = StaffPasswordInput(data=request.data)
        data.is_valid(raise_exception=True)
        identity.set_staff_password(
            user, data.validated_data["password"], must_change=data.validated_data["choose_own"]
        )
        audit(request, "staff.password_set", user, {"choose_own": data.validated_data["choose_own"]})
        return Response(status=204)


class StaffTwoStepView(StaffView):
    """An owner switches someone's two-step sign-in off (a lost phone): they sign in with their password and set it
    up again (at once, if the shop requires it)."""

    permissions = {"DELETE": "staff.manage"}

    @extend_schema(responses={204: None}, tags=["admin"])
    def delete(self, request, user_id: int):
        user = get_object_or_404(User, pk=user_id, is_staff=True, roles__isnull=False)
        if user.pk == request.user.pk:  # an open session alone must not strip it: your own needs a code
            raise ApiError(
                "use_two_step_off", _("Switch your own two-step off from your account menu, with a code."), 409
            )
        user.totp_secret, user.totp_enabled_at, user.totp_last_step, user.totp_recovery = "", None, None, []
        user.save(update_fields=["totp_secret", "totp_enabled_at", "totp_last_step", "totp_recovery"])
        identity.revoke_sessions(user, None)  # whoever has the phone is signed out too
        audit(request, "staff.two_step_reset", user)
        return Response(status=204)


# ---------------------------------------------------------------- audit log


class AuditRowSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    created_at = serializers.DateTimeField()
    actor = serializers.EmailField(source="actor_user.email", allow_null=True, default=None)
    actor_name = serializers.SerializerMethodField()
    action_code = serializers.CharField()
    entity_type = serializers.CharField()
    entity_id = serializers.IntegerField(allow_null=True)
    target = serializers.SerializerMethodField(help_text="What was changed, in words: an order number, a product name…")
    link_kind = serializers.SerializerMethodField(help_text="What the admin can open (as in admin/search), or empty")
    link_key = serializers.SerializerMethodField()
    change_set = serializers.JSONField(allow_null=True)
    ip_address = serializers.CharField(allow_null=True)

    def get_actor_name(self, row) -> str:
        u = row.actor_user
        return " ".join(filter(None, [u.first_name, u.last_name])) if u else ""

    def _t(self, row) -> tuple[str, str, str]:
        return self.context["targets"].get(row.pk, ("", "", ""))

    def get_target(self, row) -> str:
        return self._t(row)[0]

    def get_link_kind(self, row) -> str:
        return self._t(row)[1]

    def get_link_key(self, row) -> str:
        return self._t(row)[2]


def _person(u) -> str:
    return " ".join(filter(None, [u.first_name, u.last_name])) or u.email or u.phone_number or f"#{u.pk}"


def _targets(rows: list[AuditLog]) -> dict[int, tuple[str, str, str]]:
    """(words, link kind, link key) per audit row: one query per kind of record on the page, not one per row."""
    from administration import store_settings
    from catalog.models import AttributeOption, Brand, Category, Product, ProductVariant, Sku
    from content.models import Page
    from engagement.models import Banner, ContactMessage, ProductQuestion, ProductReview
    from inventory.models import (
        InventoryLot,
        PurchaseOrder,
        Shelf,
        StockCount,
        StockTransfer,
        SupplierPrice,
        Warehouse,
    )
    from optical.models import LabJob, Laboratory, LensExtra, LensPackage
    from orders.models import Order
    from payments.models import GiftCard, Refund
    from shipping.models import DeliverySlot, PickupPoint, Return, ShippingMethod
    from shopping.models import Coupon, Promotion, RewardTier
    from tryon.models import VtoAsset, VtoCatalogPublication
    from wallet.models import WalletLot

    ids: dict[str, set[int]] = {}
    for r in rows:
        if r.entity_id is not None:
            ids.setdefault(r.entity_type, set()).add(r.entity_id)

    def load(model, *related: str) -> dict:
        wanted = ids.get(model._meta.db_table)
        return model.objects.select_related(*related).in_bulk(wanted) if wanted else {}

    shade = lambda v: f"{localized(v.product, 'product_name')} · {localized(v, 'variant_name')}"  # noqa: E731
    found: dict[str, tuple] = {
        "orders": (load(Order), lambda o: (o.order_number, "order", o.order_number)),
        "lab_jobs": (  # the order's number only: never the prescription itself
            load(LabJob, "order_item__order"),
            lambda j: (j.order_item.order.order_number, "lab_job", j.pk),
        ),
        "lens_packages": (load(LensPackage), lambda p: (localized(p, "package_name"), "lenses", p.pk)),
        "lens_extras": (load(LensExtra), lambda e: (localized(e, "extra_name"), "lenses", e.pk)),
        "laboratories": (load(Laboratory), lambda lab: (lab.lab_name, "lenses", lab.pk)),
        "returns": (load(Return), lambda r: (r.return_number, "return", r.return_number)),
        "refunds": (
            load(Refund, "order"),
            lambda f: (f.order.order_number, "order", f.order.order_number) if f.order else (f"#{f.pk}", "", ""),
        ),
        "products": (load(Product), lambda p: (localized(p, "product_name"), "product", p.pk)),
        "product_variants": (load(ProductVariant, "product"), lambda v: (shade(v), "product", v.product_id)),
        "skus": (
            load(Sku, "variant__product"),
            lambda k: (f"{shade(k.variant)} · {k.sku_code}", "product", k.variant.product_id),
        ),
        "categories": (load(Category), lambda c: (localized(c, "category_name"), "category", c.pk)),
        "brands": (load(Brand), lambda b: (b.brand_name, "brand", b.pk)),
        "attribute_options": (
            load(AttributeOption, "attribute"),
            lambda o: (localized(o, "option_label"), "option", o.attribute.attribute_code),
        ),
        "promotions": (load(Promotion), lambda p: (p.promotion_name, "promotion", p.pk)),
        "coupons": (load(Coupon), lambda c: (c.coupon_code, "promotion", c.promotion_id)),
        "banners": (load(Banner), lambda b: (localized(b, "banner_title"), "banner", b.pk)),
        "pages": (load(Page), lambda p: (localized(p, "title"), "page", p.slug)),
        "users": (load(User), lambda u: (_person(u), "staff" if u.is_staff else "customer", u.pk)),
        "shipping_methods": (load(ShippingMethod), lambda m: (localized(m, "method_name"), "delivery", m.pk)),
        "pickup_points": (load(PickupPoint), lambda p: (localized(p, "point_name"), "delivery", p.pk)),
        "delivery_slots": (load(DeliverySlot), lambda s: (localized(s, "slot_label"), "delivery", s.pk)),
        "reward_tiers": (load(RewardTier), lambda t: (localized(t, "tier_name"), "reward_level", t.pk)),
        "vto_assets": (load(VtoAsset, "variant__product"), lambda a: (shade(a.variant), "tryon", a.pk)),
        "vto_catalog_publications": (
            load(VtoCatalogPublication),
            lambda p: (_("version %(n)s") % {"n": p.catalog_version}, "tryon", p.pk),
        ),
        "gift_cards": (load(GiftCard), lambda c: (f"…{c.code[-4:]}", "gift_card", c.code[-4:])),
        "wallet_lots": (load(WalletLot, "user"), lambda w: (_person(w.user), "customer", w.user_id)),
        "product_reviews": (
            load(ProductReview, "product"),
            lambda r: (localized(r.product, "product_name"), "review", r.pk),
        ),
        "product_questions": (
            load(ProductQuestion, "product"),
            lambda q: (localized(q.product, "product_name"), "question", q.pk),
        ),
        "inventory_lots": (load(InventoryLot), lambda lot: (lot.lot_number, "batch", lot.pk)),
        "contact_messages": (load(ContactMessage), lambda m: (m.name or m.topic_label, "message", m.pk)),
        "purchase_orders": (
            load(PurchaseOrder, "supplier"),
            lambda po: (f"{po.number} · {po.supplier.name}", "purchase_order", po.pk),
        ),
        "stock_counts": (load(StockCount), lambda c: (c.number, "stock_count", c.pk)),
        "warehouses": (load(Warehouse), lambda w: (w.warehouse_name, "warehouse", w.pk)),
        "shelves": (
            load(Shelf, "warehouse"),
            lambda s: (f"{s.code} · {s.warehouse.warehouse_name}", "warehouse", s.warehouse_id),
        ),
        "stock_transfers": (load(StockTransfer), lambda t: (t.number, "transfer", t.pk)),
        "supplier_prices": (
            load(SupplierPrice, "supplier", "product"),
            lambda p: (f"{p.supplier.name} · {localized(p.product, 'product_name')}", "supplier_price", p.pk),
        ),
    }
    out: dict[int, tuple[str, str, str]] = {}
    for r in rows:
        cs = r.change_set if isinstance(r.change_set, dict) else {}
        if r.entity_type == "store_settings" and (key := cs.get("key")) in store_settings.FIELDS:
            f = store_settings.FIELDS[key]
            out[r.pk] = (str(f.label), "setting", f"{f.group}:{key}")
        elif r.entity_type == "site_texts" and cs.get("text_key"):
            out[r.pk] = (cs["text_key"], "site_text", cs["text_key"])
        elif r.entity_type in found and (obj := found[r.entity_type][0].get(r.entity_id)):
            words, kind, key = found[r.entity_type][1](obj)
            out[r.pk] = (str(words), kind, str(key))
        else:  # deleted since, or a file: what the record was called when it happened
            words = next((str(cs[k]) for k in ("name", "title", "code", "file", "slug", "email") if cs.get(k)), "")
            out[r.pk] = (words, "", "")
    return out


class AuditPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = AuditRowSerializer(many=True)


class AuditView(StaffView):
    permissions = {"GET": "audit.view"}

    @extend_schema(
        tags=["admin"],
        operation_id="admin_audit_list",
        parameters=[
            OpenApiParameter("actor", str, description="Staff name or email"),
            OpenApiParameter(
                "action", str, description="e.g. order.pack, order. for all order actions, or return.,refund."
            ),
            OpenApiParameter("days", int),
            OpenApiParameter("page", int),
        ],
        responses=AuditPage,
    )
    def get(self, request):
        p = request.query_params
        rows = AuditLog.objects.select_related("actor_user").order_by("-created_at", "-pk")
        if actor := p.get("actor", "").strip():
            rows = rows.filter(
                Q(actor_user__email__icontains=actor)
                | Q(actor_user__first_name__icontains=actor)
                | Q(actor_user__last_name__icontains=actor)
            )
        if action := p.get("action", "").strip():  # one area can be several prefixes: "return.,refund."
            area = Q()
            for prefix in filter(None, (a.strip() for a in action.split(","))):
                area |= Q(action_code__startswith=prefix)
            rows = rows.filter(area)
        if days := query_int(request, "days", 0, 3660):
            rows = rows.filter(created_at__gte=timezone.now() - timedelta(days=days))
        pager = PagePagination()
        page = pager.paginate_queryset(rows, request, view=self) or []
        data = AuditRowSerializer(page, many=True, context={"targets": _targets(page)}).data
        return pager.get_paginated_response(data)
