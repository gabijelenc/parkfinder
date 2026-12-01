# MBA self-service driver authentication

New branch based on immutable a084ef8d44dc342b6e33f0a133a1d1b42dd40933. The latest Product Owner request authorizes public driver registration and GitHub synchronization; it supersedes the earlier instruction to close public signup. No merge, PR, stable-Worker change, paid infrastructure or new business feature is included.

## Behavior

Existing login has Create account and recovery tabs. Registration collects full name/email/password; blank names are now rejected. Native Supabase signUp sends only name/language/theme metadata, with a callback to the application's exact origin root. Session-present responses sign in immediately; session-absent responses retain the email-confirmation notice. Profile editing and logout reuse the existing native implementation.

Recovery now completes: the native SDK PASSWORD_RECOVERY event is latched even if it arrives while initialization awaits the session. A password-masked, labelled ES/EN new-password/repeat form validates length/mismatch and calls native auth.updateUser. No password write is attempted without a recovery event and native session. Successful update clears pending state; logout clears it. A query parameter or localStorage flag does not create identity or recovery authorization. The backend remains the authority for every update.

## Backend role boundary

The effective existing public.handle_new_user() trigger creates a profile and a driver role only. Its normalized MD5 is5b473f0f1aa56651d7ace6646424fb37 in the current project and test lab. It never grants from user_metadata. RLS stays enabled; anon/authenticated cannot INSERT roles, authenticated cannot UPDATE roles or create operator assignments. Operators are promoted only by authorized administrative operations. No new migration or modification of existing users/roles is needed for public driver signup.

## Owner decision and required hosted configuration

The Product Owner chose immediate registration for the academic MVP without email confirmation. In the existing Supabase project keep Allow new users to sign up ON and turn Confirm email OFF under Authentication's Email configuration. This config change is not claimed applied: the connected database tools cannot change hosted Auth settings. Registration will therefore continue to request confirmation until the owner changes it. Preserve the four separate initial demo accounts and administrative operator provisioning; this change neither deletes nor repurposes any account. Those four hosted accounts were not yet created at the preceding release checkpoint.

The hosted site's exact HTTPS root must be an allowed Auth redirect URL; update Site URL/allowlist when the actual Pages origin is known. Native confirmation remains supported if email verification is later enabled. Password-recovery delivery always requires operational email. Official Supabase documentation says the default SMTP only sends to project-team addresses and is currently limited to2 messages/hour; arbitrary MBA recipients cannot be promised without an already available suitable SMTP service. Do not add classmates as project administrators to bypass this restriction. No new SMTP provider or paid service is introduced.

The previously authorized Cloudflare publication remains pending private account/token configuration. The online signup and real email transport are NOT validated by these local tests. No production-readiness or hosted GO is claimed.

## Focused validation and reproduction

Only10 Auth cases are counted:4 client-contract unit cases and6 genuine GoTrue/PostgREST UI cases. The initial test navigation incorrectly assumed Profile opened login directly; its raw failure is retained. The test was corrected to click the existing profileSignInBtn; no product workaround or identity mock was introduced. The final flow passes signup, own-profile editing, metadata/SQL privilege attacks, logout, a genuine recovery callback on fresh initialization, password change, new-password login/old-password rejection, and masked keyboard controls at390/320. Native email delivery is not claimed: the isolated Admin generated a local recovery link, then GoTrue genuinely verified it and issued the callback session.

On an authorized Linux Docker machine, from a disposable source copy:

```bash
export PF_LOCAL_PREFIX=pf-s02c3-mba-auth
export PF_S02C2_STATE="$(mktemp -d /tmp/pf-mba-auth-private-XXXXXX)"
python readiness/sprint_02c3/tests/bootstrap.py
python auth/self-service/local_setup.py
PF_ONLINE_PORT=3318 python -u readiness/sprint_02c3/frontend/gateway.py
```

In another terminal with the same prefix/private-state exports:

```bash
node auth/self-service/client_contract.test.js
python auth/self-service/native_auth_test.py
```

The bootstrap's original readiness checks are incidental lab setup, not additional new acceptance rows. Real test passwords, JWTs, SMTP tokens and lab seals stay outside Git/public artifacts. Stop only the owned gateway and disposable pf-s02c3-mba-auth lab after capture. Build with the existing public-only release builder; never publish the full repository or this evidence folder.

Sources: https://supabase.com/docs/guides/auth/passwords and https://supabase.com/docs/guides/auth/auth-smtp (retrieved December1,2026).
