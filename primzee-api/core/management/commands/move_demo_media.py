"""Puts the demo pictures in the image library and points every record at the library copy.

The website ships no pictures: products, colour families, banners and its image slots all use images that staff
manage in PRIMZEE Admin (Images, Website text). Safe to run again: each picture is added to the library once.
"""

from pathlib import Path

from django.conf import settings
from django.core.files import File
from django.core.files.storage import default_storage
from django.core.management.base import BaseCommand
from django.db import transaction

from catalog.models import AttributeOption, ProductMedia
from content.models import MediaAsset, SiteText
from content.services import published
from engagement.models import Banner

DEMO = Path(__file__).resolve().parents[2] / "demo_media"
TYPES = {".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png"}
# The website's image slots (Admin > Website text > Images) and the demo picture each starts with.
SLOTS = {
    "media.heroFallback": "hero-model.jpg",
    "media.aboutStory": "story-hero.jpg",
    "media.tryImage": "lookbook-flower.jpg",
}


def library_url(name: str) -> str:
    """The address the website and app load a library file from (as the Images screen gives it)."""
    url = default_storage.url(name)
    return url if "://" in url else settings.API_PUBLIC_URL.rstrip("/") + url


class Command(BaseCommand):
    help = "Put the demo pictures in the image library; point products, colours, banners and image slots at them."

    def handle(self, *args, **options):
        urls: dict[str, str] = {}
        for path in sorted(DEMO.iterdir()):
            if path.suffix not in TYPES:
                continue
            name = f"content/demo/{path.name}"
            if not MediaAsset.objects.filter(file=name).exists():
                if not default_storage.exists(name):
                    with path.open("rb") as f:
                        default_storage.save(name, File(f))
                MediaAsset.objects.create(
                    file=name,
                    alt_text=path.stem.replace("-", " ").capitalize(),
                    content_type=TYPES[path.suffix],
                    size_bytes=path.stat().st_size,
                )
            urls[f"/demo/{path.name}"] = library_url(name)

        moved = 0
        with transaction.atomic():
            for old, new in urls.items():
                moved += ProductMedia.objects.filter(media_url=old).update(media_url=new)
                moved += AttributeOption.objects.filter(image_url=old).update(image_url=new)
                for field in ("image_url", "image_url_ar", "mobile_image_url", "mobile_image_url_ar"):
                    moved += Banner.objects.filter(**{field: old}).update(**{field: new})
            for key, file in SLOTS.items():
                slot, _ = SiteText.objects.get_or_create(text_key=key)
                if not slot.value:  # a picture staff already chose stays
                    slot.value = slot.value_ar = urls[f"/demo/{file}"]
                    slot.save(update_fields=["value", "value_ar", "updated_at"])
                    moved += 1
            published("content", "catalog")
        left = (
            ProductMedia.objects.filter(media_url__startswith="/demo/").count()
            + AttributeOption.objects.filter(image_url__startswith="/demo/").count()
            + Banner.objects.filter(image_url__startswith="/demo/").count()
        )
        self.stdout.write(f"{len(urls)} pictures in the library; {moved} references moved; {left} still local.")
