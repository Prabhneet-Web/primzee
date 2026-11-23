"""Payment gateways: start a hosted payment (card, Apple Pay, Google Pay) and verify its webhooks.

Only `fake` exists until the real provider is chosen (Tap / Checkout.com / SkipCash / Sadad: open item). It drives
the full flow in development and staging: hosted page -> signed webhook -> order paid. It refuses production.
"""

import hashlib
import hmac
import json
import secrets
from typing import NamedTuple
from urllib.parse import urlencode

from django.conf import settings

from core.errors import ApiError


class Session(NamedTuple):
    reference: str
    redirect_url: str


class Event(NamedTuple):
    event_id: str
    event_type: str  # "captured" | "failed"
    reference: str
    payload: dict


def _fake_secret() -> bytes:
    return hashlib.sha256(f"fake-gateway:{settings.SECRET_KEY}".encode()).digest()


def fake_enabled() -> bool:
    return settings.PAYMENT_PROVIDER == "fake" and settings.APP_ENV != "production"


def fake_sign(body: bytes) -> str:
    return hmac.new(_fake_secret(), body, hashlib.sha256).hexdigest()


def fake_start(payment, return_url: str, api_base: str) -> Session:
    reference = "fake_" + secrets.token_hex(8)
    query = urlencode({"ref": reference, "return": return_url, "amount": str(payment.amount)})
    return Session(reference, f"{api_base}/api/v1/webhooks/payments/fake/checkout?{query}")


def fake_verify(body: bytes, headers) -> Event:
    if not hmac.compare_digest(headers.get("X-Fake-Signature", ""), fake_sign(body)):
        raise ApiError("invalid_signature", "Webhook signature mismatch.", 400)
    data = json.loads(body)
    return Event(data["id"], data["type"], data["reference"], data)


GATEWAYS = {"fake": (fake_start, fake_verify)}


def gateway(provider: str):
    if provider == "fake" and not fake_enabled():
        raise ApiError("gateway_unavailable", "Card payments aren't available yet. Choose cash on delivery.", 503)
    if provider not in GATEWAYS:
        raise ApiError("gateway_unavailable", "Card payments aren't available yet. Choose cash on delivery.", 503)
    return GATEWAYS[provider]


def fake_refund(payment, amount) -> str:
    """The test gateway refunds instantly. Refusing production keeps it a test tool."""
    if not fake_enabled():
        raise RuntimeError("the fake gateway is for development and staging only")
    return f"fake_rf_{secrets.token_hex(6)}"
