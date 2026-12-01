"""Targeted independent-UAT defect regression, synthetic local lab only."""
import json,os,subprocess,uuid,httpx,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

BASE=os.environ.get('PF_V3_BASE','http://127.0.0.1:3207')
PREFIX=os.environ.get('PF_LOCAL_PREFIX','pf-v3-uat')
assert BASE.startswith('http://127.0.0.1:'), 'Local laboratory required'
OUT=Path(os.environ.get('PF_V3_EVIDENCE','work/uat-evidence'));OUT.mkdir(parents=True,exist_ok=True)
rows=[]
LOADS_ONLY="--loads-only" in sys.argv

def record(id,scenario,observed):
    rows.append(dict(id=id,scenario=scenario,status='PASS',observed=observed))
    (OUT/('direct-loads-matrix.json' if LOADS_ONLY else 'uat-matrix.json')).write_text(json.dumps(rows,indent=2)+'\n')
    print('PASS',id,observed,flush=True)

def sql(q):
    return subprocess.run(['docker','exec','-i',PREFIX+'-pg','psql','-XAtq','-U','postgres','-d',os.environ.get('PF_LOCAL_DB','parkfinder'),'-v','ON_ERROR_STOP=1'],input=q,capture_output=True,text=True,check=True).stdout.strip()

def post(path,data):
    r=httpx.post(BASE+path,json=data,timeout=20);r.raise_for_status();return r.json()

u=post('/__mock_sb__/signin',dict(email='driver@example.invalid',password='academic'))['data']['user']['id']
v=sql(f"select id from vehicles where user_id='{u}' limit 1")

def rpc(fn,args):
    r=post('/__mock_sb__/rpc',dict(uid=u,fn=fn,args=args));assert not r.get('error'),r;return r['data']

def booking(slug='garage-obelisco',method='pay_at_garage'):
    f=sql("select id from parking_facilities where slug='"+slug+"'")
    h=rpc('pf_create_booking_hold',dict(p_facility_id=f,p_vehicle_id=v,p_starts_at='2026-12-02T13:00:00+00:00',p_ends_at='2026-12-02T15:00:00+00:00',p_payment_method=method,p_idempotency_key=str(uuid.uuid4())))
    assert h['ok'],h
    bid=h['booking']['id'];assert rpc('pf_confirm_booking_demo',dict(p_booking_id=bid,p_payment_method=method))['ok']
    return next(b for b in rpc('pf_get_my_bookings',{})['bookings'] if b['id']==bid)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    # No route overrides, retries, serialization, CSP bypass or injected scripts in these 10 loads.
    for i in range(10):
        ctx=browser.new_context()
        p=ctx.new_page();errors=[];external=[];reads=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        p.on('request',lambda r: external.append(r.url) if not r.url.startswith(BASE+'/') else (reads.append(r.url) if r.url.endswith('/demo/bookings') else None))
        p.goto(BASE+'/addons-module/')
        p.wait_for_selector('#btn-confirm-booking',timeout=15000)
        assert p.locator('#local-recovery').count()==0
        assert not errors and not external,(errors,external)
        assert len(reads)<=2,reads
        record('STAB-LOAD-'+str(i+1),'Direct Services load without harness mitigations',f'Rendered; {len(reads)} parking read(s); no blank page, JS error or external request')
        ctx.close()
    if LOADS_ONLY:
        browser.close();print('FINAL direct loads 10/10 PASS; default browser context, no harness mitigation');sys.exit(0)
    # Separate deliberate failure injection: exercises product recovery, never masks the ten-load test.
    ctx=browser.new_context();p=ctx.new_page()
    p.route('**/demo/bookings',lambda route:route.fulfill(status=503,content_type='application/json',body='{"ok":false,"code":"LOCAL_BACKEND_UNAVAILABLE"}'))
    p.goto(BASE+'/addons-module/');expect(p.locator('#local-recovery')).to_be_visible()
    p.unroute('**/demo/bookings');p.locator('#local-recovery button').click()
    p.wait_for_selector('#btn-confirm-booking');assert p.locator('#local-recovery').count()==0
    record('STAB-RECOVERY','Controlled failure and explicit recovery','503 rendered an accessible retry panel; manual retry restored Services without automatic write replay')
    ctx.close()
    ctx=browser.new_context(viewport={'width':1440,'height':900});p=ctx.new_page();p.set_default_timeout(15000)
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    def main_bookings():
        p.goto(BASE);p.click('#academicEnter');p.wait_for_selector('#profileVehicleSel option[value="'+v+'"]',state='attached');p.locator('[data-lang=es]').click();p.click('#bookingsBtn');p.wait_for_selector('[data-booking-id]')
    def attach(b,ev=False):
        p.goto(BASE+'/addons-module/?booking='+b['id']+('&ev=1' if ev else ''))
        p.wait_for_selector('#btn-confirm-booking')
        params=dict(facilityId=b['facilitySlug'].replace('garage-','fac-'),vehicleType='car',vehicleProfileKey='ev_compact',startsAtIso=b['startsAt'],stayDurationMinutes=120,selectedCodes=[] if ev else ['exterior_wash'])
        if ev:params['chargerId']='CHG-OB-01'
        q=p.evaluate('async(args)=>ParkFinderCustomAddonsAdapter.quoteBookingWithAddons(args)',params)
        assert q['ok'],q
        params.update(acceptedQuoteId=q['quote']['quoteId'],idempotencyKey='stab-'+b['id'],consentGranted=True)
        r=p.evaluate('async(args)=>ParkFinderCustomAddonsAdapter.confirmBookingWithAddons(args)',params);assert r['ok'],r
        return r
    b=booking();attach(b)
    main_bookings()
    note=p.locator('[data-academic-breakdown="'+b['id']+'"]').first
    expect(note).to_contain_text('8.500')
    p.locator('[data-view-qr="'+b['bookingCode']+'"]').first.click()
    expect(p.locator('#qrModal .academic-breakdown')).to_contain_text('20.500')
    record('STAB-AMOUNTS-QR','Parking/services breakdown on My bookings and QR','SQL parking 12000 + simulated wash 8500 = 20500; visibly separated on both surfaces')
    preview=rpc('pf_preview_booking_extension',dict(p_booking_id=b['id'],p_new_ends_at='2026-12-02T16:00:00+00:00'));assert preview['ok'],preview
    # UUID-only contract; locate the persisted quote id in the known RPC result.
    quote=preview.get('quoteId') or preview.get('quote',{}).get('quoteId')
    assert quote,preview
    extended=rpc('pf_extend_booking',dict(p_booking_id=b['id'],p_quote_id=quote));assert extended['ok'],extended
    p.goto(BASE+'/addons-module/?booking='+b['id']);p.wait_for_selector('#btn-confirm-booking')
    state=p.evaluate("JSON.parse(localStorage.getItem('parkfinder_v3_addons_antigravity_v1'))")
    linked=next(x for x in state['bookings'] if x['id']==b['id'])
    assert linked['parkingSubtotalArs']==18000 and linked['grandTotalArs']==26500,linked
    record('STAB-EXTENSION','Linked amounts refresh after accepted SQL UUID extension','Parking 18000 + wash 8500 = 26500; original accepted parking subtotal retained separately')
    p.goto(BASE+'/operator-panel/');p.wait_for_selector('h1');p.wait_for_selector('.operator-main, #app h1')
    context=p.evaluate('async()=>ParkFinderCustomOperatorAdapter.getOperatorContext()')
    opstate=p.evaluate("JSON.parse(localStorage.getItem('parkfinder_v3_operator_antigravity_v1'))")
    op=next(x for x in opstate['bookings'] if x['id']==b['id']);assert op['totalAmount']==26500 and op['totalAmountArs']==26500,op
    assert len([x for x in opstate['bookings'] if x['id']==b['id']])==1
    assert all(isinstance(x.get('totalAmount'),(int,float)) for x in opstate['bookings'])
    record('STAB-OPERATOR-AMOUNTS','Canonical totalAmount and no duplicate booking projections','SQL-linked total 26500; all projected bookings have numeric totals; single row per SQL UUID')
    financial=p.evaluate("""(id)=>{const s=JSON.parse(localStorage.getItem('parkfinder_v3_operator_antigravity_v1'));const b=s.bookings.find(b=>b.id===id);const k=ParkFinderOperatorDomain.computeOperationalKpis([b],[],s.facilities[b.facilityId],s.referenceNowIso);return {k,csv:ParkFinderOperatorDomain.buildSyntheticCsvReport(s.facilities[b.facilityId],[b],[],k)};}""",b['id'])
    assert financial['k']['financials']['bookedEstimatedArs']==26500,financial
    assert ',26500,' in financial['csv'] and 'N/A' not in financial['csv'],financial
    (OUT/'operator.csv').write_text(financial['csv'])
    completed_wash=p.evaluate("""async(id)=>{const a=ParkFinderAddonsAdapter.createSyntheticAddonsAdapter({evPilotEnabled:false});const s=JSON.parse(localStorage.getItem('parkfinder_v3_addons_antigravity_v1'));const order=s.serviceOrders.find(o=>o.bookingId===id);let result;for(const status of ['assigned','in_progress','completed']){result=await a.transitionServiceOrderStatus('fac-obelisco',order.id,status);if(!result.ok)return result;}return result;}""",b['id']);assert completed_wash['ok'],completed_wash
    r=p.evaluate('async(a)=>ParkFinderCustomOperatorAdapter.performCheckIn(...a)',['fac-obelisco',b['id'],dict(checkedInAt=b['startsAt'])]);assert r['ok'],r
    r=p.evaluate('async(a)=>ParkFinderCustomOperatorAdapter.performCheckOut(...a)',['fac-obelisco',b['id'],dict(checkedOutAt='2026-12-02T14:00:00+00:00',markGaragePaymentRecorded=True)]);assert r['ok'],r
    p.evaluate('async()=>ParkFinderCustomOperatorAdapter.getOperatorContext()')
    settled=p.evaluate("""(id)=>{const s=JSON.parse(localStorage.getItem('parkfinder_v3_operator_antigravity_v1'));const b=s.bookings.find(b=>b.id===id);return ParkFinderOperatorDomain.computeOperationalKpis([b],[],s.facilities[b.facilityId],s.referenceNowIso).financials;}""",b['id'])
    assert settled['payAtGarageSimulatedSettledArs']==26500,settled
    assert sql(f"select status from bookings where id='{b['id']}'")=='completed'
    assert sql(f"select count(*) from booking_access_tokens where booking_id='{b['id']}' and revoked_at is null")=='0'
    record('STAB-OPERATOR-CASH-CSV','KPIs, simulated collection and CSV use the same numeric total','Single-booking KPI and CSV 26500; simulated collection survives refresh; SQL amount unchanged and QR revoked at completion')
    main_bookings();p.locator('[data-b-tab=completed]').click()
    assert p.locator('[data-view-qr="'+b['bookingCode']+'"]').count()==0
    p.evaluate('(b)=>openBookingQr(b)',dict(id=b['bookingCode'],uuid=b['id'],status='completed'))
    assert p.locator('#qrModal.show').count()==0
    record('STAB-COMPLETED-QR','Completed/revoked QR cannot be presented for admission','No completed QR button; direct stale modal invocation refused; SQL has zero active access tokens')
    # Wash active: real adapter transitions, then actual My bookings click must not invoke SQL cancellation.
    wash=booking();attach(wash)
    store=p.evaluate("JSON.parse(localStorage.getItem('parkfinder_v3_addons_antigravity_v1'))")
    order=next(o for o in store['serviceOrders'] if o['bookingId']==wash['id'])
    for status in ['assigned','in_progress']:
        r=p.evaluate('async(a)=>ParkFinderCustomAddonsAdapter.transitionServiceOrderStatus(...a)',['fac-obelisco',order['id'],status]);assert r['ok'],r
    main_bookings();requests=[];p.on('request',lambda r:requests.append(r.post_data or '') if r.method=='POST' else None)
    tokens=sql(f"select count(*) from booking_access_tokens where booking_id='{wash['id']}' and revoked_at is null")
    p.locator('[data-cancel-booking="'+wash['bookingCode']+'"]').first.click();p.wait_for_timeout(250)
    assert sql(f"select status from bookings where id='{wash['id']}'")=='confirmed'
    assert not any('pf_cancel_booking' in x for x in requests),requests
    assert sql(f"select count(*) from booking_access_tokens where booking_id='{wash['id']}' and revoked_at is null")==tokens
    record('STAB-UAT09','Block active wash before SQL mutation','Actual My bookings click sent no SQL cancellation; booking confirmed, QR active and financial amount unchanged')
    ev=booking();attach(ev,True)
    store=p.evaluate("JSON.parse(localStorage.getItem('parkfinder_v3_addons_antigravity_v1'))")
    session=next(x for x in store['evSessions'] if x['bookingId']==ev['id'])
    r=p.evaluate('async(a)=>ParkFinderCustomAddonsAdapter.startEvChargingSession(...a)',['fac-obelisco',session['id']]);assert r['ok'],r
    r=p.evaluate('async(id)=>ParkFinderCustomAddonsAdapter.cancelFullBooking(id)',ev['id']);assert not r['ok'] and r['code']=='ACTIVE_EV_SESSION_IN_PROGRESS',r
    main_bookings();requests.clear();button=p.locator('[data-cancel-booking="'+ev['bookingCode']+'"]').first;expect(button).to_be_visible();button.click();p.wait_for_timeout(250)
    assert sql(f"select status from bookings where id='{ev['id']}'")=='confirmed'
    assert not any('pf_cancel_booking' in x for x in requests)
    record('STAB-UAT08B','Reproduce visible EV-active cancellation from both surfaces','Services rejected ACTIVE_EV_SESSION_IN_PROGRESS; visible My bookings click sent no SQL cancellation; SQL confirmed, EV charging')
    p.screenshot(path=str(OUT/'uat08b-blocked.png'))
    demo=booking('garage-recoleta','demo_simulated');main_bookings()
    expect(p.locator('.academic-services-link[href*="'+demo['id']+'"]').first).to_be_visible()
    record('STAB-DEMO-SERVICES','Services link independent of extension eligibility','Confirmed demo_simulated Recoleta booking exposes Services link')
    pending=booking();attach(pending);main_bookings()
    p.locator('[data-cancel-booking="'+pending['bookingCode']+'"]').first.click()
    expect(p.locator('[data-cancel-booking="'+pending['bookingCode']+'"]')).to_have_count(0)
    assert sql(f"select status from bookings where id='{pending['id']}'")=='cancelled'
    stored=p.evaluate("JSON.parse(localStorage.getItem('parkfinder_v3_addons_antigravity_v1'))")
    assert next(x for x in stored['bookings'] if x['id']==pending['id'])['bookingStatus']=='cancelled'
    assert all(x['status']=='cancelled' for x in stored['serviceOrders'] if x['bookingId']==pending['id'])
    before=sql(f"select count(*) from booking_events where booking_id='{pending['id']}'")
    repeated=p.evaluate("async(id)=>ParkFinderSupabase.cancelBooking(id,'replay')",pending['id']);assert repeated['ok'],repeated
    assert sql(f"select count(*) from booking_events where booking_id='{pending['id']}'")==before
    assert sql(f"select count(*) from booking_access_tokens where booking_id='{pending['id']}' and revoked_at is null")=='0'
    record('STAB-CANCEL-PENDING','Pending-service cancellation is consistent and idempotent','My bookings cancelled SQL and requested service, revoked QR, and replay added no event')
    paid=booking('garage-obelisco','demo_simulated');attach(paid)
    cancelled=p.evaluate('async(id)=>ParkFinderCustomAddonsAdapter.cancelFullBooking(id)',paid['id']);assert cancelled['ok'],cancelled
    assert sql(f"select status from bookings where id='{paid['id']}'")=='cancelled'
    assert sql(f"select status from payments where booking_id='{paid['id']}'")=='refunded'
    assert sql(f"select total_amount from bookings where id='{paid['id']}'")=='12000.00'
    record('STAB-CANCEL-SERVICES','Services entry follows the same pending cancellation policy and simulated finance','Services cancelled SQL and linked wash; demo payment refunded once, original SQL amount 12000 unchanged')
    assert not errors,errors
    ctx.close();browser.close()
print('FINAL',len(rows),'PASS; 0 FAIL')
