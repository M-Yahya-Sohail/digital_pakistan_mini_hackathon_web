from django.conf import settings
from django.contrib.auth.models import User
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from market.models import Profile, Order


class Command(BaseCommand):
    help = "Initialize an empty local rehearsal database. Never reset existing data."

    def handle(self, **kwargs):
        if not settings.DEMO:
            raise CommandError("Local demo mode is required.")
        if not User.objects.exists() and not Order.objects.exists():
            call_command("seed_demo", stdout=self.stdout)
        elif Profile.objects.filter(user__username="mill", demo=True).exists():
            self.stdout.write("Existing rehearsal kept. Use your saved demo sign-ins.")
        else:
            raise CommandError(
                "This database already contains records. Check the upgrade instructions."
            )
