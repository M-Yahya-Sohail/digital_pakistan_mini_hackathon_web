from uuid import uuid4
from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.db import connection, transaction
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from django.views.csrf import csrf_failure as html_failure
from rest_framework import exceptions
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from market.services import trade, logistics, reservations
from market.services.core import require, Refused, execute, MAX
from .serializers import CommandSerializer
from .reads import identity, read

ERRORS = {
    "UNAUTHENTICATED": (403, "Sign in again."),
    "CSRF": (403, "Refresh the session token."),
    "DENIED": (403, "This account cannot perform that action."),
    "MISSING": (404, "Record unavailable."),
    "INVALID": (400, "Check the submitted fields."),
    "THROTTLED": (429, "Too many requests. Try again later."),
    "KEY_REUSED": (409, "Start a new request for changed terms."),
    "STALE": (409, "Details changed. Refresh and review again."),
    "CLOSED": (409, "This action is closed."),
    "CAPACITY": (409, "Not enough free stock or space."),
    "MISMATCH": (409, "Check quantity, grade, slot and delivery terms."),
    "ALREADY_HELD": (409, "This lot is already reserved."),
    "EXPIRED": (409, "The offer or arrangement has expired."),
    "INCOMPLETE": (409, "Check required agreements and transport."),
    "SUPERSEDED": (409, "This revision is no longer current."),
}


def error(code, message="", status=None):
    number, default = ERRORS[code]
    return JsonResponse(
        dict(code=code, message=message or default), status=status or number
    )


def csrf_failure(request, reason=""):
    return (
        error("CSRF")
        if request.path.startswith("/api/")
        else html_failure(request, reason)
    )


COMMANDS = {
    "createLot": trade.create_lot,
    "editLot": trade.edit_lot,
    "createOrder": trade.create_order,
    "openThread": trade.open_thread,
    "sendMessage": trade.send,
    "offer": trade.offer,
    "decideOffer": trade.decide_offer,
    "quote": logistics.quote,
    "decideQuote": logistics.decide_quote,
    "review": logistics.review,
    "approve": logistics.approve,
    "dispatch": logistics.dispatch,
}


def command(op, u, pk, d):
    if op == "pledge":
        trade.role(u, "seller")
        r = reservations.change(
            u, d["key"], d["action"], pk, d["lot_id"], d["quantity_kg"], d["version"]
        )
    else:
        intent = {
            "operation": op,
            "target": pk,
            "payload": {
                k: v.isoformat() if hasattr(v, "isoformat") else v
                for k, v in d.items()
                if k != "key"
            },
        }
        r = execute(u, d["key"], intent, lambda: COMMANDS[op](u, pk, d))
    if r["code"] != "OK":
        return error(r["code"], r.get("message", ""))
    return JsonResponse({k: r[k] for k in ["code", "resource_id", "version"]})


class Endpoint(APIView):
    routes = {}
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "market"

    def get_permissions(self):
        self.op = self.routes.get(self.request.method.lower())
        self.throttle_scope = {
            "login": "login",
            "register": "login",
            "sendMessage": "messages",
        }.get(self.op, "market")
        return (
            [AllowAny()]
            if self.op in ("csrf", "login", "register")
            else [IsAuthenticated()]
        )

    def handle_exception(self, exc):
        if isinstance(exc, Refused):
            return error(exc.code, exc.message)
        if isinstance(
            exc, (exceptions.AuthenticationFailed, exceptions.NotAuthenticated)
        ):
            return error("UNAUTHENTICATED")
        if isinstance(exc, exceptions.PermissionDenied):
            return error("CSRF" if "CSRF" in str(exc) else "DENIED")
        if isinstance(exc, exceptions.Throttled):
            return error("THROTTLED")
        if isinstance(exc, exceptions.APIException):
            return error("INVALID", status=exc.status_code)
        return super().handle_exception(exc)

    def validated(self, request, pk=None):
        require(self.op and (pk is None or 0 < pk <= MAX), "INVALID")
        query = request.method in ["GET", "HEAD"]
        if not query:
            require(not request.query_params, "INVALID")
        serializer = CommandSerializer(
            data=request.query_params if query else request.data,
            context=dict(op=self.op, query=query),
        )
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data

    def get(self, request, pk=None):
        d = self.validated(request, pk)
        if self.op == "csrf":
            return JsonResponse({"csrf_token": get_token(request)})
        # Keep nested order/hold and manifest reads on one snapshot.
        outside = not connection.in_atomic_block
        with transaction.atomic():
            if outside:
                with connection.cursor() as cur:
                    cur.execute(
                        "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"
                    )
            identity(request.user)
            return JsonResponse(read(self.op, request.user, pk, d))

    @method_decorator(csrf_protect)
    def post(self, request, pk=None):
        d = self.validated(request, pk)
        if self.op == "login":
            user = authenticate(request=request._request, **d)
            require(
                user and user.is_active,
                "UNAUTHENTICATED",
                "Check your username and password.",
            )
            account = identity(user)
            login(request._request, user)
            return JsonResponse(account)
        if self.op == "register":
            return error(
                "DENIED", "Public registration is closed. Contact the coordinator."
            )
        if self.op == "logout":
            logout(request._request)
            return JsonResponse({"code": "OK"})
        identity(request.user)
        return command(self.op, request.user, pk, d)


class ApiHeaders:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.path.startswith("/api/"):
            if response.status_code >= 400 and not response.get(
                "Content-Type", ""
            ).startswith("application/json"):
                response = error(
                    "MISSING" if response.status_code == 404 else "INVALID",
                    "Request could not be completed.",
                    response.status_code,
                )
            response["Cache-Control"] = "private, no-store"
            response["X-Request-ID"] = str(uuid4())
        return response
