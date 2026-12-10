"""Production settings that only switch on with deploy environment variables (docs/deploy/aws-deployment.md)."""

import os
import subprocess
import sys

from config.celery import app


def test_beat_hours_are_read_as_utc():
    # config/celery.py writes Doha 08:00 as hour=5: read in Doha time, shoppers would get reminders at 05:00.
    assert str(app.timezone) == "UTC"
    assert app.conf.beat_schedule["send-lens-reminders"]["schedule"].hour == {5}


def test_uploads_go_to_s3_behind_the_cdn_when_a_bucket_is_set():
    script = (
        "import django; django.setup()\n"
        "from django.core.files.storage import storages; s = storages['default']\n"
        "print(type(s).__name__, s.url('content/abc.jpg'), s.object_parameters['CacheControl'], s.file_overwrite)"
    )
    deploy = {"AWS_STORAGE_BUCKET_NAME": "primzee-media", "AWS_S3_CUSTOM_DOMAIN": "cdn.primzee.com"}
    out = subprocess.run(  # noqa: S603 -- this interpreter and a fixed script
        [sys.executable, "-c", script],
        env={**os.environ, "DJANGO_SETTINGS_MODULE": "config.settings", **deploy},
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split()
    assert out == [
        "S3Storage",
        "https://cdn.primzee.com/content/abc.jpg",
        "public,",
        "max-age=31536000,",
        "immutable",
        "False",
    ]
