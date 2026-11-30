"""Canonical per-row SHA256; does not export raw Auth data or credentials."""
import hashlib,json
import lab
def snapshot(db=None):
 def sql(s):
  if db:return lab.docker('exec','-i',lab.PG,'psql','-XqAt','-U','postgres','-d',db,'-v','ON_ERROR_STOP=1',body=s).stdout
  return lab.sql(s).stdout
 tables=sql("SELECT schemaname||'.'||tablename FROM pg_tables WHERE schemaname IN ('public','auth') ORDER BY 1;").splitlines()
 result={}
 for t in tables:
  # No row data leaves PostgreSQL. Hash multiset detects every value, including timestamps.
  hashes=sql(f"SELECT encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') FROM {t} t ORDER BY 1;").splitlines()
  result[t]={'count':len(hashes),'sha256':hashlib.sha256('\n'.join(hashes).encode()).hexdigest(),'row_hashes':hashes}
 ddl=lab.docker('exec',lab.PG,'pg_dump','-U','postgres','-d',db or lab.DB,'--schema-only','--schema=public','--schema=auth').stdout
 # pg_dump 17 random restrict keys are dump framing, not schema changes.
 ddl='\n'.join(l for l in ddl.splitlines() if not l.startswith(('\\restrict','\\unrestrict')))
 roles=sql("SELECT rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls FROM pg_roles ORDER BY rolname;")
 result['__schema_acl__']={'sha256':hashlib.sha256(ddl.encode()).hexdigest()}
 result['__roles__']={'sha256':hashlib.sha256(roles.encode()).hexdigest()}
 return result
if __name__=='__main__':print(json.dumps(snapshot(),indent=2))
