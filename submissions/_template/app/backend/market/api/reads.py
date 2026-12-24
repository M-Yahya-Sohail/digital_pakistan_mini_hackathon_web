"""Authorized read models. No side effects on GET."""

from datetime import timedelta
from django.conf import settings
from django.utils import timezone
from django.db.models import Q, F, Sum, Count, Exists, OuterRef
from market.models import (
    Lot,
    Order,
    Hub,
    Profile,
    Pledge,
    Message,
    Offer,
    Quote,
    Agreement,
    Sale,
    Observation,
)
from market.services.core import get, require
from market.services.trade import threads
from market.services.logistics import contributor, comparison
from market.services.pricing import local_reference


def identity(u):
    profile = Profile.objects.filter(user=u, demo=settings.DEMO).first()
    require(profile, "DENIED", "Contact the coordinator to activate this account.")
    roles = list(
        u.groups.filter(name__in=["seller", "buyer", "carrier"]).values_list(
            "name", flat=True
        )
    )
    require(roles)
    return dict(id=u.id, alias=profile.alias, roles=roles, is_demo=profile.demo)


def page(query, params, serialize, cursor="pk"):
    rows = list(
        query.filter(**{cursor + "__gt": params.get("after", 0)}).order_by(cursor)[:51]
    )
    return dict(
        items=[serialize(r) for r in rows[:50]],
        next_after=getattr(rows[49], cursor) if len(rows) > 50 else None,
    )


def spec(x):
    return dict(
        id=x.id,
        crop=x.crop,
        district=x.district,
        grade=x.grade,
        hub_id=x.slot_id,
        pickup_at=x.pickup_at.isoformat(),
        price_per_40kg_paisa=x.rate40_paisa,
        version=x.version,
    )


def products(u):
    return (
        Lot.objects.filter(seller__profile__demo=settings.DEMO)
        .select_related("seller__profile")
        .annotate(
            held=Sum("pledges__kg", filter=Q(pledges__released_at=None), default=0)
        )
    )


def product(p, u):
    return dict(
        **spec(p),
        owner_alias=p.seller.profile.alias,
        quantity_kg=p.kg,
        available_kg=p.kg - p.held,
        active=p.active,
        is_mine=p.seller_id == u.id
    )


def orders(u, mine=False):
    own = (
        Q(buyer=u)
        | Q(target_lot__seller=u)
        | Exists(Pledge.objects.filter(order_id=OuterRef("pk"), lot__seller=u))
        | Exists(Quote.objects.filter(order_id=OuterRef("pk"), carrier=u))
    )
    scope = (
        own
        if mine
        else own
        | Q(mode="GROUP", phase__in=["OPEN", "FULL", "REVIEW", "READY"])
        | Exists(threads(u).filter(order_id=OuterRef("pk")))
    )
    return (
        Order.objects.filter(scope, buyer__profile__demo=settings.DEMO)
        .select_related("buyer__profile")
        .annotate(
            held=Sum("pledges__kg", filter=Q(pledges__released_at=None), default=0),
            growers=Count(
                "pledges__lot__seller_id",
                distinct=True,
                filter=Q(pledges__released_at=None),
            ),
            can_leave=Exists(
                Agreement.objects.filter(
                    order_id=OuterRef("pk"),
                    state="APPROVED",
                    valid_until__gt=timezone.now(),
                ).filter(Q(mode="PICKUP") | Q(quote__status="CONFIRMED"))
            ),
        )
    )


def order(o, u):
    return dict(
        **spec(o),
        mode=o.mode,
        target_lot_id=o.target_lot_id,
        buyer=o.buyer.profile.alias,
        destination_area=o.destination,
        deadline=o.deadline.isoformat(),
        required_quantity_kg=o.kg,
        reserved_quantity_kg=o.held,
        remaining_quantity_kg=o.kg - o.held,
        progress_percent=100 * o.held // o.kg,
        contributors_count=o.growers,
        status=o.phase,
        dispatch_allowed=o.buyer_id == u.id
        and o.phase == "READY"
        and o.can_leave
        and o.held == o.kg,
        is_demo=settings.DEMO
    )


def detail(o, u):
    holds = list(
        o.pledges.filter(lot__seller=u, released_at=None).values(
            "id", "lot_id", quantity_kg=F("kg")
        )
    )
    a = (
        o.agreement_set.filter(state__in=["PENDING", "APPROVED"]).first()
        if holds or o.buyer_id == u.id
        else None
    )
    return dict(order=order(o, u), my_pledges=holds, agreement_id=a.id if a else None)


def agreement(u, pk):
    a = get(Agreement.objects.select_related("order"), pk=pk)
    sellers = set(a.slips.values_list("seller_id", flat=True))
    require(a.order.buyer_id == u.id or u.id in sellers, "MISSING")
    slips = a.slips.all() if a.order.buyer_id == u.id else a.slips.filter(seller=u)
    votes = dict(a.votes.values_list("actor_id", "decision"))
    return dict(
        id=pk,
        order_id=a.order_id,
        revision=a.revision,
        version=a.order.version,
        state=a.state,
        valid_until=a.valid_until.isoformat(),
        slips=list(slips.order_by("pledge__lot_id").values_list("terms", flat=True)),
        approved_count=list(votes.values()).count("APPROVE"),
        required_count=len(sellers) + 1,
        my_decision=votes.get(u.id, "PENDING"),
        is_demo=settings.DEMO,
    )


def offer(x, u):
    status = (
        "EXPIRED"
        if x.status == "PENDING" and x.expires_at <= timezone.now()
        else x.status
    )
    return dict(
        id=x.id,
        conversation_id=x.conversation_id,
        previous_id=x.previous_id,
        is_mine=x.author_id == u.id,
        quantity_kg=x.quantity_kg,
        price_per_40kg_paisa=x.price_per_40kg_paisa,
        basis=x.basis,
        loading_paisa=x.loading_paisa,
        other_seller_cost_paisa=x.other_seller_cost_paisa,
        cost_terms=x.cost_terms,
        quality_terms=x.quality_terms,
        payment_due_at=x.payment_due_at.isoformat(),
        expires_at=x.expires_at.isoformat(),
        status=status,
        version=x.version,
    )


def quote(q):
    status = (
        "EXPIRED"
        if q.status != "CANCELLED" and q.expires_at <= timezone.now()
        else q.status
    )
    return dict(
        id=q.id,
        order_id=q.order_id,
        carrier_alias=q.carrier.profile.alias,
        fare_paisa=q.fare_paisa,
        capacity_kg=q.capacity_kg,
        hub_id=q.hub_id,
        pickup_at=q.pickup_at.isoformat(),
        destination_area=q.destination_area,
        expires_at=q.expires_at.isoformat(),
        unloading_payer=q.unloading_payer,
        waiting_terms=q.waiting_terms,
        status=status,
        version=q.version,
    )


def prices(d):
    now = timezone.now()
    day = timezone.localdate()
    r = (
        Observation.objects.filter(**d, demo=settings.DEMO, date__lte=day)
        .order_by("-date", "-revision", "-pk")
        .first()
    )
    ref = dict(available=bool(r), stale=bool(r and r.date < day))
    for k in ["source_url", "market", "date", "statistic", "unit_kg", "amount_paisa"]:
        ref[k] = getattr(r, k, None)
    eligible = Sale.objects.filter(
        demo=settings.DEMO,
        basis=d["basis"],
        pledge__order__phase="CLOSED",
        pledge__lot__crop=d["crop"],
        pledge__lot__grade=d["grade"],
        pledge__lot__district=d["district"],
        pledge__released_at=None,
        settled_at__range=(now - timedelta(days=7), now),
        buyer_confirmed=True,
        seller_confirmed=True,
        disputed=False,
        reversed=False,
    )
    rates = list(eligible.values_list("rate40_paisa", flat=True))
    return dict(
        reference=ref,
        median_per_40kg_paisa=local_reference(rates),
        eligible_count=len(rates),
        window_days=7,
        basis=d["basis"],
        as_of=now,
        is_demo=settings.DEMO,
    )


def read(op, u, pk, d):
    if op == "me":
        return identity(u)
    if op == "prices":
        return prices(d)
    if op == "hubs":
        return page(
            Hub.objects.filter(pickup_at__gt=timezone.now()),
            d,
            lambda h: dict(
                id=h.id, district=h.district, area=h.area, pickup_at=h.pickup_at
            ),
        )
    if op in ("products", "product"):
        q = products(u)
        visible = Q(seller=u) | Q(
            active=True, pickup_at__gt=timezone.now(), kg__gt=F("held")
        )
        if pk:
            visible |= Exists(threads(u).filter(lot_id=OuterRef("pk")))
            return product(get(q.filter(visible), pk=pk), u)
        q = q.filter(seller=u) if d.get("mine") else q.filter(visible)
        if "district" in d:
            q = q.filter(district=d["district"])
        return page(q, d, lambda p: product(p, u))
    if op in ("order", "orders"):
        q = orders(u, d.get("mine", False))
        if pk:
            return detail(get(q, pk=pk), u)
        if "district" in d:
            q = q.filter(district=d["district"])
        return page(q, d, lambda o: order(o, u))
    if op == "threads":
        return page(
            threads(u).select_related("order__buyer__profile", "lot__seller__profile"),
            d,
            lambda t: dict(
                id=t.id,
                lot_id=t.lot_id,
                order_id=t.order_id,
                other_alias=(
                    t.lot.seller if t.order.buyer_id == u.id else t.order.buyer
                ).profile.alias,
            ),
        )
    if op in ("messages", "offers"):
        t = get(threads(u), pk=pk)
        if op == "messages":
            return page(
                Message.objects.filter(thread=t),
                d,
                lambda m: dict(
                    id=m.id,
                    text=m.text,
                    sequence=m.sequence,
                    sent_at=m.sent_at,
                    is_mine=m.author_id == u.id,
                ),
                "sequence",
            )
        return page(Offer.objects.filter(conversation=t), d, lambda x: offer(x, u))
    if op == "quotes":
        o = get(orders(u), pk=pk)
        q = Quote.objects.filter(order=o).select_related("carrier__profile")
        if o.buyer_id != u.id and not contributor(o, u):
            require(u.groups.filter(name="carrier").exists(), "MISSING")
            q = q.filter(carrier=u)
        return page(q, d, quote)
    if op == "comparison":
        return comparison(u, pk, d)
    if op == "agreement":
        return agreement(u, pk)
    require(False, "MISSING")
