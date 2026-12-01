# Technical report

## Provenance and architecture

The new local branch starts at 751bee6, not an older functional snapshot. SHA/CRC source checks, original Antigravity evidence and C04 binary definitions are retained under reference/evidence. Initial worktrees, references and all 352 tracked base file hashes are recorded in evidence/initial-state.json. Final preservation and patch reconstruction are separately verified in the outer manifests.

Main topology: fresh `pf-s02c3-online-beta` internal Docker network/volume, PostgreSQL 17.12-bookworm, GoTrue v2.183.0, PostgREST v14.1, curl 8.17.0. Database name is `parkfinder_sprint02c2_lab` on a new physical cluster (system identifier in evidence). There are zero published database/Auth/REST ports. Conventional loopback HTTP gateway 3313 preserves native Auth/REST request bytes, JWTs, response bytes and status. It does not substitute users or business results. Container identities/network labels and current private IPv4 are checked on each upstream request. No external providers are required.

The gateway binds 127.0.0.1 only and does not expose the private Admin API. The separate academic bridge uses ports 3323/3333 and is explicitly simulated; it is never used as positive native-auth evidence.

## Changes

Affected source groups: lab.py TCP/readiness/routing; auth/provision.py durable journal; build_seeds.py and regenerated inverse SQL; runtime-config.js/runtime-mode.js and vendored MIT Supabase SDK; supabase-client.js explicit native mode/error boundary; academic-session.js/integration-bridge.js and operator/addons controllers mode guards; native online module; index/checkout/profile/QR integration; academic server asset allowlist; exact cross-user regression and completed-booking test preconditions. Added local SQL has lab-seal/physical-identity guards. There are no changes to the business UUID-extension implementation or total-capacity schema/dataset.

Follow `manifests/changed-files.json` for the exact file delta and hashes. Evidence files regenerated from actual S03 executions are changes too; old reports inside the prior sprint directory remain clearly historical. The S03 consolidated matrix is authoritative for this handoff.

## Safety and data

RLS and constraints remain enabled. Operator wrappers are INVOKER; private definer helpers perform JWT UID, live Auth-session, SQL role and assignment checks. Grants do not give operators general bookings/payments/token table access. Security-definer reads exist to return minimal assigned-facility operational projections. Search paths are fixed and names qualified. Public catalog, quote and hold entry points deny QA fixtures regardless of UI flags. Trusted local postgres retains fixture access for regression only.

The seed's total_capacity/total_spaces/physical-space equality is unchanged. EV bays are part of physical capacity. Main SQL preserves exact pre09 cancellation and UUID extension. Read the separate migration09 scope note before attempting any compatibility scenario.

## Test method and limits

Positive native tests use real GoTrue-created individual users, genuine tokens and independent browser contexts, without route interception or CSP bypass. Deliberate academic 503 injection is a separate recovery-negative test, not one of the ten direct-load proofs. Cold starts, rollback races and recovery each use new owned resources. The inverse is a local maintenance tool with exclusive locks, not a zero-downtime commercial migration.

See TEST_RESULTS.json, raw logs and the matrix for exact results. Expired QR, revoked session, foreign owner/operator, anonymous use, duplicate token, concurrent check-in/out, quote races and financial invariants have dedicated checks. Camera/hardware, hosted cache behavior, delivery email, production MFA, performance/load testing and real-backup restore are not claimed.
