# FA-H01 and FA-H02 local validation

The subsequent clean rebuild resolved the seed failure recorded here. [Validation of b1b2653](local_validation_b1b2653.md)

Run date in Buenos Aires: 2026-11-29. Fork `gabijelenc/parkfinder`. Local branch `fix/sprint-02c1-fa-h01-h02` from `756dfa81ec3013fe9760d4e79f5c22db90e6ff74`.

## Results

| Suite | Observed result | Evidence |
| --- | --- | --- |
| FA-T01–10 | 10/10 PASS | RPC grants, legacy timestamp rejection, UUID acceptance and replay, pending cancellation and capacity release, full and partial demo reversals, cross-user rejection, historical accounting, external-approved guard |
| DB-T01–12 | 12/12 PASS | RLS and grants, auth trigger, seed, interval and vehicle validation, price lock, extension, expiry, user isolation, local payment stub |
| H01–14 | 14/14 PASS | Payment states, quote expiry and replay, price and hours revalidation, expired overlapping holds and analytics |
| PG-CONC-01–03 | 3/3 PASS | One winner and nine rejections for one bay. One winner and seven rejections for the last of two bays. Late confirmation returned `INVALID_BOOKING_TRANSITION`; one of five rebooks won and one active row remained |
| PG-PARITY-01–12 | 12/12 PASS | JavaScript and PostgreSQL totals matched in all 12 pricing scenarios |
| Local PostgREST integration | 3/3 PASS | Named argument routing and authorization, parallel UUID acceptance, parallel demo cancellation |
| Playwright browser regression | 41/41 PASS | Sprint 1: 11/11. Sprint 2: 10/10. Sprint 2B: 10/10. Sprint 2C with local mocks: 10/10 |
| Browser with local PostgREST RPCs | 2/2 PASS | FA-H01 quote preview and acceptance. FA-H02 partial demo reversal in booking history and analytics |
| Offline Node | 13/13 FA contract checks and 31/31 domain cases PASS | Core and Sprint 2, 2B and 2C domain suites |

**FA-H01.** PostgREST 14.1 routed `p_new_ends_at` to `CLIENT_UPDATE_REQUIRED` and left the booking end time and amount unchanged. It routed `p_quote_id` to the UUID overload. Anonymous requests, another user's quote and an unknown quote were rejected. The two parallel requests for one quote returned one application and one idempotent replay. The database contained one extension event, one payment increment event and one audit entry. The Chromium smoke used the app's extension modal and sent exactly the offered UUID on confirmation.

**FA-H02.** SQL covered pending cancellation, full and partial demo reversals, audit and event counts, cross-user isolation, historical unreconciled records and rejection of an external-approved synthetic fixture. In the PostgREST cancellation race, one request succeeded and the other returned `ALREADY_CANCELLED`. The original amount stayed at ARS 5,500.00, with ARS 4,400.00 reversed and ARS 1,100.00 retained. The booking event, payment event and reversal audit entry each appeared once, and analytics matched the stored split. The browser showed the simulated reversal and fee in booking history and loaded the reversal KPI.

The Sprint 2C mock now issues a five-minute quote tied to a booking and driver, accepts only the named `p_quote_id` contract for mutation, and models missing, expired, stale and replayed quotes. Its browser flow checks the expiry label, exact quote applied and extension event. Checkout verifies the current inactive Mercado Pago state, and the analytics fixture provides the current demo accounting fields.

## Local environment and migration sequence

- The managed Docker daemon ran out of space while extracting `supabase/postgres:17.6.1.136`. The successful run used `postgres:17.12-bookworm` in UTC, `postgrest/postgrest:v14.1` and an internal Docker network with zero published ports. SQL ran with `psql -X -v ON_ERROR_STOP=1` over the database container's Unix socket. Fixtures used synthetic parking inventory, drivers and payments.
- A local Auth fixture supplied the roles `anon`, `authenticated`, `service_role` and `authenticator`, an `auth.users` table with `id`, `email` and `raw_user_meta_data`, and `auth.uid()` reading the request JWT subject. PostgREST used locally signed synthetic JWTs. The browser-to-database smokes used the real RPCs through a loopback test bridge with mocked sign-in and profile data.
- Applied baseline migrations `20261126000100` through `20261126000500`, then Sprint 2C script `01`. On the first attempt, `02_demo_seed.sql` failed with `column "total_capacity" of relation "parking_facilities" does not exist`. The seed requires a legacy column absent from the versioned baseline and `01`.
- To continue, ran the following compatibility statement only in the disposable database. Then ran the unmodified scripts `02`, `04`, `05`, `06`, `08`, `09` and the SQL suites `03`, `07`, `10` against the resulting schema. The seed produced 8 commercial garages and 725 spaces plus 3 QA garages and 4 spaces.

```sql
ALTER TABLE public.parking_facilities
  ADD COLUMN total_capacity integer NOT NULL DEFAULT 0;
```

## Limits

- The clean-install seed gap remains in the versioned scripts. The successful suites depend on the local compatibility statement above.
- Browser coverage used Chromium 156 and Playwright 1.62. The reported runs restricted browser traffic to loopback. Earlier legacy screenshot helpers attempted external map tile URLs and recorded zero successful tile responses.
- The local result covers SQL privileges, JWT claim handling and PostgREST routing. Supabase Auth service flows, deployed-client upgrades and caching, and the shared Supabase environment were outside the run. FA-H01 rollout remains unverified.
- FA-H02 evidence is for internal simulation. Historical reconciliation and actual payment-provider processing were outside scope. Local tests exercised the disabled-state guards and inert stub. Mercado Pago Test stayed inactive.
- All database operations stayed inside the disposable environment. The branch and edits stayed local, with no push, merge or deployment. Raw SQL, concurrency and HTTP logs are in `/workspace/work/parkfinder/sql`. Browser logs and result JSON are in `/workspace/work/parkfinder/browser`, and offline output is in `/workspace/work/parkfinder/node.log`.
