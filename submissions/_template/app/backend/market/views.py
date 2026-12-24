from decimal import Decimal
from uuid import uuid4
from django import forms
from django.conf import settings
from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.http import Http404
from django.shortcuts import redirect, render
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST
from .models import Lot, Order
from .services.pricing import allocate, gross, limit, local_reference
from .services.reservations import change, used


class Intent(forms.Form):
    action = forms.ChoiceField(choices=[("reserve","Reserve"),("release","Release")])
    lot = forms.IntegerField(min_value=1, max_value=2**63-1)
    version = forms.IntegerField(min_value=1)
    kg = forms.IntegerField(min_value=1, max_value=1000000)
    key = forms.UUIDField()


def rupees(paisa):
    return f"{Decimal(paisa)/100:,.2f}".removesuffix(".00")


@never_cache
@login_required
@require_GET
def dashboard(request):
    if not settings.DEMO:
        raise Http404
    order = Order.objects.order_by("pk").first()
    lot = Lot.objects.filter(seller=request.user).first()
    if not order or not lot:
        raise Http404
    held = used(order)
    mine = order.pledges.filter(lot=lot, released_at=None).first()
    # Fixed scenario preview. Replace with accepted offers and the actual allocation
    # vector when negotiation and quote persistence are implemented.
    local = gross(500,330000)
    mill = gross(500,340000)
    rows = []
    for name, fare in [("Truck A",2400000), ("Truck B",1200000)]:
        share = allocate(fare, {1:3000,2:2500,3:2000,4:2000,5:500})[5]
        rows.append((name,rupees(fare),rupees(share),rupees(mill-25000-share)))
    return render(request,"home.html",dict(
        order=order, lot=lot, filled=held, held=f"{held:,}", remaining=order.kg-held, mine=mine,
        can_pledge=not mine and order.kg-held>=lot.kg and not used(lot),
        expired=order.deadline<=timezone.now(), key=uuid4(), rows=rows, local=rupees(local),
        median=rupees(local_reference([320000,335000,360000])),
        limit=rupees(limit(500,10000,mill,25000,local))))


@never_cache
@login_required
@require_POST
def pledge(request,pk):
    if not settings.DEMO or pk > 2**63-1:
        raise Http404
    form = Intent(request.POST)
    if form.is_valid():
        data = form.cleaned_data
        result = change(request.user, data["key"], data["action"], pk, data["lot"],
                        data["kg"], data["version"])
        code = result["code"]
    else:
        code = "INVALID"
    messages.info(request, {
        "OK": "Request recorded. Current availability is shown below.",
        "STALE": "Another seller changed the order. Review the new balance.",
        "CAPACITY": "There is not enough free stock or space.",
        "CLOSED": "The reservation period has ended.",
    }.get(code, "Cannot apply this request. Check your own lot and try again."))
    return redirect("/legacy/")
