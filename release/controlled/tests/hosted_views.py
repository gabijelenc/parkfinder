import sys,json,traceback
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1]
sys.path.insert(0,str(ROOT/'consolidation/sprint_02c2'));sys.path.insert(0,str(ROOT/'readiness/sprint_02c3/auth'))
import lab
from online_accounts import IDENTITIES
B='https://localhost:3443';E=H/'evidence/native-views';E.mkdir(exist_ok=True)
PW=json.loads((lab.STATE/(lab.PREFIX+'-identities.json')).read_text());secrets=list(PW.values());rows=[];errors={'page':[],'console':[],'http':[],'failed':[],'external':[],'mock':[]}
def record(id,data):rows.append({'id':id,'result':'PASS','observed':data});(E/'results.json').write_text(json.dumps(rows,indent=2));print(id,'PASS',flush=True)
def watch(p):
 p.on('pageerror',lambda e:errors['page'].append(str(e)));p.on('console',lambda m:errors['console'].append(m.text) if m.type=='error' else None)
 p.on('response',lambda r:errors['http'].append({'path':r.url,'status':r.status}) if r.status>=400 else None)
 p.on('requestfailed',lambda r:errors['failed'].append({'path':r.url,'reason':r.failure}))
 p.on('request',lambda r:errors['external'].append(r.url) if not r.url.startswith((B+'/','https://localhost:3444/api/')) and not r.url.startswith(('data:','blob:')) else (errors['mock'].append(r.url) if '/__mock_sb__/' in r.url or '/demo/' in r.url else None))
def dates(p):
 p.wait_for_function("()=>!ParkFinderApp.state.searching && !document.querySelector('#searchBtn').disabled")
 if not p.locator('#dateInput').is_visible():
  p.click('#mobileSearchToggle');p.locator('#dateInput').wait_for(state='visible')
 p.fill('#dateInput','2026-12-07');p.fill('#departureDateInput','2026-12-07');p.fill('#arrivalInput','12:00');p.fill('#departureInput','14:00');p.click('#searchBtn')
 p.wait_for_function("()=>document.querySelector('#summaryLine').textContent.includes('58')")
def account(p,operator=False):
 p.goto(B+('/operator-panel/' if operator else '/'))
 if operator:
  p.wait_for_selector('#onlineEmail');p.fill('#onlineEmail',IDENTITIES[2]['email']);p.fill('#onlinePassword',PW[IDENTITIES[2]['id']]);p.locator('#onlineLogin button').click();p.wait_for_selector('.online-row')
 else:
  p.wait_for_function("()=>ParkFinderApp.getBackendMode()==='supabase'");p.evaluate("ParkFinderApp.openAuthModal('login')");p.fill('#authEmail',IDENTITIES[0]['email']);p.fill('#authPassword',PW[IDENTITIES[0]['id']]);p.click('#authSubmitBtn');p.wait_for_function('()=>ParkFinderApp.state.user && ParkFinderApp.state.vehicles.length>0')
try:
 with sync_playwright() as w:
  br=w.chromium.launch(executable_path=__import__('os').environ.get('PF_CHROMIUM_PATH') or __import__('shutil').which('chromium'),args=['--no-sandbox','--ignore-certificate-errors-spki-list='+(lab.STATE/'tls-spki.txt').read_text().strip()]);dc=br.new_context();oc=br.new_context();p=dc.new_page();o=oc.new_page();p.set_default_timeout(20000);o.set_default_timeout(20000);watch(p);watch(o);account(p);account(o,True)
  import os
  for width,height in ([] if os.environ.get('PF_ONLY_MOBILE_FLOW') else [(1440,900),(390,844),(320,640)]):
   for lang in ['es','en']:
    for theme in ['light','dark']:
     p.wait_for_load_state('networkidle');p.set_viewport_size({'width':width,'height':height});p.goto(B);p.wait_for_function('()=>ParkFinderApp.state.user!==null');p.evaluate("([l,t])=>{document.querySelector('[data-lang=\"'+l+'\"]').click();ParkFinderApp.setTheme(t);}",[lang,theme]);dates(p);p.evaluate("ParkFinderApp.setMobileView('list')");p.wait_for_load_state('networkidle')
     assert p.evaluate('document.documentElement.scrollWidth-innerWidth')==0;assert p.locator('.card[data-garage]').count()==68;p.screenshot(path=str(E/f'{width}-{lang}-{theme}-driver.png'))
     o.set_viewport_size({'width':width,'height':height});o.evaluate("([l,t])=>{localStorage.setItem('parkfinder.v3.lang',l);localStorage.setItem('parkfinder.v3.theme',t);}",[lang,theme]);o.reload();o.wait_for_selector('.online-row');assert o.evaluate('document.documentElement.scrollWidth-innerWidth')==0;o.screenshot(path=str(E/f'{width}-{lang}-{theme}-operator.png'))
     s=dc.new_page();watch(s);s.set_viewport_size({'width':width,'height':height});s.goto(B+'/addons-module/');s.wait_for_selector('.online-shell h1');assert s.evaluate('document.documentElement.scrollWidth-innerWidth')==0;s.screenshot(path=str(E/f'{width}-{lang}-{theme}-services.png'));s.close()
     hit=p.locator('#statusBtn').evaluate('(e)=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height,visibleWidth:Math.max(0,Math.min(innerWidth,r.right)-Math.max(0,r.left)),clipRight:Math.max(0,r.right-innerWidth),centerHit:e.contains(document.elementFromPoint(Math.min(innerWidth-1,r.x+r.width/2),r.y+r.height/2))};}')
     assert hit['centerHit'] and hit['visibleWidth']>=40,hit
     p.click('#statusBtn');p.wait_for_selector('#statusModal.show');p.keyboard.press('Escape');p.focus('#statusBtn');p.keyboard.press('Enter');p.wait_for_selector('#statusModal.show');p.keyboard.press('Escape')
     record(f'REL-P3-03-{width}-{lang}-{theme}',{'status':'PASS_WITH_FINDING' if hit['clipRight'] else 'PASS','measurements':hit,'click_and_keyboard_access':True,'cosmetic_change_required':False,'scope':'Existing P3 remains if clipped; necessary operation is accessible'})
     record(f'REL-HOSTED-VIEW-{width}-{lang}-{theme}',{'driver_operator_services_overflow':0,'public_cards':68,'bookable':58,'no_route_interceptors':True,'CSP_bypass':False})
  # Actual mobile checkout + extension + permitted cancellation, using keyboard for fixed actions.
  if os.environ.get('PF_ONLY_SESSION'):p.set_viewport_size({'width':320,'height':640})
  for width,height in ([] if os.environ.get('PF_ONLY_SESSION') else [(390,844),(320,640)]):
   p.wait_for_load_state('networkidle');p.set_viewport_size({'width':width,'height':height});p.goto(B);p.wait_for_function('()=>ParkFinderApp.state.user!==null');p.locator('[data-lang=es]').click();dates(p);p.evaluate("ParkFinderApp.setMobileView('list')");p.wait_for_load_state('networkidle')
   p.locator('.card[data-garage="caba-demo-01-agronomia"] .btn-reserve').click();p.wait_for_selector('#holdTimerValue');bid=p.evaluate('ParkFinderApp.state.activeHold.id');code=lab.sql("SELECT booking_code FROM bookings WHERE id='"+bid+"';").stdout.strip()
   total=p.locator('#reserveQuoteTotal')
   total.scroll_into_view_if_needed();assert total.is_visible();p.screenshot(path=str(E/f'{width}-checkout-total.png'))
   p.locator('#reserveConfirmBtn').focus();p.keyboard.press('Enter');p.wait_for_selector('#successDone');p.click('#successDone');p.evaluate('ParkFinderApp.openBookingsModal()');p.locator('[data-extend-booking="'+code+'"]').click();p.wait_for_selector('#extendNewTotal')
   for sel in ['#extendIncAmount','#extendNewTotal']:p.locator(sel).scroll_into_view_if_needed();assert p.locator(sel).is_visible()
   expect(p.locator('#extendNewTotal')).to_contain_text('5.400');p.screenshot(path=str(E/f'{width}-extension-full-breakdown.png'));p.locator('#extConfirmBtn').focus();p.keyboard.press('Enter');p.wait_for_selector('#extendModal.show',state='hidden')
   p.evaluate('ParkFinderApp.openBookingsModal()');p.locator('[data-cancel-booking="'+code+'"]').click();p.wait_for_function("c=>!document.querySelector('[data-cancel-booking=\"'+c+'\"]')",arg=code)
   assert lab.sql("SELECT status,total_amount FROM bookings WHERE id='"+bid+"';").stdout.strip()=='cancelled|5400.00'
   record(f'REL-HOSTED-MOBILE-FLOW-{width}',{'checkout_total_accessible':3600,'extension_increment_accessible':1800,'new_total_accessible':5400,'keyboard_confirmation':'PASS','cancellation_SQL':'cancelled','hold_expiry_or_network_errors':'separate SQL/API negative cases'})
  # Refresh is genuine; simulate only SDK expiry metadata, never identity or business data.
  assert p.evaluate("async()=>{const c=ParkFinderSupabase.getNativeClient();const r=await c.auth.refreshSession();return !r.error&&!!r.data.session;}")
  p.reload();p.wait_for_function('()=>ParkFinderApp.state.user!==null');p.wait_for_load_state('networkidle');p.locator('#profileBtn:visible, #mbnProfile:visible').click();p.wait_for_selector('#onlineOperatorLink');p.click('#profileSignOutBtn');p.wait_for_function('()=>ParkFinderApp.state.user===null');p.wait_for_load_state('networkidle');record('REL-HOSTED-WEB-SESSION-LIFECYCLE',{'refresh':'genuine GoTrue','reload_recovery':True,'logout':True})
  # Record every abort. A logout transport abort is not silently reclassified as zero.
  assert not any(errors[k] for k in ['page','console','http','external','mock']),{k:len(v) for k,v in errors.items()}
  assert all('/api/auth/v1/logout?scope=global' in r['path'] and r['reason']=='net::ERR_ABORTED' for r in errors['failed']),errors['failed']
  (E/'telemetry.json').write_text(json.dumps(errors,indent=2));record('REL-HOSTED-VIEW-TELEMETRY',{'JS_errors':0,'console_errors':0,'HTTP_errors':0,'aborted':len(errors['failed']),'abort_detail':errors['failed'],'observation':'Logout transport abort remains visible if reproduced; UI/session cleared; server revocation independently verified by native API. Never retry an uncertain write.','external':0,'mock_requests':0,'scope':'only browser pages under test'})
  br.close()
except Exception:
 text=traceback.format_exc()
 for s in secrets:
  if s:text=text.replace(s,'[REDACTED_LOCAL_SECRET]')
 (E/'FAIL.log').write_text(text);(E/'telemetry-on-failure.json').write_text(json.dumps(errors,indent=2));print(text);sys.exit(1)
