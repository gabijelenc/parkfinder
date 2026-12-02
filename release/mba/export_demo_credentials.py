"""Export only VERIFIED demo credentials to an owner-only file; no infrastructure keys."""
from pathlib import Path
import argparse,json,os,urllib.parse
H=Path(__file__).resolve().parent
p=argparse.ArgumentParser();p.add_argument('--journal',type=Path,required=True);p.add_argument('--verified-logins',type=Path,required=True);p.add_argument('--url',required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
u=urllib.parse.urlsplit(a.url)
if u.scheme!='https' or u.username or u.password or u.query or u.fragment or not u.hostname:raise SystemExit('VERIFIED_PUBLIC_HTTPS_URL_REQUIRED')
team=json.loads((H/'accounts.public.json').read_text())['accounts'];journal=json.loads(a.journal.read_text())['users'];verified=json.loads(a.verified_logins.read_text())
if verified.get('result')!='PASS' or verified.get('accounts_verified')!=6:raise SystemExit('SIX_ACTUAL_LOGINS_AND_ROLE_CHECKS_REQUIRED; no credential file generated')
result=['# ParkFinder — Accesos privados de demostración MBA','',f'URL: {a.url}','', 'Uso académico. Correo no verificado; recuperación por correo no operativa. Contactar al administrador que compartió estos accesos. No enviar contraseñas por chat.','']
for row in team:
 v=journal.get(row['email']);check=next((x for x in verified.get('users',[]) if x.get('email')==row['email']),None)
 if not v or v.get('status')!='created_confirmed' or not check or not check.get('login_ok') or check.get('role')!=row['role'] or check.get('id')!=v.get('id'):raise SystemExit('ACCOUNT_CREATION_OR_ROLE_PROOF_MISSING; no credential file generated')
 password=v['password']
 if any(c in password for c in '\r\n`'):raise SystemExit('UNEXPECTED_PASSWORD_ENCODING')
 result+=['## '+row['username'],'', 'Correo: '+row['email'],'Contraseña inicial: `'+password+'`','Rol: '+row['role'],'Instalaciones asignadas: '+(', '.join(row.get('facility_ids',[])) or 'No aplica: conductor'), '']
result+=['Ingresar con correo y contraseña. Registrar un vehículo antes de reservar. Para ver una reserva compartida, usar el operador asignado en /operator-panel/. La credencial manual se copia desde Mis reservas. EV/lavado son simulaciones locales por usuario/navegador, no órdenes compartidas entre dispositivos ni cobros reales. Mercado Pago diferido.','', 'Archivo exclusivo del propietario. Compartir individualmente cada cuenta; no publicar este archivo.']
a.output.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
fd=os.open(a.output,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'w') as f:f.write('\n'.join(result)+'\n')
print('Verified six-user private credential file created; no passwords or keys printed')
