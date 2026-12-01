from pathlib import Path
import os,sys,subprocess,json,hashlib,base64
H=Path(__file__).resolve().parents[1];R=H.parents[1];sys.path.insert(0,str(R/'consolidation/sprint_02c2'));import lab
P=lab.STATE
if not lab.PREFIX.startswith("pf-s02c3-release-"):raise SystemExit("DEDICATED_RELEASE_LAB_REQUIRED")
lab.service_ip("pg");lab.sql(lab.session()+"SELECT pf_consolidation.assert_lab();")
if any((P/n).exists() for n in ("tls-local.key","tls-local.crt","public-simulation")):raise SystemExit("EXISTING_TLS_STATE_REFUSED_USE_REBUILD")
subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-sha256','-nodes','-keyout',str(P/'tls-local.key'),'-out',str(P/'tls-local.crt'),'-days','3','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1'],check=True,capture_output=True)
(P/'tls-local.key').chmod(0o600)
pub=subprocess.run(['openssl','x509','-in',str(P/'tls-local.crt'),'-pubkey','-noout'],check=True,capture_output=True).stdout
der=subprocess.run(['openssl','pkey','-pubin','-outform','DER'],input=pub,check=True,capture_output=True).stdout
spki=base64.b64encode(hashlib.sha256(der).digest()).decode();(P/'tls-spki.txt').write_text(spki)
sys.path.insert(0,str(H/'frontend'));import build
cfg={'version':1,'mode':'ONLINE_BETA','deployment':'HOSTED','backendUrl':'https://localhost:3444/api','publishableKey':lab.token('anon',expires=86400)}
build.build(P/'public-simulation',cfg,'https://localhost:3443',True,False)
(H/'evidence/local-tls.json').write_text(json.dumps({'frontend':'https://localhost:3443','API':'https://localhost:3444/api','TLS':'ephemeral self-signed local certificate, explicitly SPKI-pinned only in local browser tests; not public CA acceptance','public_SPKI_SHA256':spki,'real_backend_contacted':False,'Auth_REST_passthrough':True,'browser_identity_mock':False,'public_anon_compatibility_key':'local PostgreSQL test transport uses public anon JWT; proposed hosted build requires public publishable key; hosted key gateway not certified'},indent=2))
print('TLS native simulation prepared; no secrets printed')
