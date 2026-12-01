# Academic UAT — nontechnical team script

**Status: prepared, not executed by MBA participants.** Run hosted UAT only after publication authorization and M02. Use the exact owner-provided HTTPS link; parkfinder-mba.pages.dev is currently only proposed. Never paste credentials/access tokens into chat, screenshots, email, Drive or issue logs.

## Before starting

Owner privately supplies four individual logins: DriverA, DriverB, OperatorA, OperatorB. Proposed public aliases/UUIDs are in auth/team_accounts.review.json, with no passwords/cloud accounts. OperatorA is assigned Demo Ámbar01 · Agronomia; OperatorB Demo Brisa02 · Almagro. No shared credential. Use separate browser/private windows for each role, and prepare a computer plus a real phone. Owner chooses a future date/12:00–14:00 ART slot explicitly; use the planner if the historical07Dec2026 window has expired. Do not move old reservations or assume58 available on another date.

Scope card: synthetic catalogue and ARS estimates/accepted prices; no real payment, physical barrier or machine scan. EV defaults OFF, Mercado Pago deferred. Online wash/EV orders are not shared transactions and are not contracted; local academic simulations are labelled separately. If the browser requests clipboard permission, allow it only on the approved site. If copy fails, record the generic message and ask the release owner; do not reveal the password field or use developer tools.

| # | Participant action (ES/EN labels) | Expected / evidence to record |
|---|---|---|
| 1 | Open the approved link on computer | Correct build/site, no configuration error or unexpected login/domain |
| 2 | Open it on a real phone, both orientations if practical | Search/actions reachable by scroll; no obstructed controls; record device/browser/resolution |
| 3 | DriverA uses Ingresar / Sign in with own credentials | Own profile/vehicle/history; never another user's data |
| 4 | Choose explicit future date, vehicle and destination; Buscar / Search | Availability is for that interval; no QA-only facility |
| 5 | Compare two facilities/prices | Differences and current quoted totals are clear; no fixed historical price assumption |
| 6 | Choose assigned Demo Ámbar01 and reserve using Pagar en cochera / Pay at garage | Review total by scrolling before confirm; hold/expiry/errors visible; confirmation produces one SQL booking; no real charge |
| 7 | Mis reservas / My bookings → Ver QR / View QR → Copiar token seguro / Copy secure token | Graphic explicitly illustrative; credential stays masked; success status confirms clipboard copy |
| 8 | In separate OperatorA session, select assigned facility, paste only in that booking's token field, Validar QR / Validate QR | Validates without changing booking state; record booking code/status, never token |
| 9 | OperatorA presses Check-in | One checked_in transition; repeat gives no duplicate operation |
| 10 | DriverA refreshes and requests an extension when available | Read increment/new total and breakdown before accept; accepted quote_id is used, no duplicate extension |
| 11 | OperatorA refreshes the same booking and Check-out | Completed once; token revoked; reentry denied; no claim of real collection |
| 12 | DriverA opens completed history | Correct original/increment/final amounts and state; no active completed QR action |
| 13 | Create/use a separate cancellable synthetic reservation; Cancelar / Cancel | Explicit policy/result, no double cancellation. Pay-at-garage is not a collected/refunded payment. Approved demo reversal is shown only under the owner-approved09 contract and remains internal simulation |
| 14 | OperatorB signs in; look for A's reservation | Only B's assigned facility appears; A's reservation is absent. If a prepared B booking is used, pasting A's token into B's field must reject without mutation. No developer tools needed |
| 15 | DriverB verifies own-only records; each participant Cerrar sesión / Log out; reload | User data cleared; protected actions require login. Default global logout may end that user's other device sessions; no shared account |

Record per step: date/time ART, full version/build ID supplied by owner, participant alias, device/browser, action, expected/observed, PASS/FAIL/BLOCKED, booking code (synthetic), sanitized screenshot and defect ID. Never include passwords/raw credentials. Reviewer separately checks authoritative SQL/event/ledger results under approved scope.

Stop for data of another user, wrong role/facility, real payment/provider traffic, misleading refund, inaccessible required action, stale mixed version, exposed QA, token accepted after revocation, blank/error screens or missing private access. Owner triages severity; no spontaneous SQL/data edits or retries of uncertain writes.

Participant acceptance: __________. PO scope/signoff: __________. Open defects/limits accepted: __________. These blanks are not completed by Codex.
