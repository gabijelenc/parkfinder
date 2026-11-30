"""Fault injection of policy rejection paths, separate from the unmodified cold-load test."""
import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright
base=os.environ.get('PF_V3_BASE','http://127.0.0.1:3207')
out=Path(os.environ.get('PF_V3_EVIDENCE','work/uat-evidence'));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=b.new_page();p.goto(base);p.wait_for_selector('.academic-nav')
 result=p.evaluate('''async()=>{
 const key='parkfinder_v3_addons_antigravity_v1', id='02e08881-abf0-5a6f-a23f-88738314594d';
 const factory=ParkFinderAddonsAdapter, original=factory.createSyntheticAddonsAdapter;
 const state=factory.createSeedState();state.bookings=[{...state.bookings[0],id,linkedParkingId:id,bookingStatus:'confirmed'}];state.serviceOrders=[];state.evSessions=[];
 localStorage.setItem(key,JSON.stringify(state));const before=localStorage.getItem(key);let commits=0;
 factory.createSyntheticAddonsAdapter=()=>({cancelFullBooking:async()=>({ok:false,code:'ADAPTER_REFUSED'})});
 const rejected=await ParkFinderAcademic.cancelParking(id,async()=>{commits++;return {ok:true};});
 factory.createSyntheticAddonsAdapter=original;
 const sameAfterReject=before===localStorage.getItem(key);
 const backendRejected=await ParkFinderAcademic.cancelParking(id,async()=>{commits++;return {ok:false,code:'PAYMENT_LEDGER_INCONSISTENT'};});
 const sameAfterBackendReject=before===localStorage.getItem(key);
 localStorage.setItem(key,'invalid-json');const corrupt=await ParkFinderAcademic.cancelParking(id,async()=>{commits++;return {ok:true};});
 localStorage.setItem(key,before);
 return {rejected,backendRejected,corrupt,commits,sameAfterReject,sameAfterBackendReject};
}''')
 assert result['rejected']['code']=='ADAPTER_REFUSED' and not result['rejected']['ok'] and result['sameAfterReject'],result
 assert result['backendRejected']['code']=='PAYMENT_LEDGER_INCONSISTENT' and result['sameAfterBackendReject'],result
 assert result['corrupt']['code']=='SERVICE_STATE_UNAVAILABLE' and result['commits']==1,result
 p.goto(base+'/addons-module/');p.wait_for_selector('#btn-confirm-booking')
 p.route('**/demo/bookings',lambda r:r.fulfill(status=503,content_type='application/json',body='{"ok":false,"code":"LOCAL_BACKEND_UNAVAILABLE"}'))
 blocked=p.evaluate("async()=>ParkFinderCustomAddonsAdapter.cancelFullBooking('bk-add-101')")
 assert not blocked['ok'] and blocked['code']=='LOCAL_BACKEND_UNAVAILABLE',blocked
 p.locator('[data-action="cancel-booking"]').first.click()
 from playwright.sync_api import expect
 expect(p.locator('#toast')).to_contain_text('Acción no confirmada')
 p.unroute('**/demo/bookings')
 b.close()
(out/'rejection-matrix.json').write_text(json.dumps([dict(id='STAB-REJECT-1',status='PASS',observed='Native adapter rejection propagated; SQL commit callback never invoked'),dict(id='STAB-REJECT-2',status='PASS',observed='Backend rejection restores exact pre-cancel browser state'),dict(id='STAB-REJECT-3',status='PASS',observed='Unreadable service state fails closed without SQL commit'),dict(id='STAB-REJECT-4',status='PASS',observed='Services action during injected local 503 returns structured rejection and visible recovery guidance')],indent=2)+'\n')
print('4 PASS; rejection propagation, rollback, corrupt-state fail-closed; no database write')
