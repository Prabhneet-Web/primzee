"""Try-on domain. The database drives the VTO: textures per colour are published as catalog.json."""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Now

from core.models import in_choices


class VtoAsset(models.Model):
    """One try-on lens texture per colour (variant): every power of a colour looks the same on the eye."""

    variant = models.OneToOneField("catalog.ProductVariant", on_delete=models.CASCADE, related_name="vto_asset")
    texture_url = models.CharField(max_length=500)
    texture_version = models.IntegerField(default=1, db_default=1)
    opacity = models.DecimalField(max_digits=3, decimal_places=2, default=0.90, db_default=0.90)
    is_active = models.BooleanField(default=True, db_default=True)
    updated_at = models.DateTimeField(auto_now=True, db_default=Now())

    class Meta:
        db_table = "vto_assets"
        constraints = [
            models.CheckConstraint(condition=Q(opacity__gt=0, opacity__lte=1), name="vto_assets_opacity_range")
        ]

    def __str__(self) -> str:
        return f"texture for variant {self.variant_id}"


class PublicationStatus(models.TextChoices):
    SUCCEEDED = "succeeded"
    FAILED = "failed"


class VtoCatalogPublication(models.Model):
    """Log of every catalog.json the backend published for the VTO."""

    client_code = models.CharField(max_length=40)
    catalog_version = models.IntegerField()
    item_count = models.IntegerField()
    publication_status = models.CharField(max_length=10, choices=PublicationStatus.choices)
    published_by_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    published_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "vto_catalog_publications"
        constraints = [
            models.UniqueConstraint(fields=["client_code", "catalog_version"], name="vto_publications_version_unique"),
            in_choices("vto_publications_status_check", "publication_status", PublicationStatus),
        ]

    def __str__(self) -> str:
        return f"{self.client_code} v{self.catalog_version}"
