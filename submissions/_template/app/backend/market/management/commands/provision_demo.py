"""Upgrade only the known local seed. Never reset an existing password."""

from datetime import timedelta
import secrets
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.contrib.auth.models import Group, User
from django.db import transaction
from django.utils import timezone
from market.models import (
    Profile,
    Lot,
    Order,
    Pledge,
    Conversation,
    Offer,
    Message,
    Quote,
    Sale,
    Hub,
)

ACCOUNTS = {
    "mill": ("buyer", "Faisalabad Flour Mill"),
    "local": ("buyer", "Local grain buyer"),
    "ayesha": ("seller", "Ayesha"),
    "sana": ("seller", "Sana"),
    "truck_a": ("carrier", "Truck A"),
    "truck_b": ("carrier", "Truck B"),
    **{f"producer{i}": ("seller", f"Grower {i}") for i in range(1, 5)},
}


class Command(BaseCommand):
    @transaction.atomic
    def handle(self, **options):
        if not settings.DEMO:
            raise CommandError("Local demo mode required.")
        if Profile.objects.filter(user__username="mill", demo=True).exists():
            self.stdout.write("Already provisioned. No changes.")
            return
        o = (
            Order.objects.select_for_update()
            .filter(buyer__username="mill", mode="GROUP", kg=10000)
            .first()
        )
        original = {"mill", "ayesha", "sana", *(f"producer{i}" for i in range(1, 5))}
        if (
            not o
            or set(User.objects.values_list("username", flat=True)) != original
            or o.deadline <= timezone.now()
            or Profile.objects.exists()
            or User.objects.filter(is_staff=True).exists()
        ):
            raise CommandError(
                "Expected the original unexpired local seed. No changes."
            )
        users = {}
        for username, (role, name) in ACCOUNTS.items():
            u, created = User.objects.get_or_create(username=username)
            if created or not u.has_usable_password():
                password = secrets.token_urlsafe(14)
                u.set_password(password)
                u.save()
                self.stdout.write(f"Local demo login  {username}  {password}")
            u.groups.add(Group.objects.get_or_create(name=role)[0])
            Profile.objects.create(user=u, demo=True, alias=name)
            users[username] = u
        spec = dict(
            crop=o.crop,
            grade=o.grade,
            hub=o.hub,
            district=o.district,
            pickup_at=o.pickup_at,
            slot=o.slot,
        )
        Hub.objects.get_or_create(
            area="Chak 27",
            district=o.district,
            pickup_at=o.pickup_at + timedelta(days=1),
        )
        lot = Lot.objects.get(seller=users["ayesha"])
        direct = Order.objects.create(
            **spec,
            buyer=users["local"],
            mode="DIRECT",
            target_lot=lot,
            deadline=o.deadline,
            destination=o.hub,
            kg=500,
            rate40_paisa=330000,
        )

        def bid(order, p, w, accepted):
            t = Conversation.objects.create(order=order, lot=p)
            pickup = order.mode == "DIRECT"
            Offer.objects.create(
                conversation=t,
                author=order.buyer,
                quantity_kg=w,
                price_per_40kg_paisa=order.rate40_paisa,
                basis="PICKUP" if pickup else "DELIVERED",
                loading_paisa=0 if pickup else 50 * w,
                other_seller_cost_paisa=0,
                cost_terms=(
                    "Buyer collects and pays for loading."
                    if pickup
                    else "Seller pays freight and loading separately."
                ),
                quality_terms="Weigh tagged bags separately. Both parties agree on any retest.",
                payment_due_at=o.pickup_at + timedelta(hours=7),
                expires_at=o.deadline,
                status="ACCEPTED" if accepted else "PENDING",
            )
            return t

        for h in o.pledges.filter(released_at=None).select_related("lot"):
            if h.lot.seller.username.startswith("producer"):
                bid(o, h.lot, h.kg, True)
        t = bid(o, lot, 500, False)
        Message.objects.create(
            thread=t, author=lot.seller, text="Who pays for loading?", sequence=1
        )
        t.sequence = 1
        t.save()
        bid(direct, lot, 500, False)
        for name, fare in [("truck_a", 2400000), ("truck_b", 1200000)]:
            Quote.objects.create(
                order=o,
                carrier=users[name],
                fare_paisa=fare,
                capacity_kg=12000,
                hub=o.slot,
                pickup_at=o.pickup_at,
                destination_area=o.destination,
                expires_at=o.pickup_at - timedelta(hours=1),
                unloading_payer="buyer",
                waiting_terms="All waiting included in fare.",
            )
        # Independent, already settled synthetic history. No active demo order contributes.
        farmer = User.objects.create_user("history_grower")
        buyer = User.objects.create_user("history_buyer")
        for account in [farmer, buyer]:
            Profile.objects.create(user=account, alias=account.username, demo=True)
        for i, rate in enumerate([320000, 335000, 360000, 310000, 320000]):
            closing = timezone.now() - timedelta(days=i + 1)
            attrs = dict(
                crop=o.crop,
                grade=o.grade,
                district=o.district,
                hub=o.hub,
                pickup_at=closing - timedelta(hours=1),
                kg=500,
                rate40_paisa=rate,
            )
            past = Order.objects.create(
                **attrs,
                buyer=buyer,
                phase="CLOSED",
                destination=o.destination,
                deadline=closing - timedelta(hours=2),
            )
            sold = Lot.objects.create(**attrs, seller=farmer, active=False)
            h = Pledge.objects.create(
                order=past, lot=sold, kg=500, created_at=closing - timedelta(hours=5)
            )
            Sale.objects.create(
                pledge=h,
                basis="DELIVERED" if i < 3 else "PICKUP",
                rate40_paisa=rate,
                settled_at=closing,
                demo=True,
                buyer_confirmed=True,
                seller_confirmed=True,
            )
        self.stdout.write(
            "Provisioned fictional users, stored offers, quotes and sample trades. No approvals cast."
        )
