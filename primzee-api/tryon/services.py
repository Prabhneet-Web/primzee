"""The try-on catalogue: PRIMZEE's live shades as the VTO app's `contacts` list, its live lash styles as `lashes` and
its live frame colours as `frames` (sku = PRIMZEE variant code).

Publish saves a numbered snapshot (storage: vto/<client>/catalog-v<N>.json, served at GET /api/v1/store/vto/catalog)
and starts the VTO's deploy with that list in the request (tasks.deploy_vto), so PRIMZEE needs no public address for
it. The VTO build checks every lens and deploys; shoppers then load the VTO's own catalog.json. The VTO keeps its
textures (lens textures, straightened lash strips and frame models built from product photos), brand colour and allowed
websites.
"""

import json
from collections import Counter

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import transaction
from django.db.models import Max

from administration import store_settings
from tryon.models import VtoAsset, VtoCatalogPublication
from tryon.tasks import deploy_vto


def path(client: str, version: int) -> str:
    # One file per version, never rewritten: a read during a publish gets the previous version, not half a file.
    # ponytail: old versions stay (a few KB each) as the publish history; prune if storage ever matters.
    return f"vto/{client}/catalog-v{version}.json"


def catalog() -> dict:
    """Every active texture on a live shade (lenses), lash style or frame colour of a live product in a category that's
    on."""
    assets = (
        VtoAsset.objects.filter(
            is_active=True,
            variant__variant_status="active",
            variant__product__product_status="active",
            variant__product__category__is_active=True,
        )
        .select_related("variant__product__category")
        .order_by("variant__product__product_name", "variant__sort_order")
    )
    lenses = [a for a in assets if a.variant.product.category.product_kind == "lenses"]
    lashes = [a for a in assets if a.variant.product.category.product_kind == "lashes"]
    frames = [a for a in assets if a.variant.product.category.product_kind == "glasses"]
    versions = Counter(a.variant.product_id for a in lashes + frames)

    def named(a: VtoAsset) -> str:  # the version's name only when its product has several in the try-on
        return a.variant.product.product_name + (
            f" {a.variant.variant_name}" if versions[a.variant.product_id] > 1 else ""
        )

    return {
        "contacts": [
            {
                "sku": a.variant.variant_code,
                "name": f"{a.variant.product.product_name} {a.variant.variant_name}",
                "group": a.variant.product.product_name,  # the try-on picks a collection first, then its shades
                "texture": a.texture_url,
                "opacity": float(a.opacity),
            }
            for a in lenses
        ],
        # The VTO adds each strip's shape (its ratio, curl and button picture) from its own import, by texture.
        "lashes": [{"sku": a.variant.variant_code, "name": named(a), "texture": a.texture_url} for a in lashes],
        # Each frame colour on one of the VTO's frame models (texture = its .glb), which brings its size and lenses.
        "frames": [{"sku": a.variant.variant_code, "name": named(a), "texture": a.texture_url} for a in frames],
    }


def publish(by=None) -> VtoCatalogPublication:
    data, client = catalog(), store_settings.get("vto_client_code")
    version = (VtoCatalogPublication.objects.aggregate(v=Max("catalog_version"))["v"] or 0) + 1
    status = "succeeded"
    try:
        snapshot = json.dumps({"version": version, **data}, ensure_ascii=False).encode()
        name = path(client, version)
        if default_storage.exists(name):  # left over from before (a restored database): save would rename ours
            default_storage.delete(name)
        default_storage.save(name, ContentFile(snapshot))
    except OSError:
        status = "failed"  # ponytail: storage errors are logged as a failed publication; staff press Publish again
    publication = VtoCatalogPublication.objects.create(
        client_code=client,
        catalog_version=version,
        item_count=len(data["contacts"]) + len(data["lashes"]) + len(data["frames"]),
        publication_status=status,
        published_by_user=by,
    )
    if status == "succeeded":
        transaction.on_commit(
            lambda: deploy_vto.delay(publication.client_code, version, data["contacts"], data["lashes"], data["frames"])
        )
    return publication


def published() -> dict | None:
    """The catalogue as last published (what the VTO deploys), or None before the first publish."""
    client = store_settings.get("vto_client_code")
    last = (
        VtoCatalogPublication.objects.filter(client_code=client, publication_status="succeeded")
        .order_by("-catalog_version")
        .first()
    )
    if last is None:
        return None
    try:
        with default_storage.open(path(client, last.catalog_version)) as f:
            return json.loads(f.read())
    except FileNotFoundError:
        return None  # its file was removed by hand: treated as not published
