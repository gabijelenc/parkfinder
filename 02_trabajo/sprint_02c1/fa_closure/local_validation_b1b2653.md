# Reproducible seed and FA regression

**Tested commit** `b1b265346b92f7f76f53a7dd907ead391a5924fe` on `fix/sprint-02c1-fa-h01-h02`. Run on 29 November 2026, Buenos Aires time. This supersedes the clean-install finding against `756dfa8`. [Previous run](local_validation_756dfa8.md) · [Execution logs and browser result JSON](evidence_b1b2653/execution_logs.zip) · [29 original PNG captures](evidence_b1b2653/screenshots/)

## Capacity and clean installation

PF-D17 requires the seed to write the same capacity on insert and upsert in both the legacy writable `total_capacity` column and `total_spaces`. Migration 01 supplies the missing column before the seed runs. An existing value initializes its missing counterpart. Existing non-null pairs retain their values during migration. The seed supplies both fields on every catalog upsert. DB-T03 now compares each active facility with its own active physical inventory, including QA. [PF-D17 decision record](https://docs.google.com/document/d/1Fi0D9XYmlp2X3ojgegGB-o049bTAM6ggM5mxmiA-3JQ/edit)

The run started with a new PostgreSQL 17.12 database. The container initialized the local Supabase roles, auth schema and JWT subject helper. GoTrue 2.183.0 created its Auth tables before any application SQL ran. PostgreSQL, PostgREST 14.1, GoTrue and the HTTP client shared an internal Docker network with zero published ports. SQL used the Unix socket with `psql -X -v ON_ERROR_STOP=1`.

Applied the five baseline files in filename order, followed by Sprint scripts 01, 02, 02 again, 04, 05, 06, 08 and 09. Executed suites 03, 07 and 10 on the final schema. Both seed passes used the versioned SQL directly. Three additional fixture databases exercised upgrades from legacy-only, canonical-only and dual-column installations. All three preserved the existing nonzero value of 17.

| Catalog check | Result on both seed passes |
| --- | --- |
| Declared and physical capacity | All 11 facilities matched individually. Eight commercial sites had 725 active spaces and three QA sites had four. |
| Catalog detail | 66 amenity records, 77 operating-hours records, 34 accepted vehicle types, 24 published demo reviews and ten active pricing rules |
| Repeatability | All seven seeded tables had identical ordered row fingerprints across both runs, including stable IDs and business fields, excluding update timestamps. |

The archive includes the per-facility values and fingerprints in `sql/seed-first.txt` and `sql/seed-second.txt`, the verification query in `seed_check.sql`, the migration sequence in `sql/sequence.txt` and the upgrade results in `sql/upgrades.txt`.

## Regression results from the tested commit

| Coverage | Result | Evidence in the archive |
| --- | --- | --- |
| FA-T01–10, DB-T01–12, H01–14 | 10/10, 12/12 and 14/14 PASS | Individual result rows and migration transcripts under `sql/` |
| Contention and price parity | 3/3 contention cases and 12/12 price scenarios PASS. The two last-bay races had one winner each. One of five rebooks succeeded after expiry. | `sql/concurrency.txt` |
| HTTP routing and races | 3/3 PASS. Two UUID accepts produced one extension. Two cancellations produced one internal reversal. The original ARS 5,400 equalled ARS 4,320 reversed plus ARS 1,080 retained. Events, audit and analytics agreed. | `sql/rest.txt` |
| Offline client contracts and domain | 13/13 FA and 31/31 domain cases PASS | `node.txt` |
| Chromium regression | 41/41 PASS across Sprint 1 (11), 2 (10), 2B (10) and 2C (10). Covered fallback, isolation, vehicle deletion, keyboard navigation and body/CTA contrast in both themes. | Four suite transcripts and result JSON under `browser/` |
| Browser → local PostgREST | Both FA scenarios passed. The UI accepted an issued UUID and displayed the partial demo reversal from the database. This pair of smokes used mocked sign-in and real booking RPCs. | `browser/db-smoke.txt` |
| Local Auth and client transition | Two admin-confirmed synthetic accounts logged in with email/password, had their own driver profiles and retained vehicle/booking isolation across a fresh login. Chromium loaded the legacy adapter from `448dfe0`, received `CLIENT_UPDATE_REQUIRED` without changing the booking, then reloaded the candidate adapter and applied an explicitly accepted server quote. | `sql/auth-transition.txt` |
| Public registration and logout | An isolated auto-confirming GoTrue instance exercised signup without sending email. The user received the driver role, created and deleted an unused vehicle, logged out, lost refresh-token access and signed back in with the same identity. | `sql/signup.txt` |

**Inspect the screenshots.** The two database-backed captures show the offer and cancellation history. The Sprint 2C captures include the checkout and mobile Auth views from the mock-backed regression. [Actual extension offer](evidence_b1b2653/screenshots/quote.png) · [Actual reversal](evidence_b1b2653/screenshots/reversal.png) · [Checkout](evidence_b1b2653/screenshots/s2c/s2c_04_checkout_hold_light.png) · [Mobile Auth](evidence_b1b2653/screenshots/s2c/s2c_07_mobile_auth_dark_390x844.png)

## Scope of acceptance

The local runs cover the automated portions of AC-V2-01 through AC-V2-05. The client transition used local copies of the adapters and a controlled browser reload. Live stable/preview versions, deployed caches, the remote Auth incident and remote SMTP delivery or rate limits remain unverified in this run. The screenshots are available for human review. Release and visual acceptance remain open. All accounts, inventory and payments were synthetic. Mercado Pago Test remained inactive throughout.
