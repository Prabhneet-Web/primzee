"""Customers > Messages: the contact form keeps every message, matched to the customer and order; staff open, take,
note and close them; support and order staff can, finance can't; a customer's erasure blanks their messages."""

import pytest
from django.utils import timezone

from administration.tests.test_admin_orders import cod_order, staff
from engagement.models import ContactMessage
from identity.account import erase, export
from identity.models import User

pytestmark = pytest.mark.django_db
INBOX = "/api/v1/admin/messages"


def send(api, **extra):
    body = {
        "name": "  Noor   Al-Thani ",
        "email": "noor@example.com",
        "phone_number": "5555 7788",
        "topic": "order",
        "message": "My lenses haven't arrived.",
        **extra,
    }
    return api.post("/api/v1/store/contact", body, format="json")


def test_the_contact_form_keeps_the_message_matched_to_the_customer_and_order(api, mailoutbox):
    order = cod_order()
    noor = User.objects.create_user(phone_number="+97455557788", phone_verified_at=timezone.now())
    assert send(api, order_number=order.order_number.lower()).status_code == 202
    kept = ContactMessage.objects.get()
    assert (kept.name, kept.user, kept.order, kept.message_status) == ("Noor Al-Thani", noor, order, "new")
    assert kept.phone_number == "+97455557788" and kept.topic_label  # topic in words, for the list
    assert len(mailoutbox) == 1  # still emailed to support as before


def test_staff_open_take_note_and_close_a_message_and_the_badge_counts_new_ones(api):
    send(api)
    send(api, message="Second one", email="other@example.com")
    support = staff("customer_support", "inbox-support@example.com")
    assert support.get("/api/v1/admin/dashboard").json()["todo"]["messages"] == 2

    page = support.get(INBOX, {"status": "new"}).json()
    assert page["counts"] == {"new": 2} and page["results"][0]["excerpt"] == "My lenses haven't arrived."
    first = page["results"][0]["id"]
    opened = support.get(f"{INBOX}/{first}").json()  # reading it takes it
    assert opened["message_status"] == "open" and opened["assigned_to"] == "inbox-support@example.com"
    assert any(a["name"] == "inbox-support@example.com" for a in opened["assignees"])

    noted = support.post(f"{INBOX}/{first}/notes", {"body": "Called her: delivery tomorrow."}, format="json")
    assert noted.status_code == 201 and noted.json()["notes"][0]["body"] == "Called her: delivery tomorrow."
    done = support.patch(f"{INBOX}/{first}", {"message_status": "done"}, format="json").json()
    assert done["message_status"] == "done" and done["done_at"]
    assert support.get(INBOX, {"q": "second"}).json()["count"] == 1
    assert support.get("/api/v1/admin/dashboard").json()["todo"]["messages"] == 1
    owner = staff("super_admin", "inbox-owner@example.com")  # Activity names the sender and links the message
    logged = owner.get("/api/v1/admin/audit", {"action": "message."}).json()["results"]
    assert {(r["target"], r["link_kind"], r["link_key"]) for r in logged} == {("Noor Al-Thani", "message", str(first))}


def test_only_message_handlers_see_the_inbox():
    for role, allowed in (("customer_support", 200), ("order_manager", 200), ("finance_manager", 403)):
        assert staff(role, f"inbox-{role}@example.com").get(INBOX).status_code == allowed, role


def test_a_customers_messages_are_in_their_data_and_blanked_when_they_are_erased(api):
    noor = User.objects.create_user(
        email="noor@example.com", phone_number="+97455557788", phone_verified_at=timezone.now()
    )
    send(api)
    assert export(noor)["messages"][0]["message"] == "My lenses haven't arrived."
    detail = staff("super_admin", "inbox-owner@example.com").get(f"/api/v1/admin/customers/{noor.pk}").json()
    assert [m["message_status"] for m in detail["messages"]] == ["new"]
    erase(noor)
    kept = ContactMessage.objects.get()
    assert (kept.name, kept.phone_number, kept.message, kept.user_id) == ("", "", "", None)
