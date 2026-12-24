"""The only trading service that writes stock. Always lock the order before the lots."""

from django.db import transaction
from django.db.models import Sum, F
from django.utils import timezone
from market.models import Lot, Pledge, Agreement, Offer
from .core import (
    lock_order,
    lock_lots,
    require,
    matches,
    execute,
    ack,
    bump,
    invalidate,
    open_for,
    compatible,
)


def used(resource):
    return resource.pledges.filter(released_at=None).aggregate(t=Sum("kg", default=0))[
        "t"
    ]


def mutate(order, lot, kg, action):
    """For use under the caller's transaction and row locks, including direct acceptance."""
    open_for(
        order, ("OPEN", "FULL", "REVIEW") if action == "release" else ("OPEN", "FULL")
    )
    active = Pledge.objects.filter(order=order, lot=lot, released_at=None).first()
    if action == "release":
        require(active, "MISSING")
        require(kg == active.kg, "MISMATCH", "Withdraw the full reserved quantity.")
        active.released_at = timezone.now()
        active.save(update_fields=["released_at"])
        Offer.objects.filter(
            conversation__lot=lot, conversation__order=order, status="ACCEPTED"
        ).update(status="SUPERSEDED", version=F("version") + 1)
    else:
        require(action == "reserve", "INVALID")
        require(compatible(order, lot), "MISMATCH")
        require(not active, "ALREADY_HELD")
        require(0 < kg <= min(order.kg - used(order), lot.kg - used(lot)), "CAPACITY")
        require(
            not order.quote_set.filter(
                carrier_id=lot.seller_id, status__in=["SELECTED", "CONFIRMED"]
            ).exists(),
            "DENIED",
        )
        active = Pledge.objects.create(order=order, lot=lot, kg=kg)
    lot.version += 1
    lot.save(update_fields=["version"])
    invalidate(order)
    total = used(order)
    bump(order, "FULL" if total == order.kg else "OPEN")
    return ack(active.id, order.version, held=total, phase=order.phase)


def change(actor, key, action, order_id, lot_id, kg, version):
    intent = dict(action=action, order=order_id, lot=lot_id, kg=kg, version=version)

    def work():
        order = lock_order(order_id)
        lot = lock_lots([lot_id]).get(lot_id)
        require(
            order.mode == "GROUP"
            and lot
            and lot.seller_id == actor.pk
            and actor.pk != order.buyer_id
        )
        matches(order.version, version)
        return mutate(order, lot, kg, action)

    return execute(actor, key, intent, work)


@transaction.atomic
def expire(order_id):
    order = lock_order(order_id)
    now = timezone.now()
    if order.phase not in ("OPEN", "FULL", "REVIEW"):
        return False
    # A quote expiring before the reservation deadline reopens transport only.
    if order.deadline > now:
        if order.phase == "REVIEW" and Agreement.objects.filter(
            order=order, state="PENDING", valid_until__lte=now
        ).update(state="EXPIRED"):
            bump(order, "FULL")
            return True
        return False
    active = order.pledges.filter(released_at=None)
    lots = lock_lots(active.values_list("lot_id", flat=True))
    active.update(released_at=now)
    Lot.objects.filter(pk__in=lots).update(version=F("version") + 1)
    Agreement.objects.filter(order=order, state="PENDING").update(state="EXPIRED")
    bump(order, "EXPIRED")
    return True
