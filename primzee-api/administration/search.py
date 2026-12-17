"""PRIMZEE Admin: one search box for everything a staff member may see (GET admin/search?q=).

Each group is searched only when the staff member's role can open it, and returns a few best matches. The admin
turns `kind` + `key` into a screen; settings, admin screens and website text are matched in the admin itself.
"""

import re

from django.db.models import Q
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration.staff import StaffView, permission_codes
from catalog.models import AttributeOption, Product
from content.models import Page
from core.i18n import localized
from engagement.models import Banner
from identity.models import User
from identity.services import latin_digits
from orders.models import Order
from payments.models import GiftCard
from shipping.models import DeliverySlot, PickupPoint, Return, ShippingMethod
from shopping.models import Coupon, Promotion, RewardTier

PER_GROUP = 5


class SearchHitSerializer(serializers.Serializer):
    kind = serializers.CharField(help_text="order, customer, product, return, promotion, gift_card, banner, page, …")
    key = serializers.CharField(help_text="What the admin opens: an order number, an id, a slug or a list code")
    title = serializers.CharField()
    subtitle = serializers.CharField(allow_blank=True)


def _name(user) -> str:
    return " ".join(filter(None, [user.first_name, user.last_name])) or user.email or user.phone_number or ""


def phone_part(q: str) -> str:
    """A mobile as said on a call or written on a slip ("5540 0642", "+974 5540-0642", "٥٥٤٠٠٦٤٢") as the digits
    stored; anything else as typed. Every staff search box matches phones with it."""
    digits = re.sub(r"[\s\-()+]", "", latin_digits(q))
    return digits if digits.isdigit() and len(digits) >= 4 else q


def _hits(q: str, can: set[str]) -> list[dict]:
    hits: list[dict] = []
    phone = phone_part(q)  # round 4

    def add(kind: str, key, title: str, subtitle: str = "") -> None:
        hits.append({"kind": kind, "key": str(key), "title": title, "subtitle": subtitle})

    if "orders.view" in can:
        for order in Order.objects.filter(
            Q(order_number__icontains=q) | Q(customer_phone__contains=phone) | Q(customer_email__icontains=q)
        ).order_by("-placed_at")[:PER_GROUP]:
            add(
                "order",
                order.order_number,
                order.order_number,
                " · ".join(filter(None, [order.customer_phone, order.customer_email])),
            )
    if "customers.view" in can:
        people = User.objects.filter(is_staff=False).filter(
            Q(first_name__icontains=q)
            | Q(last_name__icontains=q)
            | Q(email__icontains=q)
            | Q(phone_number__contains=phone)
        )
        for u in people.order_by("-created_at")[:PER_GROUP]:
            add("customer", u.pk, _name(u), " · ".join(filter(None, [u.email, u.phone_number])))
    if "catalog.view" in can:
        products = Product.objects.filter(
            Q(product_name__icontains=q)
            | Q(product_name_ar__icontains=q)
            | Q(variants__variant_name__icontains=q)
            | Q(variants__variant_name_ar__icontains=q)
            | Q(variants__variant_code__icontains=q)
            | Q(variants__skus__sku_code__icontains=q)
            | Q(variants__skus__barcode=q)
        ).distinct()
        for product in products.order_by("product_name")[:PER_GROUP]:
            add("product", product.pk, localized(product, "product_name"), product.product_slug)
        options = AttributeOption.objects.select_related("attribute").filter(
            Q(option_label__icontains=q) | Q(option_label_ar__icontains=q) | Q(option_code__icontains=q)
        )
        for o in options.order_by("sort_order")[:PER_GROUP]:
            add(
                "option",
                o.attribute.attribute_code,
                localized(o, "option_label"),
                localized(o.attribute, "attribute_name"),
            )
    if "returns.view" in can:
        returns = Return.objects.select_related("order").filter(
            Q(return_number__icontains=q)
            | Q(order__order_number__icontains=q)
            | Q(order__customer_phone__contains=phone)
        )
        for r in returns.order_by("-pk")[:PER_GROUP]:
            add("return", r.return_number, r.return_number, r.order.order_number)
    if "marketing.view" in can:
        promotions = Promotion.objects.filter(Q(promotion_name__icontains=q) | Q(coupons__coupon_code__icontains=q))
        for promo in promotions.distinct().order_by("-pk")[:PER_GROUP]:
            codes = ", ".join(Coupon.objects.filter(promotion=promo).values_list("coupon_code", flat=True)[:3])
            add("promotion", promo.pk, promo.promotion_name, codes)
        cards = GiftCard.objects.filter(
            Q(code__iexact=q) | Q(recipient_email__icontains=q) | Q(purchaser_email__icontains=q)
        )
        for c in cards.order_by("-pk")[:PER_GROUP]:
            add("gift_card", c.code[-4:], _("Gift card …%(last)s") % {"last": c.code[-4:]}, c.recipient_email)
        for b in Banner.objects.filter(Q(banner_title__icontains=q) | Q(banner_title_ar__icontains=q))[:PER_GROUP]:
            add("banner", b.pk, localized(b, "banner_title"), b.placement_code)
    if "content.update" in can:
        pages = Page.objects.filter(Q(title__icontains=q) | Q(title_ar__icontains=q) | Q(slug__icontains=q))
        for page in pages[:PER_GROUP]:
            add("page", page.slug, localized(page, "title"), f"/{page.slug}")
    if "staff.manage" in can:
        staff = User.objects.filter(is_staff=True).filter(
            Q(first_name__icontains=q) | Q(last_name__icontains=q) | Q(email__icontains=q)
        )
        for member in staff[:PER_GROUP]:
            add("staff", member.pk, _name(member), member.email or "")
    if "settings.update" in can:
        methods = ShippingMethod.objects.filter(
            Q(method_name__icontains=q) | Q(method_name_ar__icontains=q) | Q(method_code__icontains=q)
        )
        for m in methods[:PER_GROUP]:
            add("delivery", m.method_code, localized(m, "method_name"), _("Delivery option"))
        for point in PickupPoint.objects.filter(Q(point_name__icontains=q) | Q(point_name_ar__icontains=q))[:PER_GROUP]:
            add("delivery", point.pk, localized(point, "point_name"), _("Pickup point"))
        for slot in DeliverySlot.objects.filter(Q(slot_label__icontains=q) | Q(slot_label_ar__icontains=q))[:PER_GROUP]:
            add("delivery", slot.pk, localized(slot, "slot_label"), _("Delivery window"))
        for tier in RewardTier.objects.filter(Q(tier_name__icontains=q) | Q(tier_name_ar__icontains=q))[:PER_GROUP]:
            add("reward_level", tier.pk, localized(tier, "tier_name"), _("Reward level"))
    return hits


class SearchView(StaffView):
    """Everything matching the words, grouped by kind, only what the staff member's role may open."""

    permissions = {"GET": "dashboard.view"}

    @extend_schema(
        parameters=[OpenApiParameter("q", str, description="At least 2 characters")],
        responses=SearchHitSerializer(many=True),
        tags=["admin"],
    )
    def get(self, request):
        q = request.query_params.get("q", "").strip()[:80]
        if len(q) < 2:
            return Response([])
        return Response(SearchHitSerializer(_hits(q, permission_codes(request.user)), many=True).data)
