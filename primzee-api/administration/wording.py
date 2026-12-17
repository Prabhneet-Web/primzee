"""PRIMZEE Admin: Website > Messages. The words of every email a shopper gets, in English and Arabic (WhatsApp
sends the wording Meta approved for each message: owner-inputs.md lists them). Each starts as PRIMZEE's own
wording (engagement.services.DEFAULTS); a saved edit replaces it, and "Back to ours" removes the edit. A
{placeholder} is filled when the message is sent, so only the ones the message knows are accepted: a typo can't
stop it from going out."""

import string

from django.utils import translation
from django.utils.translation import gettext as _
from django.utils.translation import gettext_lazy
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration.staff import StaffView, audit
from core.errors import ApiError
from engagement.models import NotificationTemplate
from engagement.services import DEFAULTS, placeholders

PERM = "content.update"
NAMES = {
    "order.placed": gettext_lazy("Order received"),
    "order.paid": gettext_lazy("Payment received"),
    "order.cancelled": gettext_lazy("Order cancelled"),
    "order.shipped": gettext_lazy("Order on its way"),
    "order.ready_for_pickup": gettext_lazy("Ready to collect"),
    "order.delivered": gettext_lazy("Order delivered"),
    "return.approved": gettext_lazy("Return approved"),
    "return.rejected": gettext_lazy("Return declined"),
    "reminder.due": gettext_lazy("Time for fresh lenses"),
    "reorder.due": gettext_lazy("Time to reorder"),
    "gift_card.received": gettext_lazy("Gift card, to the person receiving it"),
    "gift_card.sent": gettext_lazy("Gift card emailed, to the buyer"),
    "gift_card.ready": gettext_lazy("Gift card ready, to the buyer"),
    "wallet.credited": gettext_lazy("Credit added to the wallet"),
    "wallet.expiring": gettext_lazy("Wallet credit expiring"),
    "points.expiring": gettext_lazy("Points expiring"),
    "glasses.question": gettext_lazy("Prescription glasses: the optician's question"),
    "question.answered": gettext_lazy("Question answered"),
}


def _known(code: str) -> list[str]:
    subject, body = DEFAULTS[code]
    return sorted(set(placeholders(f"{subject} {body}")))


def _problem(code: str, text: str) -> str:
    """Why this wording can't go out, or "". Only plain {name}s it knows: a stray brace, {name:>99} or
    {name.attr} would stop the message at send time (round 4), so each is refused here, then a test fill is tried."""
    known = _known(code)
    braces = _("Use braces only around a name, like {order_number}. To show a brace itself, type it twice: {{ or }}.")
    try:
        fields = list(string.Formatter().parse(text))
    except ValueError:
        return braces
    if any(name is not None and (spec or conv) for _lit, name, spec, conv in fields):
        return braces
    unknown = sorted({name for _lit, name, _s, _c in fields if name} - set(known))
    if unknown:  # named before the test fill, so a typo like {order_numbr} is called out by name
        return _("This message can't fill in %(names)s. Use only: %(known)s.") % {
            "names": ", ".join("{" + n + "}" for n in unknown),
            "known": ", ".join("{" + n + "}" for n in known) or "—",
        }
    try:
        text.format(**dict.fromkeys(known, "x"))
    except (ValueError, KeyError, IndexError, AttributeError):
        return braces
    return ""


def _wording(code: str, saved: dict) -> dict:
    out: dict = {"code": code, "name": str(NAMES.get(code, code)), "placeholders": _known(code)}
    for lang in ("en", "ar"):
        row = saved.get((code, lang))
        with translation.override(lang):
            subject, body = (str(DEFAULTS[code][0]), str(DEFAULTS[code][1]))
        out[lang] = {
            "subject": row.subject if row else subject,
            "body": row.body if row else body,
            "edited": row is not None,
        }
    return out


class WordingText(serializers.Serializer):
    subject = serializers.CharField()
    body = serializers.CharField()
    edited = serializers.BooleanField(help_text="Staff changed it (else it's PRIMZEE's own wording)")


class Wording(serializers.Serializer):
    code = serializers.CharField()
    name = serializers.CharField()
    placeholders = serializers.ListField(child=serializers.CharField(), help_text="Filled in when it's sent")
    en = WordingText()
    ar = WordingText()


class WordingInput(serializers.Serializer):
    language = serializers.RegexField(r"^(en|ar)$", help_text="en or ar")
    subject = serializers.CharField(max_length=150)
    body = serializers.CharField(max_length=4000)


def _saved() -> dict:
    return {(t.template_code, t.language_code): t for t in NotificationTemplate.objects.filter(channel="email")}


def _code(code: str) -> str:
    if code not in DEFAULTS:
        raise ApiError("not_found", _("There's no such message."), 404)
    return code


class WordingsView(StaffView):
    """Every message, each in English and Arabic: the wording in use now, edited or PRIMZEE's own."""

    permissions = {"GET": PERM}

    @extend_schema(responses=Wording(many=True), tags=["admin"])
    def get(self, request):
        saved = _saved()
        return Response(Wording([_wording(code, saved) for code in DEFAULTS], many=True).data)


class WordingView(StaffView):
    """PUT saves one language's wording; DELETE (?language=) goes back to PRIMZEE's own."""

    permissions = {"PUT": PERM, "DELETE": PERM}

    @extend_schema(request=WordingInput, responses=Wording, tags=["admin"])
    def put(self, request, code: str):
        code = _code(code)
        data = WordingInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        for field in ("subject", "body"):
            if problem := _problem(code, v[field]):
                raise ApiError("unknown_placeholder", problem, fields={field: ["unknown_placeholder"]})
        row, _made = NotificationTemplate.objects.update_or_create(
            template_code=code,
            channel="email",
            language_code=v["language"],
            defaults={"subject": v["subject"].strip(), "body": v["body"].strip()},
        )
        audit(request, "message_wording.update", row, {"code": code, "language": v["language"]})
        return Response(Wording(_wording(code, _saved())).data)

    @extend_schema(
        parameters=[OpenApiParameter("language", str, enum=["en", "ar"], required=True)],
        responses={200: Wording},
        tags=["admin"],
    )
    def delete(self, request, code: str):
        code = _code(code)
        language = request.query_params.get("language", "")
        row = NotificationTemplate.objects.filter(template_code=code, channel="email", language_code=language).first()
        if row:
            audit(request, "message_wording.reset", row, {"code": code, "language": language})
            row.delete()
        return Response(Wording(_wording(code, _saved())).data)
