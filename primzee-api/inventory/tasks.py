from celery import shared_task

from content.services import published
from inventory.expiry import end_due_markdowns
from inventory.services import write_off_unsellable


@shared_task
def write_off_unsellable_lots() -> int:
    return write_off_unsellable()


@shared_task
def end_markdowns() -> int:
    """Markdowns past their end date stop; regular prices come back on the website."""
    ended = end_due_markdowns()
    if ended:
        published("catalog")
    return ended
