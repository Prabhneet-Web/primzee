from celery import shared_task
from django.core.mail import send_mail
from django.utils import timezone, translation

from engagement.models import Notification, NotificationTemplate
from engagement.services import DEFAULTS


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
    send_mail(subject.format(**note.payload), body.format(**note.payload), None, [note.recipient])
    note.notification_status, note.sent_at = "sent", timezone.now()
    note.save(update_fields=["notification_status", "sent_at"])


@shared_task
def send_due_reminders() -> int:
    from engagement.services import send_due_reminders as send

    return send()
