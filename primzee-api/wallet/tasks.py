from celery import shared_task


@shared_task
def expire_wallet_credit() -> int:
    from wallet.services import expire_due

    return expire_due()


@shared_task
def remind_expiring_wallet_credit() -> int:
    from wallet.services import remind_expiring

    return remind_expiring()


@shared_task
def pay_wallet_bonuses() -> int:
    from wallet.services import pay_bonuses

    return pay_bonuses()
