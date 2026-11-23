from celery import shared_task


@shared_task
def send_due_gift_cards() -> int:
    from payments.giftcards import send_due

    return send_due()
