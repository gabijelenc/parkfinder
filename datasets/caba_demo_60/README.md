# Integrated CABA demo catalog on academically approved V3

Application base: **62c1c2dc451e89ca907a79e6ef9e1830a2aba228**, independently approved by Antigravity. Dataset payload: **b91e1d0696442fd4af5720c7021ad4d41ab48504**. This separate worktree/branch `integration/v3-caba-final` combines only the dataset and necessary local-lab configuration. The approved application assets and all SQL migrations remain byte-identical. The local DB helper only gains validated `PF_LOCAL_DB` configuration; no previous application runtime is restored.

This integration candidate still requires Antigravity's final focused catalog acceptance. The approved 62c1c2d worktree/tag and its laboratory remain the fallback. See `02_trabajo/sprint_03_caba_final/REPORT.md` and its delivery evidence for current results. `QA_REPORT.md` / `RESULTS.json` in this directory are archived b91e1d0 dataset evidence.

## Scope

60 **additional** facilities, one or more in each of the official 48 barrios and 15 comunas. The original 8 commercial and 3 QA facilities and their regression fixtures are retained unchanged: 68 public commercial/demo facilities, 3 hidden QA, 71 total. New physical inventory: 3900 bays; combined physical inventory: 4629. Each facility has identical `total_capacity`, `total_spaces` and active physical-space count, preserving PF-D17.

There are 20 economic, 20 standard and 20 premium profiles, with 15 base hourly rates (synthetic ARS values, not a market survey), three operating schedules, varied height/type/accessibility/covered/CCTV characteristics and six occupancy scenarios. Base rate is stored in the existing facility column; the unchanged global SQL pricing rules apply. There is no new tariff schema or duplicated price engine.

Names and addresses explicitly say Demo/synthetic. Coordinates are sampled deterministically **within** the assigned barrio and comuna with a 100m barrio-boundary margin. They are geographic demo anchors, not actual garage addresses, street access points or evidence of usable parking land. Images reuse local illustrative assets and do not depict those coordinates.

## Geography and attribution

Source: Gobierno de la Ciudad Autónoma de Buenos Aires, Buenos Aires Data, [Barrios](https://data.buenosaires.gob.ar/dataset/barrios) and [Comunas](https://data.buenosaires.gob.ar/dataset/comunas). Official GeoJSON and public CKAN metadata snapshots were retrieved on 2026-11-30. Provider metadata states `CC-BY-2.5-AR`. The official geography is reused as reference; names, prices, facilities and occupancy are synthetic transformations, with no endorsement by GCBA. Exact resource URLs and SHA256 are in `provenance.json`. Offline regeneration uses the included snapshots; it makes no network requests.

The existing DB has no barrio/comuna columns. `catalog.csv` and `catalog.json` preserve that association by stable facility UUID, and the synthetic address contains barrio/comuna. No schema extension is necessary. Existing legacy coordinates are not corrected or reassigned.

## Occupancy and financial provenance

Reference interval: **Monday 2026-12-07, 12:00–14:00 Buenos Aires (UTC−3)**. Search this date/time to see all seeded occupancy cases. 2262 confirmed synthetic parking fixtures occupy distinct physical bays. A separate synthetic fleet owner and one vehicle per occupied bay satisfy existing foreign keys. Records have deterministic UUIDv5 identifiers, codes and import events/audits. They are explicit fixture imports, not claims that actual users confirmed those bookings.

Each fixture freezes an existing SQL-generated quote; its pending test-only `pay_at_garage` amount matches the booking. There is no external payment, collected revenue or Mercado Pago call. New customer bookings use the existing hold/confirmation/UUID-extension/cancellation flow.

Availability is computed by the unchanged SQL ledger. It is not stored as a fake decrementing counter: after 14:00 the seed's occupancy disappears from a new interval. Confirmed fixtures remain in history; the seed does not erase them or reset subsequent cancellations. Reapplying the same seed uses inserts with conflict handling, never updates or truncates existing rows. To demonstrate a different reference date, prepare a separately versioned dataset and recreate this disposable lab; do not slide or rewrite historical reservations.

## Services and EV — 25% of the additions

Owner clarification: enable services for **15 of the 60 additions**. The selected facilities cover all 15 comunas, with five economic, five standard and five premium. The remaining 45 have no optional service offerings or attachment links.

Only existing implemented services are configured: economic facilities offer exterior wash; standard facilities add interior vacuum; premium facilities also offer full wash. Their configured prices, durations, buffers, capacity and consent requirements use the unchanged native adapter. Service resource slots are distinct from physical parking capacity. Prices are synthetic; no commercial service is provided.

Five of the selected 15 also include one Type 2 AC 7.4 kW charger each. Every charger has a deterministic UUID, a facility UUID and an existing physical bay UUID/label; five existing bays are tagged EV, **without adding physical capacity**. EV remains OFF by default and requires explicit pilot opt-in. There is no charging hardware, external provider or Mercado Pago activity. Valet and planned services are not offered.

There is no SQL service/order/charger table in the approved prototype. `services.json` seeds the **existing browser-local simulation contract** rather than inventing a new database schema. Service/charger UUIDs and facility/bay references are reproducible. Confirmed simulated orders attach to an actual local SQL parking booking UUID through the existing bridge, preserving the frozen parking subtotal. Service/EV charges and orders remain browser-local simulations; they are not SQL financial postings or real payments.

### Optional local compatibility binding

The original bridge attachment entry point contains a fixed three-facility list. The CABA launcher, only when serving this optional dataset, prepends `services-bootstrap.js` to its local response and expands that list with the 15 configured slugs. The bootstrap inserts missing facility definitions/offerings/chargers into the existing adapter's storage, without resetting original offerings or used slots. It also reapplies fixtures after the adapter's explicit Demo reset. All existing quote, consent, resource and confirmation rules are reused. No approved source file is edited, and this route is not a deployment artifact. The wrapper fails closed if the expected bridge literal changes.

This is the minimum lab-only catalog binding needed for actual contracting, not a claim that a SQL insert alone enables services. The SQL seed and the browser fixture must be used together through `lab.py serve`. Ordinary `tools/academic/start.sh` retains the original three-facility configuration.

Limits remain those of the existing prototype: service/EV locks are per browser, the physical bay/charger link is a data reference and not an atomic SQL allocation guarantee, operational actor switching is simulated, and production multi-user service operations are not implemented. This seed grants no new SQL operator permissions. Independent acceptance of 62c1c2d remains valid only for that unchanged fallback; the combined catalog awaits focused acceptance.

No new reviews are fabricated. New DB rating scores are NULL and review counts 0; the current frozen UI adapter falls back to a synthetic 4.2 display score. This is an existing UI behavior, not verified customer feedback.

## Reproduce locally

Requirements: Python 3.10+, Docker, and the three pinned images below. The owner Windows machine has Docker restrictions; use a permitted local development computer or this laboratory. Install demo/test dependencies with `python -m pip install -r datasets/caba_demo_60/requirements.txt` (includes the approved demo requirements and pinned httpx for loopback test calls); validation/generation use only the standard library, browser tests need Playwright and `/usr/bin/chromium`.

From repository root:

```sh
python datasets/caba_demo_60/generate.py
docker pull postgres:17.12-bookworm
docker pull postgrest/postgrest:v14.1
docker pull curlimages/curl:8.17.0
python datasets/caba_demo_60/lab.py init
# On the fresh lab, validate applies the seed twice and checks preservation:
PF_CABA_EVIDENCE=work/caba-evidence python datasets/caba_demo_60/validate.py
python datasets/caba_demo_60/lab.py serve
```

Open http://127.0.0.1:3217 and select Demo (public synthetic driver@example.invalid / academic). Search the reference interval. For a simple seeded demo without the validation suite, run `python datasets/caba_demo_60/lab.py seed` after `init`, then `serve`.

In a second terminal while the server runs:

```sh
PF_CABA_EVIDENCE=work/caba-evidence python datasets/caba_demo_60/browser_smoke.py
# Run sequentially: both suites share the synthetic driver account.
PF_CABA_EVIDENCE=work/caba-evidence python datasets/caba_demo_60/services_smoke.py
PF_CABA_EVIDENCE=work/caba-evidence python datasets/caba_demo_60/validate.py --after-use
```

The dedicated lab uses database `parkfinder_caba_demo`, labelled containers `pf-v3-caba-final-{pg,rest,http}` and internal Docker network `pf-v3-caba-final`, with zero published container ports. It cannot use a supplied remote URL. The SQL additionally requires the dedicated database name and a session-local synthetic marker; the runner verifies the container/network. The wrapper imports the current stabilized runtime normally using PF_LOCAL_PREFIX/PF_LOCAL_DB. No source-string substitution or old runtime is used. It does not modify the frozen files or original V3 lab. The local JWT is ephemeral and never printed in logs.

Stop the HTTP server with Ctrl+C, then remove only this dataset's labelled lab:

```sh
python datasets/caba_demo_60/lab.py stop
```

Do not run this seed in Supabase SQL Editor or a remote database. The file is a standalone data seed, **not a migration**. The minimal local Auth schema is not a hosted GoTrue installation.

## Acceptance scope

Validation covers official polygon membership, UUID uniqueness, deterministic offline generation, fresh versioned baseline/09, preservation of every original public row and canonical schema/privilege definitions, double-run idempotency, inventory, anonymous catalog/RLS, all 60 interval occupancies/rates, bounds, hours, vehicle compatibility and synthetic financial/import consistency. Coverage includes exactly 15 service facilities and five valid EV bay references. Contract tests exercise all 15, with quote/consent/idempotency checks, all five optional EV chargers, original pilot preservation, 45 empty offerings and a visible mobile service/EV purchase. Browser smoke tests cover current rendering and a new facility booking flow. This is selected dataset-specific coverage, not a rerun or relabeling of historical 150 checks and not independent UAT acceptance.

GO is limited to submitting this integrated candidate for final focused acceptance. The approved 62c1c2d fallback remains untouched. NO-GO remote remains: no remote writes/migrations, push, merge or deployment. Real backup recovery remains unaccredited. Mercado Pago stays deferred/disabled under PF-D30.

## Operator fixture adaptation and safe isolation

`prepare_operator_fixtures.py` derives 60 stable synthetic operator UUIDs from the unchanged dataset namespace. `operator-fixtures.json` and its browser bootstrap configure existing actor/facility models. At `serve`, labelled local SQL fixtures insert their Auth-compatible mock identities, existing operator roles and per-facility assignments. The original actors and assignments are not changed. No role type, grant, RLS policy, SQL function or endpoint is added. The existing `/demo/operator` mapping receives these fixture keys in memory. Select `Operador sintético CABA-NN` for that facility; ordinary actors cannot operate a foreign CABA facility.

These are simulated identity/actor fixtures, with public synthetic password `academic`, not real Auth credentials. The queue still projects the designated demo driver's SQL bookings and browser simulation examples, not all fleet occupancy fixtures. Operational KPIs retain that academic scope; actual availability is computed by the SQL ledger.

Default prefix is `pf-v3-caba-final`, database `parkfinder_caba_demo`, port 3217. You can export PF_LOCAL_PREFIX and PF_V3_PORT before **all** init/seed/serve/test/stop commands. Prefixes `pf-v3-uat`, `pf-v3-academic` and `pf-caba-demo` are rejected to protect previous labs. Containers and network require both the dataset label and `com.parkfinder.integration=caba-on-62c1c2d`; stop refuses a mismatched owner. No remote host/URL argument is accepted.

Additional integrated operator test, after the 39 catalog checks:

```sh
PF_CABA_EVIDENCE=work/caba-evidence python datasets/caba_demo_60/integrated_operator_test.py
```

Critical approved regression on the combined lab:

```sh
PF_LOCAL_PREFIX=pf-v3-caba-final PF_LOCAL_DB=parkfinder_caba_demo PF_V3_BASE=http://127.0.0.1:3217 PF_V3_EVIDENCE=work/caba-evidence python tests/e2e_v3_uat_stabilization.py
```

The ten direct-load cases use default browser contexts and no route interception, retry helper, CSP bypass or serialized request shim. Deliberate 503 recovery injection is separate. The original 39-check catalog harness retains its original scripting instrumentation; that is not used as the direct-load stability measurement. Run mutating suites sequentially because they share the synthetic driver.
