# Reproduction — local synthetic only

Requirements: Linux local Docker Unix socket, existing PostgreSQL17.12-bookworm/GoTruev2.183.0/PostgRESTv14.1/curl8.17 images; Python3.12+, Node, Playwright Chromium. The Docker-enabled Codex lab does not bypass the owner's corporate Windows Docker restriction. No real credentials are needed. Use a fresh prefix per independent run and a private state directory outside source.

From full source root:

```bash
export PF_LOCAL_PREFIX=pf-s02c3-independent-01
export PF_S02C2_STATE=/tmp/pf-s02c3-independent-private
python readiness/sprint_02c3/tests/bootstrap.py --regression
python readiness/sprint_02c3/tests/operator_api_cases.py
python readiness/sprint_02c3/frontend/gateway.py
```

The last process serves loopback3313 only. In another private local terminal, run tests/native_browser.py then tests/native_views.py serially (same four test identities; do not run suites concurrently because global logout correctly revokes their other sessions). Browser paths assume3313. `PF_ONLY_CORE=1` skips layout duplication in native_browser. `PF_ONLY_MOBILE_FLOW=1` skips layout variants in native_views; `PF_ONLY_SESSION=1` additionally isolates logout. Default complete run covers all.

Without --regression bootstrap applies catalog/occupancy, verifies clean2267/2267 before QA, compares C04 and applies only guarded local readiness deltas. With --regression it first executes the supplied precommit rehearsal and X01..29 in order, before C04 hardening. Source input evidence/technical-plan files are included; original package authenticity is separately verified by supplied manifests. Baseline's five synthetic bookings are created through genuine GoTrue/SQL RPC, not imported real cloud records.

Inspect private STATE locally for generated individual passwords; never send it to chat/Drive or include Docker environment dumps. Public mapping names/UUIDs are in auth/online_identity_mapping.json. API test provisions driver vehicles. Auth journal test owns only its test batches:

```bash
python readiness/sprint_02c3/tests/auth_journal_cases.py
python readiness/sprint_02c3/tests/runtime_config_cases.py
python readiness/sprint_02c3/tests/postflight.py
python readiness/sprint_02c3/tests/synthetic_recovery.py
```

Synthetic recovery uses a fresh PostgreSQL-only target and an exported consistent snapshot, no real encrypted file. Do not run it at the same time as role/schema-changing tests. Raw dump/Auth records remain private/transient and are removed after comparison.

Cold and race tests own new separate prefixes. cold_boots.py uses pf-s02c3-cold-1..5; rollback_races.py accepts --case quote_writer|quote_inverse|booking_writer|booking_inverse|finance|qr|audit|favorite|timeout_retry with a fresh PF_LOCAL_PREFIX; its full run uses PF_RACE_PREFIX (default pf-s02c3-race-final) plus1..9. Use a new PF_RACE_PREFIX when replaying. Scripts refuse existing resources. Capture and sanitize logs before retry; never force-delete unknown volumes. See evidence/rollback-races for exact commands. After review:

```bash
python consolidation/sprint_02c2/lab.py identity
python consolidation/sprint_02c2/lab.py stop
```

Stop removes only the named owned new stack, not prior candidate resources. Gateway is a separate loopback Python process; stop that exact process too. Preserve evidence before teardown.

## Legacy academic regression, explicitly separate

Use datasets/caba_demo_60/lab.py init, then seed, then serve with a new pf-s02c3-* prefix and PF_V3_PORT/PF_LOCAL_DB according to that tool's --help. Main mode intentionally skips09. To reproduce unchanged paid-refund legacy expectations ONLY, create a different explicitly named academic09 lab and apply the existing reviewed09 script there using local lab.sql, before seed; confirm its source SHA913a4347d1e6b01ef6f073fb7b9eafe83806427bd8b1e97d57a1fb0cc1298390. Never apply it to main/native stack or cloud. See sql/MIGRATION_09_SCOPE.md and evidence/academic09-scope.json. Run tests/e2e_v3_uat_stabilization.py against that explicit loopback base; no interceptors in the ten direct loads.

## Public artifact

```bash
python readiness/sprint_02c3/frontend/build.py --config readiness/sprint_02c3/frontend/runtime-config.example.json --out work/public
```

Output must not exist. This public-only output uses a placeholder key and is NOT a ready hosted deployment. Identical inputs produce identical byte manifests; full Source.zip additionally includes source/tests/evidence and must never be uploaded as static hosting output. No deploy command is executed or required.

Time sensitivity: baseline business RPCs use06Dec2026 and the required reference uses07Dec2026 ART. Execute the documented fixed-date scenario before those future-date guards expire. Do not silently shift or regenerate the dataset for a later review; document a separately reviewed lab-clock/new-time scenario if needed.

Exact separate legacy09 sequence (a different terminal/prefix, not the native stack):

```bash
export PF_LOCAL_PREFIX=pf-s02c3-academic09-review
export PF_V3_PORT=3333
export PF_LOCAL_DB=parkfinder_caba_demo
python datasets/caba_demo_60/lab.py init
python - <<'PY'
import importlib.util, hashlib
from pathlib import Path
p=Path('datasets/caba_demo_60/lab.py').resolve()
s=importlib.util.spec_from_file_location('legacy_lab',p)
lab=importlib.util.module_from_spec(s)
s.loader.exec_module(lab)
assert lab.PREFIX == 'pf-s02c3-academic09-review'
m=Path('supabase/sprint_02c/09_sprint_02c1_fa_h01_h02.sql')
assert hashlib.sha256(m.read_bytes()).hexdigest() == '913a4347d1e6b01ef6f073fb7b9eafe83806427bd8b1e97d57a1fb0cc1298390'
lab.sql(m.read_text())
PY
python datasets/caba_demo_60/lab.py seed
python datasets/caba_demo_60/lab.py serve
```

In another terminal with those same three variables, run:

```bash
export PF_V3_BASE=http://127.0.0.1:3333
export PF_V3_EVIDENCE=/tmp/pf-s03-independent-academic09-evidence
python tests/e2e_v3_uat_stabilization.py
```

Keep that compatibility result separate from main pre09. No migration is executed by merely building source or starting the native gateway.
