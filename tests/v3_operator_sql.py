import os
import httpx, subprocess, concurrent.futures, uuid, json
from datetime import datetime, timezone, timedelta

base = os.environ.get("PF_V3_BASE", "http://127.0.0.1:3207")


def post(path, data):
    r = httpx.post(base + path, json=data, timeout=20)
    r.raise_for_status()
    return r.json()


def sql(q):
    return subprocess.check_output(
        [
            "docker",
            "exec",
            (os.environ.get("PF_LOCAL_PREFIX", "pf-v3-uat")+"-pg"),
            "psql",
            "-XAtq",
            "-U",
            "postgres",
            "-d",
            os.environ.get("PF_LOCAL_DB", "parkfinder"),
            "-c",
            q,
        ],
        text=True,
    ).strip()


u = post(
    "/__mock_sb__/signin", dict(email="driver@example.invalid", password="academic")
)["data"]["user"]["id"]
v = sql(f"select id from vehicles where user_id='{u}' limit 1")
f = sql("select id from parking_facilities where slug='garage-obelisco'")
s = datetime.now(timezone.utc) + timedelta(days=3)


def rpc(fn, args):
    data = post("/__mock_sb__/rpc", dict(uid=u, fn=fn, args=args))
    assert not data.get("error"), data
    return data["data"]


h = rpc(
    "pf_create_booking_hold",
    dict(
        p_facility_id=f,
        p_vehicle_id=v,
        p_starts_at=s.isoformat(),
        p_ends_at=(s + timedelta(hours=2)).isoformat(),
        p_payment_method="pay_at_garage",
        p_idempotency_key=str(uuid.uuid4()),
    ),
)
assert h["ok"], h
bid = h["booking"]["id"]
assert rpc(
    "pf_confirm_booking_demo", dict(p_booking_id=bid, p_payment_method="pay_at_garage")
)["ok"]


def transition(actor, status):
    return post("/demo/operator", dict(actor=actor, bookingId=bid, status=status))


assert transition("op-recoleta", "checked_in")["code"] == "FOREIGN_FACILITY"
assert transition("op-obelisco", "completed")["code"] == "INVALID_STATE_TRANSITION"
print("PASS OP-SQL01 foreign facility and checkout before checkin rejected")
for status, event in [("checked_in", "checked_in"), ("completed", "completed")]:
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        r = list(pool.map(lambda _: transition("op-obelisco", status), range(2)))
    assert sorted(x["code"] for x in r) == ["IDEMPOTENT_REPLAY", "OK"], r
    assert (
        sql(
            f"select count(*) from booking_events where booking_id='{bid}' and event_type='{event}'"
        )
        == "1"
    )
    assert (
        sql(
            f"select count(*) from audit_logs where entity_id='{bid}' and action='academic.operator.{status}'"
        )
        == "1"
    )
    print(
        "PASS OP-SQL-"
        + status
        + " 2 requests, one transition and one replay, one event/audit"
    )
assert (
    sql(
        f"select count(*) from booking_access_tokens where booking_id='{bid}' and revoked_at is null"
    )
    == "0"
)
assert (
    sql(
        "select has_function_privilege('anon','pf_academic_operator_transition(uuid,text)','execute')"
    )
    == "f"
)
print("PASS OP-SQL04 QR revoked on completed; anon has no execute")
