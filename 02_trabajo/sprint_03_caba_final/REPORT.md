# CABA catalog integrated on academically approved V3

Date: 2026-11-30 (America/Buenos_Aires).
Approved academic fallback: `62c1c2dc451e89ca907a79e6ef9e1830a2aba228`.
Dataset source: `b91e1d0696442fd4af5720c7021ad4d41ab48504`.
New independent branch/worktree: `integration/v3-caba-final` / parkfinder-caba-final. The delivery provenance records the new full frozen SHA.

## Input acceptance and traceability

The owner authorized integrating only the CABA dataset and necessary laboratory adaptations after Antigravity's academic GO on 62c1c2d (zero open P0/P1). That approval remains valid for the unchanged fallback; it does not automatically accept this combined candidate.

Independent acceptance ZIP: https://drive.google.com/file/d/1MMET9pi_Sx7zY6R9EQX8jh_BQPJiAFp6/view . Retrieved SHA256: `71e19be359f611f9f31470a671860bc45267143a2a98a77096f19df672b60842`. Its internal manifest was verified and its report/guide/logs/screenshots were preserved unmodified. The original b91e1d0 catalog archive was rechecked at 135/135 manifest entries. The working data were restored only from `datasets/caba_demo_60/` in b91e1d0; no older application runtime was restored, merged or cherry-picked.

Preservation evidence compares catalog/seed/service payloads and official geographic snapshots byte-for-byte to b91e1d0, and 41 approved application/module/schema files byte-for-byte to 62c1c2d. HTML, CSS, booking engine, academic client, integration bridge, Operator/Add-ons/EV modules, Supabase client and SQL migrations remain unchanged. The original approved worktree and prior V2/rollback/CABA worktrees remain clean.

## Integration delta

- `tools/academic/local_db.py`: accepts a validated local `PF_LOCAL_DB` identifier, defaulting to its original `parkfinder`; the existing `PF_LOCAL_PREFIX` transport, cached internal address, bounded pre-connection retry and no-timeout-replay rules are unchanged.
- Dataset launcher: uses `PF_LOCAL_PREFIX` / `PF_V3_PORT` and imports the current stabilized helpers normally with `PF_LOCAL_DB=parkfinder_caba_demo`. Source-string rewriting and references to an older runtime were removed. The current bridge is served with only dataset fixture bootstraps and the 15 configured service slugs added to its existing attachment list. The approved `_dispatch` error handling is retained.
- New default isolation: `pf-v3-caba-final`, internal network, labelled containers, zero published container ports, loopback **127.0.0.1:3217**, database **parkfinder_caba_demo**. The labels require both dataset identity and `caba-on-62c1c2d` ownership. Previous prefixes pf-v3-uat / pf-v3-academic / pf-caba-demo are rejected before a stop command can execute. Prefix/network/container ownership mismatches fail closed.
- Operator data binding: 60 deterministic synthetic actor UUIDs, existing operator roles and single-facility assignments allow testing the new facilities using existing operation and authorization contracts. The original two actors/assignments are retained. Browser operator/add-on fixture models receive the new actors/facility capacities, and the existing `/demo/operator` actor map is extended in memory. No role type, grant, RLS policy, SQL function or endpoint is added.
- Catalog harness URLs use the configured loopback port. Three approved SQL harnesses receive only `PF_LOCAL_DB` parameterization; assertions and functional contracts are preserved.
- Documentation distinguishes archived dataset evidence from this integration and keeps the accepted fallback/run instructions available.

## Dataset and clean rebuild

The database was built from scratch using the approved versioned baseline, original complete seed and migration 09, then the separate CABA seed. All data are synthetic.

| Dimension | Observed |
|---|---|
| Original facilities / physical spaces | 11 / 729, preserved |
| Additions | 60, covering all 48 official barrios and all 15 comunas |
| New physical inventory | 3900 bays |
| Combined inventory | 71 facilities; 68 public + 3 hidden QA; 4629 physical bays |
| PF-D17 | Every facility has total_capacity = total_spaces = active physical bay count |
| Price profiles | 20 economic, 20 standard, 20 premium; 15 base hourly rates |
| Occupancy scenarios | Ten each: empty, low, medium, high, near-full, full |
| Ledger occupancy | 2262 confirmed synthetic fixtures on 2026-12-07 12:00–14:00 Buenos Aires |
| Services | 15 of the 60 additions, one per comuna, five per profile |
| EV | Five existing pilot chargers tied to five valid bay/facility UUIDs; OFF by default |
| Synthetic operator configuration | 60 deterministic actors assigned to their own new facility |

The 39-check catalog validation passed on the stabilized application. It includes deterministic regeneration, unique UUIDs, official polygon membership, preserved original row values and schema/permissions, double-seed exact equality, complete ledger availability/rates, half-open occupancy release, financial/import integrity, service/EV data references, hours/vehicle rules, fail-closed unmarked seed execution and preservation after application use. Existing dataset UUIDs, rates, coordinates and snapshots were not rewritten. The reference occupancy is interval-based, not a permanent fake availability number.

## Executed regression and integration evidence

| Set | Final observed result | Purpose |
|---|---|---|
| Original catalog matrix | **39 PASS / 0 FAIL** (15 seed/post-use + 6 browser + 18 service checkpoints) | Re-executed on the combined lab; all 15 service facilities and all five optional EV chargers contracted through the existing simulation contract |
| Critical DEF-01..06 | **21 PASS / 0 FAIL** | Includes ten consecutive direct Services loads with default browser contexts and one parking read each; recovery, totals/KPI/cash/CSV, UUID extension, symmetric active-wash/EV cancellation guards, idempotent permitted cancellation/refund, demo_simulated link and completed/revoked QR refusal |
| New CABA operation flow | **9 PASS / 0 FAIL** | Visible service/EV purchase in a new CABA facility, updated price after UUID extension, assigned/foreign operator checks, actual SQL check-in/out, active wash/EV checkout blocks, preserved financial trace, QR revocation and matching KPI/CSV |
| Mobile and preferences | **12 PASS / 0 FAIL** | Three surfaces, 390/320, ES/light and EN/dark; targeted controls, no document overflow, retained preferences and EV OFF visibility |
| Isolation | **4 PASS** | Three protected prefixes refused; dedicated labelled internal network/no public DB ports; prior container IDs unchanged |
| Search/navigation | **5 PASS / 0 FAIL** | Existing offline POI selection and interval search, 50 eligible CABA results after excluding ten full facilities, SQL-total price sorting, new-facility detail navigation and completed CABA QR refusal |
| Preserved vehicle/operator SQL scenarios | **8 PASS / 0 FAIL** | Four vehicle/hold/UUID-extension/expiry cases plus four authorized/concurrent operator SQL checks, using the parameterized isolated database |
| Existing relevant Node suites | **63 PASS / 0 FAIL** | 13 FA contract + 14 Operator + 15 Add-ons + 16 EV + 5 scoped readiness checks |

The ten direct-load cases contain no route interception, CSP bypass, browser retry helper or serialized request shim. Deliberate 503 recovery is a separate case. The original 39-check catalog harness retains its original scripting instrumentation; it is not presented as the unmitigated stability measurement. The additional CABA operation test uses default contexts and passive request observation. Mutating suites run sequentially, sharing the synthetic driver.

Example new-facility financial result: SQL parking after accepted extension **ARS 15355**, simulated wash + EV **ARS 13486**, combined **ARS 28841**. Services, the canonical operator total, single-booking KPI, simulated collection and CSV agreed; checkout did not rewrite the SQL parking amount. Foreign original/CABA actors were rejected by the existing SQL assignment check. While native wash/EV was active, checkout was blocked; after their existing simulated completion the SQL booking completed and had zero active QR tokens. No external request or JavaScript error was observed in that integrated flow. New long CABA identifiers were inspected at 390/320 with zero measured document overflow.

This is selected current coverage, not a rerun or relabeling of the historical 150 checks. Current logs/matrices and input acceptance are packaged separately from archived b91e1d0 evidence. An initially ambiguous test selector matched the three retained detail affordances; the harness was scoped to the existing "Ver ficha" button, without changing the UI. No functional defect correction to the approved application was needed during this integration; adaptations were confined to local configuration, fixture bindings and harness targeting.

## Preserved boundaries and residual limits

- The 62c1c2d fallback remains independently approved and unchanged. Earlier V2 f03355a, rollback b1b2653, 9c0cd8e/d974696 and the b91e1d0 branch remain preserved. Existing labs/data are not reset by this launcher.
- This is an academic prototype. Identity/actor switching, services, EV, operating clock, no-show and collection markers remain explicitly simulated. Parking availability, holds, reservations, accepted UUID extensions, cancellation and operator check-in/out use actual isolated PostgreSQL.
- Service/EV state is per browser. It is not a distributed backend transaction or a physical charging integration. The operator queue still projects the designated demo driver and simulation examples, not the occupancy fleet as a complete multi-tenant operations backend. Actual availability uses the SQL ledger.
- The search/map behavior is the approved prototype: existing demo destination selection/date/vehicle/price/availability controls and a schematic offline map. Adding geographic anchors does not add street routing or a new geocoder for every fictitious facility name. Coordinates are synthetic anchors inside official polygons, not claims of real parking land or street access.
- No persistent schema/migration, rate engine, RLS/grant or payment-provider change was made. Synthetic operator assignments are fixture rows within existing tables, exclusively in the new local lab.
- Docker is required for the integrated SQL lab; the owner's corporate Windows Docker restriction remains. CSV/map/provenance can be reviewed offline.
- Remote backup restoration remains unaccredited. NO-GO for remote database changes, push, merge and deployment remains; Mercado Pago is deferred/disabled under PF-D30. No remote environment was queried or modified during these tests.

## Recommendation and final human gate

**GO to Antigravity for the last focused acceptance of the combined catalog candidate.** This does not transfer the fallback's acceptance automatically or declare the new integrated candidate accepted. Revalidation should confirm counts/coverage/inventory, one new CABA reservation → Services/EV → own assigned Operator → completed QR, a full facility, and the critical active-work cancellation/financial behaviors. Until that review, use approved 62c1c2d as the academic fallback. Remote NO-GO remains.
