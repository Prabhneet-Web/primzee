from celery import shared_task

from orders import services


@shared_task
def expire_unpaid_orders() -> int:
    return services.expire_unpaid()
