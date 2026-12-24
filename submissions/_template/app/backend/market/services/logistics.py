"""Transport, comparable proceeds and revision-scoped consent."""

from django.conf import settings
from django.utils import timezone
from django.db.models import F, Max
from market.models import Order, Quote, Offer, Agreement, Slip, Approval, Dispatch
from .core import (
    get,
    require,
    matches,
    lock_order,
    lock_lots,
    open_for,
    ack,
    bump,
    invalidate,
    compatible,
    MAX,
)
from .trade import role
from .pricing import option, limit, allocate


def contributor(o, u):
    return o.pledges.filter(lot__seller=u, released_at=None).exists()


def valid_quote(o, q):
    return (
        q.order_id == o.id
        and q.hub_id == o.slot_id
        and q.pickup_at == o.pickup_at
        and q.destination_area == o.destination
        and q.capacity_kg >= o.kg
        and q.fare_paisa > 0
        and q.expires_at > timezone.now()
        and q.waiting_terms.strip()
        and q.unloading_payer in ("buyer", "carrier")
        and q.carrier_id != o.buyer_id
        and not contributor(o, q.carrier_id)
    )


def quote(u, pk, d):
    role(u, "carrier")
    o = lock_order(pk)
    require(o.mode == "GROUP" and o.buyer_id != u.id and not contributor(o, u))
    matches(o.version, d["version"])
    open_for(o, ("OPEN", "FULL", "REVIEW"))
    q = Quote(
        order=o,
        carrier=u,
        **{k: v for k, v in d.items() if k not in ("key", "version")},
    )
    require(
        valid_quote(o, q) and q.expires_at <= o.pickup_at,
        "MISMATCH",
        "Check capacity, fare, expiry and route.",
    )
    q.save()
    return ack(q.pk)


def unselect(o):
    Quote.objects.filter(order=o, status__in=["SELECTED", "CONFIRMED"]).update(
        status="SUBMITTED", version=F("version") + 1
    )


def decide_quote(u, pk, d):
    ptr = get(Quote.objects, pk=pk)
    o = lock_order(ptr.order_id)
    q = get(Quote.objects.select_for_update(), pk=pk)
    action = d["decision"]
    require((o.buyer_id if action == "SELECT" else q.carrier_id) == u.id)
    if action == "CANCEL" and o.phase == "IN_TRANSIT":
        dispatch = get(Dispatch.objects, order=o, agreement__quote=q)
        if not dispatch.incident_at:
            dispatch.incident_at = timezone.now()
            dispatch.save(update_fields=["incident_at"])
        return ack(q.id, q.version)
    matches(o.version, d["order_version"])
    matches(q.version, d["version"])
    if action == "CANCEL":
        require(
            o.phase in ("OPEN", "FULL", "REVIEW", "READY")
            and q.status in ("SUBMITTED", "SELECTED", "CONFIRMED"),
            "CLOSED",
        )
        if q.status != "SUBMITTED":
            invalidate(o)
            bump(o)
        q.status = "CANCELLED"
    else:
        open_for(o, ("OPEN", "FULL", "REVIEW", "READY"))
        require(valid_quote(o, q), "EXPIRED")
        if action == "SELECT":
            require(q.status == "SUBMITTED", "STALE")
            unselect(o)
            invalidate(o)
            q.status = "SELECTED"
        else:
            require(q.status == "SELECTED", "STALE")
            q.status = "CONFIRMED"
        bump(o)
    q.version += 1
    q.save()
    return ack(pk, q.version)


def comparison(u, pk, d):
    role(u, "seller")
    o = get(Order.objects, pk=pk, mode="GROUP")

    def bid(key, order_filter):
        x = get(
            Offer.objects.select_related("conversation__order", "conversation__lot"),
            pk=d[key],
            conversation__lot_id=d["lot_id"],
            conversation__lot__seller=u,
            **order_filter,
        )
        order = x.conversation.order
        require(compatible(order, x.conversation.lot), "MISMATCH")
        require(
            x.status == "ACCEPTED"
            or (
                x.status == "PENDING"
                and x.author_id == order.buyer_id
                and x.expires_at > timezone.now()
            ),
            "EXPIRED",
        )
        require(
            order.phase in ("OPEN", "FULL", "REVIEW", "READY")
            and order.pickup_at > timezone.now()
            and (order.phase == "READY" or order.deadline > timezone.now()),
            "CLOSED",
        )
        return x

    m = bid("mill_offer_id", {"conversation__order": o})
    l = bid(
        "local_offer_id",
        {
            "conversation__order__mode": "DIRECT",
            "conversation__order__target_lot_id": d["lot_id"],
        },
    )
    require(
        l.basis == "PICKUP"
        and m.basis == "DELIVERED"
        and l.quantity_kg == m.quantity_kg
        and l.payment_due_at == m.payment_due_at,
        "MISMATCH",
        "Use matching quantities and payment dates with a direct pickup bid.",
    )
    w = m.quantity_kg
    weights = dict(o.pledges.filter(released_at=None).values_list("lot_id", "kg"))
    projected = weights.get(d["lot_id"]) != w or sum(weights.values()) != o.kg
    if projected:
        weights = {d["lot_id"]: w}
        if w < o.kg:
            weights[MAX] = o.kg - w
    first = option(l, "Local")
    base = first["net_paisa"]
    options = [first]
    for q in (
        o.quote_set.filter(
            status__in=["SUBMITTED", "SELECTED", "CONFIRMED"],
            expires_at__gt=timezone.now(),
            capacity_kg__gte=o.kg,
        )
        .exclude(
            carrier_id__in=o.pledges.filter(released_at=None).values("lot__seller_id")
        )
        .select_related("carrier__profile")
        .order_by("pk")
    ):
        if q.carrier_id == u.pk:
            continue
        share = allocate(q.fare_paisa, weights)[d["lot_id"]]
        options.append(option(m, q.carrier.profile.alias, q, share, base))
    cap = limit(
        w,
        o.kg,
        option(m, "Mill")["gross_paisa"],
        m.loading_paisa + m.other_seller_cost_paisa,
        base,
    )
    require(cap is None or cap <= MAX, "INVALID")
    return dict(
        **d,
        order_id=pk,
        version=o.version,
        quantity_kg=w,
        total_kg=o.kg,
        break_even_fare_paisa=cap,
        options=options,
        is_projection=projected,
        is_demo=settings.DEMO,
    )


def load(o):
    holds = list(o.pledges.filter(released_at=None).order_by("lot_id"))
    require(sum(h.kg for h in holds) == o.kg, "INCOMPLETE")
    lots = lock_lots([h.lot_id for h in holds])
    bids = {
        x.conversation.lot_id: x
        for x in Offer.objects.filter(
            conversation__order=o, status="ACCEPTED"
        ).select_related("conversation")
    }
    for h in holds:
        x = bids.get(h.lot_id)
        require(
            compatible(o, lots[h.lot_id]) and x and x.quantity_kg == h.kg,
            "INCOMPLETE",
            f"Agree on the price for lot {h.lot_id} in Messages first.",
        )
    return holds, lots, bids


def review(u, pk, d):
    o = lock_order(pk)
    require(o.buyer_id == u.id)
    matches(o.version, d["version"])
    open_for(o, ("FULL",))
    holds, lots, bids = load(o)
    q = None
    if d["mode"] == "CARRIER":
        q = get(
            Quote.objects.select_for_update(of=("self",)).select_related(
                "carrier__profile"
            ),
            order=o,
            pk=d["quote_id"],
            status="CONFIRMED",
        )
        require(valid_quote(o, q), "EXPIRED")
        require(
            all(bids[h.lot_id].basis == "DELIVERED" for h in holds),
            "MISMATCH",
            "Shared freight requires delivered terms for every lot.",
        )
    else:
        require(d["quote_id"] is None, "INVALID")
        unselect(o)
    weights = {h.lot_id: h.kg for h in holds}
    shares = allocate(q.fare_paisa if q else 0, weights)
    rev = (o.agreement_set.aggregate(last=Max("revision"))["last"] or 0) + 1
    a = Agreement.objects.create(
        order=o,
        revision=rev,
        mode=d["mode"],
        quote=q,
        valid_until=min(o.pickup_at, q.expires_at if q else o.pickup_at),
    )
    for h in holds:
        p, x = lots[h.lot_id], bids[h.lot_id]
        selected = option(
            x, q.carrier.profile.alias if q else "Buyer pickup", q, shares[p.id]
        )
        terms = dict(
            lot_id=p.id,
            quantity_kg=h.kg,
            grade=p.grade,
            price_per_40kg_paisa=x.price_per_40kg_paisa,
            selected=selected,
            quality_terms=x.quality_terms,
            cost_terms=x.cost_terms,
            pickup_at=o.pickup_at.isoformat(),
            hub_area=o.hub,
            destination_area=o.destination,
        )
        Slip.objects.create(
            agreement=a, pledge=h, offer=x, seller_id=p.seller_id, terms=terms
        )
    bump(o, "REVIEW")
    return ack(a.pk, o.version)


def verify(o, a):
    require(a.valid_until > timezone.now(), "EXPIRED")
    holds, lots, bids = load(o)
    slips = {s.pledge_id: s for s in a.slips.all()}
    require(len(slips) == len(holds), "INCOMPLETE")
    if a.quote_id:
        q = get(
            Quote.objects.select_for_update(),
            order=o,
            pk=a.quote_id,
            status="CONFIRMED",
        )
        require(valid_quote(o, q), "EXPIRED")
    else:
        q = None
        require(
            a.mode == "PICKUP"
            and not o.quote_set.filter(status__in=["SELECTED", "CONFIRMED"]).exists(),
            "MISMATCH",
        )
    shares = allocate(q.fare_paisa if q else 0, {h.lot_id: h.kg for h in holds})
    for h in holds:
        s = slips.get(h.id)
        x = bids[h.lot_id]
        require(
            s
            and s.offer_id == x.id
            and s.seller_id == lots[h.lot_id].seller_id
            and s.terms["quantity_kg"] == h.kg
            and s.terms["selected"]
            == option(x, s.terms["selected"]["label"], q, shares[h.lot_id]),
            "SUPERSEDED",
        )
    return {o.buyer_id} | {p.seller_id for p in lots.values()}


def approve(u, pk, d):
    pointer = get(Agreement.objects, pk=pk)
    o = lock_order(pointer.order_id)
    a = get(Agreement.objects.select_for_update(), pk=pk)
    require(o.buyer_id == u.id or a.slips.filter(seller=u).exists())
    require(a.state == "PENDING" and a.revision == d["revision"], "SUPERSEDED")
    matches(o.version, d["version"])
    open_for(o, ("REVIEW",))
    parties = verify(o, a)
    require(u.id in parties and not a.votes.filter(actor=u).exists(), "STALE")
    Approval.objects.create(agreement=a, actor=u, decision=d["decision"])
    if d["decision"] == "REJECT":
        a.state = "REJECTED"
        o.phase = "FULL"
    elif (
        set(a.votes.filter(decision="APPROVE").values_list("actor_id", flat=True))
        == parties
    ):
        a.state = "APPROVED"
        o.phase = "READY"
    a.save(update_fields=["state"])
    bump(o)
    return ack(a.id, o.version)


def dispatch(u, pk, d):
    o = lock_order(pk)
    require(o.buyer_id == u.id)
    matches(o.version, d["version"])
    require(o.phase == "READY", "INCOMPLETE")
    a = get(
        Agreement.objects.select_for_update(),
        order=o,
        pk=d["agreement_id"],
        revision=d["revision"],
        state="APPROVED",
    )
    parties = verify(o, a)
    require(
        parties
        == set(a.votes.filter(decision="APPROVE").values_list("actor_id", flat=True)),
        "INCOMPLETE",
    )
    Dispatch.objects.create(order=o, agreement=a, recorded_by=u)
    bump(o, "IN_TRANSIT")
    return ack(o.id, o.version)
