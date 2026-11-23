"""R2-01..R2-04: every admin endpoint, read from the URL config, against every role. A role reaches exactly what its
permissions allow; a method with no permission refuses everyone (fail closed); nobody signed out gets in; a shopper
never does; a staff member on a temporary password reaches nothing until they choose their own."""

import re

import pytest
from django.urls import URLPattern, URLResolver, get_resolver
from rest_framework.test import APIClient

from administration.staff import StaffView
from administration.tests.test_admin_orders import client_for
from identity.models import Role, User
from identity.permissions import ROLES

pytestmark = pytest.mark.django_db
UNSAFE = {"post", "put", "patch", "delete"}


def admin_endpoints() -> list[tuple[str, type]]:
    """(concrete path, view class) for every route under /api/v1/admin/, placeholders filled with dummy values."""

    def walk(patterns, prefix=""):
        for p in patterns:
            if isinstance(p, URLResolver):
                yield from walk(p.url_patterns, prefix + str(p.pattern))
            elif isinstance(p, URLPattern) and hasattr(p.callback, "view_class"):
                yield prefix + str(p.pattern), p.callback.view_class

    out = []
    for route, view in walk(get_resolver().url_patterns):
        route = route.lstrip("^").rstrip("$")
        if not route.startswith("api/v1/admin/"):
            continue
        path = re.sub(r"<int:[^>]+>", "999999", route)
        path = re.sub(r"<[^>]+>", "nothing-here", path)
        out.append(("/" + path, view))
    return out


ENDPOINTS = admin_endpoints()


def methods(view: type) -> list[str]:
    return [m for m in ("get", "post", "put", "patch", "delete") if hasattr(view, m)]


def allowed(view: type, method: str, codes: set[str]) -> bool | None:
    """None when the method has no permission entry (must refuse everyone)."""
    needed = getattr(view, "permissions", {}).get(method.upper())
    if needed is None:
        return None
    return bool({needed} if isinstance(needed, str) else set(needed)) and bool(
        ({needed} if isinstance(needed, str) else set(needed)) & codes
    )


def test_the_matrix_covers_the_admin():
    staff_views = [v for _p, v in ENDPOINTS if issubclass(v, StaffView)]
    assert len(staff_views) > 100  # the whole admin API, not a sample


@pytest.mark.parametrize("role", sorted(ROLES))
def test_each_role_reaches_exactly_what_its_permissions_allow(role):
    user = User.objects.create_user(email=f"matrix-{role}@example.com", password="x" * 12, is_staff=True)
    user.roles.add(Role.objects.get(role_code=role))
    codes = set(Role.objects.get(role_code=role).permissions.values_list("permission_code", flat=True))
    client = client_for(user)
    wrong = []
    for path, view in ENDPOINTS:
        if not issubclass(view, StaffView):
            continue
        for method in methods(view):
            ok = allowed(view, method, codes)
            # Safe reads for every role; writes only where they must be refused (refusal happens before any work).
            if ok and method in UNSAFE:
                continue
            status = getattr(client, method)(path, {}, format="json").status_code
            if ok is None and status != 403:
                wrong.append(f"{method.upper()} {path}: no permission entry but {status} (must fail closed)")
            elif ok is False and status != 403:
                wrong.append(f"{method.upper()} {path}: {role} lacks it but got {status}")
            elif ok and status in (401, 403):
                wrong.append(f"{method.upper()} {path}: {role} has it but got {status}")
    assert not wrong, "\n".join(wrong)


def test_nobody_signed_out_and_no_shopper_gets_in():
    shopper = client_for(User.objects.create_user(phone_number="+97455550001"))
    public, wrong = APIClient(), []
    for path, view in ENDPOINTS:
        for method in methods(view):
            if method in UNSAFE and not issubclass(view, StaffView):
                continue  # me/password and friends: covered by their own tests
            anon = getattr(public, method)(path, {}, format="json").status_code
            mine = getattr(shopper, method)(path, {}, format="json").status_code
            if anon != 401:
                wrong.append(f"{method.upper()} {path}: signed out got {anon}")
            if mine != 403:
                wrong.append(f"{method.upper()} {path}: a shopper got {mine}")
    assert not wrong, "\n".join(wrong)


def test_a_temporary_password_opens_nothing_but_choosing_your_own():
    user = User.objects.create_user(email="temp-matrix@example.com", password="x" * 12, is_staff=True)
    user.roles.add(Role.objects.get(role_code="super_admin"))
    User.objects.filter(pk=user.pk).update(must_change_password=True)
    client = client_for(User.objects.get(pk=user.pk))
    open_paths = []
    for path, view in ENDPOINTS:
        if not issubclass(view, StaffView) or not hasattr(view, "get"):
            continue
        response = client.get(path)
        if response.status_code != 403 or response.json()["error"]["code"] != "password_change_required":
            open_paths.append(f"GET {path}: {response.status_code}")
    assert not open_paths, "\n".join(open_paths)
    assert client.get("/api/v1/admin/me").status_code == 200  # who am I, to show the screen
