"""Real PostgreSQL, separate Django clients, contract checks and racing writes."""

from datetime import timedelta
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from io import StringIO
from uuid import uuid4
from django.test import Client, TestCase, TransactionTestCase, override_settings
from django.contrib.auth.models import User
from django.core.management import call_command
from django.db import connections
from django.utils import timezone
from django.core.cache import cache
from .models import (
    Order,
    Lot,
    Offer,
    Quote,
    Agreement,
    Sale,
    Dispatch,
    Pledge,
    Receipt,
    Message,
    Observation,
    Hub,
)
from .services.reservations import used, expire
from .api.serializers import SCHEMAS

try:
    from openapi_schema_validator import OAS30Validator
except ImportError:
    OAS30Validator = None


def expand(obj):
    if isinstance(obj, dict):
        if "$ref" in obj:
            return expand(SCHEMAS[obj["$ref"].split("/")[-1]])
        return {k: expand(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [expand(x) for x in obj]
    return obj


def seed():
    out = StringIO()
    call_command("seed_demo", stdout=out)
    return dict(
        line.split()[-2:]
        for line in out.getvalue().splitlines()
        if line.startswith("Local demo login")
    )


def k():
    return str(uuid4())


FAST = dict(
    DEMO=True, PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"]
)


class Flow:
    def prepare(self):
        cache.clear()
        self.users = {u.username: u for u in User.objects.all()}
        self.clients = {}
        for name, u in self.users.items():
            c = Client()
            c.force_login(u)
            self.clients[name] = c
        self.o = Order.objects.get(buyer=self.users["mill"])
        self.p = Lot.objects.get(seller=self.users["ayesha"])
        self.x = Offer.objects.get(conversation__lot=self.p, conversation__order=self.o)
        self.local = Offer.objects.get(conversation__order__mode="DIRECT")
        self.base = f"/orders/{self.o.id}/"
        self.thread = f"/conversations/{self.x.conversation_id}/"
        self.q = Quote.objects.get(carrier=self.users["truck_b"])

    def request(self, actor, path, typ="Result", body=None, status=200):
        c = self.clients[actor]
        if body is None:
            r = c.get("/api" + path)
        else:
            r = c.post("/api" + path, body, content_type="application/json")
        self.assertEqual(r.status_code, status, (path, r.content[:320]))
        self.assertIn("no-store", r.headers["Cache-Control"])
        data = r.json()
        schema = SCHEMAS[typ if status == 200 else "Error"]
        self.assertEqual(set(data), set(schema["properties"]))
        if OAS30Validator:
            OAS30Validator(
                expand(schema), format_checker=OAS30Validator.FORMAT_CHECKER
            ).validate(data)
        return data

    def post(self, actor, path, status=200, **args):
        return self.request(actor, path, body={"key": k(), **args}, status=status)

    def hold(self):
        return self.post(
            "ayesha",
            self.base + "pledges/",
            lot_id=self.p.id,
            action="reserve",
            quantity_kg=500,
            version=1,
        )

    def accept(self, offer, actor="ayesha", status=200):
        return self.post(
            actor,
            f"/offers/{offer.pk}/decide/",
            status,
            version=offer.version,
            order_version=Order.objects.get(pk=offer.conversation.order_id).version,
            decision="ACCEPT",
        )

    def truck(self, who, q, action, status=200):
        self.o.refresh_from_db()
        q.refresh_from_db()
        return self.post(
            who,
            f"/quotes/{q.pk}/decide/",
            status,
            version=q.version,
            order_version=self.o.version,
            decision=action,
        )

    def freeze(self, q=None):
        self.o.refresh_from_db()
        r = self.post(
            "mill",
            self.base + "review/",
            version=self.o.version,
            quote_id=q.pk if q else None,
            mode="CARRIER" if q else "PICKUP",
        )
        self.a = Agreement.objects.get(pk=r["resource_id"])
        self.path = f"/agreements/{self.a.pk}/"
        return self.path

    def review(self):
        self.hold()
        self.accept(self.x)
        self.truck("mill", self.q, "SELECT")
        self.truck("truck_b", self.q, "CONFIRM")
        return self.freeze(self.q)

    def vote(self, who, decision="APPROVE", status=200):
        self.o.refresh_from_db()
        return self.post(
            who,
            self.path + "approve/",
            status,
            version=self.o.version,
            revision=self.a.revision,
            decision=decision,
        )

    def ready(self):
        self.review()
        for who in (
            "mill",
            "producer1",
            "producer2",
            "producer3",
            "producer4",
            "ayesha",
        ):
            self.vote(who)
        self.o.refresh_from_db()
        self.assertEqual(self.o.phase, "READY")


@override_settings(**FAST)
class MarketAPI(Flow, TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.accounts = seed()

    def setUp(self):
        self.prepare()

    def test_all_accounts_and_safe_reprovision(self):
        self.assertEqual(len(self.accounts), 10)
        before = sorted(User.objects.values_list("password", flat=True))
        call_command("provision_demo", stdout=StringIO())
        self.assertEqual(
            before, sorted(User.objects.values_list("password", flat=True))
        )
        for name, pw in self.accounts.items():
            self.assertTrue(self.users[name].check_password(pw))
            self.request(name, "/auth/me/", "User")
        self.assertEqual(used(self.o), 9500)

    def test_login_csrf_and_logout(self):
        c = Client(enforce_csrf_checks=True)

        def auth(route, data):
            return c.post(
                "/api/auth/" + route + "/", data, content_type="application/json"
            )

        creds = dict(username="ayesha", password=self.accounts["ayesha"])
        self.assertEqual(auth("login", creds).json()["code"], "CSRF")
        c.defaults["HTTP_X_CSRFTOKEN"] = c.get("/api/auth/csrf/").json()["csrf_token"]
        self.assertEqual(auth("login", creds).json()["roles"], ["seller"])
        self.assertEqual(auth("logout", {}).json()["code"], "CSRF")
        c.defaults["HTTP_X_CSRFTOKEN"] = c.get("/api/auth/csrf/").json()["csrf_token"]
        self.assertEqual(auth("logout", {}).status_code, 200)
        self.assertEqual(c.get("/api/orders/").json()["code"], "UNAUTHENTICATED")
        self.assertEqual(
            auth(
                "register", dict(**creds, alias="Test", requested_role="buyer")
            ).status_code,
            403,
        )
        self.users["ayesha"].is_active = False
        self.users["ayesha"].save()
        self.assertEqual(auth("login", creds).status_code, 403)

    def test_catalogue_and_permissions(self):
        self.request("mill", "/hubs/", "hubsResponse")
        self.request("ayesha", "/products/?mine=true", "productsResponse")
        self.request("mill", "/orders/", "ordersResponse")
        self.request("ayesha", self.base, "Detail")
        spec = dict(
            crop="Wheat",
            grade="A",
            district=self.p.district,
            hub_id=self.p.slot_id,
            pickup_at=self.p.pickup_at.isoformat(),
            price_per_40kg_paisa=342000,
        )
        self.post("sana", "/products/", 400, quantity_kg=5.5, **spec)
        self.post("sana", "/products/", 400, seller=12, quantity_kg=5, **spec)
        self.post("mill", "/products/", 403, quantity_kg=5, **spec)
        lot = self.post("sana", "/products/", quantity_kg=70, **spec)["resource_id"]
        self.request("sana", f"/products/{lot}/", "Product")
        self.post(
            "ayesha",
            f"/products/{lot}/edit/",
            404,
            version=1,
            active=True,
            quantity_kg=35,
            **spec,
        )
        self.post(
            "sana",
            f"/products/{lot}/edit/",
            version=1,
            active=True,
            quantity_kg=40,
            **spec,
        )
        order = self.post(
            "mill",
            "/orders/",
            required_quantity_kg=40,
            mode="DIRECT",
            target_lot_id=lot,
            deadline=self.o.deadline.isoformat(),
            destination_area="Test mill",
            **spec,
        )["resource_id"]
        self.request("ayesha", f"/orders/{order}/", status=404)
        self.post(
            "sana",
            f"/orders/{order}/pledges/",
            403,
            action="reserve",
            lot_id=lot,
            quantity_kg=40,
            version=1,
        )
        self.post("mill", "/conversations/", order_id=order, lot_id=lot)

    def test_idempotent_pledge_and_release(self):
        data = dict(
            version=1, key=k(), lot_id=self.p.pk, quantity_kg=200, action="reserve"
        )
        url = self.base + "pledges/"
        r = self.post("ayesha", url, **data)
        self.assertEqual(self.post("ayesha", url, **data), r)
        self.assertEqual(
            self.post("ayesha", url, 409, **{**data, "quantity_kg": 500})["code"],
            "KEY_REUSED",
        )
        self.post(
            "ayesha",
            url,
            409,
            version=2,
            lot_id=self.p.pk,
            quantity_kg=500,
            action="release",
        )
        self.assertEqual(used(self.p), 200)
        self.post(
            "ayesha",
            url,
            version=2,
            lot_id=self.p.pk,
            quantity_kg=200,
            action="release",
        )
        self.assertEqual(used(self.p), 0)
        self.assertEqual(self.post("ayesha", url, **data), r)
        self.assertFalse(Receipt.objects.filter(result={}).exists())

    def test_negotiation_and_message_history(self):
        self.request("mill", "/conversations/", "threadsResponse")
        self.request("sana", self.thread + "messages/", status=404)
        self.post(
            "mill",
            f"/offers/{self.x.pk}/decide/",
            403,
            version=1,
            order_version=1,
            decision="ACCEPT",
        )
        self.hold()
        self.accept(self.x)
        self.request("ayesha", self.thread + "offers/", "offersResponse")
        key = k()
        for _ in range(2):
            self.post("ayesha", self.thread + "messages/", key=key, text="Rs 3250")
        self.assertEqual(
            self.request("mill", self.thread + "messages/?after=1", "messagesResponse")[
                "items"
            ][0]["sequence"],
            2,
        )
        self.assertEqual(Message.objects.count(), 2)
        self.x.refresh_from_db()
        self.assertEqual(self.x.status, "ACCEPTED")
        data = dict(
            conversation_id=self.x.conversation_id,
            previous_id=self.x.pk,
            previous_version=self.x.version,
            quantity_kg=500,
            price_per_40kg_paisa=344000,
            basis="DELIVERED",
            loading_paisa=25000,
            other_seller_cost_paisa=0,
            cost_terms="Seller pays loading.",
            quality_terms="Weigh bags.",
            expires_at=self.o.deadline.isoformat(),
            payment_due_at=self.o.pickup_at.isoformat(),
        )
        new = self.post("ayesha", "/offers/", **data)
        self.post("ayesha", "/offers/", 409, **data)
        self.x.refresh_from_db()
        self.assertEqual(self.x.status, "ACCEPTED")
        self.accept(Offer.objects.get(id=new["resource_id"]), "mill")
        self.x.refresh_from_db()
        self.assertEqual(self.x.status, "SUPERSEDED")

    def test_reference_window(self):
        url = "/prices/?district=Faisalabad&crop=Wheat&grade=A&basis=DELIVERED"
        check = lambda: self.request("ayesha", url, "Prices")
        self.assertEqual(check()["median_per_40kg_paisa"], 335000)
        self.assertFalse(check()["reference"]["available"])
        sale = Sale.objects.filter(basis="DELIVERED").first()
        sale.disputed = True
        sale.save()
        self.assertIsNone(check()["median_per_40kg_paisa"])
        Observation.objects.create(
            reviewed_by=self.users["mill"],
            district="Faisalabad",
            crop="Wheat",
            grade="A",
            basis="DELIVERED",
            market="Example",
            statistic="modal",
            date=timezone.localdate() - timedelta(days=1),
            source_url="https://example.org/",
            unit_kg=100,
            amount_paisa=850000,
            demo=True,
        )
        self.assertTrue(check()["reference"]["stale"])

    def test_quote_and_comparison(self):
        url = (
            self.base
            + f"comparison/?lot_id={self.p.id}&mill_offer_id={self.x.pk}&local_offer_id={self.local.pk}"
        )
        self.request("sana", url, status=404)
        self.assertTrue(self.request("ayesha", url, "Comparison")["is_projection"])
        self.assertEqual(used(self.p), 0)
        self.hold()
        results = self.request("ayesha", url, "Comparison")
        self.assertFalse(results["is_projection"])
        self.assertEqual(
            [x["net_paisa"] for x in results["options"]], [4125000, 4105000, 4165000]
        )
        self.assertEqual(results["break_even_fare_paisa"], 2000000)
        self.assertEqual(
            len(
                self.request("truck_a", self.base + "quotes/", "quotesResponse")[
                    "items"
                ]
            ),
            1,
        )
        self.truck("truck_a", self.q, "CONFIRM", 403)
        data = dict(
            version=2,
            hub_id=self.o.slot_id,
            pickup_at=self.o.pickup_at.isoformat(),
            destination_area=self.o.destination,
            expires_at=self.o.deadline.isoformat(),
            fare_paisa=2000000,
            waiting_terms="Included",
            unloading_payer="buyer",
        )
        self.post("truck_a", self.base + "quotes/", 409, capacity_kg=9500, **data)
        self.post("truck_a", self.base + "quotes/", capacity_kg=10000, **data)
        self.assertEqual(
            self.request("ayesha", url, "Comparison")["options"][-1]["delta_paisa"], 0
        )

    def test_consent_privacy_and_rejection(self):
        self.review()
        self.request("sana", self.path, status=404)
        self.assertEqual(len(self.request("mill", self.path, "Agreement")["slips"]), 5)
        self.assertEqual(
            len(self.request("ayesha", self.path, "Agreement")["slips"]), 1
        )
        self.vote("mill")
        self.vote("mill", status=409)
        self.vote("sana", status=403)
        self.vote("ayesha", "REJECT")
        self.assertEqual(
            self.request("mill", self.path, "Agreement")["state"], "REJECTED"
        )
        self.freeze()
        self.assertEqual(self.a.revision, 2)
        self.assertEqual(self.a.votes.count(), 0)
        self.assertEqual(
            self.a.slips.get(seller=self.users["ayesha"]).terms["selected"][
                "share_paisa"
            ],
            0,
        )

    def test_replacement_voids_all_votes(self):
        self.ready()
        old = self.path
        self.truck("truck_b", self.q, "CANCEL")
        self.assertFalse(
            self.request("mill", self.base, "Detail")["order"]["dispatch_allowed"]
        )
        self.assertEqual(
            self.request("ayesha", old, "Agreement")["state"], "SUPERSEDED"
        )
        other = Quote.objects.get(carrier=self.users["truck_a"])
        self.truck("mill", other, "SELECT")
        self.truck("truck_a", other, "CONFIRM")
        self.freeze(other)
        self.assertEqual(
            self.request("ayesha", self.path, "Agreement")["slips"][0]["selected"][
                "net_paisa"
            ],
            4105000,
        )
        self.assertFalse(self.a.votes.exists())

    def test_dispatch_exactly_once(self):
        self.ready()
        body = dict(
            key=k(),
            revision=self.a.revision,
            agreement_id=self.a.id,
            version=self.o.version,
        )
        self.post("ayesha", self.base + "dispatch/", 403, **body)
        for _ in range(2):
            self.post("mill", self.base + "dispatch/", **body)
        self.assertEqual(Dispatch.objects.count(), 1)
        self.truck("truck_b", self.q, "CANCEL")
        self.assertIsNotNone(Dispatch.objects.get().incident_at)
        self.assertFalse(expire(self.o.pk))
        self.assertEqual(used(self.o), 10000)

    def test_expire_twice(self):
        self.review()
        Order.objects.filter(pk=self.o.pk).update(
            deadline=timezone.now() - timedelta(hours=1)
        )
        for _ in range(2):
            call_command("expire_orders", stdout=StringIO())
        self.assertEqual(used(self.p), 0)
        self.assertEqual(used(self.o), 0)
        self.a.refresh_from_db()
        self.assertEqual(self.a.state, "EXPIRED")

    def test_direct_atomic_acceptance(self):
        self.accept(self.local)
        self.post(
            "ayesha",
            self.base + "pledges/",
            409,
            action="reserve",
            lot_id=self.p.pk,
            quantity_kg=500,
            version=1,
        )
        self.assertEqual(used(self.p), 500)
        self.assertEqual(used(self.o), 9500)

    @override_settings(RATE_HOSTS={"market.example.test"})
    def test_reviewed_reference_append_only(self):
        from django.core.management.base import CommandError

        staff = User.objects.create_user("reviewer", is_staff=True)
        args = dict(
            reviewer=staff.username,
            district="Faisalabad",
            market="Demo",
            statistic="modal",
            date=str(timezone.localdate()),
            source="https://market.example.test/reference",
            kg="100",
            basis="DELIVERED",
            stdout=StringIO(),
        )
        for p in ["8500.00", "8525.00"]:
            call_command("review_rate", pkr=p, **args)
        self.assertEqual(
            list(
                Observation.objects.order_by("revision").values_list(
                    "amount_paisa", flat=True
                )
            ),
            [850000, 852500],
        )
        args["source"] = "https://unapproved.invalid/rate"
        with self.assertRaises(CommandError):
            call_command("review_rate", pkr="8530", **args)

    def test_msg_cursor_and_foreign_post(self):
        self.post("sana", self.thread + "messages/", 404, text="Unauthorised")
        Message.objects.bulk_create(
            Message(
                thread_id=self.x.conversation_id,
                sequence=i,
                text="Test",
                author=self.users["mill"],
            )
            for i in range(2, 58)
        )
        first = self.request("ayesha", self.thread + "messages/", "messagesResponse")
        tail = self.request(
            "ayesha", self.thread + "messages/?after=50", "messagesResponse"
        )
        self.assertEqual(first["next_after"], 50)
        self.assertEqual(len(tail["items"]), 7)
        self.assertIsNone(tail["next_after"])

    def test_two_lots_one_signature(self):
        from .models import Conversation

        self.post(
            "ayesha",
            self.base + "pledges/",
            lot_id=self.p.pk,
            action="reserve",
            quantity_kg=250,
            version=1,
        )
        self.x.quantity_kg = 250
        self.x.save()
        self.accept(self.x)
        other = Lot.objects.get(seller=self.users["sana"])
        other.seller = self.users["ayesha"]
        other.save()
        self.post(
            "ayesha",
            self.base + "pledges/",
            lot_id=other.pk,
            action="reserve",
            quantity_kg=250,
            version=3,
        )
        self.x.pk = None
        self.x.conversation = Conversation.objects.create(order=self.o, lot=other)
        self.x.save()
        self.accept(self.x)
        self.freeze()
        v = self.request("ayesha", self.path, "Agreement")
        self.assertEqual((v["required_count"], len(v["slips"])), (6, 2))
        self.vote("ayesha")
        self.vote("ayesha", status=409)

    def test_unapproved_dispatch_and_stale_vote(self):
        self.review()
        self.o.refresh_from_db()
        old = self.o.version
        self.vote("ayesha")
        self.post(
            "mill",
            self.path + "approve/",
            409,
            decision="APPROVE",
            revision=1,
            version=old,
        )
        self.post(
            "mill",
            self.base + "dispatch/",
            409,
            revision=1,
            version=old + 1,
            agreement_id=self.a.id,
        )
        self.assertEqual(self.a.votes.count(), 1)
        self.assertFalse(Dispatch.objects.exists())


@override_settings(**FAST)
class Races(Flow, TransactionTestCase):
    def setUp(self):
        seed()
        self.prepare()

    def race(self, *calls):
        barrier = Barrier(2)

        def work(fn):
            try:
                barrier.wait(timeout=5)
                return fn()
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as pool:
            return list(pool.map(work, calls))

    def test_direct_vs_group(self):
        def submit(url, **d):
            c = Client()
            c.force_login(self.users["ayesha"])
            return c.post(
                "/api" + url, dict(key=k(), **d), content_type="application/json"
            ).json()["code"]

        answers = self.race(
            lambda: submit(
                self.base + "pledges/",
                lot_id=self.p.pk,
                quantity_kg=500,
                action="reserve",
                version=1,
            ),
            lambda: submit(
                f"/offers/{self.local.id}/decide/",
                decision="ACCEPT",
                order_version=1,
                version=1,
            ),
        )
        self.assertEqual(sorted(answers), ["CAPACITY", "OK"])
        self.assertEqual(used(self.p), 500)

    def test_cancel_vs_dispatch(self):
        self.ready()
        self.q.refresh_from_db()

        def submit(who, path, body):
            return (
                self.clients[who]
                .post(
                    "/api" + path,
                    dict(key=k(), **body),
                    content_type="application/json",
                )
                .json()["code"]
            )

        r = self.race(
            lambda: submit(
                "truck_b",
                f"/quotes/{self.q.pk}/decide/",
                dict(
                    decision="CANCEL",
                    version=self.q.version,
                    order_version=self.o.version,
                ),
            ),
            lambda: submit(
                "mill",
                self.base + "dispatch/",
                dict(
                    revision=self.a.revision,
                    agreement_id=self.a.id,
                    version=self.o.version,
                ),
            ),
        )
        self.assertEqual(r[0], "OK")
        if Dispatch.objects.exists():
            self.assertIsNotNone(Dispatch.objects.get().incident_at)
        else:
            self.assertEqual(r[1], "STALE")

    def test_release_vs_expiry(self):
        self.hold()
        Order.objects.filter(pk=self.o.pk).update(
            deadline=timezone.now() - timedelta(minutes=1)
        )
        self.race(
            lambda: expire(self.o.id),
            lambda: self.post(
                "ayesha",
                self.base + "pledges/",
                409,
                version=2,
                action="release",
                lot_id=self.p.pk,
                quantity_kg=500,
            ),
        )
        self.assertEqual(used(self.p), 0)
        self.assertEqual(used(self.o), 0)
