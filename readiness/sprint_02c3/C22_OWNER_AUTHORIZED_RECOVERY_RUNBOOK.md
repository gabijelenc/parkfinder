# C22 — owner-authorized real recovery runbook

**BLOCKED_PENDING_OWNER_AUTHORIZATION**

No real backup, encryption phrase/private key or private phrase document was accessed. Owner-reported prior EXPORT_COMPLETE, SHA integrity 3/3 and age decryption 3/3 mitigate loss risk but do not prove full recovery. Synthetic evidence is separate and cannot close C22.

1. Owner identifies the encrypted database.dump.age, reference.json.age and roles.sql.age plus original manifest, timestamp and exporter version privately; do not paste contents/credentials into chat.
2. Verify original encrypted SHA256 against the owner-held manifest before decrypting; record sanitized filenames/hash/date only. Do not assume filename implies snapshot freshness.
3. Inventory included schemas and explicit exclusions from the original exporter command. Confirm public, Auth data and roles/functions/RLS/grants/extension requirements rather than relying on a successful pg_restore listing alone.
4. Record exact PostgreSQL/pg_dump/pg_restore, extension and Auth schema migration versions. Install compatible existing local tools; do not buy services or change the Free plan.
5. Create a fresh isolated local cluster with a new volume/system identifier, no outbound network, no published ports, no running GoTrue/REST/Edge/email/payment providers. Never reuse a candidate database or connect a restored application to cloud.
6. Owner privately decrypts with age on their own machine, restrictive file permissions and no transcript containing the key/passphrase. Keep private key outside source/Drive/chat; no secrets in shell arguments/history.
7. Check decrypted hashes privately against their recovered reference. Keep plaintext transient and out of source/evidence packaging. Inspect pg_restore --list offline for expected schemas/components.
8. Restore required non-password role definitions and extensions into the empty local target; reconcile built-in postgres intentionally. No remote restore, migration or ALTER operation is authorized.
9. Run pg_restore with --single-transaction --exit-on-error, capture sanitized errors and measure start/end. Never disable constraints/RLS or continue after partial failure to claim completeness.
10. Compare every included table's row count and canonical ordered fingerprint to the consistent snapshot reference. Verify FK/check/exclusion constraints and sequences; validate extensions/owners/ACL/RLS/functions/policies and Auth migration definitions.
11. Specifically reconcile bookings/payments/accepted UUID extension quotes, original amounts/currency/status, token-hash/expiry/revocation, booking/payment events and audit links. Do not print personal rows or token values.
12. Confirm SQL permissions and role isolation using controlled local sessions. Keep Auth disabled until external redirects/SMTP/OAuth/provider endpoints are safely replaced under a separate authorized local test; restored live session secrets must never be published.
13. Measure restore-only RTO and total recovery RTO with hardware/data scope; estimate RPO from actual snapshot timestamp to a stated comparison time. Export date without recoverable scope is insufficient.
14. Report separate components: Storage database metadata is not stored object bytes; back up objects separately under owner authority. Auth DB is not hosted Auth configuration/JWT/OAuth/email secrets. Vault encryption depends on separately controlled key material; do not promise decryptability. Edge Functions source/config and secrets, project settings/webhooks/redirects/cron external targets need separate owner-controlled export/reconfiguration. Do not execute restored scheduled jobs.
15. Stop on hash/version/component gaps, restore errors, mismatched financial fingerprints, unauthorized grants, active external endpoints or absent owner authorization. Keep C22 blocked and continue synthetic development.
16. Owner removes transient plaintext and disposable volume after review; standard deletion cannot guarantee secure erasure on snapshots/SSDs. Use an encrypted owner-controlled filesystem from the start. Keep encrypted originals and recovery proof outside the public repository.
17. Export only sanitized counts, digests, versions, timings and PASS/FAIL/limitations to the project. A human must explicitly accept scope and authorize any subsequent remote window.

## Executed synthetic drill

`tests/synthetic_recovery.py` exported one READ ONLY REPEATABLE READ snapshot, used it for pg_dump and reference fingerprints, dumped password-free role definitions, restored transactionally into a new internal PostgreSQL-only instance and compared table contents, function definitions/ACL/config, roles, grants, RLS policies, constraints and extensions. It measured RTO and verified the restored lab seal refuses writes on the different physical cluster. Private synthetic dumps were deleted; only hashes/results remain in evidence/synthetic-recovery.json. No restored Auth or external service was started. This PASS is not a real-backup recovery acceptance.
