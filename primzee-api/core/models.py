from django.db import models
from django.db.models import Q
from django.db.models.functions import Now


class Timestamped(models.Model):
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())
    updated_at = models.DateTimeField(auto_now=True, db_default=Now())

    class Meta:
        abstract = True


def in_choices(name: str, field: str, choices: type[models.Choices]) -> models.CheckConstraint:
    """The schema's `CHECK (field IN (...))`, so enums are enforced by the database, not just Python."""
    return models.CheckConstraint(condition=Q(**{f"{field}__in": choices.values}), name=name)
