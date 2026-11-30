"""Execute supplied script unchanged in dedicated disposable secondary database."""
import json,hashlib
import lab
from snapshot import snapshot
from verify_sources import digest
p=lab.HERE/'inputs/technical-plan'
assert (lab.HERE/'evidence/technical-source-verified.json').is_file(),'SOURCE_GATE_MISSING'
name='parkfinder_caba_demo'
lab.docker('exec',lab.PG,'createdb','-U','postgres',name)
dump=lab.docker('exec',lab.PG,'pg_dump','-U','postgres','-d',lab.DB).stdout
lab.docker('exec','-i',lab.PG,'psql','-Xq','-U','postgres','-d',name,'-v','ON_ERROR_STOP=1',body=dump)
before=snapshot(name)
cmd=['exec','-i',lab.PG,'psql','-XqAt','-U','postgres','-d',name,'-v','ON_ERROR_STOP=1']
r=lab.docker(*cmd,body="SET parkfinder.synthetic_lab='caba-demo-60-v1';\n"+(p/'02_catalog_rehearsal_local.sql').read_text())
after=snapshot(name)
(lab.HERE/'evidence/supplied-rehearsal.log').write_text(r.stdout+'\n'+r.stderr)
report={'script_sha256':digest((p/'02_catalog_rehearsal_local.sql').read_bytes()),'database':name,'container':lab.PG,'command':'docker exec -i <new-lab-pg> psql -XqAt -U postgres -d parkfinder_caba_demo -v ON_ERROR_STOP=1','session_precondition':'parkfinder.synthetic_lab=caba-demo-60-v1','same_all_public_auth_rows':before==after,'before':before,'after':after}
(lab.HERE/'evidence/supplied-rehearsal.json').write_text(json.dumps(report,indent=2))
assert before==after,'ROLLBACK_STATE_MISMATCH'
print('SUPPLIED_REHEARSAL_ROLLBACK PASS; unchanged script; exact public/Auth rows and schema/ACL')
