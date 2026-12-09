from datetime import date

from celery import shared_task
from django.core.mail import send_mail
from django.utils import timezone, translation
from django.utils.formats import date_format

from engagement.models import Notification, NotificationTemplate
from engagement.services import DEFAULTS


def readable_day(value):
    """A day in a message ("2027-12-05") as Qatar reads it, in the message's language: "5 December 2027"."""
    try:
        return date_format(date.fromisoformat(value), "j F Y") if isinstance(value, str) and len(value) == 10 else value
    except ValueError:
        return value


@shared_task(autoretry_for=(OSError,), retry_backoff=True, max_retries=5)
def send_notification(notification_id: int) -> None:
    note = Notification.objects.get(pk=notification_id)
    if note.notification_status != "queued":
        return  # already sent: retries are harmless
    language = note.payload.get("language", "en")
    template = NotificationTemplate.objects.filter(
        template_code=note.template_code, channel=note.channel, language_code=language
    ).first()
    with translation.override(language):
        subject, body = (
            (template.subject, template.body)
            if template
            else (str(DEFAULTS[note.template_code][0]), str(DEFAULTS[note.template_code][1]))
        )
        values = {k: readable_day(v) for k, v in note.payload.items()}
    send_mail(subject.format(**values), body.format(**values), None, [note.recipient])
    note.notification_status, note.sent_at = "sent", timezone.now()
    note.save(update_fields=["notification_status", "sent_at"])


@shared_task
def send_due_reminders() -> int:
    from engagement.services import send_due_reminders as send

    return send()
