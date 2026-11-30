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

db = "pf-v3-academic-pg"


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
            "parkfinder",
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
    headers = ["-H", "Authorization: Bearer " + token(owner)] if owner else []
    out = subprocess.run(
        [
            "docker",
            "exec",
            "pf-v3-academic-http",
            "curl",
            "--noproxy",
            "*",
            "-sS",
            "--max-time",
            "12",
            "-w",
            "\n%{http_code}",
            "-H",
            "Content-Type: application/json",
            *headers,
            "--data-binary",
            json.dumps(args or {}),
            "http://pf-v3-academic-rest:3000/rpc/" + fn,
        ],
        text=True,
        capture_output=True,
        check=True,
    ).stdout
    raw, code = out.rsplit("\n", 1)
    return int(code), json.loads(raw)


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
