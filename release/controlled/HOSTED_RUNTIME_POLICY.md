# Hosted runtime policy

| Profile | Runtime mode | Origin/backend rule | Academic bridge |
|---|---|---|---|
| Source/lab LOCAL_ONLY | ACADEMIC_LOCAL | Existing isolated academic server; no cloud backend | Preserved, explicitly simulated |
| Source/lab LOCAL_ONLY | ONLINE_BETA + deployment LOCAL | Loopback frontend and loopback /api; HTTP/HTTPS local only | No-op; overrides/sandbox/offline prohibited |
| Generated HOSTED | ONLINE_BETA + deployment HOSTED | HTTPS exact pinned frontend origin and exact backend URL | No-op; no /__mock_sb__/ dependency |

Proposed real pair: https://parkfinder-mba.pages.dev and https://qerrmfdpxbjwmeprwrbc.supabase.co. Availability/current configuration is unverified. Build rejects other hosted target pairs; an unavailable proposed name requires a newly reviewed policy/version, never a wildcard runtime workaround. The public configuration cannot relax build policy. Policy/config/runtime objects and origin arrays are frozen; query/localStorage flags do not select deployment, grant identity, enable EV/MP or install the academic override.

The local hosted simulation uses https://localhost:3443 and https://localhost:3444/api, with an ephemeral self-signed test certificate explicitly SPKI-pinned in the headless browser. Python TLS checks trust that local certificate/hostname. This is encrypted local testing, not verification of public Cloudflare/Supabase certificates. No global TLS-verification disable or corporate bypass is used. The same validator and static assets are used; only generated origin/key policy differs. Local PostgREST uses a public anon compatibility JWT; the real review builder requires a public publishable key. Issuance/project ownership/hosted gateway behavior of the real key are unverified until an authorized window.

Missing policy/config, unknown mode, HTTP hosted, foreign origin/backend, URL credentials/query/fragment, secret-key prefix, service-role/sub-bearing JWT or placeholder key produce an accessible blocking alert before an API client can connect. No silent fallback to local simulated reservations is allowed. Prefix/claim checking is type hygiene, not proof of a key's issuance; the owner must bind and test the actual public key later. No service_role/private JWT/password/key is shipped in static output.

Generated CSP pins script hashes and the API origin, excludes unsafe-eval/script unsafe-inline, denies framing/objects and limits fonts/images/forms. Existing dynamic inline CSS still needs style unsafe-inline. Runtime config/policy use no-store; all other unversioned assets revalidate with no-cache. HTTPS, redirect URLs, HSTS/edge settings and actual browser/Cloudflare caching require future hosted verification; no current setting is assumed.
