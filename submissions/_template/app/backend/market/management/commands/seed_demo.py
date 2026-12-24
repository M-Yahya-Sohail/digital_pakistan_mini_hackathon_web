from django.core.management import call_command
from datetime import timedelta
from django.conf import settings
from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from market.models import Lot, Order, Pledge


class Command(BaseCommand):
    @transaction.atomic
    def handle(self, **options):
        if not settings.DEMO or User.objects.exists() or Order.objects.exists():
            raise CommandError(
                "Requires DJANGO_DEMO=1 and an empty local database. No changes."
            )
        now = timezone.now().replace(second=0, microsecond=0)
        spec = dict(
            crop="Wheat",
            grade="A",
            district="Faisalabad",
            hub="Chak 12",
            pickup_at=now + timedelta(days=9),
            rate40_paisa=340000,
        )
        buyer = User.objects.create_user("mill")
        order = Order.objects.create(
            buyer=buyer,
            kg=10000,
            destination="Faisalabad Flour Mill",
            deadline=now + timedelta(days=7),
            **spec,
        )
        for i, kg in enumerate([3000, 2500, 2000, 2000]):
            user = User.objects.create_user(f"producer{i+1}")
            lot = Lot.objects.create(seller=user, kg=kg, **spec)
            Pledge.objects.create(order=order, lot=lot, kg=kg)
        for name in ["ayesha", "sana"]:
            user = User.objects.create_user(name)
            Lot.objects.create(seller=user, kg=500, **spec)
        call_command("provision_demo", stdout=self.stdout)
