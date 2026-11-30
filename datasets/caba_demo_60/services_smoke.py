"""Actual booking + simulated service contracting for every enabled CABA facility."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import lab

HERE=Path(__file__).resolve().parent
OUT=Path(os.environ.get('PF_CABA_EVIDENCE',str(lab.REPO/'work/caba-evidence')))
OUT.mkdir(parents=True,exist_ok=True)
DATA=json.loads((HERE/'catalog.json').read_text())
FIXTURE=json.loads((HERE/'services.json').read_text())
BASE=os.environ.get('PF_V3_BASE', f'http://127.0.0.1:{lab.PORT}')
assert BASE.startswith('http://127.0.0.1:'), 'Isolated loopback lab required'
rows=[]
KEY='parkfinder_v3_addons_antigravity_v1'


def record(i,expected,observed):
    rows.append(dict(id=i,expected=expected,observed=observed,status='PASS',evidence='services.log'))
    (OUT/'services-matrix.json').write_text(json.dumps(rows,indent=2)+'\n')
    print('PASS',i,observed,flush=True)


with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    ctx=browser.new_context(viewport={'width':1280,'height':720},service_workers='block',bypass_csp=True)
    errors=[];external=[]
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE+'/') else (external.append(r.request.url),r.abort())[1])
    page=ctx.new_page();page.set_default_timeout(20000);page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(BASE);page.click('#academicEnter');page.wait_for_function('ParkFinderApp.state.vehicles.length===1')
    identity=page.evaluate('({uid:ParkFinderApp.state.user.id,vid:ParkFinderApp.state.vehicles[0].id})')
    def rpc(fn,args):
        result=page.evaluate('''async(args)=>(await (await fetch('/__mock_sb__/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)})).json())''',dict(uid=identity['uid'],fn=fn,args=args))
        assert result.get('error') is None,result
        assert result['data']['ok'],result
        return result['data']
    selected=[f for f in DATA['facilities'] if f['services']]
    base_pilot=None
    for i,f in enumerate(selected,1):
        import uuid
        hold=rpc('pf_create_booking_hold',dict(p_facility_id=f['id'],p_vehicle_id=identity['vid'],p_starts_at='2026-12-07T14:00:00-03:00',p_ends_at='2026-12-07T17:00:00-03:00',p_payment_method='pay_at_garage',p_idempotency_key=str(uuid.uuid4())))
        bid=hold['booking']['id']
        rpc('pf_confirm_booking_demo',dict(p_booking_id=bid,p_payment_method='pay_at_garage'))
        amount=float(lab.sql(f"SELECT total_amount FROM bookings WHERE id='{bid}'"))
        page.goto(BASE)
        page.wait_for_function('ParkFinderApp.state.user!==null')
        page.locator('button[data-nav=bookings]:visible').first.click()
        link=page.locator('.academic-services-link[href*="'+bid+'"]')
        expect(link).to_be_visible()
        link.click()
        page.wait_for_function("typeof ParkFinderCustomAddonsAdapter!=='undefined'")
        if base_pilot is None:
            base_pilot=page.evaluate("JSON.parse(localStorage.getItem('"+KEY+"'))")
        charger=next((c for c in FIXTURE['chargers'] if c['facilityId']==f['slug']),None)
        if charger:
            # EV remains OFF by default, never silently enabled by the data seed.
            disabled=page.evaluate('async()=>ParkFinderCustomAddonsAdapter.isEvPilotEnabled()')
            assert disabled is False
            await_flag=page.evaluate('async()=>ParkFinderCustomAddonsAdapter.setEvPilotEnabled(true)')
            assert await_flag['evPilotEnabled'] is True
        args=dict(facilityId=f['slug'],vehicleType='car',vehicleProfileKey='ev_compact',startsAtIso='2026-12-07T14:00:00-03:00',stayDurationMinutes=180,selectedCodes=[f['services'][-1]])
        if charger: args['chargerId']=charger['id']
        q=page.evaluate('async(p)=>ParkFinderCustomAddonsAdapter.quoteBookingWithAddons(p)',args)
        assert q['ok'],q
        assert float(q['quote']['parkingSubtotalArs'])==amount,q
        payload={**args,'acceptedQuoteId':q['quote']['quoteId'],'idempotencyKey':'caba-'+bid,'consentGranted':True,'paymentMethod':'pay_at_garage'}
        noquote=page.evaluate('async(p)=>ParkFinderCustomAddonsAdapter.confirmBookingWithAddons(p)',{**payload,'acceptedQuoteId':'missing'})
        assert not noquote['ok'] and noquote['code']=='REVALIDATION_REQUIRED',noquote
        noconsent=page.evaluate('async(p)=>ParkFinderCustomAddonsAdapter.confirmBookingWithAddons(p)',{**payload,'consentGranted':False})
        assert not noconsent['ok'] and noconsent['code']=='CONSENT_REQUIRED',noconsent
        result=page.evaluate('async(p)=>ParkFinderCustomAddonsAdapter.confirmBookingWithAddons(p)',payload)
        assert result['ok'],result
        state=page.evaluate("JSON.parse(localStorage.getItem('"+KEY+"'))")
        booking=next(b for b in state['bookings'] if b['id']==bid)
        assert booking['linkedParkingId']==bid and float(booking['parkingSubtotalArs'])==amount
        assert booking['grandTotalArs']==booking['parkingSubtotalArs']+booking['addonsSubtotalArs']
        order=next(o for o in state['serviceOrders'] if o['bookingId']==bid)
        assert order['facilityId']==f['slug'] and order['consentGranted']
        if charger:
            ev=next(s for s in state['evSessions'] if s['bookingId']==bid)
            assert ev['chargerId']==charger['id'] and ev['facilityId']==f['slug']
        repeat=page.evaluate('async(p)=>ParkFinderCustomAddonsAdapter.confirmBookingWithAddons(p)',payload)
        assert repeat['ok'] and repeat['idempotentReplay'],repeat
        after=page.evaluate("JSON.parse(localStorage.getItem('"+KEY+"'))")
        assert len([o for o in after['serviceOrders'] if o['bookingId']==bid])==1
        assert float(lab.sql(f"SELECT total_amount FROM bookings WHERE id='{bid}'"))==amount
        record(f'CABA-S{i:02}','Contract supported services for '+f['slug'],f['slug']+'; '+args['selectedCodes'][0]+(' + optional EV' if charger else '')+'; linked SQL UUID, accepted quote, consent, preserved parking amount, idempotent replay')
        if i==1:
            page.screenshot(path=str(OUT/'caba-services-linked-1280.png'))
        if charger and not (OUT/'caba-ev-linked-1280.png').exists():
            page.screenshot(path=str(OUT/'caba-ev-linked-1280.png'))
    state=page.evaluate("JSON.parse(localStorage.getItem('"+KEY+"'))")
    for fid in ['fac-obelisco','fac-recoleta','fac-chacarita']:
        assert state['facilities'][fid]==base_pilot['facilities'][fid]
        assert state['facilityOfferings'][fid]==base_pilot['facilityOfferings'][fid]
    assert [c for c in state['chargers'] if c['facilityId'].startswith('fac-')]==[c for c in base_pilot['chargers'] if c['facilityId'].startswith('fac-')]
    record('CABA-S16','Preserve original service pilot data','Original three facility definitions, offerings/slots and six chargers unchanged')
    page.goto(BASE+'/addons-module/')
    page.wait_for_function("typeof ParkFinderCustomAddonsAdapter!=='undefined'")
    none=[f['slug'] for f in DATA['facilities'] if not f['services']]
    catalogs=page.evaluate('''async(ids)=>{const a=ParkFinderAddonsAdapter.createSyntheticAddonsAdapter({evPilotEnabled:false});return await Promise.all(ids.map(async id=>{const c=await a.listFacilityCatalog(id,'car',180);return {ok:c.ok,count:c.activeCatalog.length};}));}''',none)
    assert len(catalogs)==45 and all(c['ok'] and c['count']==0 for c in catalogs),catalogs
    assert not errors,errors
    assert not external,external
    record('CABA-S17','Do not advertise unavailable/planned services; keep operation local','45 new facilities have no service offering; zero JS page errors or external requests across 15 contracting flows')
    # Visible UI purchase in addition to the 15 contract cases; separate date/booking.
    f=next(f for f in selected if f['ev_charging'])
    charger=next(c for c in FIXTURE['chargers'] if c['facilityId']==f['slug'])
    h=rpc('pf_create_booking_hold',dict(p_facility_id=f['id'],p_vehicle_id=identity['vid'],p_starts_at='2026-12-08T14:00:00-03:00',p_ends_at='2026-12-08T17:00:00-03:00',p_payment_method='pay_at_garage',p_idempotency_key=str(uuid.uuid4())))
    bid=h['booking']['id'];rpc('pf_confirm_booking_demo',dict(p_booking_id=bid,p_payment_method='pay_at_garage'))
    page.goto(BASE)
    page.wait_for_function('ParkFinderApp.state.user!==null')
    page.locator('button[data-nav=bookings]:visible').first.click()
    page.locator('.academic-services-link[href*="'+bid+'"]').click()
    page.wait_for_selector('#btn-confirm-booking')
    page.wait_for_load_state('networkidle')
    page.set_viewport_size({'width':390,'height':844})
    page.check('#chk-ev-pilot-toggle')
    page.wait_for_selector('#ev-driver-panel')
    page.wait_for_load_state('networkidle')
    page.locator('[data-action="toggle-service"][data-code="exterior_wash"]').click()
    page.wait_for_load_state('networkidle')
    page.locator('[data-action="toggle-charger"][data-charger-id="'+charger['id']+'"]').click()
    page.wait_for_selector('#quote-ev-row')
    page.wait_for_load_state('networkidle')
    expect(page.locator('#quote-ev-row')).to_be_visible()
    page.check('#chk-consent')
    expect(page.locator('#btn-confirm-booking')).to_be_enabled()
    page.locator('#btn-confirm-booking').scroll_into_view_if_needed()
    page.screenshot(path=str(OUT/'caba-services-ev-checkout-390.png'))
    page.locator('#btn-confirm-booking').click()
    page.wait_for_function("(id)=>JSON.parse(localStorage.getItem('parkfinder_v3_addons_antigravity_v1')).evSessions.some(s=>s.bookingId===id)",arg=bid)
    assert not errors,errors
    assert not external,external
    record('CABA-S18','Visible mobile service + EV contract in a new facility','390px: entered from SQL booking, explicitly enabled EV, selected exterior wash/charger, consented and confirmed through UI; linked service and EV records created')
    state=page.evaluate("JSON.parse(localStorage.getItem('"+KEY+"'))")
    (OUT/'services-orders.json').write_text(json.dumps(dict(bookings=[b for b in state['bookings'] if b.get('linkedParkingId')],orders=[o for o in state['serviceOrders'] if o['facilityId'].startswith('caba-demo-')],evSessions=[s for s in state['evSessions'] if s['facilityId'].startswith('caba-demo-')]),indent=2)+'\n')
    browser.close()
print('SUMMARY',len(rows),'PASS; 0 FAIL')
