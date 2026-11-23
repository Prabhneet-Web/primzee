from celery import shared_task


@shared_task
def send_due_reorders() -> int:
    from shopping.reorders import send_due

    return send_due()
