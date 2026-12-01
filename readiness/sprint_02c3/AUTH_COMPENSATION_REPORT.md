# Auth provisioning journal and compensation

Local Admin requests use supported GoTrue endpoints and never insert directly into auth.users. A batch UUID, intended synthetic UUID/email, nonce attribution marker, request intent, returned UUID, timestamps, ownership, profile, server roles/dependencies and reconciliation are atomically persisted with file and directory fsync and a per-lab process lock. Passwords are generated privately and checkpointed before POST; mapping exports contain identities only.

A durable REQUEST_INTENT precedes every creation. Lost response followed by process restart triggers Admin GET of the intended UUID and comparison of Admin-only app_metadata batch/nonce markers before any retry. Confirmed users are immediately journaled and exported; preexisting users are not reset or overwritten. The marker is attribution, never authorization.

Six fault cases cover crash after confirmed users 1/2/3 and response loss at 1/2/3. Each restarts the process, reconciles three accounts without duplicates, dry-runs safe deletion, confirms deletion of unequivocally owned unused identities, and checks absence. Existing/used identities are conservatively retained. Any sessions/sign-in, business/FK references, operator roles or uncertain ownership block compensation. Only exact automatic preference leaves of a verified unused account are handled; unconfirmed deletion restores those leaves and retains the account.

Private journal, nonce, credential, signing secret and service token are not included. Sanitized proof: evidence/auth-journal-tests.json. Residual limit: conservative Admin cross-request compensation is not a distributed transaction; an owner must reconcile any uncertain or newly active account instead of forcing deletion.
