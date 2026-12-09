"""Shopper notifications: a row per message (the audit trail), sent by a Celery task after the transaction commits."""

from django.db import connection, transaction
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from engagement.models import Notification

# Fallback copy until templates are edited in PRIMZEE Admin (notification_templates rows override these).
DEFAULTS = {
    "order.placed": (_("Your PRIMZEE order {order_number}"), _("Thank you. We've received order {order_number}.")),
    "order.paid": (_("Payment received for {order_number}"), _("Your payment for order {order_number} is confirmed.")),
    "order.cancelled": (_("Order {order_number} cancelled"), _("Order {order_number} has been cancelled.")),
    "order.shipped": (_("Order {order_number} is on its way"), _("Order {order_number} has shipped.")),
    "order.ready_for_pickup": (
        _("Order {order_number} is ready to collect"),
        _("Order {order_number} is ready at your pickup point. Bring your order number when you collect it."),
    ),
    "order.delivered": (_("Order {order_number} delivered"), _("Order {order_number} has been delivered.")),
    "return.approved": (
        _("Return approved for {order_number}"),
        _("We've approved your return for order {order_number}. We'll contact you to collect the unopened boxes."),
    ),
    "return.rejected": (
        _("Return request for {order_number}"),
        _("We couldn't accept the return for order {order_number}. Reply to this email if you have questions."),
    ),
    "reminder.due": (
        _("Time for fresh lenses"),
        _("It's time to replace your {label}. Fresh lenses keep your eyes comfortable.\n\nYour reminders: {url}"),
    ),
    "reorder.due": (
        _("Time to reorder your lenses"),
        _("Your {items} are due. Your bag is one tap away: {url}\n\nYou pay at checkout as usual."),
    ),
    "gift_card.received": (
        _("{purchaser_name} sent you a PRIMZEE gift card"),
        _(
            "Hello {recipient_name},\n\n{purchaser_name} sent you a PRIMZEE gift card worth {amount}.\n\n"
            "{gift_message}\n\nYour code: {code}\nEnter it at checkout. Valid until {expires_on}.\n\n{url}"
        ),
    ),
    "gift_card.sent": (
        _("Your gift card for {recipient_name} is on its way"),
        _(
            "We've emailed your {amount} PRIMZEE gift card to {recipient_name}. Thank you.\n\nThe code, in case they "
            "need it: {code}\nValid until {expires_on}.\n\nYour gift cards: {account_url}"
        ),
    ),
    "gift_card.ready": (
        _("Your gift card for {recipient_name} is ready"),
        _(
            "Your {amount} PRIMZEE gift card for {recipient_name} is ready. Thank you.\n\nCode: {code}\n"
            "Valid until {expires_on}.\n\nSend them the code. It's always in your account too: {account_url}"
        ),
    ),
    "wallet.credited": (
        _("{amount} added to your PRIMZEE wallet"),
        _("{amount} is now in your wallet ({why}). Use it at checkout.\n\nYour wallet: {url}"),
    ),
    "wallet.expiring": (
        _("Your wallet credit expires soon"),
        _("{amount} of credit in your PRIMZEE wallet expires on {date}. Use it before then.\n\n{url}"),
    ),
    "points.expiring": (
        _("Your PRIMZEE points expire soon"),
        _(
            "Your {points} points (worth {value}) expire on {date}. Order before then to keep them, and use them "
            "at checkout.\n\nYour points: {url}"
        ),
    ),
    "question.answered": (
        _("Your question about {product_name}"),
        _("You asked: {question}\n\nOur answer: {answer}\n\nSee it on the product page: {url}"),
    ),
}


def message(user, email: str, template_code: str, payload: dict, language: str | None = None) -> None:
    """Queue one message; `payload` fills the template's {placeholders}. Call it after the data is committed.
    `language` is for people without an account here (a gift card's recipient); otherwise the user's own."""
    from engagement.tasks import send_notification

    if not email:
        return  # ponytail: WhatsApp messages need approved templates (open item); email for now
    note = Notification.objects.create(
        user=user,
        channel="email",
        template_code=template_code,
        recipient=email,
        payload={**payload, "language": language or getattr(user, "preferred_language", "en") or "en"},
    )
    send_notification.delay(note.pk)


def notify(order, template_code: str) -> None:
    message(order.user, order.customer_email, template_code, {"order_number": order.order_number})


def send_due_reminders() -> int:
    """Daily (Celery beat): "time for fresh lenses" for every reminder due, then on to its next date."""
    from datetime import timedelta
    from zoneinfo import ZoneInfo

    from django.conf import settings
    from django.utils import timezone

    from engagement.models import LensReminder

    today = timezone.now().astimezone(ZoneInfo("Asia/Qatar")).date()
    sent = 0
    for reminder in LensReminder.objects.filter(is_active=True, next_due_on__lte=today).select_related("user"):
        user = reminder.user
        language = user.preferred_language if user.preferred_language in ("en", "ar") else "en"
        url = f"{settings.SITE_URL}/{language}/account?tab=reminders"
        message(user, user.email or "", "reminder.due", {"label": reminder.reminder_label, "url": url})
        while reminder.next_due_on <= today:
            reminder.next_due_on += timedelta(days=reminder.interval_days)
        reminder.save(update_fields=["next_due_on", "updated_at"])
        sent += 1
    return sent


def count(event: str, product_id: int | None = None, channel: str | None = None) -> None:
    """One more `event` today (per product where it has one, per channel), after the request's changes are saved:
    one statement, so any number of shoppers at once can't lose a count, and nothing is counted for a request that
    failed. The channel is the request's (website or app) unless given, e.g. the order's for a gateway's webhook."""
    from core.middleware import client

    if channel is None:
        name = client.get()
        channel = "app" if name.startswith("primzee-app") else "web" if name.startswith("primzee-web") else ""

    def bump():
        with connection.cursor() as c:
            c.execute(
                "INSERT INTO daily_counts (day, event, product_id, channel, count) VALUES (%s, %s, %s, %s, 1) "
                "ON CONFLICT (day, event, product_id, channel) DO UPDATE SET count = daily_counts.count + 1",
                [timezone.localdate(), event, product_id, channel],
            )

    transaction.on_commit(bump)
