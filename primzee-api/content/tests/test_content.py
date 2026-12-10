import json
from unittest import mock

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from administration.models import AuditLog
from administration.tests.test_admin_orders import staff
from content.models import Page, SiteText

pytestmark = pytest.mark.django_db
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def shop(lang="en") -> APIClient:
    return APIClient(HTTP_X_CLIENT="primzee-web/0.1.0", HTTP_ACCEPT_LANGUAGE=lang)


def test_site_text_edits_reach_the_shop_per_language_and_can_be_reset(settings, django_capture_on_commit_callbacks):
    settings.WEB_REVALIDATE_URL, settings.REVALIDATE_SECRET = "http://web.test/api/revalidate", "s3cret"
    editor, support = staff("operations_manager"), staff("customer_support")
    body = {"value": "Your eyes, <em>reimagined</em>.", "value_ar": ""}
    assert support.put("/api/v1/admin/site-text/home.heroTitle", body, format="json").status_code == 403

    with (
        mock.patch("content.tasks.urllib.request.urlopen") as urlopen,
        django_capture_on_commit_callbacks(execute=True),
    ):
        saved = editor.put("/api/v1/admin/site-text/home.heroTitle", body, format="json")
    assert saved.status_code == 200 and saved.json()["updated_by"] == "operations_manager@example.com"
    sent = urlopen.call_args.args[0]  # the website is told to refresh, with the shared secret
    assert json.loads(sent.data) == {"tags": ["content"]} and sent.headers["X-revalidate-secret"] == "s3cret"

    def texts(lang="en"):  # the seeded image slots (media.*) aside: they're pictures, checked elsewhere
        got = shop(lang).get("/api/v1/store/site-text").json()["texts"]
        return {k: v for k, v in got.items() if not k.startswith("media.")}

    assert texts() == {"home.heroTitle": body["value"]}
    assert texts("ar") == {}  # blank Arabic keeps the default

    bad = editor.put("/api/v1/admin/site-text/Not a key", body, format="json")
    assert bad.status_code == 400
    assert editor.delete("/api/v1/admin/site-text/home.heroTitle").status_code == 204
    assert not SiteText.objects.exclude(text_key__startswith="media.").exists() and texts() == {}
    assert list(AuditLog.objects.values_list("action_code", flat=True)) == ["content.text", "content.text_reset"]


def test_pages_publish_in_both_languages_and_keep_off_shop_routes():
    editor = staff("operations_manager")
    launch = shop().get("/api/v1/store/pages").json()
    assert [p["slug"] for p in launch] == ["help", "lens-care", "delivery", "returns", "terms", "privacy"]
    privacy = shop("ar").get("/api/v1/store/pages/privacy").json()
    assert privacy["title"] == "سياسة الخصوصية" and "cookies" in [s["anchor"] for s in privacy["sections"]]

    page = {
        "slug": "shop",
        "title": "Shipping to Lusail",
        "sections": [{"heading": "When", "body": "Next day.", "body_ar": ""}],
        "footer_group": "help",
    }
    taken = editor.post("/api/v1/admin/pages", page, format="json")
    assert taken.status_code == 400 and "slug" in taken.json()["error"]["fields"]
    created = editor.post("/api/v1/admin/pages", {**page, "slug": "lusail"}, format="json")
    assert created.status_code == 201
    ar = shop("ar").get("/api/v1/store/pages/lusail").json()
    assert ar["title"] == "Shipping to Lusail" and ar["sections"][0]["body"] == "Next day."  # English until translated

    hidden = editor.put("/api/v1/admin/pages/lusail", {**page, "slug": "lusail", "is_published": False}, format="json")
    assert hidden.status_code == 200 and shop().get("/api/v1/store/pages/lusail").status_code == 404
    assert editor.delete("/api/v1/admin/pages/lusail").status_code == 204 and not Page.objects.filter(slug="lusail")


def test_media_uploads_accept_real_images_only(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    editor = staff("operations_manager")
    before = editor.get("/api/v1/admin/media").json()["count"]  # the demo's pictures are already in the library
    image = SimpleUploadedFile("photo.png", PNG, content_type="image/png")
    uploaded = editor.post("/api/v1/admin/media", {"file": image, "alt_text": "Model, hazel eyes"}, format="multipart")
    assert uploaded.status_code == 201, uploaded.json()
    asset = uploaded.json()
    assert asset["content_type"] == "image/png" and asset["url"].startswith("http://testserver/media/content/")
    assert asset["url"].endswith(".png") and "photo" not in asset["url"]  # our own random name

    disguised = SimpleUploadedFile("x.png", b"<svg onload=alert(1)>", content_type="image/png")
    refused = editor.post("/api/v1/admin/media", {"file": disguised}, format="multipart")
    assert refused.status_code == 400 and refused.json()["error"]["code"] == "unsupported_image"
    with mock.patch("content.services.MAX_UPLOAD_BYTES", 10):
        big = editor.post("/api/v1/admin/media", {"file": SimpleUploadedFile("b.png", PNG)}, format="multipart")
    assert big.json()["error"]["code"] == "file_too_large"
    assert editor.get("/api/v1/admin/media").json()["count"] == before + 1


def test_shop_sections_carry_their_admin_copy_and_photo():
    filters = shop("ar").get("/api/v1/store/filters", {"category": "coloured-lenses"}).json()
    families = next(f for f in filters["attributes"] if f["attribute_code"] == "color_family")["options"]
    brown = next(o for o in families if o["value"] == "brown")
    assert brown["description"] == "دافئة، هادئة، ومشرقة بلطف." and brown["image_url"].endswith(
        "/media/content/demo/eye-brown.webp"
    )
