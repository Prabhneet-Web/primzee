import re
import uuid
from contextvars import ContextVar

request_id: ContextVar[str] = ContextVar("request_id", default="-")
client: ContextVar[str] = ContextVar("client", default="-")

_SAFE_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def request_context(get_response):
    """Tag every request with a request_id (echoed back) and the X-Client app/version, for logs and errors; refuse
    a NUL in the address or query. An answer no view calls public is kept by no cache."""

    from core.errors import _envelope  # core.errors imports this module
    from core.parsers import UNREADABLE

    def middleware(request):
        incoming = request.headers.get("X-Request-ID", "")
        rid = incoming if _SAFE_ID.match(incoming) else "req_" + uuid.uuid4().hex[:12]
        request_id.set(rid)
        client.set(request.headers.get("X-Client", "-")[:80])
        # A NUL in the address or ?query would reach a database lookup, which PostgreSQL refuses with a 500.
        if "\x00" in request.path or "%00" in request.META.get("QUERY_STRING", ""):
            response = _envelope("unreadable_text", UNREADABLE, 400)
        else:
            response = get_response(request)
        response["X-Request-ID"] = rid
        # Signed out, the browser's Back showed the last person's order again, from its cache.
        if request.path.startswith("/api/") and not response.has_header("Cache-Control"):
            response["Cache-Control"] = "private, no-store"
        return response

    return middleware
