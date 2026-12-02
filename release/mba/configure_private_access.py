"""Run ONLY in the owner's private terminal in this Codex Cloud machine, never via chat."""
import getpass,json,os,tempfile,base64
from pathlib import Path
P=Path('/workspace/work/parkfinder-owner-private')
if P.is_symlink():raise SystemExit('PRIVATE_DIRECTORY_MUST_NOT_BE_A_SYMLINK')
P.mkdir(parents=True,exist_ok=True,mode=0o700);P.chmod(0o700)
if P.stat().st_uid!=os.getuid():raise SystemExit('PRIVATE_DIRECTORY_OWNER_MISMATCH')
values={}
values['SUPABASE_SECRET_KEY']=getpass.getpass('Supabase secret/service_role key (hidden): ').strip()
values['CLOUDFLARE_API_TOKEN']=getpass.getpass('Cloudflare token, Pages Edit only (hidden): ').strip()
values['CLOUDFLARE_ACCOUNT_ID']=getpass.getpass('Cloudflare account ID (hidden): ').strip()
if not values['SUPABASE_SECRET_KEY'].startswith(('sb_secret_','eyJ')):raise SystemExit('SUPABASE_ADMIN_KEY_REQUIRED; nothing saved')
if values['SUPABASE_SECRET_KEY'].startswith('eyJ'):
 try:role=json.loads(base64.urlsafe_b64decode(values['SUPABASE_SECRET_KEY'].split('.')[1]+'==')).get('role')
 except Exception:raise SystemExit('INVALID_ADMIN_KEY; nothing saved')
 if role!='service_role':raise SystemExit('SERVICE_ROLE_KEY_REQUIRED; the public anon key cannot provision users; nothing saved')
if len(values['CLOUDFLARE_ACCOUNT_ID'])!=32 or any(c not in '0123456789abcdefABCDEF' for c in values['CLOUDFLARE_ACCOUNT_ID']):raise SystemExit('CLOUDFLARE_ACCOUNT_ID_MUST_BE_32_HEX_CHARACTERS; nothing saved')
if not values['CLOUDFLARE_API_TOKEN']:raise SystemExit('CLOUDFLARE_TOKEN_REQUIRED; nothing saved')
with tempfile.NamedTemporaryFile('w',dir=P,delete=False,encoding='utf-8') as f:
 os.chmod(f.name,0o600);json.dump(values,f);f.flush();os.fsync(f.fileno());name=f.name
os.replace(name,P/'infrastructure.private.json')
print('Private configuration saved outside Git/public artifacts with owner-only permissions. No credential values printed. Return to the chat and say configuration is ready.')
