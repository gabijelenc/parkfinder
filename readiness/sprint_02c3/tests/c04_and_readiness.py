import sys,json,base64,hashlib,time
from pathlib import Path
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1]
sys.path.insert(0,str(ROOT/'consolidation/sprint_02c2'));import lab
rows=json.loads((H/'reference/C04-records.json').read_text());report=[]
# Validate original bytes against fixed independently supplied digests BEFORE comparing or installing any semantic delta.
reference_integrity=[]
for n,(raw_md5,lf_md5,cr_count) in enumerate([('c3d38b1b2fcae4a00bd905b69469496b','287d6ec598227e72979c34eb5d73ec98',167),('5e8da26f2d2caad588afca21be889af5','12527597ad618d5ac57e804a44f3ca1a',191)],1):
 raw=(H/f'reference/C04-function-{n}.bin').read_bytes();encoded=base64.b64decode(''.join(rows[n-1]['definition_base64'].split()),validate=True)
 assert raw==encoded and hashlib.md5(raw).hexdigest()==raw_md5
 assert raw.count(b'\r')==raw.count(b'\r\n')==cr_count and hashlib.md5(raw.replace(b'\r\n',b'\n')).hexdigest()==lf_md5
 reference_integrity.append({'function':n,'raw_md5':raw_md5,'lf_md5':lf_md5,'all_cr_are_crlf':True,'cr':cr_count,'decoded_bytes_equal_original':True})
if '--reference-only' in sys.argv:
 (H/'evidence/C04-reference-integrity.json').write_text(json.dumps(reference_integrity,indent=2));print('Immutable Base64/raw/MD5/LF/CRLF integrity PASS; no DB access');raise SystemExit(0)

for n,r in enumerate(rows,1):
 sig=r['signature'];q="SELECT jsonb_build_object('definition_base64',replace(encode(convert_to(pg_get_functiondef(oid),'UTF8'),'base64'),E'\\n',''),'owner',pg_get_userbyid(proowner),'prosecdef',prosecdef,'proconfig',proconfig,'acl',proacl,'return_type',pg_get_function_result(oid),'signature',oid::regprocedure::text) FROM pg_proc WHERE oid='"+sig+"'::regprocedure;"
 d=json.loads(lab.sql(q).stdout);raw=(H/f'reference/C04-function-{n}.bin').read_bytes();local=base64.b64decode(d['definition_base64'])
 assert raw.replace(b'\r\n',b'\n')==local.replace(b'\r\n',b'\n')
 assert d['owner']==r['owner'] and d['prosecdef']==r['prosecdef'] and d['proconfig']==r['proconfig'] and d['return_type']=='jsonb'
 acl='{'+','.join(d['acl'])+'}';assert acl==r['proacl'],(acl,r['proacl'])
 report.append({'signature':sig,'raw_md5':hashlib.md5(raw).hexdigest(),'cloud_lf_md5':hashlib.md5(raw.replace(b'\r\n',b'\n')).hexdigest(),'local_md5':hashlib.md5(local).hexdigest(),'cr':raw.count(b'\r'),'all_cr_are_crlf':raw.count(b'\r')==raw.count(b'\r\n'),'normalized_bytes_equal':True,'owner_acl_config_return':'PASS','acl':d['acl'],'definition_sha256':hashlib.sha256(raw).hexdigest()})
(H/'evidence/C04-equivalence.json').write_text(json.dumps(report,indent=2))
# Reproduce the actual baseline authorization defect before changing its public contract.
params={'p_starts_at':'2026-12-07T12:00:00-03:00','p_ends_at':'2026-12-07T14:00:00-03:00','p_vehicle_type':'car','p_vehicle_height_m':1.45,'p_include_qa':True}
status,b=lab.api('rest','/rpc/pf_get_catalog_availability',params);assert status==200 and sum(f['isQa'] for f in b['facilities'])==3
(H/'evidence/C04-baseline-QA-exposure.json').write_text(json.dumps({'anonymous_manipulated_include_qa':True,'qa_exposed':3,'result':'CONFIRMED_DEFECT; explicit hardening required'},indent=2))
# Exact normalized original + only the authorization predicate change; never install reference binaries automatically.
b=base64.b64decode(rows[1]['definition_base64']).decode().replace('\r\n','\n');old='AND (p_include_qa IS TRUE OR f.is_qa IS FALSE)';assert b.count(old)==1
sql="-- Explicit semantic delta: public catalog never exposes QA, regardless of caller flag.\nBEGIN;\nSELECT pf_consolidation.assert_lab();\n"+b.replace(old,'AND f.is_qa IS FALSE')+";\nCOMMIT;\n"
(H/'sql/catalog_qa_visibility_local.sql').write_text(sql)
lab.sql(lab.session()+sql)
status,b=lab.api('rest','/rpc/pf_get_catalog_availability',params);assert status==200 and not any(f['isQa'] for f in b['facilities'])
(H/'evidence/C04-QA-hardening.json').write_text(json.dumps({'anonymous_true_flag_qa_exposed':0,'predicate_delta':{'before':old,'after':'AND f.is_qa IS FALSE'},'reference_functions_untouched':True},indent=2))
lat=[]
for i in range(30):
 service,path,body=[('auth','/health',None),('rest','/parking_facilities?select=id&limit=1',None),('rest','/rpc/pf_get_catalog_availability',params)][i%3]
 start=time.monotonic();code,result=lab.api(service,path,body)
 lat.append({'request':i+1,'service':service,'path':path,'http_status':code,'ms':round((time.monotonic()-start)*1000,2),'retries':0,'dns_errors':0});assert code==200
(H/'evidence/network-30.json').write_text(json.dumps(lat,indent=2));print('C04 byte/ACL equivalence PASS; QA leak reproduced/fixed; 30 direct requests PASS, zero retries')
