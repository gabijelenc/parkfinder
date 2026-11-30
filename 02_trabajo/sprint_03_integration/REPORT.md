# V3 integration checkpoints

## Traceability

Base V2: f03355a3da8fb82edfea6b1bb89548d29a3f71e6.
Preserved rollback: b1b265346b92f7f76f53a7dd907ead391a5924fe.
Worktree: /workspace/parkfinder-v3, branch integration/v3-academica.

| Checkpoint | Source commit or package | Local import checkpoint | Integrated evidence |
|---|---|---|---|
| H1 Urban Minimal v0.2 | Approved conceptual package 1loQ0tbeTX8Hsx4O-HZh2SLsDpwS8BtUL | 0d1bf07 | Driver layout/checkout, profile vehicle choice, both themes/locales |
| H2 Operator | c95b212c980c60ccdd9b9d29299f5a1b6c603bff | ee3bd7a | Same parking UUID enters assigned operator queue and SQL check-in/out |
| H3 Add-ons | 59f37752a53d708e2f9de172e22832c63a42dd1e | edd11ec | Optional consented wash attached to SQL parking; parking price retained |
| H4 EV optional | 691968aae573bb7f7ab513a299aa76a4f95b1a75 | ea1e40b | OFF default; explicit opt-in, sequential safety domain checks |
| H5 QA readiness | b0011fb92be45ac3fbfb749b8ffa5039a057e363, local snapshot base ac07da4399a6afc7c1eefb17acadb09fa5ec0d52 | 67d8221 | Partial Operator/Add-ons/EV patches and scoped transverse tests |

Import checkpoints record sequence and provenance. Runtime verification applies to the final integrated candidate, not independent certification of every intermediate commit.

The QA archive from private Drive has SHA256 bc81e3320bd901b8f5b23aadd0a794e65b3c00bb118ab2ff3c99f375361b1ede. All 13 manifest entries were verified. Partial patches 01 and 02 passed git apply --check and were applied once. The consolidated patch and Payments patch 03 were excluded. Relevant transverse tests were adapted from the provided tests, excluding Payments-dependent assertions. The upstream 116/116 is reported provenance and is not counted as a new run here.

## Implementation choices and corrections

Urban Minimal refines the existing functional shell with compact cards, progressive filters/details, an alternate mobile list/map, and explicit profile vehicle selection. The map is schematic and labeled as such. It requires no paid API or external tiles. The main engine, holds, tariffs and accepted UUID extension contract remain in V2 SQL/JS.

The academic bridge uses the provided module adapters. It maps garage slugs and reservation UUIDs, links optional simulated service orders, preserves the actual parking amount, and wires operator transitions to a local SQL function with role/assignment checks, row locks, idempotent replay, event/audit writes and QR revocation on exit.

During validation, fixes addressed transient identity initialization, a race between profile hydration and user-selected language/theme, a mobile bottom sheet below the visible area, dark text tokens overridden by light defaults, and preservation of the simulated check-in timestamp across SQL refresh. The tests now assert effective locale/theme, not just storage values. Registration/no-vehicle, multiple vehicles, hold replacement, extension and expiry were exercised against local SQL.

## Scope of evidence

New runs are recorded in the accompanying logs/matrices:
- 94 Node checks across the five preserved V2 domain/contract suites and the three V3 module suites plus five scoped readiness cases.
- Eight integrated workflow checks, including local SQL parking, linked services, operator propagation, cross-module wash guard and optional EV.
- 48 surface observations across three surfaces, four viewports, two themes and ES/EN. The matrix groups these into 16 rows. Effective locale/theme and horizontal overflow are asserted.
- Four vehicle/checkout checks, including zero/two vehicles, SQL hold replacement, keyboard UUID acceptance at 320 px, cancellation and expiry.
- Four preserved UI checks for favorites, comparison, filters and signout.
- Four local operator SQL checks, including foreign facility rejection, invalid transition, two-request races, event/audit uniqueness and QR revocation.

The selection is justified by the changes to navigation, rendering, shared state, vehicle choice and local operation transitions. Historical clean seed/financial/concurrency evidence remains separate. The current laboratory startup logs demonstrate baseline, full synthetic seed and 09 application from an empty local database.

## Boundaries and remaining review

Actual local behavior: PostgreSQL availability, physical inventory, quote/hold/confirmation, UUID extensions, cancellation and operator state/audit writes; CRUD and RLS use local PostgREST.

Simulated: identity, actor switching, module seed bookings, service orders/slots, EV energy/chargers, consent scenario, operational reference clock and cash-collection markers. Services and EV persist per browser profile. Their locks and cross-module guards are not commercial multi-user transactions. The integrated queue currently projects the designated academic driver account. Optional services are supported for the three catalog facilities and one purchase per linked parking reservation.

Residual limits: the owner reports successful encrypted export and 3/3 integrity/decryption checks, mitigating data-loss risk; integral remote backup recovery remains unaccredited on the Free Plan and no longer receives infrastructure effort in this stage. Real Auth, Storage object backup, Vault recovery, provider payments, commercial policies, hardware/browser accessibility certification and production operations remain future work.

GO for local academic demonstration and human review of the integrated candidate. Product Owner/team visual and process acceptance remains pending. NO-GO for changes to the remote database, migration 09 execution there, push, merge or deployment. Mercado Pago Test remains deferred under PF-D30. The sequence remains Urban Minimal → Operator → Add-ons → optional EV.
