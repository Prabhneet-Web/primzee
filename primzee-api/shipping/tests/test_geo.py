"""Use my location: OpenStreetMap's answer becomes the city and the street and area; outside Qatar is refused before
any lookup, a failed lookup says to type the address, and a repeat spot is answered from the cache."""

import io
import json
from unittest import mock

import pytest
from django.core.cache import cache

pytestmark = pytest.mark.django_db
URL = "/api/v1/store/address-from-location"


def reply(address: dict):
    return io.BytesIO(json.dumps({"address": address}).encode())


def test_a_spot_in_doha_fills_the_city_and_the_street_and_area(api):
    cache.clear()
    corniche = {"road": "Al Corniche Street", "neighbourhood": "Souq Waqif", "suburb": "Al Jasra", "city": "Doha"}
    with mock.patch(
        "shipping.geo.urllib.request.urlopen", return_value=reply({**corniche, "country_code": "qa"})
    ) as get:
        found = api.get(URL, {"latitude": "25.29490123", "longitude": "51.531"}, HTTP_ACCEPT_LANGUAGE="ar")
        again = api.get(URL, {"latitude": "25.29491", "longitude": "51.53101"}, HTTP_ACCEPT_LANGUAGE="ar")  # 1 m away
    assert found.status_code == 200, found.json()
    assert found.json() == {"city": "Doha", "address_line": "Al Corniche Street, Al Jasra"}
    assert get.call_count == 1 and again.json() == found.json()
    sent = get.call_args.args[0]
    assert "accept-language=ar" in sent.full_url and sent.get_header("User-agent")  # OpenStreetMap's rule

    with mock.patch(
        "shipping.geo.urllib.request.urlopen", return_value=reply({"town": "Al Wakrah", "country_code": "qa"})
    ):
        assert api.get(URL, {"latitude": 25.1659, "longitude": 51.6034}).json() == {
            "city": "Al Wakrah",
            "address_line": "",
        }


def test_outside_qatar_or_a_failed_lookup_says_what_to_do(api):
    cache.clear()
    with mock.patch("shipping.geo.urllib.request.urlopen") as get:
        dubai = api.get(URL, {"latitude": 25.2, "longitude": 55.27})
    assert dubai.status_code == 400 and dubai.json()["error"]["code"] == "outside_qatar" and not get.called
    with mock.patch("shipping.geo.urllib.request.urlopen", return_value=reply({"country_code": "bh"})):
        assert api.get(URL, {"latitude": 26.1, "longitude": 50.75}).json()["error"]["code"] == "outside_qatar"
    with mock.patch("shipping.geo.urllib.request.urlopen", side_effect=TimeoutError):
        failed = api.get(URL, {"latitude": 25.3, "longitude": 51.5})
    assert failed.status_code == 503 and "Type the address" in failed.json()["error"]["message"]
    assert api.get(URL, {"latitude": "north"}).status_code == 400
