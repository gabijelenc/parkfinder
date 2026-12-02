# Final academic release candidate

Branch release/mba-academic-final integrates the exact public driver-registration commit4ab0eeba7b456d88b188aa15bafcc8ae9cbb9680. Native reservations, accepted-UUID extensions, cancellation, manual access credential and SQL operator functions remain unchanged. No merge to main/improvements or stable Worker replacement is included. C22 is deferred with owner-accepted academic risk; Mercado Pago remains deferred.

## Included behavior

- Native Supabase signup/name/email/password and backend driver-only role, login/logout/profile editing from4ab0eeb. New users cannot write roles/assignments. Operator creation remains an authorized administrative step.
- Immediate academic signup is the owner's chosen policy: public signup ON, Confirm email OFF. Email ownership is not verified; the signup form states this. The real project setting must still be changed by its owner because the database connector does not manage Auth configuration.
- Email recovery is NOT advertised as operational. Login offers Account access help, with instructions to contact the MBA administrator who supplied the URL. There is no email-recovery submission form while emailRecoveryEnabled=false. The native recovery callback/password form from4ab0eeb is preserved for genuine existing/future valid recovery links.
- EV and wash reuse the previously approved addon catalogue, domains, pricing, consent, slot conflicts, cancellation rules, session/fulfilment simulation and synthetic income metrics. EV is enabled by default in ONLINE_BETA. No charger/provider/payment integration or physical inventory change is made.
- The services route validates native Auth/SQL roles, restricts operator scenarios to live assigned facilities, blocks driver role switching, and scopes simulation state by user ID in browser storage. New authenticated users have only driver controls. The CABA fixture data is reused, not reseeded into physical capacity.

## Required simulation boundary

**Parking reservations and operator access are shared real SQL records. EV/wash orders, availability, service fulfilment, estimates and income are existing LOCAL browser simulations. They are not shared between users/devices, are not reconciled into SQL parking payments and do not create/cancel a SQL booking.** A persistent on-page banner, separate native-parking/operator links and a Confirm local simulation label state this boundary. Parking/extension/cancellation must be performed in the native parking application, not interpreted from simulator fixture IDs. Simulated parking/service totals obey the existing domain arithmetic but are estimates/scenarios, not backend invoices or commercial revenue.

This preserves existing academic simulation capabilities without inventing a shared-service backend, changing schema or weakening native permissions. A driver on another device cannot see local service orders. No claim of cross-device service fulfilment or recovery-mail delivery is made. Historical reference service scenarios remain explicitly synthetic; no old dates are silently shifted.

## Six initial accounts

accounts.public.json defines conductor01,conductor02,operador01,operador02,profesor_conductor,profesor_operador (three drivers/three operators). First four planned email identities are preserved. Operators01/02 each receive their specific CABA facility. The professor operator receives those two plus Obelisco, a specific three-facility scope, never an admin role.

provision_accounts.py creates/reconciles only the six genuine confirmed Auth Admin users, preserving the private write-intent journal and refusing unrelated existing accounts or missing private password ownership. assign_six_accounts_admin.sql is the privileged server assignment/vehicle stage after all six owner-Admin batch proofs. It cannot be invoked by ordinary registration. No current cloud account was created or deleted while infrastructure access is missing. The local rehearsal's six accounts are not cloud accounts or deliverable credentials.

export_demo_credentials.py refuses to generate a file without six actual login/role proofs and a real HTTPS URL. The file contains only demo email/password/role/assigned facilities/instructions, not infrastructure keys. It must be uploaded separately to the private owner-only Codex folder after publication and login validation.

## Focused evidence

TEST_RESULTS.json contains8 new local integration rows PASS: six real native logins/roles; truthful recovery-help UI; authenticated default-on EV/wash route; consented wash+EV simulation with conserved estimate and no SQL/space mutation; driver role-escalation rejection; native reserve/UUID extension/manual credential/operator/cancel with originals preserved; professor three-facility scope and foreign denial; mobile390/320 and no uncaught JS errors. Prior10 Auth checks and historical independent QA remain references, not additional new executions. The initial lab setup caught a legacy Obelisco UUID difference; the local-only harness maps that fixture by canonical slug. The approved real-project account manifest retains the actually observed remote UUID; no cloud precondition was changed to bypass an error.

For local reproduction use the dedicated lab setup from auth/self-service/README.md, then release/mba/local_team_setup.py and release/mba/release_smoke_local.py instead of replaying broad historical suites. Real local Auth and SQL are used; no response interceptors or user-identity mock. Credentials/seals/signing keys stay in private STATE, outside Git/public artifacts. This is not online acceptance.

## Publication status and owner action

The public-only build is prepared separately from source/evidence. The existing project has71 facilities/4629 spaces and the previously authorized security/operator/financial09 migrations. The final source is to be published on this specific release branch without merging main. Cloudflare publication, actual six accounts, private credentials and ONLINE-01..13 remain blocked by missing private access; no online GO is declared.

Follow OWNER_SETUP.md step by step. It provides both private secret/Vault bindings and a hidden-input helper in this existing Cloud machine's Terminal. No values go through chat. After setup, continue the existing authorization: verify identity/access/settings, provision six, apply exact assignments, check original history/roles/capacity, publish only the sealed public build to a new free Pages project, then run the focused six-account online smoke. Keep the stable Worker untouched. No new approval, paid service, server or independent QA cycle is required.
