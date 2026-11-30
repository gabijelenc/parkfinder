# CABA integrated candidate — final catalog acceptance pending

The application base 62c1c2d has Antigravity academic GO; it is preserved as fallback. This separate candidate adds the b91e1d0 catalog and local fixture bindings, without restoring earlier application code. Its own final focused acceptance remains pending.

For the **integrated 71-facility / 4629-space lab**, use:

    python datasets/caba_demo_60/lab.py init
    PF_CABA_EVIDENCE=work/caba-evidence python datasets/caba_demo_60/validate.py
    python datasets/caba_demo_60/lab.py serve

Open **http://127.0.0.1:3217**. Prefix **pf-v3-caba-final**, DB **parkfinder_caba_demo**. Read `datasets/caba_demo_60/README.md` and `02_trabajo/sprint_03_caba_final/REPORT.md`. The catalog's reference occupancy is 2026-12-07 12:00–14:00 Buenos Aires. EV remains OFF by default, Mercado Pago disabled/deferred.

Ctrl+C the integrated server; `python datasets/caba_demo_60/lab.py stop` removes only its labelled lab. Previous lab prefixes are protected. All data are synthetic; remote NO-GO remains. The 60 new operators are synthetic fixture assignments using the existing operation/permission model, not a new authentication feature.

## Preserved base-lab instructions (without CABA)

The following instructions originate from the 62c1c2d stabilization package. That exact candidate was subsequently independently approved; its earlier revalidation-pending language is historical. Running `tools/academic/start.sh` builds only its original 11-facility/729-space base lab on port 3207; use the dataset launcher above for the combined candidate.

# Stabilization candidate — revalidation required

This worktree supersedes 9c0cd8e/d974696 only as a candidate for independent UAT revalidation. It does not declare academic acceptance. Read `02_trabajo/sprint_03_stabilization/REPORT.md` for fixes, test selection and residual limits. The CABA dataset remains on its separate data branch and is not loaded here.

Default lab: **http://127.0.0.1:3207**, internal network/container prefix **pf-v3-uat**. The original candidate's pf-v3-academic lab is not reset or removed. To override the local port/prefix, set PF_V3_PORT/PF_LOCAL_PREFIX when starting, and use the same prefix when stopping; tests use PF_V3_BASE/PF_LOCAL_PREFIX. No remote URL is accepted by the lab launcher.

# ParkFinder V3 academic laboratory

This candidate is based on V2 f03355a. The V2 worktree and rollback b1b2653 are preserved. All runtime data is synthetic. The owner reports successful encrypted export, SHA256 integrity (3/3) and age decryption (3/3); complete remote backup recovery remains an explicitly accepted residual risk (see `02_trabajo/sprint_03_integration/BACKUP_STATUS.md`); the remote database must remain unchanged.

## Run locally

Requirements: Python 3.10+, Bash, OpenSSL, Docker and Node for domain tests. Install the Python requirements in a private virtual environment. The local HTTP server imports the existing synthetic identity test adapter, so Playwright is required even when running the demo without browser automation.

    python3 -m venv work/venv
    . work/venv/bin/activate
    python -m pip install -r tools/academic/requirements.txt
    docker pull postgres:17.12-bookworm
    docker pull postgrest/postgrest:v14.1
    docker pull curlimages/curl:8.17.0
    bash tools/academic/start.sh

Open http://127.0.0.1:3207 and select **Demo** to enter the academic driver account. The public synthetic credentials are driver@example.invalid / academic. They are fixture values with no real service access. Registration, password entry and actor switching are simulated identities. No GoTrue, SMTP, OAuth or external payment service runs here.

The script creates a new PostgreSQL database from the versioned baseline, seed, 04/05/06/08/09 and the local-only operator transition. Docker uses an internal network and publishes no container ports. A loopback Python server proxies the controlled requests to PostgREST. It serves an explicit static allowlist. Remote backend URL/key configuration is empty, Leaflet is vendored, the schematic map uses no external tiles, and CSP restricts connections to the local origin.

The three surfaces share navigation, language and theme. A parking reservation made by the demo driver appears in Operator with the same UUID/code. Its check-in/out uses actual local SQL with assigned-facility checks and audit events. An optional service can be attached from My bookings for the supported Obelisco, Recoleta and Chacarita catalog. Service/EV state and resource locks remain browser-local simulations. Confirmed parking price is retained in the linked service breakdown. One service purchase per linked reservation is supported in this academic bridge.

Operator seed bookings and incident/KPI examples remain simulated, alongside the SQL-backed demo driver's bookings. The shared queue currently projects the designated demo driver, rather than a full multi-tenant backend integration. Operational times entered in the module follow its simulated reference clock. Actual transitions are audited in PostgreSQL; simulated cash collection does not settle a real ledger.

EV is OFF by default. Opt in using the explicit pilot checkbox or ?ev=1. QA patches enforce sequential wash/EV execution and prevent simulated checkout while linked wash/charging is active. These service guards are client-side simulations, not cross-database atomic operations. A commercial backend integration remains future work. Mercado Pago remains deferred and disabled.

## Verify

Use an installed Chromium at /usr/bin/chromium for the supplied browser suites, or adapt that explicit path to the local installation. Browser assertions disable CSP only inside the Playwright test context so its evaluation helpers can run; external requests are still blocked and counted.

    node tests/v3_operator_domain_tests.js
    node tests/v3_addons_domain_tests.js
    node tests/v3_ev_charging_domain_tests.js
    node tests/v3_readiness_scoped_tests.js
    PF_V3_EVIDENCE=work/evidence python tests/e2e_v3_integrated.py
    PF_V3_EVIDENCE=work/evidence python tests/e2e_v3_vehicles.py
    python tests/v3_operator_sql.py

The SQL and browser suites write exclusively to the disposable local laboratory. They require the running server. They create synthetic fixtures, including registration, holds and reservations. Do not point them at a remote database.

Stop the server with Ctrl+C. To remove only the disposable containers/network:

    bash tools/academic/stop.sh

Stopping removes SQL fixture data. Module reset buttons reset their browser simulations, not parking rows in PostgreSQL. The demo is not a deployment artifact and this work does not authorize any remote migration, push, merge or deployment.

## Stabilization checks

Run from the candidate root, with its local lab running. Browser suites share the synthetic driver and must run sequentially.

    python tests/v3_local_transport_tests.py
    python tests/e2e_v3_uat_stabilization.py
    python tests/e2e_v3_uat_rejections.py
    python tests/e2e_v3_uat_polish.py

The ten direct loads run with default browser contexts, no request interception, no CSP bypass, no browser retry and no serialized request helper. A separate deliberate 503 injection tests visible recovery; it is not used to hide a cold-load failure. Product transport resolves only the internal PostgREST container and retries once only for pre-connection errors 6/7. Timeouts and invalid responses are never replayed automatically.

Cancellation from My bookings and Services uses the same browser simulation policy before SQL. Active wash/EV blocks both; native adapter rejections propagate. A backend rejection restores the pre-cancel browser snapshot. These are prototype guards within one origin/browser, not a commercial cross-database transaction or protection against direct SQL or another independent browser bypassing local simulation state. On an uncertain transport result, review/reload local state before retrying; SQL cancellation remains idempotent.

Operator totalAmount is the canonical demo gross total: local SQL parking plus any attached simulated services in this browser. My bookings/QR keep SQL parking distinct from simulated services with a visible combined total. After a SQL extension, the linked projection refreshes the parking amount while retaining acceptedParkingSubtotalArs. Simulated cash collection is labelled and is not a SQL payment posting. No-show and incidents remain panel-local simulations; only check-in/out are persisted in SQL. Advance the simulated clock before checkout if it has not passed check-in.

Completed/cancelled/expired/no-show bookings cannot open the admission QR. A QR click refreshes SQL status first; completed SQL tokens are revoked by the unchanged operator transition. The QR image is a demo representation, not a physical barrier integration.
