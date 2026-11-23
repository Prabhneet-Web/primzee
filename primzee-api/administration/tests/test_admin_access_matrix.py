"""Every admin endpoint x every role: signed out is 401, shoppers and roles without the permission get 403,
roles with it get past the gate, and an empty body or unknown id never crashes the server (no 500)."""

import re

import pytest
from django.urls import URLPattern, URLResolver, get_resolver

from administration.staff import StaffView
from administration.tests.test_admin_orders import client_for
from identity.models import Role, User

pytestmark = pytest.mark.django_db


def _walk(patterns, prefix=""):
    for p in patterns:
        if isinstance(p, URLResolver):
            yield from _walk(p.url_patterns, prefix + str(p.pattern))
        elif isinstance(p, URLPattern):
            yield prefix + str(p.pattern), getattr(p.callback, "view_class", None)


def admin_calls() -> list[tuple[str, str, str]]:
    """(method, url with unknown ids, permission) for every method every admin view allows."""
    calls = []
    for route, view in _walk(get_resolver().url_patterns):
        if view and issubclass(view, StaffView):
            url = "/" + re.sub(r"<(?:(\w+):)?\w+>", lambda m: "999999" if m[1] == "int" else "no-such-thing", route)
            calls += [(method, url, permission) for method, permission in view.permissions.items()]
    return calls


def test_every_admin_endpoint_is_gated_by_its_permission(api):
    calls = admin_calls()
    assert len(calls) > 100  # the walk found the admin API
    roles = {r.role_code: set(r.permissions.values_list("permission_code", flat=True)) for r in Role.objects.all()}
    clients = {}
    for code in roles:
        user = User.objects.create_user(email=f"{code}@matrix.test", password="x" * 12, is_staff=True)
        user.roles.add(Role.objects.get(role_code=code))
        clients[code] = client_for(user)
    shopper = client_for(User.objects.create_user(phone_number="+97455550111"))
    no_role = client_for(User.objects.create_user(email="norole@matrix.test", password="x" * 12, is_staff=True))

    def call(client, method, url):
        return getattr(client, method.lower())(url, {}, format="json").status_code

    problems = []
    for method, url, permission in calls:
        for who, client, want in [
            ("signed out", api, 401),
            ("shopper", shopper, 403),
            ("staff, no role", no_role, 403),
        ]:
            if (got := call(client, method, url)) != want:
                problems.append(f"{method} {url} as {who}: {got}, want {want}")
        for code, have in roles.items():
            got = call(clients[code], method, url)
            allowed = bool(have & ({permission} if isinstance(permission, str) else set(permission)))
            if not allowed and got != 403:
                problems.append(f"{method} {url} as {code} (no {permission}): {got}, want 403")
            if allowed and (got == 403 or got >= 500):
                problems.append(f"{method} {url} as {code} (has {permission}): {got}")
    assert problems == []
