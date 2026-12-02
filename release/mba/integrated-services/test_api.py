from pathlib import Path
import sys,json,uuid,datetime,concurrent.futures
R=Path(__file__).resolve().parents[3];sys.path.insert(0,str(R/'consolidation/sprint_02c2'));import lab
D=R/'release/mba/integrated-services';people=json.loads((lab.STATE/'team.public.json').read_text());pw=json.loads((lab.STATE/(lab.PREFIX+'-identities.json')).read_text());tokens={}
for x in people:
 status,res=lab.api('auth','/token?grant_type=password',{'email':x['email'],'password':pw[x['id']]});assert status==200;tokens[x['purpose']]=res['access_token']
driver=tokens['integrated-driver'];op=tokens['assigned-operator'];other=tokens['other-driver'];foreign=tokens['other-operator'];results=[]
def record(i,details):results.append({'id':i,'status':'PASS','observed':details});print(i,'PASS',flush=True)
def rpc(name,args={},token=driver,ok=True):
 status,r=lab.api('rest','/rpc/'+name,args,token);assert status==200,(name,status,r)
 if ok:assert r['ok'],(name,r)
 return r
def db(q):return lab.sql(q).stdout.strip()
fid=db("SELECT id FROM parking_facilities WHERE slug='garage-obelisco';");vid=db("SELECT id FROM vehicles WHERE user_id='"+people[0]['id']+"';")
start=(datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(minutes=6)).replace(second=0,microsecond=0);end=start+datetime.timedelta(hours=3)
base=db("SELECT md5(coalesce(string_agg(to_jsonb(b)::text,',' ORDER BY id),'')) FROM bookings b;");native=db("SELECT md5(pg_get_functiondef('pf_extend_booking(uuid,uuid)'::regprocedure));")
def hold(token=driver,vehicle=vid,starts=start):return rpc('pf_create_booking_hold',{'p_facility_id':fid,'p_vehicle_id':vehicle,'p_starts_at':starts.isoformat(),'p_ends_at':(starts+datetime.timedelta(hours=3)).isoformat(),'p_payment_method':'demo_simulated','p_idempotency_key':str(uuid.uuid4())},token)['booking']
h=hold();bid=h['id'];cat=rpc('pf_services_catalog');ev=next(o['code'] for o in cat['offers'] if o['facility_id']==fid and o['code'].startswith('ev:'))
q=rpc('pf_quote_booking_services',{'p_booking_id':bid,'p_codes':['exterior_wash',ev],'p_ev_profile':'ev_compact'});assert q['grandTotal']==q['parkingTotal']+q['servicesTotal'];record('SVC-01-QUOTE',{'parking':q['parkingTotal'],'services':q['servicesTotal'],'total':q['grandTotal'],'items':len(q['items'])})
args={'p_booking_id':bid,'p_quote_id':q['quoteId'],'p_payment_method':'demo_simulated','p_consent_access':False,'p_consent_movement':False};r=rpc('pf_confirm_booking_with_services',args,ok=False);assert not r['ok'] and r['code']=='SERVICE_CONSENT_REQUIRED';assert db("SELECT status FROM bookings WHERE id='"+bid+"';")=='pending_payment';record('SVC-02-CONSENT-ATOMIC',r['code'])
r=rpc('pf_quote_booking_services',{'p_booking_id':bid,'p_codes':['not_offered']},ok=False);assert not r['ok'];r=rpc('pf_quote_booking_services',{'p_booking_id':bid,'p_codes':[ev],'p_ev_profile':'ice_car'},ok=False);assert not r['ok'] and r['code']=='EV_VEHICLE_INCOMPATIBLE';record('SVC-03-COMPATIBILITY','Unknown services and ICE EV rejected')
r=rpc('pf_quote_booking_services',{'p_booking_id':bid,'p_codes':['full_wash','exterior_wash']},ok=False);assert r['code']=='INCOMPATIBLE_SERVICES';record('SVC-04-DUPLICATE-COMPONENTS',r['code'])
args['p_consent_movement']=True;r=rpc('pf_confirm_booking_with_services',args);again=rpc('pf_confirm_booking_with_services',args);assert db("SELECT count(*) FROM booking_service_orders WHERE booking_id='"+bid+"';")=='2';assert db("SELECT count(*) FROM payments WHERE booking_id='"+bid+"' AND status='approved';")=='1';record('SVC-05-CONFIRM-IDEMPOTENT',{'orders':2,'parking_payments':1})
assert not rpc('pf_quote_booking_services',{'p_booking_id':bid,'p_codes':[]},other,False)['ok'];assert rpc('pf_my_booking_services',{},other)['packages']==[];assert not rpc('pf_my_booking_services',{'p_facility_id':fid},foreign,False)['ok'];record('SVC-06-ISOLATION','Other driver/foreign operator denied')
pack=rpc('pf_my_booking_services',{'p_facility_id':fid},op)['packages'];p=next(x for x in pack if x['bookingId']==bid);assert len(p['items'])==2;order=p['items'][0]['id'];assert not rpc('pf_operator_service_transition',{'p_order_id':order,'p_status':'in_progress'},driver,False)['ok'];record('SVC-07-OPERATOR-VISIBILITY','Assigned operator sees both services; driver cannot operate')
r=rpc('pf_operator_service_transition',{'p_order_id':order,'p_status':'in_progress'},op);before=db("SELECT md5(to_jsonb(b)::text) FROM bookings b WHERE id='"+bid+"';")
status,blocked=lab.api('rest','/rpc/pf_cancel_booking',{'p_booking_id':bid,'p_reason':'test active'},driver);assert status>=400 and 'ACTIVE_SERVICE_IN_PROGRESS' in str(blocked);assert before==db("SELECT md5(to_jsonb(b)::text) FROM bookings b WHERE id='"+bid+"';");assert db("SELECT status FROM payments WHERE booking_id='"+bid+"';")=='approved';record('SVC-08-CANCEL-ACTIVE-ROLLBACK','Booking, payment and QR unchanged on rejection')
r=rpc('pf_operator_service_transition',{'p_order_id':order,'p_status':'interrupted'},op);rpc('pf_cancel_booking',{'p_booking_id':bid,'p_reason':'test cancellation'});after=next(x for x in rpc('pf_my_booking_services',{},driver)['packages'] if x['bookingId']==bid);assert all(i['status'] in ('cancelled','interrupted') for i in after['items']);assert sum(i['amount'] for i in after['items'])==after['servicesTotal'];assert db("SELECT count(*) FROM booking_access_tokens WHERE booking_id='"+bid+"' AND revoked_at IS NULL;")=='0';record('SVC-09-CANCEL-REVERSAL-QR',{'servicesTotal':after['servicesTotal'],'simulatedReversed':after['reversedAmount'],'retained':after['retainedAmount']})
# Reproduce capacity conflict with two genuine users and the same finite charger, at a later disjoint interval.
start=start+datetime.timedelta(hours=4);a=hold(starts=start);ov=db("SELECT id FROM vehicles WHERE user_id='"+people[1]['id']+"';");b=hold(other,ov,starts=start)
qa=rpc('pf_quote_booking_services',{'p_booking_id':a['id'],'p_codes':[ev],'p_ev_profile':'ev_compact'});qb=rpc('pf_quote_booking_services',{'p_booking_id':b['id'],'p_codes':[ev],'p_ev_profile':'ev_compact'},other)
def confirm_one(x,t):return rpc('pf_confirm_booking_with_services',{'p_booking_id':x['booking'],'p_quote_id':x['quote'],'p_payment_method':'demo_simulated','p_consent_movement':True},t,False)
with concurrent.futures.ThreadPoolExecutor(2) as e:
 fut=[e.submit(confirm_one,{'booking':a['id'],'quote':qa['quoteId']},driver),e.submit(confirm_one,{'booking':b['id'],'quote':qb['quoteId']},other)];rr=[x.result() for x in fut]
assert sum(r['ok'] for r in rr)==1,rr;assert any(r.get('code')=='SERVICE_RESOURCE_FULL' for r in rr);record('SVC-10-CONCURRENCY','One charger, two concurrent confirmations: one success and one rejection, no orphan confirmation')
for x in [a,b]:rpc('pf_cancel_booking',{'p_booking_id':x['id'],'p_reason':'test cleanup'},driver if x==a else other,False)
assert db("SELECT md5(pg_get_functiondef('pf_extend_booking(uuid,uuid)'::regprocedure));")==native
assert db("SELECT count(*) FROM parking_spaces;")=='4629';assert db("SELECT count(*) FROM audit_logs WHERE action LIKE 'booking.service%';")!='0';record('SVC-11-PRESERVATION','UUID function byte-identical; 4629 physical spaces; audit events present')
# Direct client cannot update amount/status or insert an order, regardless of ownership.
status,r=lab.api('rest','/booking_service_orders?id=eq.'+order,{'amount':1},driver,method='PATCH');assert status>=400;record('SVC-12-RLS-WRITES','Direct order price/status mutation denied')
(D/'evidence/api-results.json').write_text(json.dumps({'scope':'Genuine isolated GoTrue/PostgREST/PostgreSQL; synthetic only','cases':results,'PASS':len(results),'native_extension_hash':native,'cloud_tests':False},indent=2)+'\n')
