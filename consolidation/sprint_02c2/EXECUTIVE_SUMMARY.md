# Executive summary — Sprint 2C.2

30 November 2026. A new local consolidation candidate is prepared from academic beta `29091b5`, preserving all 242 existing tracked files byte-for-byte. The final exact SHA is in the external RELEASE_MANIFEST.json and package filename; branch `feature/sprint-02c2-synthetic-data-consolidation`. No push, merge, PR mutation, deployment or remote Supabase operation occurred.

Implemented an independent, strictly incremental catalog import, real local Auth Admin provisioning, separate fixed-date occupancy import, exact actual-insert manifests, fail-closed environment/session controls, canonical historical preservation checks and dependency-aware inverse transactions. The original dataset/seed and their local-only protections remain unchanged. No new application/commercial feature, public schema alteration, operator capability or payment integration was introduced.

| Measure | Representative synthetic baseline | Clean consolidated result | Import delta |
|---|---:|---:|---:|
| Facilities | 11 | 71 | 60 |
| Public / QA | 8 / 3 | 68 / 3 | 60 / 0 |
| Physical bays | 729 | 4629 | 3900 |
| Operating-hour rows | 77 | 497 | 420 |
| Amenities | 66 | 426 | 360 |
| Vehicle-type associations | 34 | 211 | 177 |
| Bookings / payments | 5 / 5 | 2267 / 2267 | 2262 / 2262 |
| Occupancy fleet vehicles | 0 | 2262 | 2262 |
| Operators assigned | 0 | 0 | 0 |

The 60 new facilities cover 48 barrios/15 comunas. The clean reference interval is **7 December 2026, 12:00–14:00 ART**: 2262 occupied bays, 10 full/40 partial/10 empty facilities. Anonymous local API gives 68 public facilities and 58 eligible under the equivalent vehicle/time/height criteria. Fifteen facilities retain simulated service configuration; five EV bays are already inside the 3900 capacity. EV OFF (PF-D29), Mercado Pago deferred (PF-D30).

Mandatory C01–C23: **19 PASS, 3 BLOCKED, 1 NOT RUN**. Additional real local SQL/API cases: **29 latest PASS**. The full matrix has 48 PASS, 4 BLOCKED and 2 NOT RUN; its extra cases overlap mandatory coverage and must not be added as independent coverage. Four failed harness iterations remain visible with targeted retests and explanations, not silently discarded. No historical 150-case or previous browser approval is counted as newly executed.

Both persisted replays show **zero public INSERT/UPDATE/DELETE**, unchanged canonical snapshots/schema/ACL and preserved original rows. A controlled conflict/failure rolls back all changes. Manifest-only inverses preserve originals; a later favorite or modified/cancelled occupancy fixture prevents destructive deletion. Missing or inconsistent financial rows cause STOP. Real local Auth JWTs enforce owner isolation and default-driver roles. Example UUID extension: ARS 3600 + ARS 1800 = ARS 5400 in accepted quote, booking and payment; cancellation preserves amounts and revokes QR. A two-request one-bay race has one winner. A separate new-source/new-network/new-volume reconstruction repeated the clean imports and both no-op replays successfully, then removed only its own lab.

The accumulated primary QA database intentionally retains later activity (2269 bookings/payments, including two cancelled occupancy fixtures); it must not be confused with the clean 2267/2267 reconstruction. Replays do not reset activity or restore demo availability.

| Decision | Recommendation |
|---|---|
| Catalog consolidation | **GO for the tested isolated local catalog scope**; not proof of exact cloud schema compatibility. |
| Occupancy consolidation | **GO for the tested local Auth/SQL fixture scope**; hosted Auth/operator/commercial parity remains outside this GO. |
| Independent Antigravity acceptance | **NO-GO / NOT YET EXECUTED**. Handoff is ready for independent testing, not acceptance. |
| Academic demo | Existing accepted `29091b5` and fallback `62c1c2d` are unchanged; no new frontend/mobile approval or replacement of that beta is claimed. |
| Remote release | **NO-GO**. Exact quote/availability body equivalence, operational operator gap, real backup recovery, independent UAT and human authorization remain outstanding. |

No real dump/key was accessed or uploaded. Owner-reported export/integrity/decryption PASS remains a mitigation; complete real recovery is still unaccredited. All new identities, places, prices, vehicles and transactions are synthetic. See SCHEMA_COMPATIBILITY_REPORT.md, LIMITATIONS.md, DECISION_LOG.md and the independent-QA/release-review handoff.
