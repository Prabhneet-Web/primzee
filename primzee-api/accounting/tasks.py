from datetime import date, timedelta
from decimal import Decimal

from celery import shared_task
from django.conf import settings
from django.core.mail import send_mail
from django.utils import formats, timezone, translation
from django.utils.translation import gettext as _

from accounting import ledger


@shared_task
def check_closed_books() -> int:
    """Nightly: closed months against the balances saved when they were closed, and delivered orders paid in full
    (the overview shows the result). Returns how many accounts of the closed months changed."""
    return len(ledger.nightly_checks(refresh=True)["drift"])


def week_figures(start: date, end: date) -> dict:
    """Last week against the week before, from the same functions as Accounts and Analytics."""
    from accounting.insights import _taken, marketing, operations, reorder

    read = ledger.Reader()
    before = (start - timedelta(days=7), end - timedelta(days=7))
    now = ledger.profit_and_loss(start, end, t=read.net(start, end))
    was = ledger.profit_and_loss(*before, t=read.net(*before))
    m, o = marketing(start, end), operations(start, end)
    steps = {s["key"]: s["count"] for s in m["funnel"]}
    return {
        "start": start,
        "end": end,
        "net_sales": now["net_sales"],
        "net_sales_before": was["net_sales"],
        "gross_profit": now["gross_profit"],
        "gross_margin": now["gross_margin"],
        "orders": steps["order"],
        "orders_before": _taken(*before).count(),
        "new_customers": sum(c["new_customers"] for c in m["channels"]),
        "visits": steps["visit"],
        "on_time": o["on_time"],
        "late": o["late"],
        "late_now": len(o["late_now"]),
        "returned": o["returned_boxes"],
        "delivered": o["delivered_boxes"],
        "return_rate": o["return_rate"],
        "reorder": len(reorder(30)["rows"]),
    }


def needs_attention(start: date, end: date) -> list[str]:
    """The Accounts overview's warnings and errors, worded in the active language."""
    from accounting.views import _checks

    checks = _checks(ledger.Reader().balances(timezone.localdate()), start, end)
    return [c["title"] for c in checks if c["level"] in ("error", "warn")]


def week_email(f: dict) -> tuple[str, str]:
    """The summary in the active language: a line per figure, only the figures there's something to say about."""

    def qar(v: Decimal) -> str:
        return _("QAR %(amount)s") % {"amount": f"{v:,.2f}"}  # 1,234.50 in both languages, as in the admin

    def change(now: Decimal | int, before: Decimal | int) -> str:
        if not before:
            return _("nothing the week before") if now else _("same as the week before")
        pct = ((Decimal(now) - Decimal(before)) * 100 / abs(Decimal(before))).quantize(Decimal(1))
        if not pct:
            return _("same as the week before")
        if pct > 0:
            return _("up %(pct)s%% on the week before") % {"pct": pct}
        return _("down %(pct)s%% on the week before") % {"pct": -pct}

    days = _("%(start)s to %(end)s") % {
        "start": formats.date_format(f["start"], "j M"),
        "end": formats.date_format(f["end"], "j M Y"),
    }
    lines = [
        _("Sales (delivered): %(amount)s, %(change)s")
        % {"amount": qar(f["net_sales"]), "change": change(f["net_sales"], f["net_sales_before"])},
        _("Gross profit: %(amount)s (%(margin)s%%)")
        % {"amount": qar(f["gross_profit"]), "margin": f["gross_margin"] if f["gross_margin"] is not None else "—"},
        _("Orders taken: %(n)s, %(change)s") % {"n": f["orders"], "change": change(f["orders"], f["orders_before"])},
        _("New customers: %(n)s") % {"n": f["new_customers"]},
    ]
    if f["visits"]:
        lines.append(
            _("Visits that ordered: %(pct)s%%")
            % {"pct": (Decimal(f["orders"]) * 100 / f["visits"]).quantize(Decimal("0.1"))}
        )
    if f["on_time"] is not None:
        lines.append(_("Delivered on time: %(pct)s%% (%(late)s late)") % {"pct": f["on_time"], "late": f["late"]})
    if f["late_now"]:
        lines.append(_("Orders late right now (past the time promised): %(n)s") % {"n": f["late_now"]})
    if f["delivered"]:
        lines.append(
            _("Boxes returned so far: %(back)s of %(sent)s delivered (%(pct)s%%)")
            % {"back": f["returned"], "sent": f["delivered"], "pct": f["return_rate"]}
        )
    if f["reorder"]:
        lines.append(_("Items to reorder (they run out within 30 days): %(n)s") % {"n": f["reorder"]})
    if f["attention"]:
        lines += ["", _("Needs attention in Accounts:"), *(f"• {t}" for t in f["attention"])]
    link = f"{settings.ADMIN_URL}/reports?tab=analytics&from={f['start']}&to={f['end']}"
    body = "\n".join(
        [
            _("PRIMZEE, %(days)s") % {"days": days},
            "",
            *lines,
            "",
            _("See the week in PRIMZEE Admin: %(link)s") % {"link": link},
            "",
            _("You get this because you can see the shop's money. Turn it off in Settings > Reports."),
        ]
    )
    return _("PRIMZEE week: %(days)s") % {"days": days}, body


@shared_task
def send_weekly_summary() -> int:
    """Sunday morning: last week (Sunday to Saturday, Qatar's working week) against the week before, emailed to
    everyone who can see the money (reports.finance), each in their own language. Settings > Reports turns it off.
    Returns how many were sent."""
    from administration import store_settings
    from identity.models import User

    if not store_settings.get("weekly_summary"):
        return 0
    end = timezone.localdate() - timedelta(days=1)
    start = end - timedelta(days=6)
    figures = week_figures(start, end)
    emails: dict[str, tuple[str, str]] = {}  # one per language
    people = (
        User.objects.filter(is_active=True, is_staff=True, roles__permissions__permission_code="reports.finance")
        .exclude(email__isnull=True)
        .exclude(email="")
        .distinct()
    )
    for person in people:
        lang = person.preferred_language or "en"
        if lang not in emails:
            with translation.override(lang):
                emails[lang] = week_email({**figures, "attention": needs_attention(start, end)})
        send_mail(*emails[lang], None, [str(person.email)])
    return len(people)
