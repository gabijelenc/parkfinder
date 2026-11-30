> Archived dataset-only evidence from b91e1d0. For the integration on approved 62c1c2d, use `02_trabajo/sprint_03_caba_final/REPORT.md`. This archived report is not a new acceptance claim.

# CABA dataset QA and scope record

Date: 2026-11-30 (America/Buenos_Aires).
Frozen functional base: `9c0cd8e862363864011490be1e6776528cb439fe`.
Frozen documentation base: `d97469697f5226092052d6927d60b0bcf313bc96`.
Separate data branch: `data/caba-demo-60`. Supplement commit and SHA256 manifest are recorded in the delivery's `provenance.json` and `SHA256SUMS.txt`.

## Owner instructions and implementation

The owner requested 60 synthetic facilities covering the 48 official CABA barrios and 15 comunas, preserving all existing facilities/regression data and prioritizing compatibility. The clarification explicitly requested services in 25% of the additions. Accordingly, 60 are additive, 15 have services, and the original 8 commercial + 3 QA are unchanged. Five of those 15 also carry the existing optional simulated EV pilot. No new service type is implemented.

The SQL seed touches only existing tables, with reproducible UUIDv5 identifiers, physical bays, schedules, vehicle types, amenities, rates, occupancy fixtures, test-only pending cash payments and explicit import audit/event records. Browser service fixture data uses the existing adapter model. The lab-only server binding adds the 15 configured slugs to the existing service-link list in its response; no tracked frozen application file changes. This is opt-in configuration, not a hosted release or a modification to independent UAT.

No persistent SQL DDL, migration, function, RLS policy or grant is added or changed. Temporary staging tables, advisory import lock and session-local JIT setting exist only during seed execution. Existing dynamic pricing and SQL09 UUID extension/cancellation contracts are reused.

## Dataset

- 60 additions, 48 barrios, 15 comunas; 20 economic, 20 standard, 20 premium.
- 3900 new physical bays; 4629 including 729 original. Every facility reconciles physical count = total_spaces = total_capacity (PF-D17).
- Ten facilities in each occupancy category: empty, low, medium, high, near-full and full.
- Reference occupancy: 2026-12-07 12:00–14:00 Buenos Aires, 2262 confirmed synthetic fixture bookings. Occupancy ceases at the half-open interval end; it is not a stored availability counter.
- 15 base rates: economic ARS 1800–2600, standard 3700–4500, premium 6900–7700 per hour, before unchanged dynamic factors. Three opening schedules and varied height, compatible vehicles and physical characteristics.
- 15 service facilities, one per comuna, five per profile; existing exterior wash/interior vacuum/full wash options with their configured price, resource capacity, buffers and consent. Five Type 2 AC 7.4 kW charger fixtures point to five existing physical bays. No extra physical capacity or live charging capability is created.

## Validation evidence

The accompanying matrices and logs are the authoritative observed results. Tests are selected for data additions, fixture binding and affected workflows. Historical 150 checks are not repeated or relabelled. Independent UAT acceptance remains with Antigravity and the owner.

`validate.py` verifies official polygon membership, 17988 unique object UUIDs, deterministic offline generation of six files, clean versioned baseline/seed/09, preservation of all original public rows and canonical schema/permission definitions, double-run exact row equality, full capacity reconciliation, anonymous public catalog/RLS, all 60 ledger availability/rate cases, half-open occupancy release, six scenarios and price/schedule variety, valid financial/import relations, services/EV referential consistency, operating hours and vehicle limits, fail-closed unmarked execution, and preservation after actual customer use.

`browser_smoke.py` verifies all 68 public facilities, full-garage SQL rejection without a new booking, a new garage's hold/confirmation, accepted UUID extension and cancellation, mobile rendering and absence of JS errors/external requests. Actions at 320px are exercised with keyboard confirmation; the catalog is also captured at 1440px and 390px.

`services_smoke.py` contracts a service for every enabled addition, including all five optional EV chargers, accepted quotes, required consent, idempotent replay, SQL parking UUID linkage and unchanged parking price. It checks original pilot preservation, all 45 empty offerings, and an additional visible mobile wash+EV purchase. Services and EV are simulations; the parking records underneath are actual local PostgreSQL writes.

## Iterations and limits of evidence

The first lab startup check encountered PostgreSQL's temporary initialization socket. The runner now waits for the final TCP listener. An initial test assertion expected a generic FULL code; it was corrected to the existing contract's NO_AVAILABILITY. Seed staging metadata and statistics were tightened, and JIT was disabled only within the import transaction to bound fixture planning overhead.

A preliminary attempt ran two browser suites concurrently against the same synthetic driver; one suite extended the other suite's newest booking. This was a test-harness isolation error, not evidence of a product failure. Final suites run sequentially and booking actions select the exact code. A mobile service/EV attempt also advanced controls before asynchronous repricing settled; the test now requires the rendered EV breakdown before confirming, with no frozen product-code change. Final results and remaining risks are recorded below; preliminary logs are retained as iteration evidence rather than counted as passing final runs.

## Residual risks and boundaries

- Facilities, addresses, tariffs, occupancy and identities are synthetic. Official polygon membership is not evidence of a real garage, usable land or street access. The schematic base map is not a commercial navigation map.
- New ratings are NULL with zero reviews; the unchanged UI adapter supplies its synthetic default display score of 4.2. No new customer reviews are asserted.
- Services/EV are browser-local simulations, not backend orders or commercial operations. Capacity is a simulated resource pool, not a distributed multi-user transaction. Charger/bay references are valid data links, not an atomic SQL EV bay allocation guarantee. No new SQL operator assignment/permission is granted.
- The opt-in dataset launcher is required for service links/fixtures. The unmodified ordinary frozen lab remains on its original three-facility service configuration. Resetting the service demo intentionally clears browser simulation orders and repopulates dataset definitions; SQL parking history is separate.
- QA uses Chromium on Linux and synthetic identities. Broader browser/device certification, rapid overlapping UI changes and independent human UAT are outside this dataset validation. The automated mobile purchase waits for completed repricing and shows the EV breakdown before acceptance.
- Docker is required for this integrated lab; the owner's corporate Windows Docker restriction remains. Offline catalog/CSV/map review does not require Docker.
- Full remote backup recovery is still unaccredited. NO-GO for remote changes remains. No remote write/migration, push, merge, deployment, password/permission change, paid service or Mercado Pago activation was performed.

## Decision

The result of the final selected runs is recorded in `RESULTS.json` in this directory and in the consolidated evidence matrix. GO is limited to optional local synthetic academic demonstration and human dataset review. It does not accept or replace the frozen V3 candidate, close independent UAT, or authorize remote operations.
