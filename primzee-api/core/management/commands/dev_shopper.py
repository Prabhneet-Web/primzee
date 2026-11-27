"""Development only: a signed-in shopper for browser tests. Creates (or reuses) a shopper by phone, adds wallet credit,
and prints a web session as JSON: {"access", "refresh", "user_id"}. The tests put those in the browser's cookies.
Refuses unless DEBUG, so it can never mint sessions on a live server."""

import json
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from identity.models import User
from identity.services import start_session
from wallet import services as wallet


class Command(BaseCommand):
    help = "Development only: a shopper with wallet credit and a web session, for browser tests."

    def add_arguments(self, parser):
        parser.add_argument("--phone", default="+97455550999")
        parser.add_argument("--name", default="Test Shopper")
        parser.add_argument("--wallet", default="0", help="QAR of credit from PRIMZEE that never expires")
        parser.add_argument("--expiring", default="0", help="QAR of promo credit that expires in 3 days")

    def handle(self, *args, **opts):
        if not settings.DEBUG:
            raise CommandError("dev_shopper only runs with DJANGO_DEBUG=1.")
        user, _ = User.objects.get_or_create(
            phone_number=opts["phone"],
            defaults={"first_name": opts["name"], "phone_verified_at": timezone.now()},
        )
        if (amount := Decimal(opts["wallet"])) > 0:
            wallet.credit(user, "goodwill", amount, note="Test credit")
        if (amount := Decimal(opts["expiring"])) > 0:
            wallet.credit(user, "promo", amount, expires_on=wallet.today() + timedelta(days=3), note="Test credit")
        access, refresh = start_session(user, "web", "dev_shopper")
        self.stdout.write(json.dumps({"access": access, "refresh": refresh, "user_id": user.pk}))
