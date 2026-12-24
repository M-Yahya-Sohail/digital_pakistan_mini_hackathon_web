"""Integer kg and integer paisa. Require positive inputs before calculating."""

from fractions import Fraction
from statistics import median


def gross(kg, rate40):
    if kg <= 0 or rate40 <= 0:
        raise ValueError("Check mass and rate")
    return (kg * rate40 + 20) // 40


def allocate(fare, weights):
    if fare < 0 or not weights or min(weights.values()) <= 0:
        raise ValueError("Check fare and weights")
    total = sum(weights.values())
    share = {k: fare * w // total for k, w in weights.items()}
    rank = sorted(weights, key=lambda k: (-(fare * weights[k] % total), k))
    for k in rank[: fare - sum(share.values())]:
        share[k] += 1
    return share


def limit(kg, total_kg, mill_gross, other_cost, local_net):
    """Proportional threshold in paisa. Always recheck an actual rounded split."""
    if not 0 < kg <= total_kg:
        raise ValueError("Invalid load")
    margin = mill_gross - other_cost - local_net
    return None if margin < 0 else margin * total_kg // kg


def local_reference(eligible_rates):
    """Caller filters settled comparable trades first. Half-up median."""
    if len(eligible_rates) < 3:
        return None
    return int(median([Fraction(r) for r in eligible_rates]) + Fraction(1, 2))


def option(offer, label, quote=None, share=0, baseline=None):
    from .core import require, MAX

    total = gross(offer.quantity_kg, offer.price_per_40kg_paisa)
    net = total - offer.loading_paisa - offer.other_seller_cost_paisa - share
    delta = net - baseline if baseline is not None else 0
    require(
        max(total, abs(net), abs(delta)) <= MAX,
        "INVALID",
        "Amounts exceed the supported range.",
    )
    return dict(
        label=label,
        quote_id=quote.id if quote else None,
        whole_fare_paisa=quote.fare_paisa if quote else 0,
        share_paisa=share,
        loading_paisa=offer.loading_paisa,
        other_cost_paisa=offer.other_seller_cost_paisa,
        gross_paisa=total,
        net_paisa=net,
        delta_paisa=delta,
        payment_due_at=offer.payment_due_at.isoformat(),
    )
