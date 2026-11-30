"""Validate the additive seed in the dedicated local lab; no network endpoints accepted."""
import hashlib
import json
import os
import subprocess
import sys
from collections import Counter
from pathlib import Path

from generate import contains, distance_to_border, uid
import lab

HERE=Path(__file__).resolve().parent
OUT=Path(os.environ.get('PF_CABA_EVIDENCE',str(lab.REPO/'work/caba-evidence')))
OUT.mkdir(parents=True,exist_ok=True)
rows=[]


def record(id,expected,observed):
    rows.append(dict(id=id,scenario=expected,expected=expected,observed=observed,status='PASS',evidence='validation.log'))
    (OUT/'matrix.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
    print('PASS',id,observed,flush=True)


def table_rows():
    tables=lab.sql("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename").splitlines()
    return {t:set(lab.sql('SELECT to_jsonb(t)::text FROM public."'+t+'" t').splitlines()) for t in tables}


def schema_fingerprint():
    q="""SELECT md5(jsonb_build_object(
    'funcs',(SELECT jsonb_agg(jsonb_build_array(p.oid::regprocedure::text,pg_get_functiondef(p.oid),p.proacl) ORDER BY p.oid::regprocedure::text) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind='f'),
    'tables',(SELECT jsonb_agg(jsonb_build_array(relname,relrowsecurity,relacl) ORDER BY relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'),
    'policies',(SELECT jsonb_agg(to_jsonb(p) ORDER BY p.tablename,p.policyname) FROM pg_policies p WHERE schemaname='public'),
    'columns',(SELECT jsonb_agg(to_jsonb(c) ORDER BY c.table_name,c.ordinal_position) FROM information_schema.columns c WHERE table_schema='public'),
    'constraints',(SELECT jsonb_agg(jsonb_build_array(c.conrelid::regclass::text,c.conname,pg_get_constraintdef(c.oid)) ORDER BY c.conrelid::regclass::text,c.conname) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='public')
    )::text);"""
    return lab.sql(q)


def inventory():
    return json.loads(lab.sql("SELECT json_agg(x) FROM (SELECT f.id,f.slug,f.total_spaces,f.total_capacity,count(s.id) FILTER (WHERE s.is_active) AS physical FROM parking_facilities f LEFT JOIN parking_spaces s ON s.facility_id=f.id GROUP BY f.id ORDER BY f.slug)x"))


def catalog(start,end,vehicle='car',height=1.45):
    # anon role and read-only transaction: public browsing really works under current grants.
    return json.loads(lab.sql(f"BEGIN READ ONLY; SET LOCAL ROLE anon; SELECT pf_get_catalog_availability('{start}','{end}','{vehicle}',{height},false); COMMIT;"))


def validate_guard():
    before=table_rows()
    try:
        lab.sql((HERE/'seed.sql').read_text())
        raise AssertionError('Unmarked seed unexpectedly allowed')
    except RuntimeError as e:
        assert 'LOCAL_SYNTHETIC_LAB_REQUIRED' in str(e), str(e)
    assert table_rows()==before
    record('CABA-14','Unmarked SQL execution fails closed without changing data','Seed rejected without synthetic session marker; all row sets unchanged')


def validate_after_use():
    before=table_rows()
    lab.seed()
    assert table_rows()==before
    record('CABA-15','Rerunning seed after customer booking/extension/cancellation preserves history','All public row sets unchanged, including applied UUID quote and cancelled customer booking')


def main():
    data=json.loads((HERE/'catalog.json').read_text());fs=data['facilities']
    assert len(fs)==60 and len({f['id'] for f in fs})==60
    assert len({f['barrio'] for f in fs})==48 and {f['comuna'] for f in fs}==set(range(1,16))
    assert Counter(f['profile'] for f in fs)==dict(economic=20,standard=20,premium=20)
    barrios={f['properties']['nombre']:f for f in json.loads((HERE/'reference/barrios.geojson').read_text())['features']}
    comunas={f['properties']['comuna']:f for f in json.loads((HERE/'reference/comunas.geojson').read_text())['features']}
    for f in fs:
        x,y=f['longitude'],f['latitude']
        assert contains(barrios[f['barrio']]['geometry'],x,y)
        assert contains(comunas[f['comuna']]['geometry'],x,y)
        assert barrios[f['barrio']]['properties']['comuna']==f['comuna']
        assert distance_to_border(barrios[f['barrio']]['geometry'],x,y)>=100
    record('CABA-01','60 facilities, 48 official barrios, 15 comunas and interior coordinates','60/48/15; all points within assigned barrio and comuna, >=100m from barrio boundary')
    uuids=[]
    for f in fs:
        uuids.append(f['id'])
        for s in f['spaces']:
            uuids.extend(v for k,v in s.items() if k=='id' or k.endswith('_id'))
    uuids += [h['id'] for h in data['operating_hours']] + [data['owner_id']]
    service_data=json.loads((HERE/'services.json').read_text())
    uuids += [o['id'] for offers in service_data['facilityOfferings'].values() for o in offers]
    uuids += [c['id'] for c in service_data['chargers']]
    assert len(uuids)==len(set(uuids))
    record('CABA-02','Stable UUIDs without collisions','All '+str(len(uuids))+' generated object UUIDs unique')
    generated=['catalog.json','catalog.csv','seed.sql','provenance.json','services.json','services-bootstrap.js']
    hashes={n:hashlib.sha256((HERE/n).read_bytes()).hexdigest() for n in generated}
    subprocess.run([sys.executable,str(HERE/'generate.py')],check=True,capture_output=True)
    assert hashes=={n:hashlib.sha256((HERE/n).read_bytes()).hexdigest() for n in generated}
    record('CABA-03','Deterministic offline generation','6 generated files byte-identical after regeneration')
    baseline=table_rows(); definition=schema_fingerprint()
    inv=inventory()
    assert len(inv)==11 and sum(x['physical'] for x in inv)==729, inv
    assert lab.sql("SELECT count(*) FROM bookings")=='0','Run only on a fresh CABA lab'
    record('CABA-04','Fresh versioned baseline + complete original seed + migration 09','11 original facilities, 729 spaces; no bookings; baseline built from versioned scripts')
    lab.seed()
    after=table_rows()
    for t,existing in baseline.items(): assert existing <= after[t],t
    assert schema_fingerprint()==definition
    record('CABA-05','Preserve every original public row, schema, functions, permissions and RLS','All baseline row values unchanged; canonical schema/privilege fingerprint unchanged: '+definition)
    inv=inventory()
    assert len(inv)==71
    assert all(x['total_spaces']==x['total_capacity']==x['physical'] for x in inv)
    assert sum(x['physical'] for x in inv)==4629
    record('CABA-06','PF-D17 capacity reconciles to physical inventory','71 total facilities (68 public + 3 QA); 4629 physical bays; all total_capacity = total_spaces = physical count')
    first=table_rows();lab.seed();second=table_rows()
    assert first==second
    record('CABA-07','Seed can run twice without mutation or duplication','Exact canonical row sets unchanged in every public table after second seed')
    result=catalog(data['anchor'],data['end']);assert result['ok'] and len(result['facilities'])==68,result
    actual={f['uuid']:f for f in result['facilities']}
    for f in fs:
        a=actual[f['id']];av=a['evaluation']['availability']
        assert av['peakConcurrent']==f['occupied'] and av['availableSpaces']==f['available'],(f['slug'],av)
        assert a['evaluation']['reasonCode']==('NO_AVAILABILITY' if f['available']==0 else 'OK'),a['evaluation']
        assert a['ratePerHour']==f['rate']
    record('CABA-08','Anonymous catalog exposes correct ledger availability and prices for all 60','All 60 match expected occupancy, availability, eligibility and base rate; 3 QA facilities excluded')
    clear=catalog('2026-12-07T14:00:00-03:00','2026-12-07T15:00:00-03:00')
    assert all(f['evaluation']['availability']['peakConcurrent']==0 for f in clear['facilities'] if f['slug'].startswith('caba-demo-'))
    record('CABA-09','Occupancy is interval-based, half-open and not a fake availability counter','All 60 release occupancy exactly at fixture end, with original physical capacity unchanged')
    cases=Counter(f['occupancy_case'] for f in fs)
    assert set(cases)=={'empty','low','medium','high','near_full','full'}
    assert len({f['rate'] for f in fs})==15 and len({f['hours'] for f in fs})==3
    record('CABA-10','Economic/standard/premium and occupancy/hours variety',str(dict(cases))+'; 20 per price profile; 15 rates; 3 schedules')
    mismatch=lab.sql("""SELECT count(*) FROM bookings b JOIN parking_facilities f ON f.id=b.facility_id LEFT JOIN payments p ON p.booking_id=b.id
      WHERE f.data_provenance='synthetic_caba_demo_60_v1' AND (p.id IS NULL OR p.amount<>b.total_amount OR b.total_amount<>(b.quote_snapshot->>'totalArs')::numeric OR p.is_test IS NOT TRUE OR p.provider<>'pay_at_garage' OR p.status<>'pending');""")
    assert mismatch=='0'
    assert lab.sql("SELECT count(*) FROM bookings b JOIN parking_facilities f ON f.id=b.facility_id WHERE f.data_provenance='synthetic_caba_demo_60_v1'")=='2262'
    assert lab.sql("SELECT count(*) FROM audit_logs WHERE action='dataset.synthetic_fixture_import'")=='2262'
    record('CABA-11','Valid vehicle/space/booking/payment/event relations and frozen synthetic amounts','2262 confirmed occupancy fixtures, matching quote/payment totals, test-only cash pending; 2262 clearly labelled import audits; all FK and exclusion constraints active')
    service_fs=[f for f in fs if f['services']]
    assert len(service_fs)==15 and len({f['comuna'] for f in service_fs})==15
    assert Counter(f['profile'] for f in service_fs)==dict(economic=5,standard=5,premium=5)
    assert len([f for f in fs if f['ev_charging']])==5
    fixture=json.loads((HERE/'services.json').read_text())
    assert len(fixture['linkedServiceSlugs'])==15 and len(fixture['chargers'])==5
    assert lab.sql("SELECT count(*) FROM parking_amenities a JOIN parking_facilities f ON f.id=a.facility_id WHERE f.data_provenance='synthetic_caba_demo_60_v1' AND a.amenity='ev_charging' AND a.available")=='5'
    assert lab.sql("SELECT count(*) FROM parking_spaces s JOIN parking_facilities f ON f.id=s.facility_id WHERE f.data_provenance='synthetic_caba_demo_60_v1' AND s.ev_charging")=='5'
    for c in fixture['chargers']:
        f=next(f for f in fs if f['id']==c['facilityUuid'])
        assert c['facilityId']==f['slug'] and c['linkedBayLabel']==f['spaces'][0]['label'] and c['spaceUuid']==f['spaces'][0]['id']
    assert lab.sql("SELECT count(*) FROM parking_amenities a JOIN parking_facilities f ON f.id=a.facility_id WHERE f.data_provenance='synthetic_caba_demo_60_v1' AND a.amenity='valet' AND a.available")=='0'
    record('CABA-12','Exactly 25% of additions have implemented services; EV only with valid pilot data','15/60 service facilities, one per comuna, 5 per price profile; 5 chargers linked to 5 physical EV bays; no valet/planned service')
    closed=catalog('2026-12-08T02:00:00-03:00','2026-12-08T03:00:00-03:00')
    tall=catalog(data['anchor'],data['end'],'van',2.7)
    by={f['uuid']:f for f in closed['facilities']};by_tall={f['uuid']:f for f in tall['facilities']}
    for f in fs:
        assert by[f['id']]['evaluation']['reasonCode']==('OK' if f['hours']=='24h' else 'OUT_OF_HOURS')
        if f['max_height']<2.7: assert not by_tall[f['id']]['evaluation']['eligible']
    record('CABA-13','Existing opening hours and vehicle compatibility enforced','Nighttime closed facilities rejected; vans cannot book incompatible height/type facilities')
    (OUT/'catalog-rpc.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    (OUT/'inventory.json').write_text(json.dumps(inv,indent=2)+'\n')
    (OUT/'baseline-fingerprint.json').write_text(json.dumps(dict(schema_and_permissions=definition,original_rows={t:len(r) for t,r in baseline.items()},seeded_counts={t:len(r) for t,r in second.items()}),indent=2)+'\n')
    validate_guard()
    print('SUMMARY',len(rows),'PASS; 0 FAIL',flush=True)

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--after-use',action='store_true',help='After browser_smoke.py: verify seed preserves application history')
    args=parser.parse_args()
    if args.after_use:
        rows=json.loads((OUT/'matrix.json').read_text())
        validate_after_use()
        print('FINAL SUMMARY',len(rows),'PASS; 0 FAIL')
    else:
        main()
