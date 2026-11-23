"""Shopper-facing content run from PRIMZEE Admin, in English and Arabic.

- SiteText: an edit to one website string. The website ships the defaults (its dictionaries); a row here wins.
- Page: help and legal pages made of sections (staff add, edit, reorder and publish them).
- MediaAsset: images staff upload for pages, site text image slots and banners.
"""

import re

from django.conf import settings
from django.core.validators import RegexValidator
from django.db import models
from django.db.models import Q
from django.db.models.functions import Now

from core.models import Timestamped, in_choices

TEXT_KEY_PATTERN = re.compile(r"^[a-z][A-Za-z0-9-]*(\.[A-Za-z0-9-]+)+$")  # e.g. home.heroTitle
TEXT_KEY = RegexValidator(TEXT_KEY_PATTERN, "Use a dotted website text key, e.g. home.heroTitle.")


class SiteText(models.Model):
    text_key = models.CharField(max_length=120, unique=True, validators=[TEXT_KEY])
    value = models.TextField(blank=True, default="", db_default="")  # blank: keep the English default
    value_ar = models.TextField(blank=True, default="", db_default="")  # blank: keep the Arabic default
    updated_at = models.DateTimeField(auto_now=True, db_default=Now())
    updated_by_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        db_table = "site_texts"

    def __str__(self) -> str:
        return self.text_key


class FooterGroup(models.TextChoices):
    HELP = "help", "Help"
    LEGAL = "legal", "Legal"
    NONE = "", "Not in the footer"


class PageLayout(models.TextChoices):
    SECTIONS = "sections", "Sections with headings"
    FAQ = "faq", "Questions that expand (FAQ)"


class Page(Timestamped):
    slug = models.SlugField(max_length=60, unique=True)
    title = models.CharField(max_length=120)
    title_ar = models.CharField(max_length=120, blank=True, default="", db_default="")
    seo_description = models.CharField(max_length=300, blank=True, default="", db_default="")
    seo_description_ar = models.CharField(max_length=300, blank=True, default="", db_default="")
    # [{"heading", "heading_ar", "body", "body_ar", "anchor"}], in display order
    sections = models.JSONField(default=list, db_default=models.Value([], models.JSONField()))
    layout = models.CharField(max_length=10, choices=PageLayout.choices, default="sections", db_default="sections")
    footer_group = models.CharField(max_length=10, blank=True, choices=FooterGroup.choices, default="", db_default="")
    sort_order = models.IntegerField(default=0, db_default=0)
    is_published = models.BooleanField(default=True, db_default=True)
    show_draft_notice = models.BooleanField(default=False, db_default=False)  # "pending legal review"
    updated_by_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        db_table = "pages"
        ordering = ["footer_group", "sort_order", "pk"]
        constraints = [
            models.CheckConstraint(condition=Q(footer_group__in=FooterGroup.values), name="pages_footer_group_check"),
            in_choices("pages_layout_check", "layout", PageLayout),
        ]

    def __str__(self) -> str:
        return self.slug


class MediaAsset(models.Model):
    file = models.FileField(upload_to="content/%Y/%m/")
    alt_text = models.CharField(max_length=200, blank=True, default="", db_default="")
    alt_text_ar = models.CharField(max_length=200, blank=True, default="", db_default="")
    content_type = models.CharField(max_length=40)
    size_bytes = models.IntegerField()
    uploaded_by_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "media_assets"
        ordering = ["-created_at", "-pk"]

    def __str__(self) -> str:
        return self.file.name or ""
