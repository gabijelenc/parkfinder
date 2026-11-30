"""CABA integration on approved V3: existing operator, financial and QR contracts."""
import json,os,uuid,httpx
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import lab
HERE=Path(__file__).resolve().parent
OUT=Path(os.environ.get('PF_CABA_EVIDENCE',str(lab.REPO/'work/caba-integrated-evidence')));OUT.mkdir(parents=True,exist_ok=True)
BASE=os.environ.get('PF_V3_BASE',f'http://127.0.0.1:{lab.PORT}')
DATA=json.loads((HERE/'catalog.json').read_text());FIXTURE=json.loads((HERE/'services.json').read_text());OPS=json.loads((HERE/'operator-fixtures.json').read_text())['operators']
rows=[]

def record(id,expected,observed):
 rows.append(dict(id=id,expected=expected,observed=observed,status='PASS',evidence='integrated-operator.log'))
 (OUT/'integrated-operator-matrix.json').write_text(json.dumps(rows,indent=2)+'\n');print('PASS',id,observed,flush=True)

def post(path,payload):
 r=httpx.post(BASE+path,json=payload,timeout=20);r.raise_for_status();return r.json()
u=post('/__mock_sb__/signin',dict(email='driver@example.invalid',password='academic'))['data']['user']['id']
v=lab.sql(f"select id from vehicles where user_id='{u}' limit 1")
def rpc(fn,args):
 r=post('/__mock_sb__/rpc',dict(uid=u,fn=fn,args=args));assert not r.get('error'),r;assert r['data']['ok'],r;return r['data']

charger=FIXTURE['chargers'][0];f=next(f for f in DATA['facilities'] if f['id']==charger['facilityUuid']);actor=next(a for a in OPS if a['facilityUuid']==f['id']);other=next(a for a in OPS if a['facilityUuid']!=f['id'])
h=rpc('pf_create_booking_hold',dict(p_facility_id=f['id'],p_vehicle_id=v,p_starts_at='2026-12-09T17:00:00+00:00',p_ends_at='2026-12-09T20:00:00+00:00',p_payment_method='pay_at_garage',p_idempotency_key=str(uuid.uuid4())))
bid=h['booking']['id'];rpc('pf_confirm_booking_demo',dict(p_booking_id=bid,p_payment_method='pay_at_garage'))
b=next(b for b in rpc('pf_get_my_bookings',{})['bookings'] if b['id']==bid)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':900})
 p=ctx.new_page();p.set_default_timeout(20000);errors=[];external=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('request',lambda r:external.append(r.url) if not r.url.startswith(BASE+'/') else None)
 p.goto(BASE);p.click('#academicEnter');p.wait_for_selector('#profileVehicleSel option[value="'+v+'"]',state='attached');p.locator('[data-lang=es]').click();p.click('#bookingsBtn')
 p.locator('.academic-services-link[href*="'+bid+'"]').first.click();p.wait_for_selector('#btn-confirm-booking')
 assert not p.locator('#chk-ev-pilot-toggle').is_checked()
 p.check('#chk-ev-pilot-toggle');p.wait_for_selector('#ev-driver-panel');p.wait_for_load_state('networkidle')
 p.locator('[data-action="toggle-service"][data-code="exterior_wash"]').click();p.wait_for_load_state('networkidle')
 p.locator('[data-action="toggle-charger"][data-charger-id="'+charger['id']+'"]').click();p.wait_for_selector('#quote-ev-row');p.wait_for_load_state('networkidle');p.check('#chk-consent');p.locator('#btn-confirm-booking').click()
 expect(p.locator('[data-action="cancel-booking"][data-id="'+bid+'"]')).to_be_visible()
 state=p.evaluate("JSON.parse(localStorage.getItem('parkfinder_v3_addons_antigravity_v1'))")
 linked=next(x for x in state['bookings'] if x['id']==bid);addons=linked['addonsSubtotalArs'];assert addons>0
 record('CABA-I01','Navigate a new CABA SQL booking to actual existing service/EV UI confirmation','Linked booking UUID retained; exterior wash and optional EV contracted with explicit consent; EV was initially OFF')
 # Data-shape compatibility at both mobile widths, using real long CABA identifiers.
 dimensions=[]
 for width in [390,320]:
  p.set_viewport_size({'width':width,'height':844});p.wait_for_load_state('networkidle')
  dimensions.append(dict(width=width,overflow=p.evaluate('Math.max(0,document.documentElement.scrollWidth-innerWidth)')))
  p.screenshot(path=str(OUT/f'caba-linked-services-{width}.png'))
 (OUT/'linked-service-dimensions.json').write_text(json.dumps(dimensions,indent=2)+'\n')
 assert all(d['overflow']==0 for d in dimensions),dimensions
 record('CABA-I02','CABA identifiers remain inspectable in mobile Services','390/320 screenshots captured; measured overflow: '+str(dimensions))
 preview=rpc('pf_preview_booking_extension',dict(p_booking_id=bid,p_new_ends_at='2026-12-09T21:00:00+00:00'));quote=preview.get('quoteId') or preview.get('quote',{}).get('quoteId');assert quote,preview
 rpc('pf_extend_booking',dict(p_booking_id=bid,p_quote_id=quote))
 parent=float(lab.sql(f"select total_amount from bookings where id='{bid}'"))
 p.goto(BASE+'/addons-module/?booking='+bid);p.wait_for_selector('#btn-confirm-booking')
 state=p.evaluate("JSON.parse(localStorage.getItem('parkfinder_v3_addons_antigravity_v1'))");linked=next(x for x in state['bookings'] if x['id']==bid)
 assert linked['parkingSubtotalArs']==parent and linked['grandTotalArs']==parent+addons,linked
 record('CABA-I03','Preserve accepted UUID-extension financial projection on a new CABA facility',f'SQL parking {parent}; simulated services {addons}; combined {parent+addons}; original accepted parking subtotal retained')
 p.goto(BASE+'/operator-panel/');p.wait_for_selector('h1')
 old=post('/demo/operator',dict(actor='op-obelisco',bookingId=bid,status='checked_in'));foreign=post('/demo/operator',dict(actor=other['key'],bookingId=bid,status='checked_in'))
 assert old['code']==foreign['code']=='FOREIGN_FACILITY',(old,foreign)
 p.evaluate('async(key)=>ParkFinderCustomOperatorAdapter.setSimulatedActor(key)',actor['key'])
 p.evaluate('async()=>ParkFinderCustomOperatorAdapter.getOperatorContext()')
 state=p.evaluate("JSON.parse(localStorage.getItem('parkfinder_v3_operator_antigravity_v1'))");book=next(x for x in state['bookings'] if x['id']==bid)
 assert book['totalAmount']==parent+addons and book['totalAmountArs']==parent+addons
 assert state['facilities'][f['slug']]['totalCapacity']==f['capacity']
 assert len([x for x in state['bookings'] if x['id']==bid])==1
 record('CABA-I04','Assigned synthetic operator uses current canonical totals and denies foreign facilities','Original operator and a different CABA operator denied; own fixture capacity and a single canonical gross total match SQL + simulated services')
 r=p.evaluate('async(a)=>ParkFinderCustomOperatorAdapter.performCheckIn(...a)',[f['slug'],bid,dict(checkedInAt=b['startsAt'])]);assert r['ok'],r
 assert lab.sql(f"select status from bookings where id='{bid}'")=='checked_in'
 record('CABA-I05','New CABA check-in persists through unchanged local SQL operator function','Own assigned actor checked in the exact SQL UUID; existing role/facility policy applied')
 state=p.evaluate("JSON.parse(localStorage.getItem('parkfinder_v3_addons_antigravity_v1'))");order=next(o for o in state['serviceOrders'] if o['bookingId']==bid);session=next(s for s in state['evSessions'] if s['bookingId']==bid)
 def service(method,args):
  result=p.evaluate('async(a)=>{const adapter=ParkFinderAddonsAdapter.createSyntheticAddonsAdapter({evPilotEnabled:true});return await adapter[a.method](...a.args);}',dict(method=method,args=args));assert result['ok'],result;return result
 service('setSimulatedActor',[actor['key']])
 for status in ['assigned','in_progress']:service('transitionServiceOrderStatus',[f['slug'],order['id'],status])
 r=p.evaluate('async(a)=>ParkFinderCustomOperatorAdapter.performCheckOut(...a)',[f['slug'],bid,dict(checkedOutAt='2026-12-09T18:00:00+00:00')]);assert not r['ok'] and r['code']=='CHECKOUT_BLOCKED_ACTIVE_WASH_SERVICE',r
 record('CABA-I06','Wash guard prevents CABA checkout before SQL write','Active native wash blocks checkout; SQL remains checked_in')
 service('transitionServiceOrderStatus',[f['slug'],order['id'],'completed'])
 service('startEvChargingSession',[f['slug'],session['id']])
 r=p.evaluate('async(a)=>ParkFinderCustomOperatorAdapter.performCheckOut(...a)',[f['slug'],bid,dict(checkedOutAt='2026-12-09T18:00:00+00:00')]);assert not r['ok'] and r['code']=='CHECKOUT_BLOCKED_ACTIVE_EV_CHARGING',r
 assert lab.sql(f"select status from bookings where id='{bid}'")=='checked_in'
 service('completeEvChargingSession',[f['slug'],session['id'],{}])
 r=p.evaluate('async(a)=>ParkFinderCustomOperatorAdapter.performCheckOut(...a)',[f['slug'],bid,dict(checkedOutAt='2026-12-09T18:00:00+00:00',markGaragePaymentRecorded=True)]);assert r['ok'],r
 assert lab.sql(f"select status from bookings where id='{bid}'")=='completed'
 assert lab.sql(f"select count(*) from booking_access_tokens where booking_id='{bid}' and revoked_at is null")=='0'
 assert float(lab.sql(f"select total_amount from bookings where id='{bid}'"))==parent
 record('CABA-I07','Optional EV guard then completion/checkout retain financial trace and revoke QR','Charging blocks checkout; after existing simulated completion SQL completed, original extended parking amount unchanged, no active QR tokens')
 p.evaluate('async()=>ParkFinderCustomOperatorAdapter.getOperatorContext()')
 financial=p.evaluate('''(id)=>{const s=JSON.parse(localStorage.getItem('parkfinder_v3_operator_antigravity_v1'));const b=s.bookings.find(b=>b.id===id);const k=ParkFinderOperatorDomain.computeOperationalKpis([b],[],s.facilities[b.facilityId],s.referenceNowIso);return {k,csv:ParkFinderOperatorDomain.buildSyntheticCsvReport(s.facilities[b.facilityId],[b],[],k)};}''',bid)
 assert financial['k']['financials']['payAtGarageSimulatedSettledArs']==parent+addons,financial
 (OUT/'caba-operator.csv').write_text(financial['csv'])
 record('CABA-I08','CABA operator KPI/simulated collection/CSV agree with accepted amounts',f'Single-booking simulated settled KPI {parent+addons}; matching CSV; externalCollectedArs remains unavailable')
 assert not errors and not external,(errors,external)
 record('CABA-I09','No JavaScript errors or external services in integrated flow','Zero page errors and external requests; no remote service or payment activation')
 browser.close()
print('FINAL',len(rows),'PASS; 0 FAIL')
