"""Notes and follow-ups on records: whoever can see a record can note it; a dated note is a follow-up for its
assignee, counted on their badge and alerts until ticked off; only its author deletes a note."""

from datetime import timedelta

import pytest
from django.utils import timezone

from administration.models import RecordNote
from administration.tests.test_admin_orders import cod_order, staff
from identity.models import User

pytestmark = pytest.mark.django_db
NOTES = "/api/v1/admin/notes"


def test_a_note_on_an_order_becomes_a_follow_up_for_a_colleague_until_ticked_off():
    order = cod_order()
    support = staff("customer_support", "notes-cs@example.com")
    manager = staff("order_manager", "notes-om@example.com")
    om = User.objects.get(email="notes-om@example.com")
    record = {"record_type": "order", "record_key": order.order_number}

    plain = support.post(NOTES, {**record, "body": "Customer asked to leave it with the guard."}, format="json")
    assert plain.status_code == 201 and plain.json()["due_on"] is None
    today = str(timezone.localdate())
    task = support.post(
        NOTES,
        {**record, "body": "Call to confirm the address.", "due_on": today, "assigned_to_id": om.pk},
        format="json",
    ).json()
    assert task["assigned_to"] == "notes-om@example.com" and task["mine"] is True

    listed = manager.get(NOTES, record).json()
    assert [n["body"] for n in listed["notes"]] == [
        "Call to confirm the address.",
        "Customer asked to leave it with the guard.",
    ]
    assert any(a["id"] == om.pk for a in listed["assignees"])
    assert manager.get("/api/v1/admin/badges").json()["follow_ups"] == 1
    mine = manager.get("/api/v1/admin/follow-ups", {"state": "due"}).json()
    assert [n["id"] for n in mine["results"]] == [task["id"]]

    RecordNote.objects.filter(pk=task["id"]).update(due_on=timezone.localdate() - timedelta(days=1))
    alerts = {a["code"] for a in manager.get("/api/v1/admin/alerts").json()}
    assert "follow_ups_late" in alerts

    done = manager.patch(f"{NOTES}/{task['id']}", {"done": True}, format="json").json()
    assert done["done_at"] and done["done_by"] == "notes-om@example.com"
    assert manager.get("/api/v1/admin/badges").json()["follow_ups"] == 0
    assert manager.patch(f"{NOTES}/{plain.json()['id']}", {"done": True}, format="json").status_code == 409

    assert manager.delete(f"{NOTES}/{task['id']}").status_code == 404  # not theirs to delete
    assert support.delete(f"{NOTES}/{task['id']}").status_code == 204


def test_notes_follow_the_records_permission_and_refuse_bad_input():
    order = cod_order()
    keeper = staff("inventory_manager", "notes-inv@example.com")  # sees stock, not orders
    assert keeper.get(NOTES, {"record_type": "order", "record_key": order.order_number}).status_code == 403
    owner = staff("super_admin", "notes-owner@example.com")
    missing = owner.post(NOTES, {"record_type": "order", "record_key": "PRZ-NOPE", "body": "x"}, format="json")
    assert missing.status_code == 404
    past = str(timezone.localdate() - timedelta(days=1))
    late = owner.post(
        NOTES, {"record_type": "order", "record_key": order.order_number, "body": "x", "due_on": past}, format="json"
    )
    assert late.status_code == 400 and "due_on" in late.json()["error"]["fields"]
