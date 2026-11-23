from django.db import transaction
from django.utils.translation import gettext as _

from content.tasks import refresh_website
from core.errors import ApiError

# First bytes of the image types staff may upload. The browser's Content-Type is not trusted; SVG is refused
# (it can carry script).
_SIGNATURES = {
    "image/jpeg": lambda b: b.startswith(b"\xff\xd8\xff"),
    "image/png": lambda b: b.startswith(b"\x89PNG\r\n\x1a\n"),
    "image/webp": lambda b: b[:4] == b"RIFF" and b[8:12] == b"WEBP",
    "image/avif": lambda b: b[4:12] in (b"ftypavif", b"ftypavis"),
}
MAX_UPLOAD_BYTES = 8 * 1024 * 1024


def image_type(head: bytes) -> str:
    """The real type of an uploaded image from its first bytes, or a 400 that says what is accepted."""
    for content_type, matches in _SIGNATURES.items():
        if matches(head):
            return content_type
    raise ApiError(
        "unsupported_image", _("Upload a JPEG, PNG, WebP or AVIF image."), fields={"file": ["unsupported_type"]}
    )


def published(*tags: str) -> None:
    """After the admin write commits, refresh the website's cached copies of these tags."""
    transaction.on_commit(lambda: refresh_website.delay(list(tags)))
