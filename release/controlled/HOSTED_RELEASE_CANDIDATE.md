# Hosted preparation candidate

## Provenance and minimal delta

Base29c58b4 is immutable. This new local worktree/branch changes the runtime validator, adds runtime-policy.js and loads it on the three existing entry pages, extends the existing public build allowlist and academic server allowlist, and adds release preparation tooling/reports/tests. The only product-facing correction is a copy action for the existing secure manual credential. No pricing, availability, vehicle compatibility, holds, UUID extension, cancellation, operator SQL, audit, database schema or dataset implementation is changed in the principal candidate.

The masked credential in the base could not be copied with normal Ctrl+C in genuine Chrome. New button `copyOnlineQrToken` performs a user-gesture clipboard write, keeps the input password-masked, displays only a generic success/failure status and never falls back to showing/logging the raw secret. Desktop1440/mobile390/320 keyboard activation and real OS clipboard paste into another assigned operator session were tested. This is a release/UAT usability fix, not new hardware, scanning or a business capability. Clipboard permissions and actual mobile devices remain hosted UAT requirements.

P3-01..05 are preserved as accepted technical debt. New release tests use portable executable/state choices and visible selectors, but original test scripts/failures are not rewritten to imply their debt is closed. P3-03 was remeasured at320/390 in both languages/themes: necessary status-modal operation is accessible by click and keyboard, so no cosmetic redesign was introduced.

## Artifact identity

The hosted review output has a deterministic build ID, per-file SHA256, exact vendored dependencies and generated public runtime policy/config/CSP headers. It contains only the existing public allowlist, never source SQL/tests/journals/private state. The placeholder key intentionally fails closed. Full Source.zip, portable patch against29c58b4 and incremental bundle are separate from the static directory; never deploy Source.zip as a website.

A sealed identical native review artifact is retained as the known-good recovery reference. There is no previously accepted hosted Pages version; recovery to this tested artifact/config was rehearsed locally, not an invented historical hosted rollback. b1b2653 remains the preserved V2 UUID-compatible reference, not a certified native operator/Pages rollback.

The outer manifest provides the final derivative SHA and exact changed-file list. Independent acceptance of29c58b4 does not transfer automatically to this derivative; focused Antigravity retest is required.
