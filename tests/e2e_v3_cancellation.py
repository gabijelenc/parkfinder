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
    (out / "cancellation-matrix.json").write_text(json.dumps(results, indent=2))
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
    p.screenshot(path=str(out / "cancellation-checkout.png"))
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
    p.screenshot(path=str(out / "cancellation-services.png"))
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
    result=p.evaluate("async(id)=>await ParkFinderCustomAddonsAdapter.cancelFullBooking(id)", bid)
    assert result['ok'], result
    sql=p.evaluate("async(id)=>(await (await fetch('/demo/bookings')).json()).bookings.find(b=>b.id===id)", bid)
    assert sql['status']=='cancelled', sql
    assert float(sql['totalAmount'])==float(booking['cost']), sql
    state=p.evaluate("JSON.parse(localStorage.getItem('parkfinder_v3_addons_antigravity_v1'))")
    assert all(o['status']=='cancelled' for o in state['serviceOrders'] if o['bookingId']==bid)
    record('V3-C01','Linked simulated service cancellation propagated to real local SQL parking; original parking amount preserved')
    again=p.evaluate("async(id)=>await ParkFinderCustomAddonsAdapter.cancelFullBooking(id)", bid)
    assert again['ok'] and again['idempotentReplay'], again
    after=p.evaluate("JSON.parse(localStorage.getItem('parkfinder_v3_addons_antigravity_v1'))")
    assert after==state
    record('V3-C02','Repeated cancellation is idempotent; browser service state unchanged')
    assert not errors, errors
    assert not external, external
    record('V3-C03','Zero JavaScript errors and zero external requests')
    b.close()
