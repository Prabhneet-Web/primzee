import os

from celery import Celery
from celery.schedules import crontab

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

app = Celery("primzee")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()
app.conf.beat_schedule = {
    "expire-unpaid-orders": {"task": "orders.tasks.expire_unpaid_orders", "schedule": 60.0},
    # Lots that fall below the minimum shelf life leave sellable stock (nightly, Doha 02:00 = 23:00 UTC).
    "write-off-unsellable-lots": {
        "task": "inventory.tasks.write_off_unsellable_lots",
        "schedule": crontab(hour=23, minute=0),
    },
    # Markdowns past their end date: regular prices back (Doha 00:10 = 21:10 UTC).
    "end-markdowns": {"task": "inventory.tasks.end_markdowns", "schedule": crontab(hour=21, minute=10)},
    # Lens replacement and reorder reminders, each morning (Doha 08:00 = 05:00 UTC).
    "send-lens-reminders": {"task": "engagement.tasks.send_due_reminders", "schedule": crontab(hour=5, minute=0)},
    "expire-wallet-credit": {"task": "wallet.tasks.expire_wallet_credit", "schedule": crontab(hour=21, minute=5)},
    # Top-ups kept long enough earn their wallet bonus (Doha 00:20 = 21:20 UTC), after the expiry run.
    "pay-wallet-bonuses": {"task": "wallet.tasks.pay_wallet_bonuses", "schedule": crontab(hour=21, minute=20)},
    # Closed months recomputed against their saved balances (Doha 03:30 = 00:30 UTC).
    "check-closed-books": {"task": "accounting.tasks.check_closed_books", "schedule": crontab(hour=0, minute=30)},
    "remind-expiring-wallet-credit": {
        "task": "wallet.tasks.remind_expiring_wallet_credit",
        "schedule": crontab(hour=5, minute=15),
    },
    "send-gift-cards": {"task": "payments.tasks.send_due_gift_cards", "schedule": crontab(hour=5, minute=10)},
    "send-reorder-reminders": {"task": "shopping.tasks.send_due_reorders", "schedule": crontab(hour=5, minute=5)},
    # Orders past their return window earn their points (Doha 02:30 = 23:30 UTC).
    "finalize-points": {"task": "shopping.tasks.finalize_points", "schedule": crontab(hour=23, minute=30)},
    # Points with no order for points_expiry_months expire (Doha 02:40); a reminder goes 30 days before (08:20).
    "expire-points": {"task": "shopping.tasks.expire_points", "schedule": crontab(hour=23, minute=40)},
    "remind-expiring-points": {"task": "shopping.tasks.remind_expiring_points", "schedule": crontab(hour=5, minute=20)},
    # Prescription photos past the shop's keep time, and uploads nobody saved, are deleted (Doha 03:00 = 00:00 UTC).
    "tidy-prescription-files": {
        "task": "optical.tasks.tidy_prescription_files",
        "schedule": crontab(hour=0, minute=0),
    },
    # Last week's figures to finance staff: Sunday 08:00 Doha (05:00 UTC), the first day of Qatar's working week.
    "send-weekly-summary": {
        "task": "accounting.tasks.send_weekly_summary",
        "schedule": crontab(hour=5, minute=0, day_of_week="sun"),
    },
}
