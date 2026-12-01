# Hosted Auth/security review

## Supported mechanism and scope

Reviewed current official Supabase changelog, securing-your-API, Auth sessions/signout and PostgREST14.1 configuration documentation. The documented hosted configuration is `ALTER ROLE authenticator SET pgrst.db_pre_request='schema.function'`, followed by supported configuration reload. The exact effective existing hook, database-role privileges, PostgREST version and configuration precedence must be checked by the future authorized preflight. If a different hook exists, STOP and review composition; never silently overwrite another security control.

Supabase explicitly limits db_pre_request to the Data API (PostgREST); it is not global platform middleware. This beta uses REST tables/RPC only. No equivalent guarantee is claimed for Realtime, Storage, GraphQL, direct SQL, Edge Functions or external services. Browser CSP/connect-src excludes unused real-time origins, but browser restrictions are not database authorization. The future preflight inventories publications, schemas/grants and API settings. Any enabled alternative path exposing sensitive business data must be protected with supported live-session RLS/function checks or explicitly excluded by an owner-approved configuration; otherwise STOP. No such remote configuration was changed here.

## Identity, revocation and authorization

Positive tests obtain genuine GoTrue JWTs with session_id; no positive driver/operator token is forged. Supabase documentation states that logout destroys affected refresh/session records but residual access JWTs remain cryptographically valid until exp. Local tests deliberately retain a genuinely issued still-unexpired access token after real logout: reads and sensitive cancellation return401, booking hash is unchanged and refresh is rejected. This proves the selected PostgREST live-session boundary, not universal JWT invalidation. JWT expiry is separately enforced by PostgREST; helper checks correlate auth.uid/session_id to auth.sessions and not_after.

Presence alone does not implement provider inactivity/time-box policy. Such policies can leave session rows present; Free-plan restrictions and actual session settings must be verified later. No paid setting, lifetime reduction or plan change is performed. Password login, SDK refresh, reload recovery and global logout are preserved. The SDK stores sessions in browser storage; this is not an HTTP-only/server-session design, and XSS remains a risk mitigated by scoped CSP and trusted assets, not eliminated.

Authorization comes from live SQL user_roles and operator_assignments, never editable user_metadata or stale JWT role metadata. Operator wrappers are INVOKER; narrow private definer helpers check real UID/session, SQL role, derived booking facility and assignment, then lock/recheck. Privileged reads project only assigned operational data. Existing driver RPCs remain on the tested Data API pre-request boundary; public function grants and alternate entry paths require effective-schema review before publication.

## Privilege review

24/24 public tables retain RLS; no constraints/triggers are disabled. No broad operator grants on bookings/payments/access-token tables are added. Private schemas are not PostgREST-exposed; only required EXECUTE/USAGE is granted. Definer helpers have fixed search_path and qualified names, with explicit authorization. Internal quote calculation remains postgres-only. Anonymous catalogue/quote/hold manipulation cannot expose QA facilities; baseline byte equivalence and later semantic restriction are separate evidence.

Review-only exact SQL definitions/ACL metadata are supplied in sql/SECURITY_DELTA_REVIEW_ONLY.sql and manifests/security-functions.json. They default STOP and require a local physical/seal-bound rehearsal context; the rehearsal rolls back. They are not a cloud migration or proof of hosted permission. Existing LOCAL_ONLY seed guards are unchanged. Supabase CLI/advisors against cloud were not invoked; review used local catalog/grants/RLS queries and adversarial tests.

## Official sources

- https://supabase.com/docs/guides/api/securing-your-api.md (pre-request coverage/configuration)
- https://supabase.com/docs/guides/auth/sessions.md (session_id, expiry, retained rows/limits)
- https://supabase.com/docs/guides/auth/signout.md (residual access tokens)
- https://raw.githubusercontent.com/PostgREST/postgrest/v14.1/docs/references/configuration.rst (reloadable db-pre-request)
- https://supabase.com/changelog.md (current index); relevant TLS cipher, automatic API exposure, CLIv3 and JWT verification entries captured in source provenance.

The public PostgREST HTML page returned403; the official versioned source was read instead. No project endpoint was queried.
