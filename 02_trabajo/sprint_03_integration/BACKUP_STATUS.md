# Remote backup status — owner report

Recorded: 2026-11-30 (America/Buenos_Aires).
Project: ParkFinder / Supabase qerrmfdpxbjwmeprwrbc.
Source: explicit owner report in the Codex conversation. This record is not an independent inspection of the real backup.

| Check | Owner-reported result |
|---|---|
| Windows export without Docker | EXPORT_COMPLETE: PASS |
| SHA256 integrity | 3/3 PASS |
| age decryption | 3/3 PASS |
| database.dump.age | 708824 bytes |
| reference.json.age | 16607 bytes |
| roles.sql.age | 6251 bytes |

The encrypted export, integrity checks and successful decryption mitigate the risk of data loss. No individual artifact digest or restore log was supplied in this update; byte sizes alone do not establish recoverability. No real dump, credential or private key was requested, inspected, copied into this repository or uploaded with this record.

## Residual risk and decision

Complete recovery is not yet demonstrated. The owner's corporate Windows computer cannot currently run Docker. A successful export and decryption do not prove complete restoration of schema, data, roles, permissions, policies, functions or separately managed components. Earlier scope limits for Auth, Vault, Storage objects and Edge Functions remain applicable; this report does not extend backup coverage.

No further backup infrastructure work is planned in this stage. The owner retains custody of the encrypted files and private keys. Full restoration evidence remains a prerequisite for reconsidering remote database changes. NO-GO remains in effect for remote migration 09 or other remote writes. Push, merge and deployment remain unauthorized.

V3 academic integration and QA continue independently in the isolated synthetic laboratory. Mercado Pago remains disabled under PF-D30. V2 f03355a and rollback b1b2653 are preserved.
