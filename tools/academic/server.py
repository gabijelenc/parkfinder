"""Loopback-only academic server: simulated identity, actual local PostgREST."""

import sys, os, json, uuid, subprocess, threading, http.server, importlib.util
from pathlib import Path
from urllib.parse import quote, unquote

sys.path.insert(0, str(Path(__file__).parent))
from local_db import psql, rpc, token, request, BackendUnavailable

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location(
    "suite", ROOT / "tests/e2e_sprint02c_acceptance.py"
)
suite = importlib.util.module_from_spec(spec)
spec.loader.exec_module(suite)
ALLOWED_TABLES = {
    "profiles",
    "user_roles",
    "vehicles",
    "favorite_garages",
    "favorite_destinations",
    "notification_preferences",
    "notifications",
}


def literal(s):
    return "'" + str(s).replace("'", "''") + "'"


def ensure_user(email, password, name="Academic Driver"):
    u = suite.BACKEND.ensure_user(email, password, name)
    existing = psql("SELECT id FROM auth.users WHERE email=" + literal(email))
    if existing:
        u["id"] = existing
    psql(
        f"INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES({literal(u['id'])},{literal(email)},'{{}}') ON CONFLICT(id) DO NOTHING;"
    )
    return u


driver = ensure_user("driver@example.invalid", "academic")
op_ids = {}
for key, slug in [
    ("op-obelisco", "garage-obelisco"),
    ("op-recoleta", "garage-recoleta"),
]:
    u = ensure_user(key + "@example.invalid", "academic", key)
    op_ids[key] = u["id"]
    psql(
        f"INSERT INTO user_roles(user_id,role) VALUES('{u['id']}','operator') ON CONFLICT DO NOTHING; INSERT INTO operator_assignments(user_id,facility_id) SELECT '{u['id']}',id FROM parking_facilities WHERE slug='{slug}' ON CONFLICT DO NOTHING;"
    )
psql(
    f"INSERT INTO vehicles(user_id,plate,make,model,vehicle_type,height_m,is_default) SELECT '{driver['id']}','QA 303 PF','QA','Car','car',1.45,true WHERE NOT EXISTS(SELECT FROM vehicles WHERE user_id='{driver['id']}');"
)


def rest(table, body, uid):
    query = "?select=*"
    if table == "favorite_garages":
        query = "?select=facility_id,parking_facilities(slug)"
    if body.get("id"):
        query += "&id=eq." + quote(str(body["id"]), safe="")
    if body.get("facility_id"):
        query += "&facility_id=eq." + quote(str(body["facility_id"]), safe="")
    if body.get("label"):
        query += "&label=ilike." + quote(str(body["label"]), safe="")
    method = {
        "select": "GET",
        "insert": "POST",
        "upsert": "POST",
        "update": "PATCH",
        "delete": "DELETE",
    }[body["op"]]
    row = body.get("row") or body.get("patch")
    code, data = request(table+query,method=method,payload=row if method in ("POST","PATCH") else None,owner=uid,prefer="return=representation,resolution=merge-duplicates")
    if code >= 300:
        return {"data": None, "error": data}

    if table == "profiles" or method in ("POST", "PATCH"):
        data = data[0] if isinstance(data, list) and data else data
    return {"data": data, "error": None}


class Handler(suite.TestHttpHandler):
    def end_headers(self):
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'",
        )
        super().end_headers()

    def _get(self):
        path = unquote(self.path.split("?")[0])
        if path == "/favicon.ico":
            self.send_response(204);self.end_headers();return
        if path == "/demo/bookings":
            code, data = rpc("pf_get_my_bookings", {}, driver["id"])
            self._send_json(code, data)
            return
        public = {
            "/",
            "/index.html",
            "/styles.css",
            "/supabase-client.js",
            "/core-booking.js",
            "/sprint2c-app.js",
            "/urban-minimal.css",
            "/urban-minimal.js",
            "/academic-session.js",
            "/integration.css",
            "/integration-bridge.js",
            "/integration-preferences.js",
            "/runtime-policy.js",
            "/runtime-config.js",
            "/runtime-mode.js",
            "/online-module.js",
            "/online-module.css",
            "/favicon.ico",
        }
        module = path.startswith(
            ("/operator-panel/", "/addons-module/", "/vendor/", "/assets/")
        )
        if ".." in path or (
            path not in public
            and not (
                module
                and (
                    path.endswith((".js", ".css", ".svg", ".html"))
                    or path.endswith("/")
                )
            )
        ):
            self.send_error(404)
            return
        return super().do_GET()

    def _post(self):
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length) or b"{}")
        uid = body.get("uid")
        known = {u["id"] for u in suite.BACKEND.users.values()}
        if self.path == "/demo/parking-cancel":
            code, result = rpc(
                "pf_cancel_booking",
                {
                    "p_booking_id": body["bookingId"],
                    "p_reason": "academic_linked_services",
                },
                driver["id"],
            )
            self._send_json(code, result)
            return
        if self.path == "/demo/operator":
            actor = op_ids.get(body.get("actor"))
            code, result = rpc(
                "pf_academic_operator_transition",
                {"p_booking_id": body["bookingId"], "p_status": body["status"]},
                actor,
            )
            self._send_json(code, result)
            return
        if self.path == "/__mock_sb__/rpc":
            if uid and uid not in known:
                self._send_json(
                    403, {"error": {"message": "Unknown synthetic identity"}}
                )
                return
            code, result = rpc(body["fn"], body.get("args", {}), uid)
            self._send_json(
                200,
                {
                    "data": result if code == 200 else None,
                    "error": None if code == 200 else result,
                },
            )
            return
        if self.path == "/__mock_sb__/table":
            if uid not in known or body["table"] not in ALLOWED_TABLES:
                self._send_json(403, {"error": {"message": "Forbidden"}})
                return
            self._send_json(200, rest(body["table"], body, uid))
            return
        if self.path in ("/__mock_sb__/signin", "/__mock_sb__/signup"):
            email = body["email"].lower()
            if self.path.endswith("signup"):
                u = ensure_user(email, body["password"], body.get("fullName", ""))
            else:
                u = suite.BACKEND.users.get(email)
            if not u or u["password"] != body["password"]:
                self._send_json(
                    200,
                    {"error": {"message": "Invalid synthetic credentials"}, "data": {}},
                )
                return
            session = {"user": {"id": u["id"], "email": u["email"]}}
            self._send_json(
                200,
                {"data": {"user": session["user"], "session": session}, "error": None},
            )
            return
        self.send_error(404)

    def _dispatch(self, handler):
        try:
            handler()
        except (BrokenPipeError, ConnectionResetError):
            pass  # Browser navigation aborted an otherwise valid local response.
        except BackendUnavailable:
            error={"ok":False,"code":"LOCAL_BACKEND_UNAVAILABLE","retryable":True,"message":"Local backend unavailable; retry explicitly."}
            if self.path.startswith("/__mock_sb__/"):
                error={"data":None,"error":error}
            self._send_json(503,error)
        except (ValueError,KeyError):
            self._send_json(400,{"ok":False,"code":"INVALID_LOCAL_REQUEST"})

    def do_GET(self):
        self._dispatch(self._get)

    def do_POST(self):
        self._dispatch(self._post)

    def __init__(self, *a, **kw):
        http.server.SimpleHTTPRequestHandler.__init__(
            self, *a, directory=str(ROOT), **kw
        )


if __name__ == "__main__":
    server = http.server.ThreadingHTTPServer(
        ("127.0.0.1", int(os.getenv("PF_V3_PORT", "3207"))), Handler
    )
    print(
        "Academic demo at http://127.0.0.1:"
        + str(server.server_port)
        + " — synthetic sign-in driver@example.invalid / academic",
        flush=True,
    )
    server.serve_forever()
