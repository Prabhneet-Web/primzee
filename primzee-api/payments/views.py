import json
import secrets
from html import escape

from django.http import HttpResponse, HttpResponseRedirect
from django.views.decorators.csrf import csrf_exempt
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from core.errors import ApiError
from payments import services
from payments.gateways import GATEWAYS, fake_enabled, fake_sign, gateway


class PaymentWebhookView(APIView):
    """POST /webhooks/payments/{provider}: signature-checked, stored once, processed idempotently."""

    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(request=None, responses={200: None}, tags=["webhooks"])
    def post(self, request, provider: str):
        if provider not in GATEWAYS or (provider == "fake" and not fake_enabled()):
            raise ApiError("not_found", "Not found.", 404)  # not a gateway we take events from (503 means retry)
        _start, verify = gateway(provider)
        services.handle_event(provider, verify(request.body, request.headers))
        return Response({"received": True})


def _require_fake():
    if not fake_enabled():
        raise ApiError("not_found", "Not found.", 404)


def fake_checkout(request):
    """The fake gateway's hosted page (development and staging only)."""
    _require_fake()
    ref, back, amount = (escape(request.GET.get(k, "")) for k in ("ref", "return", "amount"))
    form = (
        '<form method="post" action="/api/v1/webhooks/payments/fake/simulate">'
        '<input type="hidden" name="ref" value="{ref}"><input type="hidden" name="return" value="{back}">'
        '<button name="outcome" value="{v}">{label}</button></form>'
    )
    page = (
        f"<!doctype html><meta name=viewport content='width=device-width'><title>Test payment</title>"
        f"<body style='font:16px system-ui;max-width:420px;margin:60px auto;padding:0 16px'>"
        f"<h1>Test payment</h1><p>QAR {amount}. No real card is charged.</p>"
        + form.format(ref=ref, back=back, v="captured", label="Pay")
        + form.format(ref=ref, back=back, v="failed", label="Decline")
    )
    return HttpResponse(page)


@csrf_exempt  # a test-only form that stands in for the gateway's own page
def fake_simulate(request):
    _require_fake()
    ref, back, outcome = request.POST.get("ref", ""), request.POST.get("return", ""), request.POST.get("outcome", "")
    payload = {
        "id": "evt_" + secrets.token_hex(8),
        "type": "captured" if outcome == "captured" else "failed",
        "reference": ref,
        "reason": "" if outcome == "captured" else "card_declined",
    }
    body = json.dumps(payload).encode()
    _start, verify = gateway("fake")
    services.handle_event("fake", verify(body, {"X-Fake-Signature": fake_sign(body)}))
    return HttpResponseRedirect(services.safe_return_url(back))
