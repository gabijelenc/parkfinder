"""Offline operator data for existing adapters; no new operation or permission type."""
import json,uuid
from pathlib import Path
HERE=Path(__file__).resolve().parent

def build():
    data=json.loads((HERE/'catalog.json').read_text());namespace=uuid.UUID(data['namespace'])
    rows=[]
    for n,f in enumerate(data['facilities'],1):
        uid=str(uuid.uuid5(namespace,'operator:'+f['id']))
        key=f'caba-op-{n:02}'
        rows.append(dict(key=key,user_id=uid,id=uid,email=key+'@example.invalid',fullName=f'Operador sintético CABA-{n:02}',role='operator',assignedFacilityIds=[f['slug']],activeFacilityId=f['slug'],simulatedAuth=True,facilityUuid=f['id'],facility=dict(id=f['slug'],slug=f['slug'],name=f['name'],totalCapacity=f['capacity'])))
    fixture=dict(version='caba-on-62c1c2d-v1',operators=rows)
    (HERE/'operator-fixtures.json').write_text(json.dumps(fixture,ensure_ascii=False,indent=2)+'\n')
    (HERE/'operator-bootstrap.js').write_text((HERE/'operator-bootstrap.template.js').read_text().replace('/*OPERATOR_JSON*/',json.dumps(fixture,ensure_ascii=False,separators=(',',':'))))
    return fixture

if __name__=='__main__':build()
