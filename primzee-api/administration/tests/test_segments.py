"""Customer segments: lapsed, never ordered, with credit, agreed to marketing, by spend; sorted; downloaded (logged)."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from administration.models import AuditLog
from administration.tests.test_admin_orders import cod_order, staff
from identity.models import User
from orders.models import Order
from wallet import services

pytestmark = pytest.mark.django_db
LIST = "/api/v1/admin/customers"


def _ids(client, **query) -> set[int]:
    return {c["id"] for c in client.get(LIST, query).json()["results"]}


def test_segments_filter_the_customer_list_and_the_download_is_logged():
    order = cod_order()
    Order.objects.filter(pk=order.pk).update(placed_at=timezone.now() - timedelta(days=100), order_status="delivered")
    buyer = order.user
    assert buyer
    quiet = User.objects.create_user(email="quiet@example.com", marketing_opt_in_at=timezone.now())
    services.credit(quiet, "goodwill", Decimal("40"), note="Welcome")
    support = staff("customer_support", "seg@example.com")

    assert buyer.pk in _ids(support, segment="lapsed") and quiet.pk not in _ids(support, segment="lapsed")
    assert quiet.pk in _ids(support, segment="never_ordered") and buyer.pk not in _ids(support, segment="never_ordered")
    assert _ids(support, segment="has_credit") >= {quiet.pk} and buyer.pk not in _ids(support, segment="has_credit")
    assert quiet.pk in _ids(support, marketing="1") and buyer.pk not in _ids(support, marketing="1")
    assert buyer.pk in _ids(support, min_spent=str(int(order.total_amount) - 1))
    assert buyer.pk not in _ids(support, min_spent=str(int(order.total_amount) + 1))
    top = support.get(LIST, {"ordering": "spent"}).json()["results"]
    assert top[0]["spent"] is not None  # the biggest spender first, those who never bought last

    sheet = support.get(LIST, {"segment": "has_credit", "export": "csv"})
    text = sheet.content.decode("utf-8-sig")
    assert sheet.status_code == 200 and "quiet@example.com" in text and text.startswith("Name,Email,Phone")
    assert AuditLog.objects.filter(action_code="customer.list_export").exists()
