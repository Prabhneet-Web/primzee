"""Every write endpoint in openapi.yaml gets type-confused bodies: admin ones as a super admin, shop ones as a
signed-in shopper, sign-in and webhooks signed out. A wrong body is the caller's mistake, so nothing may answer 5xx."""

import re
from functools import partial
from pathlib import Path

import pytest
import yaml
from rest_framework.test import APIClient

from administration.tests.test_admin_orders import client_for, cod_order, staff

pytestmark = pytest.mark.django_db

BAD: list[object] = [
    None,
    "",
    "x" * 5000,
    -1,
    0,
    10**12,
    -(10**12),
    1.5e308,
    "not-a-number",
    [],
    {},
    [{}],
    True,
    "<script>alert(1)</script>",
    "' OR 1=1--",
    "../../etc/passwd",
    "٣٤",
    "2026-02-30",
    "‮",
    {"a": [1, {"b": None}]},
]


def _real_ids():
    from catalog.models import AttributeOption, Brand, Product, ProductVariant, Sku
    from content.models import MediaAsset, Page, SiteText
    from engagement.models import Banner
    from identity.models import User
    from payments.models import GiftCard, Refund
    from shipping.models import DeliverySlot, PickupPoint, Return, ShippingMethod
    from shopping.models import Coupon, Promotion, RewardTier

    order = cod_order()

    def first(model, field="pk"):
        row = model.objects.order_by("pk").first()
        return getattr(row, field) if row else 999999

    return {
        "product_id": first(Product),
        "variant_code": first(ProductVariant, "variant_code"),
        "sku_code": first(Sku, "sku_code"),
        "order_number": order.order_number,
        "return_number": first(Return, "return_number"),
        "coupon_code": first(Coupon, "coupon_code"),
        "promotion_id": first(Promotion),
        "banner_id": first(Banner),
        "slug": first(Page, "slug"),
        "text_key": first(SiteText, "text_key"),
        "method_code": first(ShippingMethod, "method_code"),
        "user_id": User.objects.filter(is_staff=False).order_by("pk")[0].pk,
        "card_id": first(GiftCard),
        "refund_id": first(Refund),
        "lot_id": 999999,
        "attribute_code": "colour_family",
        "option_id": first(AttributeOption),
        "brand_id": first(Brand),
        "asset_id": first(MediaAsset),
        "row_id": first(DeliverySlot),
        "key": "announcement",
        "review_id": 999999,
        "question_id": 999999,
        "_pickup": first(PickupPoint),
        "_tier": first(RewardTier),
    }


def _status(call) -> int | str:
    """The response status, or what the request raised (a crash, just like a 500)."""
    try:
        return call().status_code
    except Exception as error:
        return f"raised {type(error).__name__}: {str(error)[:120]}"


def test_no_write_endpoint_crashes_on_a_bad_body(settings, monkeypatch):
    from identity import services
    from identity.models import User

    # A real-looking number ("2026-02-30" reads as 8 digits) gets a code: WhatsApp on, Meta not called. Without it,
    # the deliberate 503 "WhatsApp codes are unavailable" would read as a crash.
    settings.WHATSAPP_TOKEN = "test-token"
    monkeypatch.setattr(services, "send_whatsapp_code", lambda phone, code: None)

    schema = yaml.safe_load(Path("openapi.yaml").read_text())
    admin = staff("super_admin", "fuzz@example.com")
    ids = _real_ids()
    shopper = client_for(User.objects.filter(is_staff=False).order_by("pk")[0])
    signed_out = APIClient(HTTP_X_CLIENT="primzee-app/1.0.0 (ios)")
    crashes = []
    for path, ops in schema["paths"].items():
        caller = admin if path.startswith("/api/v1/admin") else shopper if "/store/" in path else signed_out
        for method, op in ops.items():
            if method not in ("post", "put", "patch"):
                continue
            url = re.sub(r"\{(\w+)\}", lambda m: str(ids.get(m[1], 999999)), path)
            props = op.get("requestBody", {}).get("content", {}).get("application/json", {}).get("schema", {})
            if "$ref" in props:
                props = schema["components"]["schemas"][props["$ref"].split("/")[-1]]
            names = list(props.get("properties", {})) or ["value"]
            bodies = [{n: v for n in names} for v in BAD] + [v for v in BAD if not isinstance(v, dict)][:6]
            for body in bodies:
                got = _status(partial(getattr(caller, method), url, body, format="json"))
                if not isinstance(got, int) or got >= 500:
                    crashes.append(f"{method.upper()} {url} {str(body)[:90]} -> {got}")
    print("\n".join(sorted(set(crashes))))
    assert crashes == []


BAD_QUERY = ["", "abc", "-1", "0", "99999999999999999999", "2026-02-30", "1.5", "' OR 1=1--", "x" * 3000, "%00", "٣"]


def test_no_read_endpoint_crashes_on_bad_query_parameters():
    from identity.models import User

    schema = yaml.safe_load(Path("openapi.yaml").read_text())
    admin = staff("super_admin", "fuzz@example.com")
    ids = _real_ids()
    shopper = client_for(User.objects.filter(is_staff=False).order_by("pk")[0])
    signed_out = APIClient(HTTP_X_CLIENT="primzee-app/1.0.0 (ios)")
    crashes = []
    for path, ops in schema["paths"].items():
        op = ops.get("get")
        if not op:
            continue
        caller = admin if path.startswith("/api/v1/admin") else shopper if "/store/me" in path else signed_out
        url = re.sub(r"\{(\w+)\}", lambda m: str(ids.get(m[1], 999999)), path)
        names = [p["name"] for p in op.get("parameters", []) if p.get("in") == "query"]
        for value in BAD_QUERY if names else []:
            got = _status(partial(caller.get, url, {n: value for n in names}))
            if not isinstance(got, int) or got >= 500:
                crashes.append(f"GET {url} {names} = {value[:20]!r} -> {got}")
    print("\n".join(sorted(set(crashes))))
    assert crashes == []
