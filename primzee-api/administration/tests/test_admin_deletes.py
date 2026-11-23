import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from administration.tests.test_admin_orders import cod_order, staff
from catalog.models import Brand, Product
from content.tests.test_content import PNG
from engagement.models import Banner
from identity.models import User

pytestmark = pytest.mark.django_db


def test_settings_rows_delete_unless_an_order_used_them(api):
    admin = staff("super_admin")
    cod_order()  # uses the standard delivery option
    used = admin.delete("/api/v1/admin/shipping-methods/standard")
    assert used.status_code == 409 and used.json()["error"]["message"].startswith("1 order used this")

    new = {
        "method_code": "lusail_eve",
        "method_name": "Lusail evening",
        "carrier_code": "primzee",
        "estimated_days_min": 0,
        "estimated_days_max": 1,
    }
    created = admin.post("/api/v1/admin/shipping-methods", {**new, "base_rate_amount": "10"}, format="json")
    assert created.status_code == 201, created.json()
    assert admin.delete("/api/v1/admin/shipping-methods/lusail_eve").status_code == 204

    for path, body in [
        ("pickup-points", {"point_name": "Kiosk", "address_text": "Mall", "city": "Doha"}),
        ("delivery-slots", {"slot_label": "Late", "start_time": "21:00", "end_time": "23:00"}),
        ("reward-tiers", {"tier_name": "Platinum", "min_spend_12m": "9000", "earn_multiplier": "2"}),
    ]:
        row = admin.post(f"/api/v1/admin/{path}", body, format="json")
        assert row.status_code == 201, row.json()
        assert admin.delete(f"/api/v1/admin/{path}/{row.json()['id']}").status_code == 204
    assert staff("customer_support", "s2@example.com").delete("/api/v1/admin/reward-tiers/1").status_code == 403


def test_removed_staff_leave_the_list_and_can_be_invited_again(api):
    admin = staff("super_admin")
    invite = {
        "email": "sam@example.com",
        "first_name": "Sam",
        "roles": ["customer_support"],
        "is_active": True,
        "password": "Sam-Packs-Lenses-26",
    }
    sam = admin.post("/api/v1/admin/staff", invite, format="json").json()
    me = User.objects.get(email="super_admin@example.com")
    assert admin.delete(f"/api/v1/admin/staff/{me.pk}").status_code == 409  # never yourself

    assert admin.delete(f"/api/v1/admin/staff/{sam['id']}").status_code == 204
    assert "sam@example.com" not in [s["email"] for s in admin.get("/api/v1/admin/staff").json()]
    gone = User.objects.get(pk=sam["id"])
    assert not gone.is_active and not gone.roles.exists()
    back = admin.post("/api/v1/admin/staff", invite, format="json")
    assert back.status_code == 201 and back.json()["id"] == sam["id"]


def test_images_delete_unless_still_shown(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    editor = staff("super_admin")

    def upload():
        r = editor.post("/api/v1/admin/media", {"file": SimpleUploadedFile("p.png", PNG)}, format="multipart")
        return r.json()

    before = editor.get("/api/v1/admin/media").json()["count"]  # the demo's pictures are already in the library
    shown, spare = upload(), upload()
    Banner.objects.create(banner_title="Eid", placement_code="home_hero", image_url=shown["url"])
    refused = editor.delete(f"/api/v1/admin/media/{shown['id']}")
    assert refused.status_code == 409 and "Banners" in refused.json()["error"]["message"]
    assert editor.delete(f"/api/v1/admin/media/{spare['id']}").status_code == 204
    assert editor.get("/api/v1/admin/media").json()["count"] == before + 1


def test_brands_are_added_renamed_and_deleted_when_unused(api):
    admin = staff("super_admin")
    added = admin.post("/api/v1/admin/brands", {"brand_name": "  Lumi   Eyes "}, format="json")
    assert added.status_code == 201 and added.json()["brand_name"] == "Lumi Eyes"
    assert admin.post("/api/v1/admin/brands", {"brand_name": "lumi eyes"}, format="json").status_code == 400
    brand = Brand.objects.get(pk=added.json()["id"])
    assert brand.brand_slug == "lumi-eyes"

    in_use = Product.objects.order_by("pk")[0].brand
    refused = admin.delete(f"/api/v1/admin/brands/{in_use.pk}")
    assert refused.status_code == 409 and "Move" in refused.json()["error"]["message"]
    assert admin.put(f"/api/v1/admin/brands/{brand.pk}", {"brand_name": "Lumi"}, format="json").status_code == 200
    assert admin.delete(f"/api/v1/admin/brands/{brand.pk}").status_code == 204
