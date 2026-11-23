"""Administration domain: the append-only audit log and runtime store settings."""

from django.conf import settings
from django.db import models
from django.db.models.functions import Now


class AuditLog(models.Model):
    """Who changed what and when, for every admin write. Append-only."""

    actor_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    action_code = models.CharField(max_length=40)
    entity_type = models.CharField(max_length=40)
    entity_id = models.BigIntegerField(null=True, blank=True)
    change_set = models.JSONField(null=True, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "audit_logs"
        indexes = [
            models.Index(fields=["entity_type", "entity_id", "-created_at"], name="audit_logs_entity_idx"),
            models.Index(fields=["actor_user", "-created_at"], name="audit_logs_actor_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.action_code} {self.entity_type} {self.entity_id}"


class StoreSetting(models.Model):
    """Runtime settings edited in PRIMZEE Admin; defaults and checks live in administration.store_settings."""

    setting_key = models.CharField(max_length=60, unique=True)
    setting_value = models.JSONField()
    description = models.CharField(max_length=255, blank=True, default="", db_default="")
    updated_by_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    updated_at = models.DateTimeField(auto_now=True, db_default=Now())

    class Meta:
        db_table = "store_settings"

    def __str__(self) -> str:
        return self.setting_key
