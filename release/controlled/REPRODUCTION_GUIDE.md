# Reproduce the authorized local release rehearsal

Scope: an authorized Linux machine with Docker, Python3.12+, Node24, OpenSSL, Playwright1.62.0 and Chromium. No Windows/corporate infrastructure changes are required or authorized. Use the cached container image versions/digests in manifests/runtime-images.json. Tests use fresh genuine local GoTrue/PostgREST/PostgreSQL instances, not browser route mocks. Network policies must permit the local Docker socket and private bridge; no cloud project URL is needed.

Extract Source.zip into a new disposable directory. Run commands from that directory. Do not use a frozen Git worktree as test output. Archived evidence is overwritten by replay, so retain the downloaded original archive and its SHA256 separately. A single TLS harness uses ports3443/3444; run serially, with no existing release harness listening there. Dates are the frozen December7–9,2026 regression fixtures, not a timeless demo guarantee; after expiration select a new approved UAT window using the planner and review tests rather than silently shifting seed dates.

```bash
python -m pip install playwright==1.62.0
export PF_CHROMIUM_PATH="$(command -v chromium)"
export PF_LOCAL_PREFIX=pf-s02c3-release-01
export PF_S02C2_STATE="$(mktemp -d /tmp/pf-release-private-XXXXXX)"
chmod 700 "$PF_S02C2_STATE"
python readiness/sprint_02c3/tests/bootstrap.py
python release/controlled/tests/fixtures.py
python release/controlled/frontend/prepare_local_tls.py
python -u release/controlled/frontend/local_tls_gateway.py
```

The last command runs in a dedicated terminal. In another terminal at the same extracted source directory, export the **same** prefix, private STATE path and Chromium path, then:

```bash
node release/controlled/tests/runtime_policy_tests.js
python release/controlled/tests/build_review.py
PF_ONLY_CORE=1 python release/controlled/tests/native_hosted_flow.py
python release/controlled/tests/credential_copy_after.py
python release/controlled/tests/hosted_views.py
python release/controlled/tests/release_security.py
python release/controlled/tests/rollback_config.py
python release/controlled/tests/web_policy_negative.py
python release/controlled/tests/export_security_review.py
python release/controlled/tests/catalog_review_rehearsal.py
```

Catalog review creates/removes its own independently fresh `pf-s02c3-release-catalog-review` lab. The security/API suite intentionally logs out users; do not run tests concurrently. Passwords, JWT signing material, lab seals, identity journal and the ephemeral TLS key are generated only in owner-controlled STATE and must never be uploaded or committed. Tests SPKI-pin only that ephemeral local certificate. No public-CA/device acceptance is implied. If assets change, stop the exact local gateway process, run frontend/rebuild_local_tls.py and restart it; never point this gateway at a cloud URL.

## Explicit, separate09 financial rehearsal

Keep the primary lab running. This test is not bootstrap behavior. Create a second disposable copy of Source.zip, export the same private STATE but prefix `pf-s02c3-release-financial09`, and run bootstrap.py there. Do not run fixtures.py there first (the financial test creates its own vehicle). Then:

```bash
PF_LOCAL_PREFIX=pf-s02c3-release-financial09 python release/controlled/tests/financial09_rehearsal.py --explicit-local09-rehearsal
```

It verifies the primary's pre09 cancellation definition is unchanged and applies09 only in the secondary physical lab. Copy the sanitized financial09.json/log back to the evidence collection, not the private journal. Reuse of an existing lab/volume is refused. The tested source09 SHA is pinned; there is no remote connection option. The separate financial test is not an attestation of the real effective cloud schema or recovery.

## Build review only

```bash
python release/controlled/frontend/build.py --config release/controlled/frontend/runtime.hosted.review.json --out ./review-public --review-only
python release/controlled/frontend/plan_uat_window.py --uat-date 2027-01-20 --out ./uat-date-proposal.json
```

The example date is explicit and must still be future at execution. Planner is a dry-run with zero DB writes. Build is network-free, deterministic and has an intentionally unusable key. Do not open the real-target review build as a connected test, deploy it or substitute any secret. Production key/target binding, future execution SQL, all remote steps and UAT require separate authorization.

## Cleanup and evidence verification

Stop the exact foreground gateway with Ctrl+C. Remove only the named owned disposable labs via `python consolidation/sprint_02c2/lab.py stop`, once with each exact release prefix; never use docker prune. Preserve public evidence outside private STATE; remove private STATE only when its owner approves. Verify downloaded ZIP SHA and every SHA256SUMS entry, CRC and the Source.zip tracked-file manifest. Artifact verification results and exact candidate binding are in the outer delivery manifest, because a commit cannot contain its own SHA. See RELEASE_GATES for every remote STOP.
