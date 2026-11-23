"""Subscribe & reorder plans and lens replacement reminders."""

import uuid
from datetime import timedelta

import pytest
from rest_framework.test import APIClient

from engagement.models import LensReminder
from engagement.services import send_due_reminders
from identity.models import User
from orders.tests.test_orders import ADDRESS, SKU
from shopping.models import ReorderPlan
from shopping.reorders import link, send_due, today

pytestmark = pytest.mark.django_db


def order_with_reorder(client, days=30):
    added = client.post(
        "/api/v1/store/cart/items",
        {"items": [{"sku_code": SKU, "quantity": 2}], "reorder_every_days": days},
        format="json",
    )
    assert added.status_code == 201 and added.json()["lines"][0]["reorder_every_days"] == days
    token = added["X-Cart-Token"]
    body = {
        "phone_number": "5555 1234",
        **ADDRESS,
        "shipping_method_code": "standard",
        "payment_method": "card",
        "accept_terms": True,
    }
    placed = client.post(
        "/api/v1/store/orders", body, format="json", HTTP_X_CART_TOKEN=token, HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4())
    )
    assert placed.status_code == 201, placed.json()
    return placed.json()


def test_a_reorder_line_becomes_a_plan_with_a_one_tap_link(mailoutbox):
    user = User.objects.create_user(email="mariam@example.com")
    shopper = APIClient()
    shopper.force_authenticate(user)
    order_with_reorder(shopper)

    (plan,) = shopper.get("/api/v1/store/me/reorders").json()
    assert plan["interval_days"] == 30 and plan["next_due_on"] == str(today() + timedelta(days=30))
    assert [(i["sku_code"], i["quantity"]) for i in plan["items"]] == [(SKU, 2)]

    # Due today: one email with a link that fills any bag (no sign-in), and the plan moves on.
    ReorderPlan.objects.filter(pk=plan["id"]).update(next_due_on=today())
    assert send_due() == 1 and send_due() == 0
    assert len(mailoutbox) == 1 and "/en/reorder/" in mailoutbox[0].body
    token = link(ReorderPlan.objects.get(pk=plan["id"])).rsplit("/", 1)[1]
    guest = APIClient()
    bag = guest.post(f"/api/v1/store/reorder-links/{token}")
    assert bag.status_code == 200 and bag.json()["lines"][0]["quantity"] == 2
    assert guest.post("/api/v1/store/reorder-links/not-a-token").status_code == 410

    url = f"/api/v1/store/me/reorders/{plan['id']}"
    changed = shopper.patch(url, {"interval_days": 60}, format="json").json()
    assert changed["next_due_on"] == str(today() + timedelta(days=60))
    assert shopper.patch(url, {"interval_days": 45}, format="json").status_code == 400  # 30, 60 or 90 only
    other = APIClient()
    other.force_authenticate(User.objects.create_user(email="other@example.com"))
    assert other.patch(url, {"plan_status": "paused"}, format="json").status_code == 404
    assert shopper.patch(url, {"plan_status": "cancelled"}, format="json").status_code == 204
    assert shopper.get("/api/v1/store/me/reorders").json() == []


def test_guests_get_no_plan(api):
    order_with_reorder(api)
    assert not ReorderPlan.objects.exists()


def test_lens_reminders_are_sent_on_their_date_then_repeat(mailoutbox):
    user = User.objects.create_user(email="sara@example.com")
    shopper = APIClient()
    shopper.force_authenticate(user)
    url = "/api/v1/store/me/reminders"
    made = shopper.post(
        url, {"reminder_label": "Olive Story", "interval_days": 30, "next_due_on": str(today())}, format="json"
    )
    assert made.status_code == 201, made.json()
    bad = {"reminder_label": "x", "interval_days": 0, "next_due_on": str(today())}
    assert shopper.post(url, bad, format="json").status_code == 400

    assert send_due_reminders() == 1 and send_due_reminders() == 0
    assert len(mailoutbox) == 1 and "Olive Story" in mailoutbox[0].body
    reminder = LensReminder.objects.get()
    assert reminder.next_due_on == today() + timedelta(days=30)

    replaced = shopper.post(f"{url}/{reminder.pk}/replaced").json()
    assert replaced["next_due_on"] == str(today() + timedelta(days=30))
    assert shopper.delete(f"{url}/{reminder.pk}").status_code == 204
