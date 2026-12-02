# Academic Worker — GitHub release deployment

Repository: gabijelenc/parkfinder. Production branch: release/mba-academic-final; no merge into main.
Target existing beta Worker: **demo**. Canonical origin: **https://demo.parkfinder.workers.dev**.
The owner renamed the Workers account subdomain and beta Worker on 2026-12-02.
Preserve the separate stable Worker parkfinder and the root wrangler.jsonc.

Cloudflare Builds: root release/mba/cloudflare; build python3 build.py; deploy npx wrangler deploy.
Keep Preview Builds disabled. The deploy target in this directory is demo, not parkfinder.
Use the existing owner-controlled Cloudflare build token; never commit credentials.

The deterministic builder copies only allowlisted public assets into ./public, with one exact
runtime origin and the existing public Supabase configuration. No wildcard origin, source,
SQL, private histories or credentials are uploaded. The old origin remains an approved build
option for reproducibility; it is not accepted by the runtime policy of the new build.
The builder refuses an existing output directory. Clean only its generated public directory
before rebuilding manually; Cloudflare Builds uses a clean checkout.

The origin change does not change Auth roles, RLS, bookings, pricing, services or historical
records. The six existing accounts and driver self-registration remain. Payments, wash and EV
are simulated; Mercado Pago and C22 remain deferred. Native password login does not depend
on email redirects. For future email flows, Supabase Auth Site URL / redirect allowlist must
use the final origin; do not advertise email recovery without an operational mail service.

OpenStreetMap tiles remain an external best-effort dependency with visible attribution.
No paid service or infrastructure was added. Deployment is triggered by the release branch;
build.py itself performs no remote deployment.
