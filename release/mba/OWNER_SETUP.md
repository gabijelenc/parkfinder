# Private owner configuration — exact steps, no credentials in chat

The final release is authorized. No additional release approval, personal computer, VM, paid plan or independent QA is required. Only the owner can supply the missing private infrastructure access. Do not reset existing passwords, rotate project keys or put infrastructure credentials in public runtime configuration.

## 1. Supabase immediate public signup

1. Open the existing ParkFinder project qerrmfdpxbjwmeprwrbc in Supabase Dashboard.
2. Open Authentication, then the Email provider/sign-in configuration.
3. Keep **Allow new users to sign up** enabled.
4. Turn **Confirm email** OFF and save. This is the owner's selected academic policy: email ownership is NOT verified. Native Auth still verifies passwords and issues real sessions; SQL assigns driver only.
5. Under Authentication URL Configuration, use the final published HTTPS root as Site URL and add that exact root to allowed redirect URLs. The intended root is https://parkfinder-mba.pages.dev/; if a different approved free Pages name is needed, use the actual deployed origin. Avoid wildcard preview redirects.
6. Leave recovery mail unadvertised. The app shows administrator-contact instructions until email delivery is actually demonstrated. Do not add classmates to the Supabase organization just to bypass the default SMTP recipient restriction.

## 2. Obtain existing Supabase Auth Admin access

1. In this same project open Project Settings / API Keys.
2. Use an existing server-side secret key (sb_secret_...) or the legacy service_role key. Do not use the public publishable/anon key for the provisioning step. Do not create an extra project or rotate existing keys.
3. Store it only as SUPABASE_SECRET_KEY in the private environment configuration below. It is used to create the six confirmed synthetic accounts through supported Auth Admin, never in the frontend or credential-delivery file.

## 3. Cloudflare minimal token/account

1. In the owner's Cloudflare account, locate/copy the Account ID from the account overview. The value belongs to the account that should own the free Pages project, not the stable Worker's deployment/version ID.
2. Open My Profile → API Tokens → Create Token → Custom token.
3. Grant **Account → Cloudflare Pages → Edit**, limited to that one account. Do not grant DNS, billing or global access. Use the token verification/read operation to confirm the selected scope before publication.
4. Store the token as CLOUDFLARE_API_TOKEN and the32-character account ID as CLOUDFLARE_ACCOUNT_ID. Do not paste either value in chat.

## 4. Bind privately in this Codex environment

Preferred: open the running Cloud environment settings for this conversation, save the values in its secret/Vault store, and bind them to the three environment variable names above. Apply the bindings to the running instance, not merely to a future template and not to Windows system variables. If only Vault references are available, share only the non-secret reference IDs; the agent can attach existing references without seeing values in chat.

A concrete alternative, using only this existing Cloud computer:

1. Open this conversation's Cloud Desktop panel, then its Terminal. Take control yourself; credential entry is owner-only. This is not a new server or a requirement to use a personal computer.
2. In that private terminal run:

```bash
python /workspace/parkfinder-mba-final/release/mba/configure_private_access.py
```

3. Enter the three values at the hidden prompts. Nothing is echoed and no secret is placed in shell command history.
4. The helper writes only /workspace/work/parkfinder-owner-private/infrastructure.private.json with directory0700/file0600, outside every repository and public artifact. Do not upload this file to chat, GitHub or Drive.
5. Return to the conversation and say the private configuration and Confirm email setting are ready. No values or new publication approval are needed. The agent will load the owner-only file without printing it, perform read-only access checks, create/assign the six accounts, publish and run the focused online smoke.

If your interface does not expose Cloud Desktop/Terminal or private environment bindings, report which interface you see. Do not compensate by sending credentials through chat.

## 5. After configuration

The agent must verify current project/account identity, public signup ON/confirmation OFF, preserve original histories and the stable Worker, provision exactly the six account definitions, run the administrative SQL assignment stage, publish only the sealed public build and execute the small online smoke. Only after real login verification will it upload the separate owner-only demo credential file (URL/user/email/password/role/assigned facilities/instructions). Infrastructure keys never belong in that file. No account password is fabricated before successful creation.
