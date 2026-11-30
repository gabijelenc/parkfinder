# V3 UAT stabilization — candidate for independent revalidation

Date: 2026-11-30 (America/Buenos_Aires).
Base: functional `9c0cd8e862363864011490be1e6776528cb439fe` plus documentation `d97469697f5226092052d6927d60b0bcf313bc96`.
Branch: `fix/v3-uat-stabilization`. The delivery provenance records the frozen full candidate SHA. CABA seed `b91e1d0` remains separate and is not included or loaded in this candidate.

## Source evidence and discrepancy

Antigravity's original ZIP was read, preserved without modification, and verified: SHA256 `cedf08e70a09a198b99c87b574ce6901d338b2feed004079279f57a0baa7d6b0`; all 15 inner manifest entries match. Source: https://drive.google.com/file/d/1T1I3l7DA66HRk0ESEpK30jNOQbVrU26j/view . The linked native Google Doc API returned HTTP 429; the verified ZIP's Markdown report and raw logs were used. No source report was edited.

The final report calls UAT-08B split-brain/cancelled, but `task-689.log` and `uat_part3_observations.json` record **SQL confirmed, EV charging, SPLIT_BRAIN=False**, while `task-765.log` records **CANCEL_BTN_COUNT: 0** and **SQL_AFTER_CLICK: ... confirmed**. Thus the historical report does not substantiate a successful cancellation click for EV. The old academic client already had an EV-only guard. The wash-active defect is supported by raw logs. This candidate replays UAT-08B with a visible, code-specific button and records both policy result and absence of a SQL cancellation request, not an inferred retrospective failure.

## Defect disposition

| Defect | Change and observed outcome | Scope / disposition |
|---|---|---|
| DEF-01 P1 | Internal PostgREST address resolution cached in product transport; at most one retry for pre-connection errors 6/7. Timeouts/invalid responses never replay writes. HTTP failures return sanitized 503 JSON. Browser parking reads coalesce and cache for 1 second. Services renders a bilingual retry panel and action rejection feedback. | Fixed for local revalidation. Ten consecutive direct loads in default contexts: 10/10 rendered, one parking read each, zero page/console errors, no external requests. No route override, CSP bypass, browser retry or request serialization in these loads. Deliberate 503 injection is a separate recovery test. |
| DEF-02 P1 | Canonical operator `totalAmount` plus compatible `totalAmountArs` aliases; SQL and standalone service projections refresh rather than duplicate. Attached simulated services are included once. Simulated cash marker survives projection refresh. | Fixed. 18000 parking + 8500 wash = 26500 on linked Services, Operator, single-booking KPI, simulated cash and CSV; no N/A/zero substitution. |
| DEF-03 P1 | Both entry points call the same cancellation policy. Readable local operational state and native adapter approval are required before SQL; active wash/EV blocks immediately. Rejections propagate, the UI explains them, and a backend rejection restores the browser snapshot. ALREADY_CANCELLED is normalized as a successful idempotent replay. | Fixed within the browser-local simulation boundary. Visible wash and EV clicks leave SQL confirmed, QR active and amounts unchanged, with zero SQL cancellation requests. Permitted cancellations propagate and revoke QR; demo refund preserves SQL amount. |
| DEF-04 P2 | Service links attach to active booking QR/actions, not extension eligibility. | Fixed: demo_simulated Recoleta confirmed booking has a Services link. |
| DEF-05 P2 | Linked projection refreshes SQL parking subtotal/end time after extension; accepted original parking subtotal retained. My bookings/QR show SQL parking, simulated services and combined gross separately. Cancelled gross is labelled original, not due. | Fixed for current linked flows. SQL remains authoritative only for parking; service charges remain explicitly simulated/browser-local. |
| DEF-06 P2 | Completed/inactive reservations cannot render an admission QR; QR button refreshes SQL status first. SQL token revocation and operator transition remain unchanged. | Fixed: completed tab has no QR action, stale direct modal invocation refuses rendering, zero active SQL tokens after checkout. |
| DEF-07 P2 | Bilingual checkout dialog hint explains advancing the simulated clock; guide updated. | Addressed without changing time or payment rules. |
| DEF-08 P2 | Mobile target minimums raised on language/theme/sort controls and operator QA chips; nav anchors aligned. | Addressed: targeted controls >=40px at 390/320, ES/light and EN/dark; no horizontal overflow. Existing full layout regression also passed. |
| DEF-09 P2 | Seed EV rows hidden while pilot is OFF. | Addressed without rewriting seed financial history or enabling EV. |
| DEF-10 P3 | Academic backend badges say Local SQL (demo); top navigation keeps simulation scope visible. | Addressed. |
| DEF-11 P3 | Localized recommendations heading, nav alignment, stale EN footer corrected. | Partly addressed. The two existing detail affordances are retained; cosmetic consolidation deferred to avoid unrelated navigation changes. |
| DEF-12 P3 | No-show remains panel-local and is explicitly described in the dialog/guide. | Documented limitation, not a new SQL transition. Check-in/out alone persist in the local operator SQL. |

## Validation selection and evidence

New focused evidence:
- 21 workflow checkpoints including the ten direct loads, explicit recovery, breakdown/UUID extension, operator KPI/cash/CSV, QR revocation, wash/EV cancellation guard, demo_simulated link, permitted cancellation/replay and simulated refund.
- A final separate ten-load run after the last error-boundary change uses default contexts and records zero browser console/page errors; these duplicate load IDs are **not counted twice**.
- Four deliberate rejection/rollback/fail-closed scenarios. Fault injection is labelled and excluded from the direct-load stability measurement.
- Four transport unit cases verify bounded pre-connection retry and no write replay after an uncertain timeout/invalid response.
- Twelve focused mobile observations: three surfaces, 390/320, ES/light and EN/dark; target sizes, no overflow, locale/theme and EV OFF visibility.

Selected regression reruns, separately identified from historical acceptance:
- 94 Node checks across existing core, S2/S2B/S2C, FA contract and Operator/Add-ons/EV/readiness suites.
- Existing integrated suite: eight workflow checks and 48 surface observations grouped in 16 layout rows across desktop/mobile, ES/EN, light/dark.
- Four vehicle/checkout cases (including 320px accepted UUID extension and expiry), four preserved UI cases, six cancellation-suite checkpoints (three are setup), and four local operator SQL checks (facility rejection, state validation, two-request races, event/audit uniqueness and token revocation).

The shared integration boundary, newly loaded native policy adapter, projection, QR action and mobile controls justify this coverage. The complete historical 150-check matrix was not repeated or relabelled. The consolidated delivery matrix associates actual logs and screenshots; final observed counts are in `RESULTS.json`.

## Iteration record

The verified UAT source was preserved. Initial functional test instrumentation tried Playwright string polling under CSP and was corrected to DOM-based waits, without disabling CSP in the focused test. Test selectors were corrected to the actual completed-tab attribute and language was selected through the UI to avoid depending on a previous regression's saved locale. A fixture wash was completed via its real simulated operator transitions to release a resource slot before later cancellation cases. Existing test harness URLs/container names were parameterized to prevent hitting the frozen lab. A strict console check exposed a missing favicon; the local server now returns an intentional 204. These harness/product iterations are distinguished from the passing final runs. No old candidate or UAT evidence was rewritten to improve a result.

## Boundaries and preservation

The candidate uses **pf-v3-uat** on an internal Docker network, zero published container ports, loopback HTTP **127.0.0.1:3207**, PostgreSQL 17.12, PostgREST 14.1 and synthetic data. It recreates the same original 11 facilities / 729 bays and migration 09 from versioned scripts. Existing frozen pf-v3-academic and CABA labs/data are not reset. Original Antigravity SQL data were not provided as a restorable snapshot; the report/logs/screenshots are preserved and equivalent scenarios are recreated with synthetic UUIDs, not claimed as the original Antigravity records.

No `supabase/` migration or schema, SQL pricing/capacity engine, inventory definition, quote UUID function, financial ledger function or RLS/grant changes are included. No remote Supabase/Cloudflare operation, push, merge, deployment, permission/credential change or payment activation occurred. V2 f03355a, rollback b1b2653, 9c0cd8e/d974696 and the CABA branch remain preserved.

Services, EV, identity, operational clock, incidents, no-show and collection markers remain simulations. Cancellation guards coordinate one browser origin and do not create a distributed transaction with SQL, protect against direct SQL, or synchronize independent browser profiles. A failed/uncertain transport result requires reviewing local state before retrying; no timeout write is replayed automatically. The unchanged SQL cancellation remains idempotent. Existing split-state data with active work are reported for review rather than silently forced into cancellation. Real backup restoration remains unaccredited and remote NO-GO persists.

## Recommendation and human gate

**GO for independent Antigravity revalidation of this new frozen stabilization candidate.** This is not final academic acceptance or permission for a live presentation. Antigravity should repeat DEF-01 ten direct loads without harness mitigation, monetary reconciliation/CSV, actual visible UAT-08B and wash clicks, permitted cancellation/replay/refund, completed QR refusal and the 5–7 minute demo. Product Owner/team approval remains required before declaring the candidate accepted. **NO-GO remote remains**, and Mercado Pago stays deferred/disabled under PF-D30. CABA remains a separate optional seed pending completion of stabilization.
