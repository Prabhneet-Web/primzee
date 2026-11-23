from celery import shared_task

from inventory.services import write_off_unsellable


@shared_task
def write_off_unsellable_lots() -> int:
    return write_off_unsellable()
