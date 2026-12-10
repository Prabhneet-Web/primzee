"""One error envelope for every endpoint: {"error": {"code", "message", "fields", "field_messages", "request_id"}}.

`message` is shown to shoppers as-is by web and app, so it states the cause and how to fix it.
"""

from django.core.exceptions import PermissionDenied
from django.http import Http404, JsonResponse
from django.utils.functional import Promise
from django.utils.translation import gettext_lazy as _
from rest_framework import exceptions, status
from rest_framework.views import exception_handler as drf_exception_handler
from rest_framework_simplejwt.exceptions import InvalidToken

from core.middleware import request_id


class ApiError(exceptions.APIException):
    """A business-rule failure with a stable code, e.g. ApiError("insufficient_stock", "Only 1 left.", 409)."""

    def __init__(self, code: str, message: str | Promise, http_status: int = status.HTTP_400_BAD_REQUEST, fields=None):
        super().__init__(str(message), code)  # translated now, in the request's language
        self.status_code = http_status
        self.code = code
        self.fields = fields or {}


_DEFAULT_MESSAGES = {
    "not_authenticated": _("Please sign in to continue."),
    "authentication_failed": _("Your session has expired. Please sign in again."),
    "token_not_valid": _("You've been signed out. Please sign in again."),
    "permission_denied": _("You don't have access to this. Ask an administrator if you need it."),
    "not_found": _("We couldn't find that. Check the link or go back and try again."),
    "method_not_allowed": _("This action isn't supported here."),
    "throttled": _("Too many attempts. Please wait a few minutes and try again."),
    "parse_error": _("The request couldn't be read. Please try again."),
}


def _walk(detail, prefix=""):
    """(field, code, message) for every field error; nested fields get dotted names, e.g. sections.1.heading."""
    if isinstance(detail, dict):
        for key, value in detail.items():
            yield from _walk(value, f"{prefix}{key}.")
    elif isinstance(detail, list) and any(isinstance(e, (dict, list)) for e in detail):
        for i, item in enumerate(detail):
            yield from _walk(item, f"{prefix}{i}.")
    else:
        for e in detail if isinstance(detail, list) else [detail]:
            yield prefix[:-1], getattr(e, "code", "invalid"), str(e)


def _flatten(detail) -> tuple[dict[str, list[str]], dict[str, str]]:
    """Stable codes per field for programs ({"quantity": ["max_value"]}) and one sentence per field for people."""
    if not isinstance(detail, dict):
        return {}, {}
    codes: dict[str, list[str]] = {}
    messages: dict[str, str] = {}
    for field, code, message in _walk(detail):
        codes.setdefault(field, []).append(code)
        messages.setdefault(field, message)
    return codes, messages


def exception_handler(exc, context):
    if isinstance(exc, Http404):
        exc = exceptions.NotFound()
    elif isinstance(exc, PermissionDenied):
        exc = exceptions.PermissionDenied()
    response = drf_exception_handler(exc, context)
    if response is None:
        return None  # unhandled: Django returns 500 and Sentry captures it

    field_messages: dict[str, str] = {}
    if isinstance(exc, ApiError):
        code, message, fields = exc.code, str(exc.detail), exc.fields
        field_messages = dict.fromkeys(fields, message)  # the one message explains each named field
    elif isinstance(exc, exceptions.ValidationError):
        code = "validation_failed"
        fields, field_messages = _flatten(exc.detail)
        message = str(_("Some details need fixing. Check the highlighted fields."))
        if isinstance(exc.detail, list) and exc.detail:  # non-field errors carry their own message
            message = str(exc.detail[0])
    else:
        code = exc.get_codes() if isinstance(exc.get_codes(), str) else "error"
        if isinstance(exc, InvalidToken):  # its detail is a dict of token classes: never shown raw (round 4)
            code = "token_not_valid"
        message, fields = str(_DEFAULT_MESSAGES.get(code, exc.detail)), {}

    response.data = {
        "error": {
            "code": code,
            "message": message,
            "fields": fields,
            "field_messages": field_messages,
            "request_id": request_id.get(),
        }
    }
    return response  # keeps Retry-After / WWW-Authenticate headers


def _envelope(code: str, message, http_status: int) -> JsonResponse:
    body = {"code": code, "message": str(message), "fields": {}, "field_messages": {}, "request_id": request_id.get()}
    return JsonResponse({"error": body}, status=http_status)


def not_found(request, exception=None) -> JsonResponse:
    """handler404: addresses no view matches answer in the same envelope (apps show `message`), not an HTML page."""
    return _envelope("not_found", _DEFAULT_MESSAGES["not_found"], 404)


def server_error(request) -> JsonResponse:
    """handler500: an unhandled error. No details leak; the request id lets support find it (Sentry has the rest)."""
    return _envelope("server_error", _("Something went wrong on our side. Please try again in a moment."), 500)
