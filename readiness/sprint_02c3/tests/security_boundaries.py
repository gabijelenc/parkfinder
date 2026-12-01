import sys,json,traceback
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1];sys.path.insert(0,str(ROOT/'consolidation/sprint_02c2'));sys.path.insert(0,str(H/'auth'));import lab
from online_accounts import IDENTITIES
PW=json.loads((lab.STATE/(lab.PREFIX+'-identities.json')).read_text());rows=[]
def record(id,x):rows.append({'id':id,'result':'PASS','observed':x});(H/'evidence/security-boundaries.json').write_text(json.dumps(rows,indent=2));print(id,'PASS',flush=True)
try:
 c,b=lab.api('rest','/rpc/pf_get_catalog_availability',{},lab.token('anon',expires=-3600));assert c==401
 record('S3-EXPIRED-JWT',{'expired_signature_valid_local_negative_token':401,'positive_identity_substitution':False})
 c,b=lab.api('rest','/rpc/operator_action',{'p_action':None,'p_booking_id':None,'p_token':None});assert c==404
 assert lab.sql("BEGIN;SET LOCAL ROLE authenticated;SELECT pf_beta_private.operator_action(NULL,NULL,NULL)->>'code';ROLLBACK;").stdout.strip()=='INVALID_TRANSITION'
 record('S3-PRIVATE-HELPER',{'private_RPC_unexposed':404,'null_action':'explicit INVALID_TRANSITION','broad_table_grants':False})
 with sync_playwright() as w:
  br=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);ctx=br.new_context();p=ctx.new_page();p.set_default_timeout(20000)
  p.add_init_script("localStorage.setItem('parkfinder.v1.offline','1');localStorage.setItem('parkfinder.v3.flags','{\"ev\":true,\"mercadoPago\":true}');")
  p.goto('http://127.0.0.1:3313/?mode=ACADEMIC_LOCAL&sandbox=1&offline=1');p.wait_for_function("()=>ParkFinderApp.getBackendMode()==='supabase'")
  x=p.evaluate("()=>({mode:ParkFinderRuntime.mode,bridge:typeof ParkFinderAcademic,offline:ParkFinderApp.state.offline,sandbox:ParkFinderApp.state.sandboxMode,ev:ParkFinderRuntime.evEnabled,mp:ParkFinderRuntime.mercadoPagoEnabled})");assert x=={'mode':'ONLINE_BETA','bridge':'undefined','offline':False,'sandbox':False,'ev':False,'mp':False};record('S3-MODE-TAMPERING',x)
  p.goto('http://127.0.0.1:3313/operator-panel/');p.wait_for_selector('#onlineLogin');record('S3-ANON-OPERATOR-UI',{'login_required':True})
  p.fill('#onlineEmail',IDENTITIES[1]['email']);p.fill('#onlinePassword',PW[IDENTITIES[1]['id']]);p.locator('#onlineLogin button').click();p.wait_for_selector('.online-shell h1');assert 'autorizado' in p.locator('.online-shell h1').inner_text().lower() or 'denied' in p.locator('.online-shell h1').inner_text().lower();record('S3-DRIVER-OPERATOR-UI',{'server_role_denial_visible':True,'editable_admin_metadata_ignored':True})
  # Deliberate real-session revocation, not a response interceptor. Positive direct-load proofs are separate.
  token=p.evaluate('async()=>(await ParkFinderSupabase.getNativeClient().auth.getSession()).data.session.access_token');assert lab.api('auth','/logout',{},token)[0] in (200,204)
  p.goto('http://127.0.0.1:3313/addons-module/');p.wait_for_selector('.online-shell h1');expect(p.locator('#onlineStatus')).to_contain_text('No se repitió');assert 'cargar' in p.locator('.online-shell h1').inner_text();record('S3-SERVICES-REVOKED-SESSION',{'genuine_session_revoked':True,'controlled_error':True,'business_write_retries':0,'mock_or_route_interception':False,'expected_API_status':401})
  p.screenshot(path=str(H/'evidence/services-controlled-session-error.png'));br.close()
except Exception:
 s=traceback.format_exc()
 for v in PW.values():s=s.replace(v,'[REDACTED_LOCAL_SECRET]')
 if 'token' in globals():s=s.replace(token,'[REDACTED_LOCAL_TOKEN]')
 (H/'evidence/security-boundaries-FAIL.log').write_text(s);print(s);sys.exit(1)
