from django.core.management.base import BaseCommand
from django.utils import timezone
from django.db.models import Q
from market.models import Order
from market.services.reservations import expire


class Command(BaseCommand):
    def handle(self, **options):
        now = timezone.now()
        ids = (
            Order.objects.filter(phase__in=["OPEN", "FULL", "REVIEW"])
            .filter(
                Q(deadline__lte=now)
                | Q(
                    phase="REVIEW",
                    agreement__state="PENDING",
                    agreement__valid_until__lte=now,
                )
            )
            .values_list("pk", flat=True)
            .distinct()
        )
        self.stdout.write(f"Expired {sum(expire(pk) for pk in ids)} orders or reviews")
