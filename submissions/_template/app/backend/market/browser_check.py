"""Optional live browser rehearsal. Uses a disposable Django test database."""

import os
from django.test import LiveServerTestCase, override_settings
from .test_api import seed
from playwright.sync_api import sync_playwright, expect


@override_settings(DEMO=True)
class BrowserCheck(LiveServerTestCase):
    host = "127.0.0.1"

    def test_trade(self):
        run_trade(self.live_server_url, seed())


def run_trade(base, accounts):
    errors = []

    def btn(p, name):
        p.get_by_role("button", name=name, exact=True).first.click()
        p.wait_for_timeout(180)

    def confirm(p, name):
        btn(p, name)
        p.locator("dialog").get_by_role("button", name="Confirm", exact=True).click()
        p.wait_for_timeout(240)

    def text(p, value):
        expect(p.locator("body")).to_contain_text(value, timeout=9000)

    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.getenv("BROWSER_PATH"))
        pages = []

        def login(user, url="/", w=1024):
            p = b.new_page(viewport={"width": w, "height": 860})
            pages.append(p)
            p.set_default_timeout(9000)
            p.on("pageerror", lambda e: errors.append(str(e)))
            p.on(
                "response",
                lambda r: errors.append((r.status, r.url)) if r.status >= 500 else None,
            )
            p.goto(base + url)
            p.locator("[name=username]").fill(user)
            p.locator("[name=password]").fill(accounts[user])
            btn(p, "Sign in")
            p.wait_for_timeout(200)
            return p

        try:
            a = login("ayesha", "/", 360)
            text(a, "500 kg left")
            a.reload()
            text(a, "500 kg left")
            a.get_by_text("View order", exact=True).click()
            text(a, "95%")
            path = a.url[len(base) :]
            oid = path.split("/")[-1]
            s = login("sana", path, 390)
            for p in (a, s):
                btn(p, "Choose my quantity")
            confirm(a, "Reserve 500 kg")
            text(a, "100%")
            confirm(s, "Reserve 500 kg")
            text(s, "Details changed")
            text(s, "100%")
            confirm(a, "Withdraw 500 kg")
            text(a, "95%")
            btn(a, "Choose my quantity")
            confirm(a, "Reserve 500 kg")
            text(a, "100%")
            print("Signed in, deep link, stale hold and release passed")
            btn(a, "Review offer and messages")
            confirm(a, "Accept this price")
            text(a, "Agreed price")
            a.get_by_placeholder("Write a message").fill("Rs 3,250")
            btn(a, "Send message")
            text(a, "Rs 3,250")
            text(a, "Rs 3,400")
            a.get_by_text("Compare my offers").click()
            text(a, "Rs 400 more")
            btn(a, "Check my freight limit")
            text(a, "Rs 20,000")
            a.goto(base + "/prices")
            text(a, "Rs 3,350")
            btn(a, "Buyer pickup")
            text(a, "Insufficient data")
            print("Offers, comparison and prices passed")
            trip = "/transport?order=" + oid
            m = login("mill", trip, 1300)
            confirm(m, "Select Truck B")
            c = login("truck_b", trip, 760)
            confirm(c, "Confirm availability")
            btn(m, "Refresh quotes")
            confirm(m, "Review with Truck B")
            text(m, "Review the full load")
            url = m.url
            s.goto(url)
            text(s, "Record unavailable")
            a.goto(url)
            text(a, "Rs 41,650")
            text(a, "Rs 42,500")
            text(a, "0 / 6")
            btn(a, "اردو")
            text(a, "باقی رقم")
            assert a.pdf(format="A4").startswith(b"%PDF")
            btn(a, "English")
            confirm(a, "Approve these terms")
            text(a, "1 / 6")
            for i in range(1, 5):
                grower = login("producer" + str(i), url[len(base) :])
                confirm(grower, "Approve these terms")
                text(grower, f"{i+1} / 6")
            btn(m, "Refresh status")
            text(m, "5 / 6")
            confirm(m, "Approve these terms")
            text(m, "6 / 6")
            print("Real six-party approval passed")
            confirm(m, "Confirm dispatch")
            text(m, "In transit")
            a.goto(base + "/profile")
            btn(a, "Sign out")
            a.go_back()
            text(a, "Welcome back")
            print("Dispatch and logout passed", errors)
            assert not errors
        finally:
            b.close()
