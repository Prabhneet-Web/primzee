import pytest
from django.core.cache import cache
from django.core.management import call_command
from django.test import override_settings
from rest_framework.test import APIClient


@pytest.fixture(scope="session")
def django_db_setup(django_db_setup, django_db_blocker):
    """The mockup catalogue (10 products, 720 SKUs), seeded once; every test rolls back on top of it."""
    with django_db_blocker.unblock(), override_settings(DEBUG=True):
        call_command("seed_demo", stdout=open("/dev/null", "w"))  # noqa: SIM115


@pytest.fixture(autouse=True)
def _isolated_cache(settings):
    """Throttle counters live in the cache; give every test a clean in-memory one."""
    settings.CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
    cache.clear()


@pytest.fixture(autouse=True)
def _plain_http(settings):
    """The test client speaks plain http; in production TLS ends at the proxy. Every other production setting stays."""
    settings.SECURE_SSL_REDIRECT = False
    settings.WEB_REVALIDATE_URL = ""  # no real call to a website from .env (the content tests set their own)


@pytest.fixture(autouse=True)
def _eager_tasks():
    from config.celery import app

    app.conf.task_always_eager = True


@pytest.fixture(autouse=True)
def _orders_without_whatsapp_check(monkeypatch):
    """Live, every order needs its mobile confirmed by a WhatsApp code; tests about other things place plain guest
    orders, so the check starts off here. Its own tests switch it on (orders/tests/test_orders.py)."""
    from administration import store_settings

    monkeypatch.setitem(store_settings.DEFAULTS, "verify_phone_for_orders", False)


@pytest.fixture
def api():
    return APIClient(HTTP_X_CLIENT="primzee-app/1.0.0 (ios)")


@pytest.fixture(autouse=True)
def _books_stay_double_entry(request):
    """After every test that touched the database, whatever it did: each books entry is balanced, and every delivered
    order's payments match its total (accounting/ledger.py). A rule missing from the ledger fails here first."""
    yield
    if "django_db" not in [m.name for m in request.node.iter_markers()] or getattr(
        request.node, "rep_call_failed", True
    ):
        return
    from django.utils import timezone

    from accounting import ledger

    entries = ledger.journal(None, timezone.localdate())
    for e in entries:
        assert sum(d for _a, d, _c in e.lines) == sum(c for _a, _d, c in e.lines), (e.key, e.lines)
    assert ledger.unsettled_orders(entries) == []


@pytest.hookimpl(wrapper=True, tryfirst=True)
def pytest_runtest_makereport(item, call):
    report = yield
    if report.when == "call":
        item.rep_call_failed = report.failed
    return report
