from django.conf import settings
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.response import Response

from administration import store_settings
from administration.store import ListChoiceSerializer, MenuLinkSerializer
from catalog.services import hidden_links
from catalog.views import PublicView, public_cache
from core.i18n import localized
from engagement.services import channels
from shipping.models import PickupPoint, ShippingMethod

AppConfigSerializer = inline_serializer(
    "AppConfig",
    {
        "min_app_versions": serializers.DictField(child=serializers.CharField()),
        "support_whatsapp": serializers.CharField(),
        "support_email": serializers.CharField(),
        "licence_number": serializers.CharField(),
        "company": serializers.DictField(
            child=serializers.CharField(), help_text="The seller: name, cr, address, phone (empty when not set)"
        ),
        "same_day_cutoff": serializers.CharField(),
        "payment_methods": serializers.ListField(child=serializers.CharField()),
        "cod_max_order_amount": serializers.DecimalField(max_digits=12, decimal_places=3),
        "cod_fee_amount": serializers.DecimalField(
            max_digits=12, decimal_places=3, help_text="Added when paying on delivery (0: none)"
        ),
        "message_channels": serializers.ListField(
            child=serializers.CharField(),
            help_text="How shoppers get messages now (email, whatsapp); empty: none yet, so promise none",
        ),
        "verify_phone_for_orders": serializers.BooleanField(help_text="Every order needs a WhatsApp-verified mobile"),
        "return_window_days": serializers.IntegerField(),
        "gift_card_amounts": serializers.ListField(child=serializers.IntegerField(), help_text="QAR values on sale"),
        "gift_card_expiry_months": serializers.IntegerField(),
        "rewards_enabled": serializers.BooleanField(),
        "sign_in": serializers.DictField(child=serializers.BooleanField(), help_text="google / apple / whatsapp"),
        "vto": inline_serializer(
            "VtoConfig", {"sdk_url": serializers.CharField(), "client_code": serializers.CharField()}
        ),
        # Edited in PRIMZEE Admin > Settings (Website, Lists). Links have no /en or /ar: clients add the language.
        "home_sections": serializers.ListField(
            child=serializers.CharField(), help_text="Home page sections to show, in order"
        ),
        "header_links": MenuLinkSerializer(many=True),
        "header_links_end": MenuLinkSerializer(many=True),
        "footer_links": MenuLinkSerializer(many=True),
        "contact_topics": ListChoiceSerializer(many=True),
        "reorder_intervals": serializers.ListField(child=serializers.IntegerField(), help_text="Days"),
        "reminder_intervals": serializers.ListField(child=serializers.IntegerField(), help_text="Days"),
        "delivery_options": inline_serializer(
            "DeliveryOption",
            {
                "method_code": serializers.CharField(),
                "method_name": serializers.CharField(help_text="In the request's language"),
                "carrier_code": serializers.CharField(help_text="pickup: collected, not delivered"),
                "amount": serializers.DecimalField(max_digits=12, decimal_places=3, help_text="Its price (QAR)"),
                "free_from": serializers.DecimalField(
                    max_digits=12, decimal_places=3, allow_null=True, help_text="Free on orders of this much or more"
                ),
                "days_min": serializers.IntegerField(),
                "days_max": serializers.IntegerField(help_text="0: the same day"),
            },
            many=True,
            help_text="The delivery options checkout offers now (Admin > Delivery options), cheapest first",
        ),
        "home_offer": inline_serializer(
            "HomeOffer",
            {
                "code": serializers.CharField(),
                "promotion_type": serializers.CharField(),
                "discount_value": serializers.DecimalField(max_digits=12, decimal_places=3),
            },
            allow_null=True,
            help_text="The coupon the home page offers (Admin > Settings > Website); null hides the offer",
        ),
    },
)


@public_cache
class AppConfigView(PublicView):
    """What every client needs at start-up: force-update versions, support contacts, sign-in options, try-on."""

    @extend_schema(responses=AppConfigSerializer, tags=["store"])
    def get(self, request):
        get = store_settings.get
        menus = {key: get(key) for key in ("header_links", "header_links_end", "footer_links")}
        hidden = hidden_links([link["href"] for links in menus.values() for link in links])
        return Response(
            {
                "min_app_versions": get("min_app_versions"),
                "support_whatsapp": get("support_whatsapp"),
                "support_email": get("support_email"),
                "licence_number": get("licence_number"),
                "company": {k: get(f"company_{k}") for k in ("name", "cr", "address", "phone")},
                "same_day_cutoff": get("same_day_cutoff"),
                "payment_methods": get("payment_methods"),
                "cod_max_order_amount": str(get("cod_max_order_amount")),
                "cod_fee_amount": str(get("cod_fee_amount")),
                "message_channels": channels(),
                "verify_phone_for_orders": get("verify_phone_for_orders"),
                "return_window_days": get("return_window_days"),
                "gift_card_amounts": get("gift_card_amounts"),
                "gift_card_expiry_months": get("gift_card_expiry_months"),
                "rewards_enabled": bool(get("rewards_enabled")),
                "sign_in": {
                    "google": bool(settings.GOOGLE_CLIENT_IDS),
                    "apple": bool(settings.APPLE_CLIENT_IDS),
                    "whatsapp": bool(settings.WHATSAPP_TOKEN) or settings.DEBUG,
                },
                "vto": {"sdk_url": f"{settings.VTO_BASE_URL}/v1/sdk.js", "client_code": get("vto_client_code")},
                "home_sections": [s["key"] for s in get("home_sections") if s["on"]],
                **{key: [link for link in links if link["href"] not in hidden] for key, links in menus.items()},
                "contact_topics": get("contact_topics"),
                "reorder_intervals": get("reorder_intervals"),
                "reminder_intervals": get("reminder_intervals"),
                "home_offer": store_settings.home_offer(),
                "delivery_options": [
                    {
                        "method_code": m.method_code,
                        "method_name": localized(m, "method_name"),
                        "carrier_code": m.carrier_code,
                        "amount": str(m.base_rate_amount),
                        "free_from": None if m.free_shipping_threshold is None else str(m.free_shipping_threshold),
                        "days_min": m.estimated_days_min,
                        "days_max": m.estimated_days_max,
                    }
                    for m in ShippingMethod.objects.filter(is_active=True).order_by("base_rate_amount", "pk")
                    # Nowhere to collect from: no pickup promise (checkout doesn't offer it either).
                    if m.carrier_code != "pickup" or PickupPoint.objects.filter(is_active=True).exists()
                ],
            }
        )
