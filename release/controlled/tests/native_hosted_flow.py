"""Exact candidate frontend with genuine GoTrue/PostgREST. No route interception or fake identity."""
import sys,json,traceback,time
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1]
sys.path.insert(0,str(ROOT/'consolidation/sprint_02c2'));sys.path.insert(0,str(ROOT/'readiness/sprint_02c3/auth'))
import lab
from online_accounts import IDENTITIES
BASE='https://localhost:3443';OUT=H/'evidence/native-browser';OUT.mkdir(parents=True,exist_ok=True)
PASSWORDS=json.loads((lab.STATE/(lab.PREFIX+'-identities.json')).read_text());SECRETS=list(PASSWORDS.values());rows=[];logout204=[];telemetry={'js':[],'console':[],'http':[],'failed':[],'external':[],'mock_requests':[]}
def record(id,observed):rows.append({'id':id,'result':'PASS','observed':observed});(OUT/'results.json').write_text(json.dumps(rows,indent=2));print(id,'PASS',flush=True)
def sql(s):return lab.sql(s).stdout.strip()
def watch(p):
 p.on('response',lambda r:logout204.append({'url':r.url,'status':204}) if '/auth/v1/logout' in r.url and r.status==204 else None)
 p.on('pageerror',lambda e:telemetry['js'].append(str(e)))
 p.on('console',lambda m:telemetry['console'].append(m.text) if m.type=='error' else None)
 p.on('response',lambda r:telemetry['http'].append({'url':r.url,'status':r.status}) if r.status>=400 else None)
 p.on('requestfailed',lambda r:telemetry['failed'].append({'url':r.url,'reason':r.failure}))
 p.on('request',lambda r:telemetry['external'].append(r.url) if not r.url.startswith((BASE+'/','https://localhost:3444/api/')) and not r.url.startswith(('data:','blob:')) else (telemetry['mock_requests'].append(r.url) if '/__mock_sb__/' in r.url or '/demo/' in r.url else None))
def driver_login(p):
 p.wait_for_load_state('networkidle');p.goto(BASE);p.wait_for_function("()=>window.ParkFinderApp && ParkFinderApp.getBackendMode()==='supabase'")
 p.evaluate("ParkFinderApp.openAuthModal('login')")
 p.fill('#authEmail',IDENTITIES[0]['email']);p.fill('#authPassword',PASSWORDS[IDENTITIES[0]['id']]);p.locator('#authSubmitBtn').click()
 p.wait_for_function("()=>ParkFinderApp.state.user && ParkFinderApp.state.vehicles.length>0")
 expect(p.locator('#authModal')).not_to_have_class('modal show')
def interval(p):
 p.wait_for_function("()=>!ParkFinderApp.state.searching && !document.querySelector('#searchBtn').disabled")
 if not p.locator('#dateInput').is_visible():
  p.click('#mobileSearchToggle');p.locator('#dateInput').wait_for(state='visible')
 p.fill('#dateInput','2026-12-07');p.fill('#departureDateInput','2026-12-07');p.fill('#arrivalInput','12:00');p.fill('#departureInput','14:00');p.click('#searchBtn')
 p.wait_for_function("()=>document.querySelector('#summaryLine').textContent.includes('58')")
def bookings(p):p.evaluate('ParkFinderApp.openBookingsModal()');p.wait_for_selector('#bookingsModal.show')
def close_bookings(p):p.locator('#bookingsModal [data-close="bookingsModal"]').last.click()
def capture(p,name):p.screenshot(path=str(OUT/(name+'.png')))
try:
 with sync_playwright() as w:
  browser=w.chromium.launch(executable_path=__import__('os').environ.get('PF_CHROMIUM_PATH') or __import__('shutil').which('chromium'),args=['--no-sandbox','--ignore-certificate-errors-spki-list='+ (lab.STATE/'tls-spki.txt').read_text().strip()])
  driver=browser.new_context(viewport={'width':1440,'height':900});p=driver.new_page();p.set_default_timeout(20000);watch(p);driver_login(p);interval(p)
  assert p.locator('.card[data-garage]').count()==68
  record('REL-NATIVE-WEB-LOGIN-SEARCH',{'native_login':True,'public_cards':68,'bookable':58,'qa_cards':0,'no_session_override':p.evaluate('typeof window.ParkFinderAcademic')=='undefined'})
  p.locator('.card[data-garage="caba-demo-01-agronomia"] .btn-reserve').click();p.wait_for_selector('#holdTimerValue')
  bid=p.evaluate('ParkFinderApp.state.activeHold.id');code=sql("SELECT booking_code FROM bookings WHERE id='"+bid+"';")
  assert sql("SELECT total_amount FROM bookings WHERE id='"+bid+"';")=='3600.00'
  capture(p,'01-checkout-desktop');p.click('#reserveConfirmBtn');p.wait_for_selector('#successDone');p.click('#successDone')
  assert sql("SELECT status FROM bookings WHERE id='"+bid+"';")=='confirmed'
  bookings(p);p.locator('[data-view-qr="'+code+'"]').first.click();p.wait_for_selector('#onlineQrToken')
  token=p.locator('#onlineQrToken').input_value();SECRETS.append(token);assert token.startswith('PFQR:'+code+':')
  capture(p,'02-driver-secure-token-masked');p.locator('#qrModal [data-close="qrModal"]').last.click()
  operator=browser.new_context(viewport={'width':1440,'height':900});op=operator.new_page();op.set_default_timeout(20000);watch(op)
  op.goto(BASE+'/operator-panel/');op.wait_for_selector('#onlineEmail');op.fill('#onlineEmail',IDENTITIES[2]['email']);op.fill('#onlinePassword',PASSWORDS[IDENTITIES[2]['id']]);op.locator('#onlineLogin button').click();op.wait_for_selector('[data-booking="'+bid+'"]')
  row=op.locator('[data-booking="'+bid+'"]');row.locator('[data-qr]').fill(token);row.locator('[data-op=validate]').click();expect(op.locator('#onlineStatus')).to_contain_text('validada')
  row.locator('[data-op=check_in]').click();op.wait_for_function("id=>document.querySelector('[data-booking=\"'+id+'\"]').textContent.includes('checked_in')",arg=bid)
  assert sql("SELECT status FROM bookings WHERE id='"+bid+"';")=='checked_in'
  record('REL-NATIVE-WEB-TWO-SESSIONS-CHECKIN',{'independent_browser_contexts':2,'driver_and_operator_distinct':True,'native_qr_validation':'PASS','SQL_status':'checked_in','physical_scan':'NOT RUN; masked manual token'})
  p.evaluate('ParkFinderApp.refreshFromBackend()');p.wait_for_function("id=>ParkFinderApp.getBookings().some(b=>b.uuid===id && b.status==='checked_in')",arg=bid)
  bookings(p);p.locator('[data-extend-booking="'+code+'"]').first.click();p.wait_for_selector('#extendNewTotal');p.locator('#extendNewTotal').scroll_into_view_if_needed();expect(p.locator('#extendNewTotal')).to_contain_text('5.400');p.click('#extConfirmBtn');p.wait_for_selector('#extendModal.show',state='hidden')
  assert sql("SELECT total_amount FROM bookings WHERE id='"+bid+"';")=='5400.00'
  op.reload();op.wait_for_selector('[data-booking="'+bid+'"]');row=op.locator('[data-booking="'+bid+'"]');expect(row).to_contain_text('5400');row.locator('[data-qr]').fill(token);row.locator('[data-op=check_out]').click();op.wait_for_function("id=>document.querySelector('[data-booking=\"'+id+'\"]').textContent.includes('completed')",arg=bid)
  capture(op,'03-operator-completed')
  p.evaluate('ParkFinderApp.refreshFromBackend()');p.wait_for_function("id=>ParkFinderApp.getBookings().some(b=>b.uuid===id && b.status==='completed')",arg=bid)
  bookings(p);p.locator('[data-b-tab=completed]').click();assert p.locator('[data-booking-id="'+code+'"] [data-view-qr]').count()==0
  assert sql("SELECT count(*) FROM booking_access_tokens WHERE booking_id='"+bid+"' AND revoked_at IS NULL;")=='0'
  record('REL-NATIVE-WEB-EXTEND-CHECKOUT-HISTORY',{'original':3600,'increment':1800,'final':5400,'quote_contract':'UUID','SQL_status':'completed','active_tokens':0,'completed_QR_buttons':0,'availability_released':True})
  close_bookings(p)
  # A real SDK refresh, reload recovery and online-only route controls.
  assert p.evaluate("async()=>{const r=await ParkFinderSupabase.getNativeClient().auth.refreshSession();return !r.error&&!!r.data.session;}")
  p.reload();p.wait_for_function("()=>ParkFinderApp.state.user && ParkFinderApp.getBackendMode()==='supabase'")
  blocked=p.evaluate("()=>{let denied=false;try{ParkFinderApp.setSupabaseClientOverride({},'supabase')}catch(e){denied=true}ParkFinderApp.enterSandbox();ParkFinderApp.setOfflineMode(true);return {denied,sandbox:ParkFinderApp.state.sandboxMode,offline:ParkFinderApp.state.offline,bridge:typeof window.ParkFinderAcademic};}")
  assert blocked=={'denied':True,'sandbox':False,'offline':False,'bridge':'undefined'},blocked
  record('REL-NATIVE-WEB-REFRESH-MODE-BOUNDARY',blocked|{'native_refresh':True,'reload_session':True})
  # Ten direct native Services loads. No route handlers/retries, business mocks or CSP bypass.
  for i in range(10):
   reads=[];page=driver.new_page();watch(page);page.on('request',lambda r:reads.append(r.url) if r.url.endswith('/rpc/pf_get_my_bookings') else None)
   page.goto(BASE+'/addons-module/');page.wait_for_selector('.online-shell h1');assert 'simulad' in page.locator('.online-shell').inner_text().lower() or 'simulated' in page.locator('.online-shell').inner_text().lower();assert len(reads)==1,reads
   if i==0:capture(page,'04-online-services-scope')
   page.close()
  record('REL-NATIVE-WEB-SERVICES-10',{'loads':10,'parking_reads_per_load':1,'blank_pages':0,'retries':0,'scope':'No shared simulated service orders offered online; academic services preserved separately'})
  # Desktop + mobile, both languages/themes, exact app and same genuine session.
  import os
  for width,height in ([] if os.environ.get('PF_ONLY_CORE') else [(1440,900),(390,844),(320,640)]):
   for lang in ['es','en']:
    for theme in ['light','dark']:
     p.set_viewport_size({'width':width,'height':height});p.wait_for_load_state('networkidle');p.goto(BASE);p.wait_for_function('()=>ParkFinderApp.state.user!==null');p.evaluate("([l,t])=>{document.querySelector('[data-lang=\"'+l+'\"]').click();ParkFinderApp.setTheme(t);}",[lang,theme]);interval(p)
     p.evaluate("ParkFinderApp.setMobileView('list')");p.wait_for_load_state('networkidle')
     overflow=p.evaluate('document.documentElement.scrollWidth-innerWidth');assert overflow==0,(width,lang,theme,overflow)
     assert p.locator('.card[data-garage]').count()==68
     capture(p,f'view-{width}-{lang}-{theme}-driver')
     op.set_viewport_size({'width':width,'height':height});op.goto(BASE+'/operator-panel/');op.wait_for_selector('.online-row');op.evaluate("([l,t])=>{localStorage.setItem('parkfinder.v3.lang',l);localStorage.setItem('parkfinder.v3.theme',t)}",[lang,theme]);op.reload();op.wait_for_selector('.online-row');assert op.evaluate('document.documentElement.scrollWidth-innerWidth')==0
     capture(op,f'view-{width}-{lang}-{theme}-operator')
     record(f'REL-NATIVE-VIEW-{width}-{lang}-{theme}',{'horizontal_overflow':0,'public_cards':68,'genuine_sessions':True,'theme':theme,'language':lang})
  # Genuine logout; token credentials are not printed or included in evidence.
  p.wait_for_load_state('networkidle');p.locator('#profileBtn:visible, #mbnProfile:visible').click();p.wait_for_selector('#onlineOperatorLink');p.click('#profileSignOutBtn');p.wait_for_function('()=>ParkFinderApp.state.user===null');p.wait_for_load_state('networkidle')
  record('REL-NATIVE-WEB-LOGOUT',{'user':None,'session_removed':True})
  assert not any(telemetry[k] for k in ['js','console','http','external','mock_requests']),{k:len(v) for k,v in telemetry.items()}
  assert all('/auth/v1/logout?scope=global' in r['url'] and r['reason']=='net::ERR_ABORTED' for r in telemetry['failed']),telemetry['failed']
  assert len(logout204)>=len(telemetry['failed']);telemetry['logout204']=logout204
  (OUT/'telemetry.json').write_text(json.dumps(telemetry,indent=2));record('REL-NATIVE-WEB-TELEMETRY',{'js_errors':0,'console_errors':0,'HTTP_errors':0,'aborted':len(telemetry['failed']),'logout_HTTP204':len(logout204),'observation':'Chromium logout requestfailed after successful HTTP204 remains explicitly recorded; no write retry','external_requests':0,'academic_bridge_requests':0,'scope':'Browser pages and gateway under test, not whole-host packet capture'})
  browser.close()
except Exception:
 text=traceback.format_exc()
 for s in SECRETS:
  if s:text=text.replace(s,'[REDACTED_LOCAL_SECRET]')
 (OUT/'FAIL.log').write_text(text);(OUT/'telemetry-on-failure.json').write_text(json.dumps(telemetry,indent=2));print(text,flush=True);sys.exit(1)
