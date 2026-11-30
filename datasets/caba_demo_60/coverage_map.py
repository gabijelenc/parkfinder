from pathlib import Path
import json,html
p=Path(__file__).resolve().parent
fs=json.loads((p/'catalog.json').read_text())['facilities'];bs=json.loads((p/'reference/barrios.geojson').read_text())['features']
points=[pt for f in bs for ring in f['geometry']['coordinates'] for pt in ring]
x0=min(pt[0] for pt in points);x1=max(pt[0] for pt in points);y0=min(pt[1] for pt in points);y1=max(pt[1] for pt in points)
def xy(pt):return (40+(pt[0]-x0)/(x1-x0)*760,85+(y1-pt[1])/(y1-y0)*730)
s=['<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="880" viewBox="0 0 1000 880" role="img" aria-label="60 synthetic anchors in 48 official CABA barrios and 15 comunas"><rect width="1000" height="880" fill="#f8fafc"/><style>text{font-family:Arial,sans-serif;fill:#172b3d}</style><text x="35" y="35" font-size="25" font-weight="bold">ParkFinder · Synthetic CABA dataset</text><text x="35" y="60" font-size="15">60 additions · 48 barrios · 15 comunas · geographic demo anchors only</text>']
for f in bs:
 parts=[]
 for ring in f['geometry']['coordinates']:
  parts.append('M'+' L'.join(f'{xy(pt)[0]:.2f},{xy(pt)[1]:.2f}' for pt in ring)+' Z')
 s.append('<path d="'+' '.join(parts)+'" fill="#e5edf3" fill-rule="evenodd" stroke="#94a3b8" stroke-width="1"/>')
colors={'economic':'#00856c','standard':'#2058b0','premium':'#9c3b70'}
for i,f in enumerate(fs):
 x,y=xy((f['longitude'],f['latitude']))
 s.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="6" fill="{colors[f["profile"]]}" stroke="white"><title>{html.escape(f["name"])}; Comuna {f["comuna"]}</title></circle><text x="{x+7:.2f}" y="{y-6:.2f}" font-size="10">{i+1:02}</text>')
for i,(k,c) in enumerate(colors.items()):
 s.append(f'<circle cx="850" cy="{140+i*35}" r="7" fill="{c}"/><text x="865" y="{145+i*35}" font-size="14">{k} (20)</text>')
s.extend(['<text x="35" y="845" font-size="12">Source: GCBA · Buenos Aires Data, Barrios / Comunas, CC-BY-2.5-AR. Retrieved 2026-11-30.</text><text x="35" y="865" font-size="12">Fictitious facilities; no real street access or physical parking location is asserted. Not an application change.</text></svg>'])
(p/'coverage-map.svg').write_text(''.join(s))
