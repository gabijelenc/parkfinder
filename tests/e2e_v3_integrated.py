from playwright.sync_api import sync_playwright, expect
from pathlib import Path
from datetime import datetime, timedelta
import json, sys
import os

out = Path(os.environ.get("PF_V3_EVIDENCE", "work/v3-evidence"))
out.mkdir(parents=True, exist_ok=True)
results = []


def record(id, detail):
    results.append({"id": id, "status": "PASS", "observed": detail})
    (out / "integrated-matrix.json").write_text(json.dumps(results, indent=2))
    print("PASS", id, detail, flush=True)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    ctx = b.new_context(
        viewport={"width": 1440, "height": 900},
        service_workers="block",
        bypass_csp=True,
    )
    external = []
    errors = []
    ctx.route(
        "**/*",
        lambda r: (
            r.continue_()
            if r.request.url.startswith((os.environ.get("PF_V3_BASE", "http://127.0.0.1:3207")+"/"))
            else (external.append(r.request.url), r.abort())[1]
        ),
    )
    p = ctx.new_page()
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_default_timeout(12000)
    p.goto(os.environ.get("PF_V3_BASE", "http://127.0.0.1:3207"))
    p.click("#academicEnter")
    p.wait_for_function("ParkFinderApp.state.vehicles.length===1")
    record("V3-E01", "Synthetic sign-in and real local PostgreSQL profile/vehicle load")
    day = (datetime.now() + timedelta(days=1)).strftime("%Y-%m-%d")
    p.fill("#dateInput", day)
    p.fill("#departureDateInput", day)
    p.click("#searchBtn")
    p.locator('.card[data-garage="garage-obelisco"] .btn-reserve').click()
    p.wait_for_selector("#holdTimerValue")
    expect(p.locator("#reserveConfirmBtn")).to_be_enabled()
    p.screenshot(path=str(out / "h1-checkout-local.png"))
    p.click("#reserveConfirmBtn")
    p.wait_for_selector("#successModal.show")
    p.click("#successDone")
    p.click("#bookingsBtn")
    p.wait_for_function('ParkFinderApp.getBookings().some(b=>b.status==="confirmed")')
    bookings = p.evaluate("ParkFinderApp.getBookings()")
    booking = next(
        x
        for x in bookings
        if x["status"] == "confirmed" and x["garageId"] == "garage-obelisco"
    )
    bid = booking["uuid"]
    code = booking["bookingCode"]
    record("V3-E02", "Local SQL hold confirmed, code " + code)
    link = p.locator('.academic-services-link[href*="' + bid + '"]')
    expect(link).to_be_visible()
    link.click()
    p.wait_for_selector("#btn-confirm-booking")
    p.locator('[data-action="toggle-service"][data-code="exterior_wash"]').click()
    p.wait_for_selector("#chk-consent")
    p.check("#chk-consent")
    expect(p.locator("#btn-confirm-booking")).to_be_enabled()
    p.screenshot(path=str(out / "h3-services-linked.png"))
    p.click("#btn-confirm-booking")
    p.wait_for_function(
        "(id)=>JSON.parse(localStorage.getItem('parkfinder_v3_addons_antigravity_v1')).serviceOrders.some(o=>o.bookingId===id)",
        arg=bid,
    )
    data = p.evaluate(
        "JSON.parse(localStorage.getItem('parkfinder_v3_addons_antigravity_v1'))"
    )
    order = next(o for o in data["serviceOrders"] if o["bookingId"] == bid)
    assert order["consentGranted"]
    actual = next(x for x in data["bookings"] if x["id"] == bid)
    assert actual["parkingSubtotalArs"] == booking["cost"]
    record(
        "V3-E03",
        "Consented simulated wash attached to actual parking UUID; original parking total preserved",
    )
    # Operator sees actual database booking and confirms entry.
    p.locator('.academic-nav a[href="/operator-panel/"]').click()
    p.wait_for_selector('[data-action="open-checkin"][data-id="' + bid + '"]')
    p.locator('[data-action="open-checkin"][data-id="' + bid + '"]').first.click()
    p.click("#btn-submit-checkin")
    p.wait_for_function(
        "(id)=>JSON.parse(localStorage.getItem('parkfinder_v3_operator_antigravity_v1')).bookings.find(b=>b.id===id).status==='checked_in'",
        arg=bid,
    )
    p.wait_for_function(
        "async(id)=>(await (await fetch('/demo/bookings')).json()).bookings.find(b=>b.id===id).status==='checked_in'",
        arg=bid,
    )
    p.screenshot(path=str(out / "h2-operator-linked.png"))
    record(
        "V3-E04", "Operator entry propagated through scoped SQL RPC to parking booking"
    )
    # Cross-module checkout hazard uses actual service state from shared simulated store.
    p.goto((os.environ.get("PF_V3_BASE", "http://127.0.0.1:3207")+'/addons-module/?booking=') + bid)
    p.wait_for_selector("#btn-confirm-booking")
    adapter = "ParkFinderCustomAddonsAdapter"
    for status in ["assigned", "in_progress"]:
        res = p.evaluate(
            "async ([id,status])=>await ParkFinderCustomAddonsAdapter.transitionServiceOrderStatus('fac-obelisco',id,status,'QA')",
            [order["id"], status],
        )
        assert res["ok"], res
    p.goto((os.environ.get("PF_V3_BASE", "http://127.0.0.1:3207")+'/operator-panel/'))
    p.wait_for_selector("#app .app-header")
    res = p.evaluate(
        "async(id)=>await ParkFinderCustomOperatorAdapter.performCheckOut('fac-obelisco',id,{})",
        arg=bid,
    )
    assert res["code"] == "CHECKOUT_BLOCKED_ACTIVE_WASH_SERVICE", res
    record("V3-E05", "Checkout blocked while the linked wash is in progress")
    p.goto((os.environ.get("PF_V3_BASE", "http://127.0.0.1:3207")+'/addons-module/?booking=') + bid)
    p.wait_for_selector("#btn-confirm-booking")
    res = p.evaluate(
        "async(id)=>await ParkFinderCustomAddonsAdapter.transitionServiceOrderStatus('fac-obelisco',id,'completed','QA')",
        order["id"],
    )
    assert res["ok"], res
    p.goto((os.environ.get("PF_V3_BASE", "http://127.0.0.1:3207")+'/operator-panel/'))
    p.wait_for_selector("#app .app-header")
    p.locator('[data-action="open-checkout"][data-id="' + bid + '"]').first.click()
    if p.locator("#co-garage-paid").count():
        p.check("#co-garage-paid")
    p.locator("#co-time").fill("2026-11-30T11:15")
    p.click("#btn-submit-checkout")
    p.wait_for_timeout(800)
    p.wait_for_function(
        "async(id)=>(await (await fetch('/demo/bookings')).json()).bookings.find(b=>b.id===id).status==='completed'",
        arg=bid,
    )
    record(
        "V3-E06",
        "Service completed; operator checkout persisted and parking history becomes completed",
    )
    # Optional EV remains OFF on fresh navigation and can be explicitly enabled.
    p.goto((os.environ.get("PF_V3_BASE", "http://127.0.0.1:3207")+'/addons-module/'))
    p.wait_for_selector("#chk-ev-pilot-toggle")
    assert not p.locator("#chk-ev-pilot-toggle").is_checked()
    p.check("#chk-ev-pilot-toggle")
    p.wait_for_timeout(500)
    assert p.locator("#chk-ev-pilot-toggle").is_checked()
    p.screenshot(path=str(out / "h4-ev-optional.png"))
    record(
        "V3-E07",
        "EV disabled by default and activated only through explicit academic opt-in",
    )
    # Geometry across modules, both themes/locales and desktop/mobile.
    for width, height in [(1440, 900), (1280, 720), (390, 844), (320, 640)]:
        p.set_viewport_size({"width": width, "height": height})
        for lang in ["es", "en"]:
            for theme in ["light", "dark"]:
                p.evaluate(
                    "([l,t])=>{localStorage.setItem('parkfinder.v3.lang',l);localStorage.setItem('parkfinder.v3.theme',t)}",
                    [lang, theme],
                )
                for path, name in [
                    ("/", "driver"),
                    ("/operator-panel/", "operator"),
                    ("/addons-module/", "services"),
                ]:
                    p.goto(os.environ.get("PF_V3_BASE", "http://127.0.0.1:3207") + path)
                    p.wait_for_timeout(450)
                    if name != "driver":
                        p.wait_for_selector("#app .app-header")
                    if name == "driver":
                        p.locator('.lang-btn[data-lang="' + lang + '"]').click()
                        if p.evaluate("document.documentElement.dataset.theme") != theme:
                            p.click("#themeToggleBtn")
                    else:
                        if p.evaluate("document.documentElement.lang") != lang:
                            p.locator('[data-action="toggle-lang"]').first.click()
                        if (
                            p.evaluate("document.documentElement.dataset.theme")
                            != theme
                        ):
                            p.locator('[data-action="toggle-theme"]').first.click()
                    p.wait_for_function(
                        "([l,t])=>document.documentElement.lang===l && document.documentElement.dataset.theme===t",
                        arg=[lang, theme],
                    )
                    if name == "driver" and width < 960:
                        p.wait_for_timeout(450)
                        p.evaluate(
                            "document.querySelector('#resultsList .btn-reserve').scrollIntoView({block:'center'})"
                        )
                        assert p.locator("#resultsList .btn-reserve").first.is_visible()
                        p.evaluate("window.scrollTo(0,0)")
                    overflow = p.evaluate(
                        "document.documentElement.scrollWidth>innerWidth+1"
                    )
                    assert not overflow, (name, width, lang, theme)
                    if (width, lang, theme) in [
                        (1440, "es", "light"),
                        (390, "es", "light"),
                        (320, "en", "dark"),
                    ]:
                        p.screenshot(
                            path=str(out / f"layout-{name}-{width}-{lang}-{theme}.png")
                        )
                record(
                    "V3-LAYOUT-" + str(width) + "-" + lang + "-" + theme,
                    "3 surfaces without horizontal overflow",
                )
    assert not errors, errors
    assert not external, external
    record("V3-E08", "No uncaught JavaScript errors and zero external requests")
    b.close()
