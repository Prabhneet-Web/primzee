"""Text PostgreSQL can't store (a NUL, half of a surrogate pair) sent to every endpoint, read from the URL config, in
a JSON body, a ?query or the address: a clear 400, never a 500. Type-confused bodies are test_bad_input's job."""

import re

import pytest
from django.urls import URLPattern, URLResolver, get_resolver
from rest_framework.test import APIClient

from administration.tests.test_admin_orders import staff

pytestmark = pytest.mark.django_db
# Raw JSON text, as an attacker would send it; Python's json decodes the escapes into the bad characters.
BODIES = [
    '{"name": "a\\u0000b", "email": "a\\u0000@x.com", "code": "a\\u0000", "coupon_code": "a\\u0000"}',
    '{"name": "\\ud800", "email": "\\ud800", "description": "\\ud800", "reason": "\\ud800", "event": "\\ud800",'
    ' "phone_number": "\\ud800", "code": "\\ud800", "items": [{"sku_code": "\\ud800"}]}',
]
QUERY = {"q": "a\x00b", "search": "a\x00b", "status": "\x00", "code": "\x00", "account": "\x00", "type": "\x00"}


def endpoints() -> list[tuple[str, type]]:
    def walk(patterns, prefix=""):
        for p in patterns:
            if isinstance(p, URLResolver):
                yield from walk(p.url_patterns, prefix + str(p.pattern))
            elif isinstance(p, URLPattern) and hasattr(p.callback, "view_class"):
                yield prefix + str(p.pattern), p.callback.view_class

    out = []
    for route, view in walk(get_resolver().url_patterns):
        route = route.lstrip("^").rstrip("$")
        if not route.startswith("api/v1/"):
            continue
        path = re.sub(r"<int:[^>]+>", "999999", route)
        path = re.sub(r"<uuid:[^>]+>", "00000000-0000-0000-0000-000000000000", path)
        out.append(("/" + re.sub(r"<[^>]+>", "nothing-here", path), view))
        if "<" in path:  # and a NUL where a code goes
            out.append(("/" + re.sub(r"<[^>]+>", "a%00b", path), view))
    return out


def test_no_endpoint_answers_unreadable_text_with_a_server_error():
    admin = staff("super_admin", "unreadable@example.com")  # past the permission check, so the text reaches the code
    public = APIClient(HTTP_X_CLIENT="primzee-web/0.1.0")
    broken = []
    for path, view in endpoints():
        client = admin if path.startswith("/api/v1/admin/") else public
        for method in ("get", "post", "put", "patch", "delete"):
            if not hasattr(view, method):
                continue
            calls = (
                [{"data": QUERY}]
                if method == "get"
                else [{"data": b, "content_type": "application/json"} for b in BODIES]
            )
            for kwargs in calls:
                try:
                    status = getattr(client, method)(path, **kwargs).status_code
                except Exception as error:
                    broken.append(f"{method.upper()} {path} {str(kwargs)[:60]}: raised {error!r}"[:300])
                    continue
                if status >= 500:
                    broken.append(f"{method.upper()} {path} {str(kwargs)[:60]}: {status}")
    assert not broken, "\n".join(broken)


def test_text_the_database_cant_store_is_refused_with_a_reason():
    public = APIClient(HTTP_X_CLIENT="primzee-web/0.1.0")
    body = public.post("/api/v1/store/gift-cards/balance", '{"code": "\\ud800"}', content_type="application/json")
    query = public.get("/api/v1/store/products", {"q": "a\x00b"})
    for answer in (body, query):
        assert answer.status_code == 400
        assert answer.json()["error"]["code"] == "unreadable_text" and "characters" in answer.json()["error"]["message"]
