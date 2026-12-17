"""Reading what callers send: a JSON object body, and typed ?query filters. A wrong value is a clear 400 with the
field named, never a crash deeper in (int(), timedelta() or a date lookup raising a 500)."""

from datetime import date
from decimal import Decimal

from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import ParseError, ValidationError
from rest_framework.parsers import JSONParser

UNREADABLE = _("Some text has characters we can't read. Remove them and try again.")


class ObjectJSONParser(JSONParser):
    """Every endpoint takes a JSON object; a bare list, string or number is refused here, once."""

    def parse(self, stream, media_type=None, parser_context=None):
        data = super().parse(stream, media_type, parser_context)
        if not isinstance(data, dict):
            raise ParseError()
        if unreadable(data):
            raise ParseError(UNREADABLE, code="unreadable_text")
        return data


def unreadable(value) -> bool:
    """A NUL or half of a surrogate pair anywhere in the body: PostgreSQL can't store either, and a reply that echoed
    one back couldn't be written. Walked with a list, not recursion: a body nested a thousand deep is a 400, not a
    crash."""
    todo = [value]
    while todo:
        value = todo.pop()
        if isinstance(value, str):
            try:
                value.encode()
            except UnicodeEncodeError:
                return True
            if "\x00" in value:
                return True
        elif isinstance(value, dict):
            todo.extend(value.keys())
            todo.extend(value.values())
        elif isinstance(value, list):
            todo.extend(value)
    return False


def query_date(request, name: str) -> date | None:
    """?name=2026-11-01, or None when it isn't given."""
    raw = request.query_params.get(name)
    if not raw:
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError:
        raise ValidationError({name: _("Use dates like 2026-11-01.")}) from None


def query_int(request, name: str, default: int, highest: int) -> int:
    """?name=30 as a whole number from 0, capped at `highest`; `default` when it isn't given."""
    raw = request.query_params.get(name)
    if not raw:
        return default
    if not raw.isdigit():
        raise ValidationError({name: _("Use a whole number, like 30.")})
    return min(int(raw), highest)


def whole_dirhams(value: Decimal | None) -> None:
    """A price staff type: QAR has 2 decimals, so 64.995 can't be charged (150.000, as the API sends it, is fine)."""
    if value is not None and value != value.quantize(Decimal("0.01")):
        raise ValidationError(_("Prices are in riyals and dirhams: use at most 2 decimals."))
