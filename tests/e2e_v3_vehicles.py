from playwright.sync_api import sync_playwright, expect
from pathlib import Path
from datetime import datetime, timedelta
import uuid, json, subprocess
import os

out = Path(os.environ.get("PF_V3_EVIDENCE", "work/v3-evidence"))
out.mkdir(parents=True, exist_ok=True)
checks = []


def record(i, s):
    print("PASS", i, s, flush=True)
    checks.append({"id": i, "status": "PASS", "observed": s})
    (out / "vehicle-matrix.json").write_text(json.dumps(checks, indent=2))


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    p = b.new_page(viewport={"width": 390, "height": 844}, bypass_csp=True)
    errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto(os.environ.get("PF_V3_BASE", "http://127.0.0.1:3207"))
    p.wait_for_timeout(500)
    # New account has no cars. Its identity is explicitly synthetic.
    email = str(uuid.uuid4()) + "@example.invalid"
    u = p.evaluate(
        "async(e)=>await ParkFinderSupabase.signUp({email:e,password:'academic',fullName:'QA vehicle'})",
        email,
    )
    assert u["ok"], u
    p.wait_for_function("ParkFinderApp.state.user!==null")
    if not p.locator('.card[data-garage="garage-obelisco"] .btn-reserve').is_visible():
        p.evaluate("ParkFinderApp.setMobileView('list')")
    p.locator('.card[data-garage="garage-obelisco"] .btn-reserve').click()
    expect(p.locator("#reserveConfirmBtn")).to_be_disabled()
    assert p.locator("#quickSaveVehBtn").count()
    p.locator("#reserveModal .modal-head button").click()
    record(
        "V3-V01",
        "No vehicle: browsing remains available; confirmation blocked with quick registration",
    )
    uid = p.evaluate("ParkFinderApp.state.user.id")
    ids = []
    for plate, kind, height in [("QA 901 AA", "car", 1.45), ("QA 902 BB", "suv", 1.8)]:
        r = p.evaluate(
            "async(v)=>await ParkFinderSupabase.saveVehicle(v.uid,{plate:v.plate,vehicle_type:v.kind,height_m:v.height,make:'QA',model:'Test',is_default:false})",
            dict(uid=uid, plate=plate, kind=kind, height=height),
        )
        assert r["ok"], r
        ids.append(r["vehicle"]["id"])
    p.evaluate("ParkFinderApp.refreshFromBackend()")
    p.wait_for_function("ParkFinderApp.state.vehicles.length===2")
    p.locator('.card[data-garage="garage-obelisco"] .btn-reserve').click()
    expect(p.locator("#reserveConfirmBtn")).to_be_disabled()
    assert p.locator("#checkoutVehicleSel").input_value() == ""
    p.select_option("#checkoutVehicleSel", ids[0])
    p.wait_for_selector("#holdTimerValue")
    first = p.evaluate("ParkFinderApp.state.activeHold.id")
    p.select_option("#checkoutVehicleSel", ids[1])
    p.wait_for_function(
        "(old)=>ParkFinderApp.state.activeHold && ParkFinderApp.state.activeHold.id!==old",
        arg=first,
    )
    second = p.evaluate("ParkFinderApp.state.activeHold.id")
    statuses = subprocess.check_output(
        [
            "docker",
            "exec",
            (os.environ.get("PF_LOCAL_PREFIX", "pf-v3-uat")+"-pg"),
            "psql",
            "-XAtq",
            "-U",
            "postgres",
            "-d",
            os.environ.get("PF_LOCAL_DB", "parkfinder"),
            "-c",
            f"select status from bookings where id='{first}'",
        ],
        text=True,
    ).strip()
    assert statuses == "cancelled", statuses
    record(
        "V3-V02",
        "Two vehicles require explicit selection; changing vehicle cancels previous SQL hold and creates another",
    )
    p.click("#reserveConfirmBtn")
    p.click("#successDone")
    p.locator("button[data-nav=bookings]:visible").first.click()
    p.locator("[data-extend-booking]").first.click()
    p.wait_for_selector("#extendNewTotal")
    p.set_viewport_size({"width": 320, "height": 640})
    p.locator("#extendNewTotal").scroll_into_view_if_needed()
    p.screenshot(path=str(out / "vehicle-extension-320.png"))
    p.locator("#extConfirmBtn").focus()
    p.keyboard.press("Enter")
    p.wait_for_selector("#extendModal.show", state="hidden")
    p.locator("[data-cancel-booking]").first.click()
    p.wait_for_timeout(700)
    status = subprocess.check_output(
        [
            "docker",
            "exec",
            (os.environ.get("PF_LOCAL_PREFIX", "pf-v3-uat")+"-pg"),
            "psql",
            "-XAtq",
            "-U",
            "postgres",
            "-d",
            os.environ.get("PF_LOCAL_DB", "parkfinder"),
            "-c",
            f"select status from bookings where id='{second}'",
        ],
        text=True,
    ).strip()
    assert status == "cancelled"
    record(
        "V3-V03",
        "320 px: new extension total readable, accepted UUID confirmed by keyboard, cancellation persisted",
    )
    p.locator("#bookingsModal .modal-head button").click()
    p.locator('.card[data-garage="garage-obelisco"] .btn-reserve').click()
    p.wait_for_selector("#holdTimerValue")
    expired = p.evaluate("ParkFinderApp.state.activeHold.id")
    subprocess.run(
        [
            "docker",
            "exec",
            (os.environ.get("PF_LOCAL_PREFIX", "pf-v3-uat")+"-pg"),
            "psql",
            "-Xq",
            "-U",
            "postgres",
            "-d",
            os.environ.get("PF_LOCAL_DB", "parkfinder"),
            "-c",
            f"update bookings set hold_expires_at=now()-interval '1 minute' where id='{expired}'",
        ],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    p.click("#reserveConfirmBtn")
    p.wait_for_selector("#reholdBtn")
    expect(p.locator("#reserveConfirmBtn")).to_be_disabled()
    record("V3-V04", "Expired hold rejects confirmation and offers rehold")
    assert not errs, errs
    b.close()
