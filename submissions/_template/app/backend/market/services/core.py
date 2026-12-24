"""Common command envelope. Save business denials, roll back partial mutations."""

from django.db import transaction
from django.conf import settings
from django.utils import timezone
from market.models import Receipt, Order, Lot, Agreement

MAX = 2**53 - 1


class Refused(Exception):
    def __init__(self, code, message=""):
        super().__init__(code)
        self.code = code
        self.message = message


def require(test, code="DENIED", message=""):
    if not test:
        raise Refused(code, message)


def get(q, **kw):
    row = q.filter(**kw).first()
    require(row is not None, "MISSING")
    return row


def matches(actual, expected):
    require(actual == expected, "STALE")


def ack(resource, version=1, **extra):
    return dict(code="OK", resource_id=resource, version=version, **extra)


@transaction.atomic
def execute(actor, key, intent, operation):
    # No other resource is locked before the actor/key pair.
    receipt, new = Receipt.objects.get_or_create(
        actor=actor, key=key, defaults={"intent": intent}
    )
    if not new:
        return receipt.result if receipt.intent == intent else {"code": "KEY_REUSED"}
    try:
        with transaction.atomic():
            result = operation()
    except Refused as exc:
        result = {"code": exc.code}
        if exc.message:
            result["message"] = exc.message
    receipt.result = result
    receipt.save(update_fields=["result"])
    return result


def lock_order(pk):
    query = Order.objects.select_for_update(of=("self",))
    if not settings.DEMO:
        query = query.filter(buyer__profile__demo=False)
    return get(query, pk=pk)


def lock_lots(ids):
    return {
        p.id: p
        for p in Lot.objects.select_for_update().filter(pk__in=ids).order_by("pk")
    }


def open_for(o, phases=("OPEN", "FULL")):
    require(
        o.phase in phases and timezone.now() < min(o.deadline, o.pickup_at), "CLOSED"
    )


def bump(o, phase=None):
    if phase:
        o.phase = phase
    o.version += 1
    o.save(update_fields=["phase", "version"])


def invalidate(o):
    Agreement.objects.filter(order=o, state__in=["PENDING", "APPROVED"]).update(
        state="SUPERSEDED"
    )
    if o.phase in ("REVIEW", "READY"):
        o.phase = "FULL"


def compatible(o, p):
    return (
        p.active
        and o.buyer_id != p.seller_id
        and all(
            getattr(o, k) == getattr(p, k)
            for k in ["slot_id", "crop", "grade", "district", "hub", "pickup_at"]
        )
    )
