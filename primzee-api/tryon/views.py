from drf_spectacular.utils import extend_schema
from rest_framework.response import Response

from catalog.views import PublicView
from core.errors import ApiError
from tryon import services


class PublishedCatalogView(PublicView):
    """The try-on shades as last published: `{version, contacts}`, read by the VTO's build when it deploys."""

    @extend_schema(responses={200: dict}, tags=["store"])
    def get(self, request):
        data = services.published()
        if data is None:
            raise ApiError("not_published", "The try-on catalogue hasn't been published yet.", 404)
        response = Response(data)
        response["Cache-Control"] = "no-store"  # a deploy right after Publish must read the new version, not a CDN copy
        return response
