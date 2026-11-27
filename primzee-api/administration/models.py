"""Administration domain: the append-only audit log, runtime store settings and saved list views."""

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


class SavedView(models.Model):
    """A list's filters saved under a name (the address's query string), for one person or shared with the team."""

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="saved_views")
    screen = models.CharField(max_length=60, help_text="The admin path the view belongs to, e.g. /orders")
    view_name = models.CharField(max_length=60)
    query = models.CharField(max_length=1000, help_text="The query string, without the leading ?")
    shared = models.BooleanField(default=False, db_default=False)
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "saved_views"
        constraints = [
            models.UniqueConstraint(fields=["owner", "screen", "view_name"], name="saved_views_one_name_per_screen")
        ]

    def __str__(self) -> str:
        return f"{self.screen}: {self.view_name}"


class RecordType(models.TextChoices):
    ORDER = "order"
    CUSTOMER = "customer"
    PURCHASE_ORDER = "purchase_order"


class RecordNote(models.Model):
    """A staff note on an order, customer or purchase order. With a date it is a follow-up: someone (the assignee,
    else its author) does something by then, and ticks it off."""

    record_type = models.CharField(max_length=20, choices=RecordType.choices)
    record_key = models.CharField(max_length=40, help_text="Order number, customer id or purchase order id")
    body = models.TextField(max_length=2000)
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())
    due_on = models.DateField(null=True, blank=True)
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    done_at = models.DateTimeField(null=True, blank=True)
    done_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        db_table = "record_notes"
        indexes = [
            models.Index(fields=["record_type", "record_key", "-created_at"], name="record_notes_record_idx"),
            models.Index(
                fields=["due_on"],
                condition=models.Q(due_on__isnull=False, done_at__isnull=True),
                name="record_notes_open_idx",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(record_type__in=["order", "customer", "purchase_order"]),
                name="record_notes_type_check",
            )
        ]

    def __str__(self) -> str:
        return f"{self.record_type}:{self.record_key}"
