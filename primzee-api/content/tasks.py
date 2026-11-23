import json
import logging
import urllib.request

from celery import shared_task
from django.conf import settings

log = logging.getLogger(__name__)


@shared_task(autoretry_for=(OSError,), retry_backoff=True, max_retries=3)
def refresh_website(tags: list[str]) -> None:
    """Tell PRIMZEE Web an admin edit happened, so pages show it on the next visit instead of within minutes."""
    if not settings.WEB_REVALIDATE_URL:
        return  # ponytail: no web hook configured (tests, CI); the site's one-minute cache catches up anyway
    request = urllib.request.Request(  # noqa: S310 (URL comes from settings, not users)
        settings.WEB_REVALIDATE_URL,
        data=json.dumps({"tags": tags}).encode(),
        headers={"Content-Type": "application/json", "X-Revalidate-Secret": settings.REVALIDATE_SECRET},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=5):  # noqa: S310
        log.info("website refreshed: %s", tags)
