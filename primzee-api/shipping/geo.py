"""Use my location: the phone's position becomes the city and the street and area of an address, looked up on
OpenStreetMap (Nominatim). Qatar's zone, street and building numbers have no public lookup, so the shopper still
types those from the blue plate; the position itself goes with the order as the driver's map pin."""

import json
import logging
import urllib.parse
import urllib.request

from django.conf import settings
from django.core.cache import cache
from django.utils import translation
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from administration import store_settings
from core.errors import ApiError
from shipping.delivery import same_day_reaches

log = logging.getLogger(__name__)
NOMINATIM = "https://nominatim.openstreetmap.org/reverse"
# ponytail: OpenStreetMap's free service allows about one lookup a second for the whole shop; past launch volumes,
# run our own Nominatim or move to Amazon Location (the cache below already spares repeat spots).


def _outside() -> ApiError:
    return ApiError("outside_qatar", _("That spot is outside Qatar. We deliver in Qatar only."), 400)


def address_at(latitude: float, longitude: float, lang: str) -> dict:
    if not (24.4 <= latitude <= 26.2 and 50.7 <= longitude <= 51.7):  # a box around Qatar: no lookup needed
        raise _outside()
    key = f"geo:{latitude:.4f}:{longitude:.4f}:{lang}"  # about 11 m: neighbours share one lookup
    if (known := cache.get(key)) is not None:
        return known
    query = urllib.parse.urlencode(
        {"format": "jsonv2", "lat": f"{latitude:.6f}", "lon": f"{longitude:.6f}", "zoom": 18, "accept-language": lang}
    )
    request = urllib.request.Request(  # noqa: S310 (a fixed https address)
        f"{NOMINATIM}?{query}", headers={"User-Agent": settings.GEOCODER_USER_AGENT}
    )
    try:
        with urllib.request.urlopen(request, timeout=5) as reply:  # noqa: S310
            found = json.load(reply).get("address") or {}
    except (OSError, ValueError, AttributeError):
        log.warning("address lookup failed", exc_info=True)
        raise ApiError("lookup_failed", _("We couldn't look up that spot. Type the address instead."), 503) from None
    if found.get("country_code") != "qa":
        raise _outside()
    area = found.get("suburb") or found.get("neighbourhood") or found.get("quarter") or found.get("city_district")
    # Inside a municipality OpenStreetMap may name only it (Lusail comes back as "Al-Daayen"): a place name that is
    # one of the delivery areas wins, so same-day accepts the address (round 4). Then the usual order.
    keys = ("city", "town", "village", "suburb", "quarter", "neighbourhood", "state")
    names: list[str] = [str(found[k]) for k in keys if found.get(k)]
    city = next((n for n in names if same_day_reaches(n) and store_settings.get("same_day_areas")), None)
    result = {
        "city": (city or (names[0] if names else ""))[:80],
        "address_line": ", ".join(part for part in (found.get("road"), area) if part)[:255],
    }
    cache.set(key, result, 60 * 60 * 24 * 30)
    return result


class SpotInput(serializers.Serializer):
    latitude = serializers.FloatField(min_value=-90, max_value=90)
    longitude = serializers.FloatField(min_value=-180, max_value=180)


class FoundAddress(serializers.Serializer):
    city = serializers.CharField()
    address_line = serializers.CharField(help_text="Street and area; empty when the map has neither")


class AddressFromLocationView(APIView):
    permission_classes = [AllowAny]  # guests check out too
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "geo"

    @extend_schema(parameters=[SpotInput], responses=FoundAddress, tags=["checkout"])
    def get(self, request):
        spot = SpotInput(data=request.query_params)
        spot.is_valid(raise_exception=True)
        lang = "ar" if translation.get_language() == "ar" else "en"
        return Response(address_at(spot.validated_data["latitude"], spot.validated_data["longitude"], lang))
