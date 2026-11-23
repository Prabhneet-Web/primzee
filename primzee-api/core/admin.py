"""/django-admin: superuser-only fallback. Registers every PRIMZEE model; PRIMZEE Admin is the real tool."""

from django.apps import apps
from django.conf import settings
from django.contrib import admin


class NoPasswordAdmin(admin.ModelAdmin):
    exclude = ("password",)


for app_label in settings.LOCAL_APPS:
    for model in apps.get_app_config(app_label).get_models():
        admin.site.register(model, NoPasswordAdmin if model.__name__ == "User" else admin.ModelAdmin)
