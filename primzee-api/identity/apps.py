from django.apps import AppConfig
from django.db.models.signals import post_migrate


class IdentityConfig(AppConfig):
    name = "identity"

    def ready(self) -> None:
        from identity.permissions import sync_roles

        post_migrate.connect(sync_roles, sender=self)
