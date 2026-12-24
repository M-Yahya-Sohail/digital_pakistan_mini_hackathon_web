"""Marketplace data. Money in paisa, weight in whole kilograms."""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

USER = settings.AUTH_USER_MODEL


class Specification(models.Model):
    slot = models.ForeignKey("Hub", on_delete=models.PROTECT)
    crop = models.CharField(max_length=48)
    grade = models.CharField(max_length=48)
    district = models.CharField(max_length=48)
    hub = models.CharField(max_length=72)
    pickup_at = models.DateTimeField()
    kg = models.PositiveIntegerField()
    rate40_paisa = models.PositiveBigIntegerField()

    def save(self, *args, **kwargs):
        if not self.slot_id:
            self.slot, _ = Hub.objects.get_or_create(
                area=self.hub, district=self.district, pickup_at=self.pickup_at
            )
        super().save(*args, **kwargs)

    class Meta:
        abstract = True
        constraints = [
            models.CheckConstraint(
                condition=Q(kg__gt=0, rate40_paisa__gt=0),
                name="%(class)s_positive_qty_rate",
            )
        ]


class Lot(Specification):
    seller = models.ForeignKey(USER, on_delete=models.PROTECT)
    version = models.PositiveIntegerField(default=1)
    active = models.BooleanField(default=True)


class Order(Specification):
    buyer = models.ForeignKey(USER, on_delete=models.PROTECT)
    destination = models.CharField(max_length=120)
    mode = models.CharField(max_length=8, default="GROUP")
    target_lot = models.ForeignKey(Lot, null=True, on_delete=models.PROTECT)

    class Meta(Specification.Meta):
        constraints = Specification.Meta.constraints + [
            models.CheckConstraint(
                condition=(
                    Q(mode="DIRECT", target_lot__isnull=False)
                    | Q(mode="GROUP", target_lot__isnull=True)
                ),
                name="direct_target",
            )
        ]

    deadline = models.DateTimeField()
    phase = models.CharField(max_length=16, default="OPEN")
    version = models.PositiveIntegerField(default=1)


class Pledge(models.Model):
    order = models.ForeignKey(Order, on_delete=models.PROTECT, related_name="pledges")
    lot = models.ForeignKey(Lot, on_delete=models.PROTECT, related_name="pledges")
    kg = models.PositiveIntegerField()
    created_at = models.DateTimeField(default=timezone.now)
    released_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(kg__gt=0), name="pledge_positive"),
            models.UniqueConstraint(
                fields=["order", "lot"],
                condition=Q(released_at__isnull=True),
                name="one_live_pledge_per_order_lot",
            ),
        ]


class Receipt(models.Model):
    actor = models.ForeignKey(USER, on_delete=models.PROTECT)
    key = models.UUIDField()
    intent = models.JSONField()
    result = models.JSONField(default=dict)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["actor", "key"], name="actor_request_key")
        ]


PROTECT = models.PROTECT


class Profile(models.Model):
    user = models.OneToOneField(USER, on_delete=PROTECT)
    alias = models.CharField(max_length=120, unique=True)
    demo = models.BooleanField(default=False)


class Hub(models.Model):
    area = models.CharField(max_length=72)
    district = models.CharField(max_length=48)
    pickup_at = models.DateTimeField(db_index=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["area", "district", "pickup_at"], name="distinct_slot"
            )
        ]


class Conversation(models.Model):
    order = models.ForeignKey(Order, on_delete=PROTECT)
    lot = models.ForeignKey(Lot, on_delete=PROTECT)
    sequence = models.PositiveBigIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["order", "lot"], name="one_thread_per_pair")
        ]


class Message(models.Model):
    thread = models.ForeignKey(Conversation, on_delete=PROTECT)
    sequence = models.PositiveBigIntegerField()
    author = models.ForeignKey(USER, on_delete=PROTECT)
    text = models.CharField(max_length=1200)
    sent_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["thread", "sequence"], name="message_sequence"
            )
        ]


class Offer(models.Model):
    conversation = models.ForeignKey(Conversation, on_delete=PROTECT)
    author = models.ForeignKey(USER, on_delete=PROTECT)
    previous = models.ForeignKey("self", null=True, on_delete=PROTECT)
    quantity_kg = models.PositiveIntegerField()
    price_per_40kg_paisa = models.PositiveBigIntegerField()
    basis = models.CharField(max_length=10)
    loading_paisa = models.PositiveBigIntegerField()
    other_seller_cost_paisa = models.PositiveBigIntegerField()
    cost_terms = models.CharField(max_length=500)
    quality_terms = models.CharField(max_length=600)
    payment_due_at = models.DateTimeField()
    expires_at = models.DateTimeField()
    status = models.CharField(max_length=16, default="PENDING")
    version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["conversation", "status"],
                condition=Q(status__in=["ACCEPTED", "PENDING"]),
                name="current_offer_per_status",
            ),
            models.CheckConstraint(
                condition=Q(quantity_kg__gt=0, price_per_40kg_paisa__gt=0),
                name="positive_offer",
            ),
        ]


class Quote(models.Model):
    order = models.ForeignKey(Order, on_delete=PROTECT)
    carrier = models.ForeignKey(USER, on_delete=PROTECT)
    fare_paisa = models.PositiveBigIntegerField()
    capacity_kg = models.PositiveIntegerField()
    hub = models.ForeignKey(Hub, on_delete=PROTECT)
    pickup_at = models.DateTimeField()
    destination_area = models.CharField(max_length=120)
    expires_at = models.DateTimeField()
    unloading_payer = models.CharField(max_length=12)
    waiting_terms = models.CharField(max_length=300)
    status = models.CharField(max_length=12, default="SUBMITTED")
    version = models.PositiveIntegerField(default=1)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["order"],
                condition=Q(status__in=["SELECTED", "CONFIRMED"]),
                name="one_selected_truck",
            ),
            models.CheckConstraint(
                condition=Q(fare_paisa__gt=0, capacity_kg__gt=0), name="positive_quote"
            ),
        ]


class Agreement(models.Model):
    order = models.ForeignKey(Order, on_delete=PROTECT)
    revision = models.PositiveIntegerField()
    state = models.CharField(max_length=14, default="PENDING")
    valid_until = models.DateTimeField()
    mode = models.CharField(max_length=10)
    quote = models.ForeignKey(Quote, on_delete=PROTECT, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["order", "revision"], name="unique_revision"
            ),
            models.UniqueConstraint(
                fields=["order"],
                condition=Q(state__in=["PENDING", "APPROVED"]),
                name="one_active_agreement",
            ),
            models.CheckConstraint(
                condition=Q(mode="PICKUP", quote__isnull=True)
                | Q(mode="CARRIER", quote__isnull=False),
                name="require_selected_carrier",
            ),
        ]


class Slip(models.Model):
    agreement = models.ForeignKey(Agreement, on_delete=PROTECT, related_name="slips")
    pledge = models.ForeignKey(Pledge, on_delete=PROTECT)
    offer = models.ForeignKey(Offer, on_delete=PROTECT)
    seller = models.ForeignKey(USER, on_delete=PROTECT)
    terms = models.JSONField()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["agreement", "pledge"], name="one_slip_per_hold"
            )
        ]


class Approval(models.Model):
    agreement = models.ForeignKey(Agreement, on_delete=PROTECT, related_name="votes")
    actor = models.ForeignKey(USER, on_delete=PROTECT)
    decision = models.CharField(max_length=8)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["agreement", "actor"], name="one_vote_per_user"
            )
        ]


class Dispatch(models.Model):
    order = models.OneToOneField(Order, on_delete=PROTECT)
    agreement = models.OneToOneField(Agreement, on_delete=PROTECT)
    recorded_by = models.ForeignKey(USER, on_delete=PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)
    incident_at = models.DateTimeField(null=True)


class Observation(models.Model):
    district = models.CharField(max_length=48)
    crop = models.CharField(max_length=48)
    grade = models.CharField(max_length=48)
    basis = models.CharField(max_length=10)
    market = models.CharField(max_length=120)
    statistic = models.CharField(max_length=120)
    date = models.DateField()
    source_url = models.URLField(max_length=500)
    unit_kg = models.PositiveIntegerField()
    amount_paisa = models.PositiveBigIntegerField()
    reviewed_by = models.ForeignKey(USER, on_delete=PROTECT)
    revision = models.PositiveIntegerField(default=1)
    demo = models.BooleanField(default=False)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=[
                    "district",
                    "crop",
                    "grade",
                    "basis",
                    "market",
                    "statistic",
                    "date",
                    "revision",
                    "demo",
                ],
                name="unique_observation_revision",
            ),
            models.CheckConstraint(
                condition=Q(unit_kg__gt=0, amount_paisa__gt=0),
                name="positive_reference",
            ),
        ]


class Sale(models.Model):
    # Only independently reconciled trades can contribute to the median.
    pledge = models.OneToOneField(Pledge, on_delete=PROTECT)
    basis = models.CharField(max_length=10)
    rate40_paisa = models.PositiveBigIntegerField()
    settled_at = models.DateTimeField()
    buyer_confirmed = models.BooleanField(default=False)
    seller_confirmed = models.BooleanField(default=False)
    disputed = models.BooleanField(default=False)
    reversed = models.BooleanField(default=False)
    demo = models.BooleanField(default=False)

    class Meta:
        indexes = [models.Index(fields=["demo", "basis", "settled_at"])]
        constraints = [
            models.CheckConstraint(
                condition=Q(rate40_paisa__gt=0), name="positive_sale"
            )
        ]
