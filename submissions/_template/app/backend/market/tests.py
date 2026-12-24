from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from uuid import uuid4

from django.contrib.auth.models import User
from django.db import connections
from django.test import TransactionTestCase, SimpleTestCase, Client, override_settings
from django.utils import timezone
from .models import Lot, Order, Pledge
from .services.pricing import gross, allocate, limit, local_reference
from .services.reservations import change, expire, used


class Maths(SimpleTestCase):
    def test_net(self):
        self.assertEqual(gross(500, 330000), 4125000)
        weights = {1: 3000, 2: 2500, 3: 2000, 4: 2000, 5: 500}
        for fare, amount in [
            (2400000, 4105000),
            (2000000, 4125000),
            (1200000, 4165000),
        ]:
            self.assertEqual(
                gross(500, 340000) - 25000 - allocate(fare, weights)[5], amount
            )
        self.assertEqual(limit(500, 10000, 4250000, 25000, 4125000), 2000000)
        self.assertIsNone(limit(500, 10000, 4250000, 125001, 4125000))
        self.assertEqual(limit(500, 10000, 4250000, 125000, 4125000), 0)

    def test_odd_paisa(self):
        self.assertEqual(allocate(2, {2: 1, 3: 1, 1: 1}), {1: 1, 2: 1, 3: 0})
        for n in range(500):
            self.assertEqual(sum(allocate(n, {1: 999, 2: 131, 3: 400}).values()), n)

    def test_median(self):
        self.assertIsNone(local_reference([1, 2]))
        self.assertEqual(local_reference([335000, 320000, 360000]), 335000)
        self.assertEqual(local_reference([1, 2, 3, 100]), 3)


@override_settings(DEMO=True)
class Reservations(TransactionTestCase):
    def setUp(self):
        self.a, self.b, self.mill = [
            User.objects.create_user(u) for u in ["ayesha", "sana", "mill"]
        ]
        self.spec = dict(
            crop="Wheat",
            grade="A",
            district="Faisalabad",
            hub="One",
            pickup_at=timezone.now() + timedelta(days=3),
            rate40_paisa=340000,
        )
        self.order = self.new_order()
        self.lot = Lot.objects.create(seller=self.a, kg=500, **self.spec)
        self.other = Lot.objects.create(seller=self.b, kg=500, **self.spec)

    def new_order(self):
        order = Order.objects.create(
            buyer=self.mill,
            kg=10000,
            destination="mill",
            deadline=timezone.now() + timedelta(days=2),
            **self.spec,
        )
        lot = Lot.objects.create(
            seller=User.objects.create_user(str(uuid4())), kg=9500, **self.spec
        )
        Pledge.objects.create(order=order, lot=lot, kg=9500)
        return order

    def reserve(self, actor=None, lot=None, order=None, key=None, kg=500):
        return change(
            actor or self.a,
            key or uuid4(),
            "reserve",
            (order or self.order).pk,
            (lot or self.lot).pk,
            kg,
            1,
        )

    def race(self, left, right):
        start = Barrier(2)

        def worker(fn):
            try:
                start.wait(timeout=5)
                return fn()["code"]
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as pool:
            return sorted(pool.map(worker, [left, right]))

    def test_last_slot(self):
        self.assertEqual(
            self.race(self.reserve, lambda: self.reserve(self.b, self.other)),
            ["OK", "STALE"],
        )
        self.assertEqual(used(self.order), 10000)

    def test_parallel_retry(self):
        key = uuid4()
        fn = lambda: self.reserve(key=key)
        self.assertEqual(self.race(fn, fn), ["OK", "OK"])
        self.assertEqual(used(self.lot), 500)
        self.assertEqual(self.reserve(key=key, kg=200)["code"], "KEY_REUSED")

    def test_same_stock_two_orders(self):
        other = self.new_order()
        self.assertEqual(
            self.race(self.reserve, lambda: self.reserve(order=other)),
            ["CAPACITY", "OK"],
        )
        self.assertEqual(used(self.lot), 500)

    def test_withdraw(self):
        self.reserve()
        pledge_id = self.order.pledges.get(lot=self.lot).id
        response = change(
            self.a, uuid4(), "release", self.order.pk, self.lot.pk, 500, 2
        )
        self.assertEqual(
            response,
            dict(code="OK", resource_id=pledge_id, held=9500, phase="OPEN", version=3),
        )
        self.assertEqual(used(self.lot), 0)

    def test_expire(self):
        self.reserve()
        Order.objects.update(deadline=timezone.now() - timedelta(seconds=1))
        self.assertTrue(expire(self.order.pk))
        self.assertFalse(expire(self.order.pk))
        self.assertEqual(used(self.order), 0)

    def test_authorization(self):
        self.assertEqual(self.reserve(self.b)["code"], "DENIED")
        self.assertEqual(self.reserve(kg=501)["code"], "CAPACITY")
        self.lot.grade = "B"
        self.lot.save()
        self.assertEqual(self.reserve()["code"], "MISMATCH")

    def test_web(self):
        browser = Client(enforce_csrf_checks=True)
        self.assertEqual(browser.get("/legacy/").status_code, 302)
        browser.force_login(self.a)
        route = f"/legacy/orders/{self.order.pk}/pledges/"
        self.assertEqual(browser.post(route).status_code, 403)
        self.assertContains(browser.get("/legacy/"), "41,650")
        response = browser.post(
            route,
            dict(
                action="reserve",
                version=1,
                lot=self.lot.pk,
                kg=500,
                key=uuid4(),
                csrfmiddlewaretoken=browser.cookies["csrftoken"].value,
            ),
            follow=True,
        )
        self.assertContains(response, "10,000 of 10,000")
