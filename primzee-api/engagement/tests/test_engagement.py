import pytest
from django.core import mail

from engagement.models import NewsletterSubscriber

pytestmark = pytest.mark.django_db


def test_contact_emails_support_with_the_shopper_as_reply_to(api):
    r = api.post(
        "/api/v1/store/contact",
        {"name": "Mona\nBcc: x@evil.test", "email": "mona@example.com", "topic": "complaint", "message": "Late box"},
        format="json",
    )
    assert r.status_code == 202
    (sent,) = mail.outbox
    assert sent.reply_to == ["mona@example.com"] and "\n" not in sent.subject
    assert "Late box" in sent.body


def test_contact_rejects_an_unknown_topic_with_field_errors(api):
    body = {"name": "M", "email": "m@example.com", "topic": "x", "message": "hi"}
    r = api.post("/api/v1/store/contact", body, format="json")
    assert r.status_code == 400 and "topic" in r.json()["error"]["fields"]


def test_newsletter_needs_consent_and_resubscribes_idempotently(api):
    body = {"email": "Mona@Example.com", "consent": True, "subscribed_from": "footer"}
    assert api.post("/api/v1/store/newsletter", {**body, "consent": False}, format="json").status_code == 400
    assert api.post("/api/v1/store/newsletter", body, format="json").status_code == 201
    assert api.post("/api/v1/store/newsletter", body, format="json").status_code == 201
    assert NewsletterSubscriber.objects.filter(email="mona@example.com").count() == 1
