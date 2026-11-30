import base64
import concurrent.futures
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import hashlib
import hmac
import json
import os
import subprocess
import time
import uuid
import threading
import re

prefix = os.environ.get("PF_LOCAL_PREFIX", "pf-v3-uat")
if not re.fullmatch(r"pf-[a-z0-9-]+", prefix):
    raise ValueError("Invalid isolated lab prefix")
db = prefix + "-pg"
database = os.environ.get("PF_LOCAL_DB", "parkfinder")
if not re.fullmatch(r"parkfinder(?:_[a-z0-9_]+)?", database):
    raise ValueError("Invalid isolated lab database")
rest_host = prefix + "-rest"
_ip_cache = None
_ip_lock = threading.Lock()

class BackendUnavailable(RuntimeError):
    pass

def backend_ip(refresh=False):
    global _ip_cache
    with _ip_lock:
        if refresh or _ip_cache is None or time.monotonic()-_ip_cache[1]>30:
            try:
                info=json.loads(subprocess.run(["docker","inspect",rest_host],capture_output=True,text=True,check=True).stdout)[0]
                ip=info["NetworkSettings"]["Networks"][prefix]["IPAddress"]
                if not ip: raise ValueError("No internal address")
                _ip_cache=(ip,time.monotonic())
            except (subprocess.SubprocessError,ValueError,KeyError):
                raise BackendUnavailable("Local backend not ready") from None
        return _ip_cache[0]


def request(path, method="POST", payload=None, owner=None, prefer=None):
    # Resolve the known internal container without depending on Docker DNS per RPC.
    # Retry only pre-connection failures (6/7): a timed-out write is never replayed.
    for attempt in range(2):
        headers=["-H","Content-Type: application/json"]
        if owner: headers += ["-H","Authorization: Bearer "+token(owner)]
        if prefer: headers += ["-H","Prefer: "+prefer]
        cmd=["docker","exec","-i",prefix+"-http","curl","--noproxy","*","-sS",
             "--connect-timeout","3","--max-time","12","--resolve",rest_host+":3000:"+backend_ip(attempt>0),
             "-X",method,"-w","\n%{http_code}",*headers]
        if payload is not None: cmd += ["--data-binary","@-"]
        result=subprocess.run(cmd+["http://"+rest_host+":3000/"+path],input=json.dumps(payload) if payload is not None else None,capture_output=True,text=True)
        if result.returncode in (6,7) and attempt==0: continue
        if result.returncode: raise BackendUnavailable("Local backend transport unavailable; request was not replayed")
        try:
            raw,code=result.stdout.rsplit("\n",1)
            return int(code),json.loads(raw) if raw else None
        except (ValueError,TypeError):
            raise BackendUnavailable("Invalid local backend response") from None
    raise BackendUnavailable("Local backend unavailable")


def psql(sql):
    return subprocess.run(
        [
            "docker",
            "exec",
            "-i",
            db,
            "psql",
            "-XAtq",
            "-h",
            "/var/run/postgresql",
            "-U",
            "postgres",
            "-d",
            database,
            "-v",
            "ON_ERROR_STOP=1",
        ],
        input=sql,
        text=True,
        check=True,
        capture_output=True,
    ).stdout.strip()


def token(owner):
    def b64(value):
        return base64.urlsafe_b64encode(value).rstrip(b"=")

    header = b64(b'{"alg":"HS256","typ":"JWT"}')
    payload = b64(
        json.dumps(
            {"sub": owner, "role": "authenticated", "exp": int(time.time()) + 600}
        ).encode()
    )
    content = header + b"." + payload
    return (
        content
        + b"."
        + b64(
            hmac.new(
                os.environ["PF_LOCAL_JWT_SECRET"].encode(), content, hashlib.sha256
            ).digest()
        )
    ).decode()


def rpc(fn, args=None, owner=None):
    return request("rpc/"+fn,payload=args or {},owner=owner)


def success(fn, args=None, owner=None):
    code, body = rpc(fn, args, owner)
    assert code == 200 and body["ok"], (fn, code, body)
    return body


def rejected(fn, args, owner, expected):
    code, body = rpc(fn, args, owner)
    assert code == 200 and body.get("ok") is False and body["code"] == expected, (
        fn,
        code,
        body,
    )
    return body


def seed(a, b):
    f = psql("SELECT id FROM public.parking_facilities WHERE slug='qa-cap1-24h'")
    for uid in (a, b):
        psql(
            f"INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ('{uid}','rest-{uid}@example.invalid','{{}}');"
        )
    v = psql(
        f"""
        INSERT INTO public.vehicles(user_id,plate,make,model,vehicle_type,height_m,is_default)
        VALUES ('{a}','API 123','Test','Car','car',1.45,true) RETURNING id;
    """
    )

    return f, v


def hold(start, method, a, f, v):
    result = success(
        "pf_create_booking_hold",
        {
            "p_facility_id": f,
            "p_vehicle_id": v,
            "p_starts_at": start.isoformat(),
            "p_ends_at": (start + timedelta(hours=1)).isoformat(),
            "p_payment_method": method,
            "p_idempotency_key": str(uuid.uuid4()),
        },
        a,
    )
    bid = result["booking"]["id"]
    success(
        "pf_confirm_booking_demo", {"p_booking_id": bid, "p_payment_method": method}, a
    )
    return bid
