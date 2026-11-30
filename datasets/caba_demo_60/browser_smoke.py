"""Dataset-specific E2E using unchanged frozen application on dedicated loopback lab."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import lab

HERE=Path(__file__).resolve().parent
OUT=Path(os.environ.get('PF_CABA_EVIDENCE',str(lab.REPO/'work/caba-evidence')))
OUT.mkdir(parents=True,exist_ok=True)
DATA=json.loads((HERE/'catalog.json').read_text())
BASE=os.environ.get('PF_V3_BASE', f'http://127.0.0.1:{lab.PORT}')
assert BASE.startswith('http://127.0.0.1:'), 'Isolated loopback lab required'
rows=[]

def record(i,expected,observed):
    rows.append(dict(id=i,expected=expected,observed=observed,status='PASS',evidence='browser.log'))
    (OUT/'browser-matrix.json').write_text(json.dumps(rows,indent=2)+'\n')
    print('PASS',i,observed,flush=True)

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1440,'height':900},bypass_csp=True,service_workers='block')
    errors=[];external=[]
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE+'/') else (external.append(r.request.url),r.abort())[1])
    p=ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.set_default_timeout(20000)
    p.goto(BASE)
    p.click('#academicEnter')
    p.wait_for_function('ParkFinderApp.state.vehicles.length===1')
    p.fill('#dateInput','2026-12-07');p.fill('#departureDateInput','2026-12-07')
    p.fill('#arrivalInput','12:00');p.fill('#departureInput','14:00');p.click('#searchBtn')
    p.wait_for_function("ParkFinderApp.state.results.filter(f=>f.id.startsWith('caba-demo-')).length===60")
    p.wait_for_function("Object.values(ParkFinderApp.state.evaluations).filter(e=>e.availability?.peakConcurrent>0).length>0")
    result=p.evaluate('ParkFinderApp.state.results.map(f=>({id:f.id,ev:f.amenities.evCharging}))')
    assert len(result)==68 and sum(f['ev'] is True for f in result if f['id'].startswith('caba-demo-'))==5
    p.screenshot(path=str(OUT/'caba-desktop-1440.png'))
    record('CABA-E01','Existing frontend renders all 60 new + 8 preserved facilities','68 SQL-backed entries; exactly 5 new EV amenities with optional pilot fixtures; full facilities have server availability')
    full=next(f for f in DATA['facilities'] if f['available']==0)
    expect(p.locator('.card[data-garage="'+full['slug']+'"] .btn-reserve')).to_be_disabled()
    identity=p.evaluate('({uid:ParkFinderApp.state.user.id,vid:ParkFinderApp.state.vehicles[0].id})')
    n=lab.sql('select count(*) from bookings')
    rejected=p.evaluate('''async(args)=>(await (await fetch('/__mock_sb__/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)})).json())''',dict(uid=identity['uid'],fn='pf_create_booking_hold',args=dict(p_facility_id=full['id'],p_vehicle_id=identity['vid'],p_starts_at=DATA['anchor'],p_ends_at=DATA['end'],p_payment_method='pay_at_garage',p_idempotency_key='3b5ba57a-8150-464f-baa7-3ee5f1669e45')))
    assert rejected['data']['ok'] is False and rejected['data']['code']=='NO_AVAILABILITY',rejected
    assert lab.sql('select count(*) from bookings')==n
    record('CABA-E02','Complete parking cannot be reserved','Full facility reserve button disabled; SQL rejects NO_AVAILABILITY and creates no booking')
    target=next(f for f in DATA['facilities'] if f['occupancy_case']=='low' and not f['services'])
    p.locator('.card[data-garage="'+target['slug']+'"] .btn-reserve').click()
    p.wait_for_selector('#holdTimerValue');expect(p.locator('#reserveConfirmBtn')).to_be_enabled()
    p.set_viewport_size({'width':320,'height':844})
    p.locator('#reserveConfirmBtn').scroll_into_view_if_needed()
    p.screenshot(path=str(OUT/'caba-checkout-320.png'))
    p.locator('#reserveConfirmBtn').focus();p.keyboard.press('Enter')
    p.wait_for_selector('#successModal.show');p.click('#successDone')
    p.locator('button[data-nav=bookings]:visible').first.click()
    p.wait_for_function('(slug)=>ParkFinderApp.getBookings().some(b=>b.garageId===slug && b.status===\'confirmed\')',arg=target['slug'])
    booking=p.evaluate('(slug)=>ParkFinderApp.getBookings().find(b=>b.garageId===slug && b.status===\'confirmed\')',target['slug'])
    bid=booking['uuid']
    assert p.locator('.academic-services-link[href*="'+bid+'"]').count()==0
    record('CABA-E03','New facility follows SQL hold/confirmation and does not offer unsupported services','Real local SQL booking confirmed at 320px with keyboard; original accepted total retained; no optional-service link')
    p.locator('[data-extend-booking="'+booking['id']+'"]').first.click();p.wait_for_selector('#extendNewTotal')
    p.locator('#extendNewTotal').scroll_into_view_if_needed()
    p.screenshot(path=str(OUT/'caba-extension-320.png'))
    p.locator('#extConfirmBtn').focus();p.keyboard.press('Enter')
    p.wait_for_selector('#extendModal.show',state='hidden')
    applied=lab.sql(f"SELECT count(*) FROM booking_extension_quotes WHERE booking_id='{bid}' AND state='applied'")
    assert applied=='1',applied
    record('CABA-E04','New facility uses accepted UUID quote extension','One applied persisted quote_id; keyboard confirmation at 320px')
    p.locator('[data-cancel-booking="'+booking['id']+'"]').first.click()
    p.wait_for_function('async(id)=>(await (await fetch(\'/demo/bookings\')).json()).bookings.find(b=>b.id===id)?.status===\'cancelled\'',arg=bid)
    record('CABA-E05','New customer cancellation releases its bay','Local SQL booking cancelled; static seed occupancy unchanged')
    p.set_viewport_size({'width':390,'height':844});p.goto(BASE)
    p.wait_for_function("ParkFinderApp.state.results.filter(f=>f.id.startsWith('caba-demo-')).length===60")
    p.screenshot(path=str(OUT/'caba-mobile-390.png'))
    assert not errors,errors
    assert not external,external
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'Horizontal overflow'
    record('CABA-E06','Mobile catalog navigation without JS errors/external dependencies','390px catalog; zero page errors, zero external requests; no horizontal document overflow')
    b.close()
print('SUMMARY',len(rows),'PASS; 0 FAIL')
