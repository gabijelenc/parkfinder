import sys,json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lab,run_validation as v
v.RESULTS=json.loads((lab.HERE/'TEST_RESULTS.json').read_text())
def financial():
 x=json.loads((v.E/'X16.json').read_text())['observed'];bid=x['booking_id'];qid=x['quote_id']
 r=json.loads(lab.sql("SELECT jsonb_build_object('booking_id',b.id,'quote_id',q.id,'original_amount',q.current_total_amount,'incremental_amount',q.incremental_amount,'accepted_new_total',q.new_total_amount,'historical_booking_total',b.total_amount,'payment_amount',p.amount,'status',b.status,'payment_status',p.status,'currency',b.currency,'quote_applied',q.applied_at IS NOT NULL,'original_end',q.current_ends_at,'extended_end',b.ends_at,'expected_extended_end',q.proposed_ends_at) FROM bookings b JOIN payments p ON p.booking_id=b.id JOIN booking_extension_quotes q ON q.booking_id=b.id WHERE b.id='"+bid+"' AND q.id='"+qid+"';").stdout)
 assert r['quote_applied'] and r['original_amount']+r['incremental_amount']==r['accepted_new_total']==r['historical_booking_total']==r['payment_amount']
 assert r['status']=='cancelled' and r['extended_end']==r['expected_extended_end']
 qr=lab.sql("SELECT count(*),count(*) FILTER(WHERE revoked_at IS NOT NULL),count(*) FILTER(WHERE revoked_at IS NULL) FROM booking_access_tokens WHERE booking_id='"+bid+"';").stdout.strip().split('|')
 assert qr==['1','1','0'],qr
 r['qr_created']=1;r['qr_revoked']=1;r['qr_active']=0
 original=json.loads((lab.HERE/'manifests/baseline_fingerprints.json').read_text())
 from snapshot import snapshot
 now=snapshot()
 import collections
 for t in ['public.bookings','public.payments','public.vehicles','public.parking_facilities','public.parking_spaces','public.pricing_rules','public.booking_events','public.payment_events','public.booking_access_tokens','public.booking_extension_quotes','public.audit_logs','public.user_roles']:
  assert not(collections.Counter(original[t]['row_hashes'])-collections.Counter(now[t]['row_hashes'])),t
 return r|{'all_original_selected_historical_rows_still_present':True,'simulation':'pending pay_at_garage test amount, cancellation only; not external refund or payment'}
v.check('X29','Numerical UUID-extension/ledger and final original-history preservation','original + increment = accepted total = booking = payment; original rows retained',financial)
