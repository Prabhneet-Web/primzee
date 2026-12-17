from celery import shared_task

from optical import services


@shared_task
def tidy_prescription_files() -> int:
    return services.tidy_files()
