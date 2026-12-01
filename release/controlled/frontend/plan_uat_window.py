"""Explicit dry-run UAT scheduling proposal. Never shifts fixtures or writes a database."""
import argparse,json,hashlib,uuid,datetime
from zoneinfo import ZoneInfo
from pathlib import Path
ROOT=Path(__file__).resolve().parents[3];CATALOG=ROOT/'datasets/caba_demo_60/catalog.json';BA=ZoneInfo('America/Argentina/Buenos_Aires')
def plan(date):
 d=datetime.date.fromisoformat(date);start=datetime.datetime.combine(d,datetime.time(12),BA);end=start+datetime.timedelta(hours=2)
 if start<=datetime.datetime.now(BA):raise ValueError('EXPIRED_UAT_DATE; original historical fixtures remain unchanged')
 data=json.loads(CATALOG.read_text());rows=[s for f in data['facilities'] for s in f['spaces'] if s['occupied']];assert len(rows)==2262
 namespace=uuid.uuid5(uuid.NAMESPACE_URL,'parkfinder:approved-optional-uat-overlay:'+date)
 return {'kind':'REVIEW_ONLY_UAT_PROPOSAL','timezone':'America/Argentina/Buenos_Aires','original_reference':'2026-12-07T12:00:00-03:00/2026-12-07T14:00:00-03:00','proposed_interval':[start.isoformat(),end.isoformat()],'source_catalog_sha256':hashlib.sha256(CATALOG.read_bytes()).hexdigest(),'default_strategy':'Keep original dataset untouched. Team creates a small number of fresh future reservations through existing native UI in assigned facilities; availability and quotes remain authoritative at execution.','optional_overlay_requires_separate_owner_approval':True,'optional_overlay_batch':'PF-MBA-UAT-'+date,'optional_overlay_count':len(rows),'optional_overlay_namespace':str(namespace),'optional_overlay_intended_booking_ids':[str(uuid.uuid5(namespace,s['booking_id'])) for s in rows],'prices':'Requote against effective SQL; do not reuse historical prices if date, occupancy or tariff factors differ','reference_58_eligible':'Historical reference only; not asserted for another date','database_writes':0,'original_dataset_regenerated':False,'authorization':'No overlay records/Auth identities/seeds are generated or applied by this planner'}
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--uat-date',required=True);a.add_argument('--out',type=Path,required=True);x=a.parse_args();p=plan(x.uat_date)
 if x.out.exists():raise SystemExit('EXISTING_PLAN_REFUSED')
 x.out.write_text(json.dumps(p,indent=2));print('UAT_PROPOSAL_ONLY; original dataset unchanged; no DB connection or write')
