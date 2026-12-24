"""Staff-operated, append-only manual rate publication. No remote URLs are fetched."""

from decimal import Decimal, InvalidOperation
from datetime import date
from urllib.parse import urlsplit
from django.conf import settings
from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError
from django.core.exceptions import ValidationError
from django.db import transaction, IntegrityError
from django.db.models import Max
from django.utils import timezone
from market.models import Observation
from market.services.core import MAX


class Command(BaseCommand):
    help = "Publish a checked wholesale observation. Run only as a trusted operator."

    def add_arguments(self, parser):
        for k in [
            "reviewer",
            "district",
            "market",
            "statistic",
            "date",
            "source",
            "pkr",
            "kg",
        ]:
            parser.add_argument("--" + k, required=True)
        parser.add_argument("--basis", choices=["DELIVERED", "PICKUP"], required=True)

    @transaction.atomic
    def handle(self, **d):
        user = User.objects.filter(
            username=d["reviewer"], is_staff=True, is_active=True
        ).first()
        if not user:
            raise CommandError("An active staff reviewer is required.")
        try:
            url = urlsplit(d["source"])
            rate = Decimal(d["pkr"])
            kg = int(d["kg"])
            day = date.fromisoformat(d["date"])
            if (
                url.scheme != "https"
                or url.hostname not in settings.RATE_HOSTS
                or url.username
                or url.password
            ):
                raise CommandError(
                    "Use an HTTPS reference on a configured RATE_HOSTS domain."
                )
            if (
                not rate.is_finite()
                or not 0 < rate <= Decimal(MAX) / 100
                or rate.as_tuple().exponent < -2
                or not 0 < kg <= 1000000
                or day > timezone.localdate()
            ):
                raise CommandError(
                    "Check date, unit and price. Use at most two decimal places."
                )
        except (InvalidOperation, ValueError) as exc:
            raise CommandError("Invalid number, source or date.") from exc
        params = dict(
            demo=settings.DEMO,
            district=d["district"].strip(),
            market=d["market"].strip(),
            statistic=d["statistic"].strip(),
            date=day,
            basis=d["basis"],
            crop="Wheat",
            grade="A",
        )
        revision = 1 + (
            Observation.objects.filter(**params).aggregate(latest=Max("revision"))[
                "latest"
            ]
            or 0
        )
        row = Observation(
            **params,
            source_url=d["source"],
            unit_kg=kg,
            amount_paisa=int(rate * 100),
            reviewed_by=user,
            revision=revision,
        )
        try:
            row.full_clean()
            row.save()
        except (ValidationError, IntegrityError) as exc:
            raise CommandError(
                "Check observation fields or conflicting revision."
            ) from exc
        normalized = (row.amount_paisa * 40 + kg // 2) // kg
        self.stdout.write(
            f"Observation {row.pk}, revision {revision}. Equivalent per 40 kg in paisa: {normalized}"
        )
