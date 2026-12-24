"""Catalogue and private negotiations. All commands run inside core.execute."""

from django.db.models import Q, F
from django.utils import timezone
from django.conf import settings
from market.models import Lot, Order, Hub, Conversation, Message, Offer
from .core import (
    get,
    require,
    matches,
    lock_order,
    lock_lots,
    compatible,
    open_for,
    ack,
    bump,
    invalidate,
    MAX,
)
from .reservations import used, mutate
from .pricing import gross


def role(u, name):
    require(u.groups.filter(name=name).exists())


def threads(u):
    return Conversation.objects.filter(
        Q(lot__seller=u) | Q(order__buyer=u),
        lot__seller__profile__demo=settings.DEMO,
        order__buyer__profile__demo=settings.DEMO,
    )


def spec(d, kg):
    h = get(Hub.objects, pk=d["hub_id"])
    require(
        h.district == d["district"]
        and h.pickup_at == d["pickup_at"]
        and h.pickup_at > timezone.now(),
        "MISMATCH",
        "Choose an available pickup slot.",
    )
    require(gross(kg, d["price_per_40kg_paisa"]) <= MAX, "INVALID")
    return dict(
        slot=h,
        district=h.district,
        hub=h.area,
        pickup_at=h.pickup_at,
        crop=d["crop"],
        grade=d["grade"],
        kg=kg,
        rate40_paisa=d["price_per_40kg_paisa"],
    )


def create_lot(u, pk, d):
    role(u, "seller")
    lot = Lot.objects.create(seller=u, **spec(d, d["quantity_kg"]))
    return ack(lot.pk)


def edit_lot(u, pk, d):
    role(u, "seller")
    lot = get(Lot.objects.select_for_update(), pk=pk, seller=u)
    matches(lot.version, d["version"])
    require(
        lot.active and not used(lot),
        "CLOSED",
        "Committed or archived stock cannot be edited.",
    )
    for k, v in spec(d, d["quantity_kg"]).items():
        setattr(lot, k, v)
    lot.active = d["active"]
    lot.version += 1
    lot.save()
    return ack(pk, lot.version)


def create_order(u, pk, d):
    role(u, "buyer")
    target = d["target_lot_id"]
    require((d["mode"] == "DIRECT") == (target is not None), "INVALID")
    require(
        timezone.now() < d["deadline"] < d["pickup_at"],
        "INVALID",
        "Deadline must be in the future before pickup.",
    )
    o = Order(
        buyer=u,
        mode=d["mode"],
        target_lot_id=target,
        deadline=d["deadline"],
        destination=d["destination_area"],
        **spec(d, d["required_quantity_kg"])
    )
    if target:
        p = get(
            Lot.objects.select_for_update(of=("self",)),
            pk=target,
            seller__profile__demo=settings.DEMO,
        )
        require(compatible(o, p), "MISMATCH")
        require(o.kg <= p.kg - used(p), "CAPACITY")
    o.save()
    return ack(o.id)


def open_thread(u, pk, d):
    o = lock_order(d["order_id"])
    p = get(
        Lot.objects.select_for_update(of=("self",)),
        pk=d["lot_id"],
        seller__profile__demo=settings.DEMO,
    )
    require(u.id in (o.buyer_id, p.seller_id))
    require(o.mode == "GROUP" or o.target_lot_id == p.id)
    t = Conversation.objects.filter(order=o, lot=p).first()
    if not t:
        require(compatible(o, p), "MISMATCH")
        require(
            o.mode == "DIRECT"
            or p.seller_id == u.id
            or o.pledges.filter(lot=p, released_at=None).exists()
        )
        t = Conversation.objects.create(order=o, lot=p)
    return ack(t.id)


def send(u, pk, d):
    t = get(threads(u).select_for_update(of=("self",)), pk=pk)
    t.sequence += 1
    t.save(update_fields=["sequence"])
    m = Message.objects.create(thread=t, sequence=t.sequence, author=u, text=d["text"])
    return ack(m.id, m.sequence)


def pair(u, thread_id):
    t = get(threads(u), pk=thread_id)
    o = lock_order(t.order_id)
    p = lock_lots([t.lot_id])[t.lot_id]
    require(compatible(o, p), "MISMATCH")
    require(o.mode == "GROUP" or p.id == o.target_lot_id)
    return t, o, p


def offer(u, pk, d):
    t, o, p = pair(u, d["conversation_id"])
    open_for(o, ("OPEN", "FULL", "REVIEW"))
    last = Offer.objects.filter(conversation=t).order_by("-id").first()
    matches(
        (last.id, last.version) if last else (None, None),
        (d["previous_id"], d["previous_version"]),
    )
    require(
        timezone.now() < d["expires_at"] <= o.pickup_at
        and d["payment_due_at"] > d["expires_at"],
        "EXPIRED",
        "Check the expiry and payment date.",
    )
    require(
        d["quantity_kg"] <= min(p.kg, o.kg)
        and (o.mode == "GROUP" or d["quantity_kg"] == o.kg),
        "MISMATCH",
    )
    require(
        gross(d["quantity_kg"], d["price_per_40kg_paisa"]) <= MAX
        and d["loading_paisa"] + d["other_seller_cost_paisa"] <= MAX,
        "INVALID",
    )
    if last and last.status == "PENDING":
        last.status = "SUPERSEDED"
        last.version += 1
        last.save()
    row = Offer.objects.create(
        author=u, **{k: v for k, v in d.items() if k not in ("previous_version", "key")}
    )
    return ack(row.id)


def decide_offer(u, pk, d):
    pointer = get(Offer.objects.filter(conversation__in=threads(u)), pk=pk)
    t, o, p = pair(u, pointer.conversation_id)
    x = get(Offer.objects.select_for_update(), pk=pk)
    matches(o.version, d["order_version"])
    matches(x.version, d["version"])
    require(x.status == "PENDING", "STALE")
    require(timezone.now() < x.expires_at, "EXPIRED")
    open_for(o, ("OPEN", "FULL", "REVIEW"))
    decision = d["decision"]
    require((x.author_id == u.id) == (decision == "WITHDRAW"))
    if decision == "ACCEPT":
        if o.mode == "DIRECT" and o.phase == "OPEN":
            require(x.quantity_kg == o.kg, "MISMATCH")
            mutate(o, p, x.quantity_kg, "reserve")
        else:
            require(
                o.pledges.filter(lot=p, kg=x.quantity_kg, released_at=None).exists(),
                "MISMATCH",
                "Reserve the matching quantity first.",
            )
            invalidate(o)
            bump(o)
        Offer.objects.filter(conversation=t, status="ACCEPTED").update(
            status="SUPERSEDED", version=F("version") + 1
        )
    x.status = {"ACCEPT": "ACCEPTED", "DECLINE": "DECLINED", "WITHDRAW": "WITHDRAWN"}[
        decision
    ]
    x.version += 1
    x.save()
    return ack(x.id, x.version)
