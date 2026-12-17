from celery import shared_task


@shared_task
def send_due_reorders() -> int:
    from shopping.reorders import send_due

    return send_due()


@shared_task
def finalize_points() -> int:
    from shopping.rewards import finalize_due

    return finalize_due()


@shared_task
def expire_points() -> int:
    from shopping.rewards import expire_due

    return expire_due()


@shared_task
def remind_expiring_points() -> int:
    from shopping.rewards import remind_expiring

    return remind_expiring()
