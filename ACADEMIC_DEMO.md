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

Open http://127.0.0.1:3187 and select **Demo** to enter the academic driver account. The public synthetic credentials are driver@example.invalid / academic. They are fixture values with no real service access. Registration, password entry and actor switching are simulated identities. No GoTrue, SMTP, OAuth or external payment service runs here.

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
