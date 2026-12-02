# Separate academic Worker — GitHub release deployment

Repository: gabijelenc/parkfinder. Branch: release/mba-academic-final.
Target existing Worker: icy-truth-4a11. Exact origin: https://icy-truth-4a11.gjelenc.workers.dev.
Root directory: release/mba/cloudflare. Build command: python3 build.py. Deploy command: npx wrangler deploy.
Production branch: release/mba-academic-final. Leave Preview Builds disabled. Use the owner's Cloudflare build token with access to this Worker; never commit or send its value.

Connect this repository under Settings / Builds of the NEW Worker only. Do not edit parkfinder, its improvements branch, its root wrangler.jsonc, or the stable deployment. No merge into main. The exact target name is encoded here so the normal deploy command cannot target parkfinder.

The build uses the existing deterministic public allowlist and public Supabase configuration. Only ./public is uploaded. No source files, SQL, reports, credentials or local histories are deployed. Python3 is available in the documented Workers Builds image; no Python dependency install is needed. The builder refuses an existing output directory. Before a manual local rebuild remove only this generated public directory; Cloudflare should run on a clean checkout.

This is deployment configuration only: native booking/Auth/operator and EV/wash simulation domains remain unchanged from 6b8e58e; index.html now restores the hosted map background. The source candidate remains available. The former Pages build is retained separately. The approved origin list contains two explicit origins; the generated Worker policy allows ONLY its one Workers origin, no wildcards.

After deployment set the exact HTTPS root in Supabase Authentication URL Configuration. Confirm email OFF is required by the academic signup policy; no email ownership verification is claimed. The existing driver-only backend role assignment remains authoritative. Account provisioning and administrative operator assignment are separate, still pending owner action.

Deployment is NOT executed by build.py or this configuration change. Online login/reserve/operator smoke remains pending actual GitHub-connected publication and demo account provisioning. C22 and Mercado Pago stay deferred; EV/wash stay per-user/browser academic simulations.

## Hosted street map correction

The hosted app uses the existing Leaflet integration with https://tile.openstreetmap.org/{z}/{x}/{y}.png and visible OpenStreetMap copyright attribution. Only this exact image host is added to CSP. Browser strict-origin-when-cross-origin referrer policy identifies the website without URL paths/query strings; normal tile caching is retained. No prefetch, geocoding, API key or paid service is added. LOCAL profiles retain the synthetic schematic layer. OSM tiles are an external best-effort dependency, not a guaranteed service. See MAP_CHECKS.json for focused browser checks with intercepted image fixtures (no live OSM availability claim). Reference: https://operations.osmfoundation.org/policies/tiles/.
