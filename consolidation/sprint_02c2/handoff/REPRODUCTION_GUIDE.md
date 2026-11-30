# Reproduction — authorized isolated Linux lab only

Prerequisites: Python 3 (stdlib only), authorized local Docker daemon Unix socket, cached images `postgres:17.12-bookworm`, `supabase/gotrue:v2.183.0`, `postgrest/postgrest:v14.1`, `curlimages/curl:8.17.0`. Exact tested image IDs are in lab identity evidence. Docker is not available on the owner's corporate Windows computer: do not bypass those restrictions. Use an already authorized Linux/cloud lab or record BLOCKED. No cloud Supabase account/credentials, real backup, CLI link, SMTP, OAuth or Mercado Pago configuration is needed.

Extract source.zip to a new directory; verify source-SHA256SUMS first. Alternatively reconstruct the exact base and apply `from-29091b5.patch` using `git apply --check` then `git apply`, locally only. Never operate in the frozen worktrees. Keep the original source archives included in the private package outside the public repository.

From `consolidation/sprint_02c2`:

```bash
export PF_LOCAL_PREFIX=pf-s02c2-antigravity
python verify_sources.py dataset /absolute/path/ParkFinder-CABA-60-b91e1d0.zip
python verify_sources.py technical /absolute/path/ParkFinder_plan_consolidacion_CABA.zip
python verify_sources.py acceptance /absolute/path/ParkFinder_V3_Final_Academic_Beta_Acceptance_29091b5_Antigravity.zip
python lab.py start
python lab.py identity
python auth/provision.py
python tests/api_helpers.py
python rehearsal.py
python build_seeds.py
python run_validation.py
python tests/extended_validation.py
python tests/final_guard_validation.py
python audit.py
```

Use a fresh, unique `pf-s02c2-...` prefix. Existing network or volume names are refused; never attach old volumes, invoke an existing project's reset, or set a hosted URL. The DB is `parkfinder_sprint02c2_lab`. A second disposable DB `parkfinder_caba_demo` on the same new PostgreSQL instance is used **only** for the supplied rehearsal, preserving its original DB/session guard and final ROLLBACK unchanged. That secondary copy is synthetic, not a real recovery. The main import uses its stronger independent guard: exact DB name, actual PostgreSQL system identifier, protected marker, Unix socket and private per-session seal.

`lab.py start` creates one internal network, one new labelled data volume and pg/auth/rest/curl containers. It publishes no ports; tests run via Docker exec over the local Unix socket and internal service names. It accepts no remote connection argument. Generated passwords/signing material remain outside source in `/tmp/parkfinder-s02c2-private`. Do not print that directory or Docker environment. Public frontend Supabase URL/key remain disabled in the preserved candidate.

Five cancelled booking/payment examples are created through genuine local Auth and RPCs as a representative historical baseline. They are not copied remote records. The initial schema-only baseline has zero bookings/payments. `rehearsal.py` and the full validation runner expect a new lab and are not initialization commands for an existing database. The main suite's first import, deliberate collisions, guarded inverses, occupancy import and concurrency/lifecycle activities are intentionally stateful.

Run each suite sequentially; do not run result writers in parallel. Full suites must start from a fresh lab. `PF_S02C2_RESUME=N` is reserved for investigating an identified interrupted case against the deliberately preserved same lab; retain original logs/results and explain the reason. It is not a clean-rebuild substitute or a retry mechanism for flaky product behavior.

Every import retains the manifest of rows actually inserted. For a targeted additional replay, import `lab` in a local Python process and call `lab.script('catalog_seed_local.sql')` or `lab.script('occupancy_seed_local.sql')`; this supplies the local session seal without exposing it. Scripts are not remote-ready SQL-editor content. No direct Auth-table writes occur in the new import.

The reference window is fixed at **2026-12-07 12:00–14:00 ART**, not automatically shifted. Tests that use ordinary booking RPCs require execution before the specified future fixture dates. After that time, keep the dataset's historic interval and record the new-booking tests BLOCKED or obtain a separate approved test window; do not silently move the fixtures or alter the system clock.

Seed replays do not restore a clean demo after legitimate activity. Extended tests cancel fixtures and intentionally preserve them; the final active occupancy therefore differs from the clean 2262 reference. For a clean reference use a new lab, not a replay/reset of this database. An inverse after modified/dependent activity must STOP. Diagnose and propose a forward correction, preserving financial traces.

Optional final teardown, only for the just-created synthetic lab:

```bash
python lab.py stop
```

This removes only matching labelled containers, their network and their exact named volume. It does not touch any older candidate. Keep sanitized evidence first. The real backup recovery is not part of these commands and remains BLOCKED.
