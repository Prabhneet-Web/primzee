import json
from unittest import mock

import pytest

from administration.tests.test_admin_orders import staff
from tryon.models import VtoAsset

pytestmark = pytest.mark.django_db


def test_textures_reach_the_vto_only_when_published(api, settings, tmp_path, django_capture_on_commit_callbacks):
    settings.MEDIA_ROOT, settings.VTO_DEPLOY_TOKEN = tmp_path, ""
    editor = staff("operations_manager")
    assert api.get("/api/v1/store/vto/catalog").status_code == 404  # nothing published yet
    shade = "PRZ-OLS-OLIVEGRE"
    before = VtoAsset.objects.get(variant__variant_code=shade).texture_version
    edit = {"texture_url": "/contacts/primzee/prz-cl-07/v1.webp", "opacity": "0.85", "is_active": True}
    assert staff("customer_support").put(f"/api/v1/admin/tryon/{shade}", edit, format="json").status_code == 403
    assert editor.put(f"/api/v1/admin/tryon/{shade}", edit, format="json").status_code == 200
    assert VtoAsset.objects.get(variant__variant_code=shade).texture_version == before + 1
    unsafe = editor.put(
        f"/api/v1/admin/tryon/{shade}", {**edit, "texture_url": "https://evil.example/x.png"}, format="json"
    )
    assert unsafe.status_code == 400
    page = editor.get("/api/v1/admin/tryon").json()
    assert page["unpublished_changes"] is True and page["client_code"] == "primzee" and page["auto_deploy"] is False

    published = editor.post("/api/v1/admin/tryon/publish").json()
    assert published["publication_status"] == "succeeded" and published["item_count"] == 30  # 10 products x 3 shades
    response = api.get("/api/v1/store/vto/catalog")
    assert response["Cache-Control"] == "no-store"  # the deploy right after Publish reads this version, not a copy
    catalog = response.json()
    assert set(catalog) == {"version", "contacts", "lashes", "frames"}
    assert catalog["version"] == published["catalog_version"]
    olive = next(c for c in catalog["contacts"] if c["sku"] == shade)
    assert olive == {
        "sku": shade,
        "name": "Olive Story Olive Green",
        "group": "Olive Story",
        "texture": edit["texture_url"],
        "opacity": 0.85,
    }
    assert editor.get("/api/v1/admin/tryon").json()["unpublished_changes"] is False

    editor.put(f"/api/v1/admin/tryon/{shade}", {**edit, "is_active": False}, format="json")
    settings.VTO_DEPLOY_TOKEN = "github-token"
    with (
        mock.patch("tryon.tasks.urllib.request.urlopen") as urlopen,
        django_capture_on_commit_callbacks(execute=True),
    ):
        again = editor.post("/api/v1/admin/tryon/publish").json()
    assert again["item_count"] == 29  # switched off: no Try on button
    sent = urlopen.call_args.args[0]  # Publish starts the VTO's deploy workflow for this version
    assert sent.full_url == "https://api.github.com/repos/Prabhneet-Web/vto/actions/workflows/publish.yml/dispatches"
    inputs = json.loads(sent.data)["inputs"]  # the list travels in the request: PRIMZEE needs no public address
    assert json.loads(sent.data)["ref"] == "main" and inputs["client"] == "primzee"
    assert inputs["version"] == str(again["catalog_version"])
    assert json.loads(inputs["contacts"]) == api.get("/api/v1/store/vto/catalog").json()["contacts"]
    assert sent.headers["Authorization"] == "Bearer github-token"


def test_a_lash_style_joins_the_try_on_with_its_strip(settings, tmp_path, django_capture_on_commit_callbacks):
    """A live lash style with a straightened strip goes to the try-on beside the lenses, while Eyelashes is on."""
    from catalog.tests.test_categories import lashes, switch

    settings.MEDIA_ROOT, settings.VTO_DEPLOY_TOKEN = tmp_path, "github-token"
    owner, editor = staff("super_admin", "owner@example.com"), staff("operations_manager")
    lashes(owner)
    switch(owner, "eyelashes", True)
    row = next(s for s in editor.get("/api/v1/admin/tryon").json()["shades"] if s["variant_code"] == "LS-WIS-ONE")
    assert row["product_kind"] == "lashes" and row["texture_url"] is None

    strip = {"texture_url": "/lashes/primzee/wispy/v1.webp", "opacity": "0.9", "is_active": True}
    lens = {**strip, "texture_url": "/contacts/primzee/prz-cl-07/v1.webp"}
    assert editor.put("/api/v1/admin/tryon/LS-WIS-ONE", lens, format="json").status_code == 400  # a lens on a lash
    assert editor.put("/api/v1/admin/tryon/PRZ-OLS-OLIVEGRE", strip, format="json").status_code == 400  # and back
    assert editor.put("/api/v1/admin/tryon/LS-WIS-ONE", strip, format="json").status_code == 200
    assert editor.get("/api/v1/admin/tryon").json()["unpublished_changes"] is True

    def publish():
        with (
            mock.patch("tryon.tasks.urllib.request.urlopen") as urlopen,
            django_capture_on_commit_callbacks(execute=True),
        ):
            published = editor.post("/api/v1/admin/tryon/publish").json()
        return published, json.loads(urlopen.call_args.args[0].data)["inputs"]

    published, inputs = publish()
    wispy = {"sku": "LS-WIS-ONE", "name": "Wispy Volume", "texture": strip["texture_url"]}
    assert published["item_count"] == 31 and json.loads(inputs["lashes"]) == [wispy]  # 30 shades and the lash
    assert len(json.loads(inputs["contacts"])) == 30

    switch(owner, "eyelashes", False)  # off: the next publish takes it out of the try-on
    published, inputs = publish()
    assert published["item_count"] == 30 and "lashes" not in inputs  # a lenses-only publish, as before lashes


def test_a_frame_colour_joins_the_try_on_with_its_model(settings, tmp_path, django_capture_on_commit_callbacks):
    """A live frame colour with a frame model goes to the try-on beside the lenses, while Glasses is on."""
    from catalog.tests.test_categories import glasses, switch

    settings.MEDIA_ROOT, settings.VTO_DEPLOY_TOKEN = tmp_path, "github-token"
    owner, editor = staff("super_admin", "owner@example.com"), staff("operations_manager")
    glasses(owner)
    switch(owner, "glasses", True)
    row = next(s for s in editor.get("/api/v1/admin/tryon").json()["shades"] if s["variant_code"] == "FR-DOH-BLACK")
    assert row["product_kind"] == "glasses" and row["texture_url"] is None

    model = {"texture_url": "/frames/primzee/fr-doh-black/v1.glb", "opacity": "0.9", "is_active": True}
    strip = {**model, "texture_url": "/lashes/primzee/wispy/v1.webp"}
    assert editor.put("/api/v1/admin/tryon/FR-DOH-BLACK", strip, format="json").status_code == 400  # a strip on a frame
    assert editor.put("/api/v1/admin/tryon/PRZ-OLS-OLIVEGRE", model, format="json").status_code == 400  # and back
    assert editor.put("/api/v1/admin/tryon/FR-DOH-BLACK", model, format="json").status_code == 200
    assert editor.get("/api/v1/admin/tryon").json()["unpublished_changes"] is True

    def publish():
        with (
            mock.patch("tryon.tasks.urllib.request.urlopen") as urlopen,
            django_capture_on_commit_callbacks(execute=True),
        ):
            published = editor.post("/api/v1/admin/tryon/publish").json()
        return published, json.loads(urlopen.call_args.args[0].data)["inputs"]

    published, inputs = publish()
    frame = {"sku": "FR-DOH-BLACK", "name": "Doha Round", "texture": model["texture_url"]}
    assert published["item_count"] == 31 and json.loads(inputs["frames"]) == [frame]  # 30 shades and the frame
    assert "lashes" not in inputs and len(json.loads(inputs["contacts"])) == 30

    switch(owner, "glasses", False)  # off: the next publish takes it out of the try-on
    published, inputs = publish()
    assert published["item_count"] == 30 and "frames" not in inputs


def test_the_shop_finds_a_product_by_shade_code(api):
    """The try-on's "Add to bag" sends only a shade code; the shop opens that shade's product page."""
    found = api.get("/api/v1/store/products?variant=PRZ-OLS-OLIVEGRE").json()["results"]
    assert [p["product_slug"] for p in found] == ["puralenses-olive-story"]
    assert api.get("/api/v1/store/products?variant=NOPE").json()["results"] == []


def test_a_publish_replaces_a_left_over_file_of_the_same_version(settings, tmp_path):
    """QA-W08: storage kept a catalogue file from before (e.g. a database restored from a backup). Publishing
    version N must serve what was just published, not the old file named catalog-vN."""
    from django.core.files.base import ContentFile
    from django.core.files.storage import default_storage
    from django.db.models import Max

    from administration import store_settings
    from tryon import services
    from tryon.models import VtoCatalogPublication

    settings.MEDIA_ROOT, settings.VTO_DEPLOY_TOKEN = tmp_path, ""
    client = store_settings.get("vto_client_code")
    version = (VtoCatalogPublication.objects.aggregate(v=Max("catalog_version"))["v"] or 0) + 1
    default_storage.save(services.path(client, version), ContentFile(b'{"version": 0, "contacts": [], "old": true}'))
    services.publish()
    now = services.published()
    assert now is not None and "old" not in now
