"""Deterministic data generator; Python standard library only, no network or DB."""
import csv
import hashlib
import json
import math
import random
import unicodedata
import uuid
from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VERSION = 'caba-demo-60-v1'
NAMESPACE = uuid.UUID('f4e3304c-27f1-5b8b-82f0-d9eca458a99b')
ANCHOR = '2026-12-07T12:00:00-03:00'
END = '2026-12-07T14:00:00-03:00'
CREATED = '2026-11-30T12:00:00-03:00'


def uid(key):
    return str(uuid.uuid5(NAMESPACE, key))


def polygons(geo):
    return [geo['coordinates']] if geo['type'] == 'Polygon' else geo['coordinates']


def in_ring(x, y, ring):
    inside = False
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if (a[1] > y) != (b[1] > y):
            cross = (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]
            if x < cross:
                inside = not inside
    return inside


def contains(geo, x, y):
    return any(in_ring(x, y, p[0]) and not any(in_ring(x, y, r) for r in p[1:]) for p in polygons(geo))


def distance_to_border(geo, x, y):
    # Approximate local metres, used only to avoid boundary points (not geocoding).
    best = float('inf')
    for poly in polygons(geo):
        for ring in poly:
            for a, b in zip(ring, ring[1:] + ring[:1]):
                ax, ay = (a[0] - x) * 91500, (a[1] - y) * 111000
                bx, by = (b[0] - x) * 91500, (b[1] - y) * 111000
                dx, dy = bx - ax, by - ay
                den = dx * dx + dy * dy
                t = min(1, max(0, -(ax * dx + ay * dy) / den)) if den else 0
                best = min(best, math.hypot(ax + t * dx, ay + t * dy))
    return best


def point_in(barrio, comuna, seed, previous):
    points = [p for poly in polygons(barrio) for p in poly[0]]
    xmin, xmax = min(p[0] for p in points), max(p[0] for p in points)
    ymin, ymax = min(p[1] for p in points), max(p[1] for p in points)
    rng = random.Random(seed)
    for _ in range(2000):
        x, y = round(rng.uniform(xmin, xmax), 7), round(rng.uniform(ymin, ymax), 7)
        if (contains(barrio, x, y) and contains(comuna, x, y)
                and distance_to_border(barrio, x, y) >= 100
                and all(math.hypot((x-a)*91500, (y-b)*111000) > 250 for a,b in previous)):
            return x, y
    raise ValueError('Cannot find an interior point with 100m margin')


def slugify(s):
    return ''.join(c for c in unicodedata.normalize('NFKD', s) if not unicodedata.combining(c)).lower().replace('.', '').replace(' ', '-')


def build():
    barrios = json.loads((ROOT/'reference/barrios.geojson').read_text())['features']
    comunas = {f['properties']['comuna']: f['geometry'] for f in json.loads((ROOT/'reference/comunas.geojson').read_text())['features']}
    assert len(barrios) == 48 and set(comunas) == set(range(1,16))
    barrios = sorted(barrios, key=lambda f: f['properties']['nombre'])
    extras = ['Palermo','Belgrano','Caballito','Flores','Villa Urquiza','Villa Devoto','Barracas','Villa Lugano','Balvanera','Retiro','Recoleta','Puerto Madero']
    by_name = {f['properties']['nombre']: f for f in barrios}
    selection = barrios + [by_name[n] for n in extras]
    names = ['Ámbar','Brisa','Cobalto','Dársena','Estela','Faro','Glicina','Horizonte','Índigo','Jade','Lumbre','Mosaico']
    facilities = []
    previous = []
    for i, f in enumerate(selection):
        n = i+1
        p = f['properties']
        barrio, comuna = p['nombre'], p['comuna']
        x, y = point_in(f['geometry'], comunas[comuna], 2917+n, previous)
        previous.append((x,y))
        profile = ['economic','standard','premium'][i%3]
        capacity = [24,36,48,60,72,96,120][(i*3)%7]
        rate = [1800,3700,6900][i%3] + (i//3%5)*200
        kind = ['empty','low','medium','high','near_full','full'][(i//3 + i%3*2)%6]
        occupied = {'empty':0,'low':max(1,capacity//10),'medium':capacity//2,'high':capacity*4//5,'near_full':capacity-1,'full':capacity}[kind]
        height = [1.85,2.25,2.8][(i//3)%3]
        hours = ['24h','06-22','08-20'][i//3%3]
        vehicles = ['motorcycle','car'] + (['suv'] if height>=2.25 else []) + (['van'] if height>=2.8 else [])
        fid = uid('facility:'+str(n))
        slots=[]
        for s in range(1,capacity+1):
            key=f'{n}:{s}'
            slot={'id':uid('space:'+key),'label':f'CABA-{s:03}','occupied':s<=occupied,'accessible':profile!='economic' and s<=max(1,capacity//20)}
            if slot['occupied']:
                for what in ['vehicle','booking','payment','booking_event','payment_event','audit']:
                    slot[what+'_id']=uid(what+':'+key)
                slot['plate']=f'DEMO-{n:02}-{s:03}'
                slot['booking_code']=f'CABA60-{n:02}-{s:03}'
            slots.append(slot)
        facilities.append(dict(id=fid,slug=f'caba-demo-{n:02}-{slugify(barrio)}',name=f'Demo {names[i%12]} {n:02} · {barrio}',address=f'Ubicación sintética CABA-{n:02} · {barrio} · Comuna {comuna}',barrio=barrio,comuna=comuna,latitude=y,longitude=x,profile=profile,capacity=capacity,occupied=occupied,available=capacity-occupied,occupancy_case=kind,rate=rate,max_height=height,hours=hours,covered=profile!='economic',cctv=i%5!=0,accessible=profile!='economic',vehicles=vehicles,services=[],ev_charging=False,valet=False,spaces=slots))
    # One service facility per comuna, balanced across economic/standard/premium.
    # Deterministic search; no existing facility or application contract is rewritten.
    counts={p:0 for p in ['economic','standard','premium']}
    selected=[]
    def choose(comuna):
        if comuna==16: return all(n==5 for n in counts.values())
        for f in sorted([f for f in facilities if f['comuna']==comuna and f['available']>0],key=lambda f:f['id']):
            if counts[f['profile']]>=5: continue
            selected.append(f);counts[f['profile']]+=1
            if choose(comuna+1):return True
            counts[f['profile']]-=1;selected.pop()
        return False
    assert choose(1)
    codes_by_profile={'economic':['exterior_wash'],'standard':['exterior_wash','interior_vacuum'],'premium':['exterior_wash','interior_vacuum','full_wash']}
    offers={};chargers=[]
    eligible_ev=[f for f in selected if f['max_height']>=2.25]
    assert len(eligible_ev)>=5
    for f in selected:
        f['services']=codes_by_profile[f['profile']]
        f['ev_charging']=f in eligible_ev[:5]
        offers[f['slug']]=[]
        for code in f['services']:
            base,duration,buffer={'exterior_wash':(6500,35,10),'interior_vacuum':(5500,30,10),'full_wash':(11000,70,15)}[code]
            offers[f['slug']].append(dict(id=uid(f"service:{f['id']}:{code}"),facilityUuid=f['id'],serviceCode=code,enabled=True,priceArs=base+['economic','standard','premium'].index(f['profile'])*900,durationMin=duration,bufferMin=buffer,totalSlots=2,usedSlots=0))
        if f['ev_charging']:
            f['spaces'][0]['ev_charging']=True
            chargers.append(dict(id=uid('charger:'+f['id']),facilityId=f['slug'],facilityUuid=f['id'],spaceUuid=f['spaces'][0]['id'],linkedBayLabel=f['spaces'][0]['label'],connectorType='type2',currentType='AC',nominalKw=7.4,pricePerKwhArs=420,sessionFeeArs=500,maxHeightM=f['max_height'],supportedVehicleTypes=[t for t in f['vehicles'] if t!='motorcycle'],operationalStatus='available',outOfServiceReason=None))
    service_fixture=dict(version=VERSION,facilities=[dict(id=f['slug'],parkingFacilityUuid=f['id'],slug=f['slug'],canonicalGarageId=f['slug'],name=f['name'],address=f['address'],baseHourlyRateArs=f['rate'],totalParkingSpaces=f['capacity']) for f in facilities],facilityOfferings=offers,chargers=chargers,linkedServiceSlugs=[f['slug'] for f in selected])
    (ROOT/'services.json').write_text(json.dumps(service_fixture,ensure_ascii=False,indent=2)+'\n')
    (ROOT/'services-bootstrap.js').write_text((ROOT/'services-bootstrap.template.js').read_text().replace('/*SERVICES_JSON*/',json.dumps(service_fixture,ensure_ascii=False,separators=(',',':'))))
    hours_rows=[]
    for f in facilities:
        for day in range(7):
            hours_rows.append(dict(id=uid(f"hours:{f['id']}:{day}"),facility_id=f['id'],day_of_week=day,opening_time=None if f['hours']=='24h' else f['hours'][:2]+':00',closing_time=None if f['hours']=='24h' else f['hours'][-2:]+':00',is_24_hours=f['hours']=='24h'))
    data=dict(operating_hours=hours_rows,version=VERSION,namespace=str(NAMESPACE),anchor=ANCHOR,end=END,created_at=CREATED,owner_id=uid('occupancy-owner'),owner_email='caba-occupancy@example.invalid',facilities=facilities)
    (ROOT/'catalog.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
    fields=['id','slug','name','barrio','comuna','profile','latitude','longitude','capacity','occupied','available','occupancy_case','rate','max_height','hours','services','ev_charging']
    with (ROOT/'catalog.csv').open('w',newline='',encoding='utf-8-sig') as stream:
        writer=csv.DictWriter(stream,fieldnames=fields,extrasaction='ignore',lineterminator='\n');writer.writeheader();writer.writerows(facilities)
    template=(ROOT/'seed.template.sql').read_text()
    (ROOT/'seed.sql').write_text(template.replace('/*CATALOG_JSON*/',json.dumps(data,ensure_ascii=False,separators=(',',':'))))
    source=[]
    for name in ['barrios','comunas']:
        meta=json.loads((ROOT/f'reference/{name}-metadata.json').read_text())['result']
        res=next(r for r in meta['resources'] if 'GeoJSON' in r['name'])
        source.append(dict(dataset=f'https://data.buenosaires.gob.ar/dataset/{name}',api=f'https://data.buenosaires.gob.ar/api/3/action/package_show?id={name}',resource=res['url'],license=meta.get('license_id'),retrieved='2026-11-30',sha256=hashlib.sha256((ROOT/f'reference/{name}.geojson').read_bytes()).hexdigest()))
    (ROOT/'provenance.json').write_text(json.dumps(source,indent=2)+'\n')
    print(json.dumps(dict(facilities=len(facilities),barrios=len({f['barrio'] for f in facilities}),comunas=len({f['comuna'] for f in facilities}),spaces=sum(f['capacity'] for f in facilities),occupied=sum(f['occupied'] for f in facilities),profiles=dict(Counter(f['profile'] for f in facilities))),indent=2))

if __name__=='__main__':
    build()
