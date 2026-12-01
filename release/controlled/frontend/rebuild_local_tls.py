from pathlib import Path
import os,sys,subprocess,shutil
H=Path(__file__).resolve().parents[1];R=H.parents[1];path=str(H/'frontend/local_tls_gateway.py')
sys.path.insert(0,str(R/'consolidation/sprint_02c2'));import lab
if not lab.PREFIX.startswith('pf-s02c3-release-'):raise SystemExit('DEDICATED_RELEASE_LAB_REQUIRED')
lab.service_ip('pg');lab.sql(lab.session()+'SELECT pf_consolidation.assert_lab();')
import socket
for port in (3443,3444):
 probe=socket.socket()
 try:probe.bind(('127.0.0.1',port))
 except OSError:raise SystemExit('STOP_OWN_FOREGROUND_GATEWAY_FIRST')
 finally:probe.close()
sys.path.insert(0,str(R/'consolidation/sprint_02c2'));import lab
sys.path.insert(0,str(H/'frontend'));import build
shutil.rmtree(lab.STATE/'public-simulation');cfg={'version':1,'mode':'ONLINE_BETA','deployment':'HOSTED','backendUrl':'https://localhost:3444/api','publishableKey':lab.token('anon',expires=86400)};build.build(lab.STATE/'public-simulation',cfg,'https://localhost:3443',True);print('TLS public app rebuilt after minimal credential-copy correction; CSP hashes regenerated')
