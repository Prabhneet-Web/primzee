import json
import logging
import urllib.request

from celery import shared_task
from django.conf import settings

log = logging.getLogger(__name__)


# GitHub caps a run request at 65,535 characters: about 500 shades. ponytail: past that, give the API a public address
# and point the VTO's client file at /store/vto/catalog (contactsUrl) instead of sending the list.
MAX_LIST = 60_000


def _compact(items) -> str:
    return json.dumps(items, ensure_ascii=False, separators=(",", ":"))


@shared_task(autoretry_for=(OSError,), retry_backoff=True, max_retries=3)
def deploy_vto(
    client: str,
    version: int,
    contacts: list[dict],
    lashes: list[dict] | None = None,
    frames: list[dict] | None = None,
) -> None:
    """Start the VTO's Publish catalogue workflow with the published lists; it checks each item and deploys."""
    if not settings.VTO_DEPLOY_TOKEN:
        return  # not set up (dev, tests): the snapshot is saved, nothing is sent; the admin says so
    inputs = {"client": client, "version": str(version), "contacts": _compact(contacts)}
    if lashes:  # only when there are some, so a VTO without the input still takes a lenses-only publish
        inputs["lashes"] = _compact(lashes)
    if frames:
        inputs["frames"] = _compact(frames)
    size = len(inputs["contacts"]) + len(inputs.get("lashes", "")) + len(inputs.get("frames", ""))
    if size > MAX_LIST:
        raise ValueError(f"The try-on list is {size} characters; GitHub takes {MAX_LIST}. Use contactsUrl.")
    request = urllib.request.Request(
        f"https://api.github.com/repos/{settings.VTO_DEPLOY_REPO}/actions/workflows/publish.yml/dispatches",
        data=json.dumps({"ref": "main", "inputs": inputs}).encode(),
        headers={
            "Authorization": f"Bearer {settings.VTO_DEPLOY_TOKEN}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        },
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=10):  # noqa: S310
        log.info("try-on deploy started for catalogue v%s", version)
