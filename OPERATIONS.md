# Orbit operations

> [!WARNING]
> **Orbit 0.4.79.** On a new installation without prior erasures, you can [load lists](docs/imports/MOVING.md). Preserve every stop. The business decides when to send for each recipient under its permissions, policy and required approvals.
>
> **Before preview or load**, exclude anyone erased at source, including earlier and alternate addresses, linked rows and new IDs. Pause forms, pulls and other intake you cannot screen.
>
> **Before sending**, [check stops once against originals](MIGRATION-RECOVERY.md#check-stops-and-erased-people) after an update from 0.4.68 or earlier. Include import undo, earlier send logs, former and alternate addresses, every sender and relay. Even without erasures, after a temporary then permanent return on the same message, check the contact’s actual **Do not contact** status and every sender. Earlier `stopped: true` reports can be wrong. Reconcile every address and relay without replay. Keep affected or uncertain recipients paused. Never retry, switch channels, recreate people, reset stops or assume consent.
>
> Keep original evidence private. Hold ambiguous replies for the owner even if `can_answer` is true. If **Mail me a link** appears on `/agents/keys`, [stop there](tools/agent-key.md). It fails before sending.
>
> [Isolate before updating](MIGRATION-RECOVERY.md#from-the-version-you-have-to-the-newest). Local dev runs a timer. [Apply 0116 before cleanup](MIGRATION-RECOVERY.md#preserve-mail-decisions). Keep automatic contact off wherever a refusal is uncertain. Reads can change history. Have the owner check Workflows and deal Activity first with one updated writer on the current store. Keep old writers stopped and timers, Process, imports and decisions paused during reconciliation.
>
> [Reconcile receipts and returns](MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid) even from 0.4.70. Check each issuer’s payment ID and explicit deal assignment, including corrections and older grouped reviews. Activity or a return alone cannot assign a receipt. Compare `possible_copies` with the original bank entries, then check unassigned money and each deal’s balance after returns. Leave conflicts and unknowns unresolved. Give no campaign credit.
>
> The [only paused source return](MIGRATION-RECOVERY.md#going-back) uses original signed 0.4.78 and its own lock on the same isolated current store under enforced read-only access for inspection only. Never write or erase there. Agents with file access can see stored row addresses, and erasure there would leave them behind. Reconcile the original logs and outside queues. Keep those destinations paused. Preserve 0108, 0116, decisions, stops, erasures and all history. Keep old writers stopped. Do not run old setup or client commands. Every hold remains. Never replay or restore an older copy.

```sh
curl -fsSL https://runeditrun.com/install.sh | sh -s -- dev just-every/run-orbit
```

Git is required; rer brings Node and pnpm. Already have Node 22 or later? `npx -y @runeditrun/rer dev just-every/run-orbit` does the same.

Orbit runs through its RER CLI, `rer VERB` (or `pnpm run VERB -- FLAGS`), started from nothing with `npx -y @runeditrun/rer dev just-every/run-orbit` (or, without Node, the one-line installer on the Run page, which brings its own); project commands select the pinned Node 22.20.0 and pnpm 10.12.4. [README.md](README.md) gives the local sequence; `rer describe` prints every command, flag, effect and pin from `OPERATIONS.json`, and [SEED-COMMAND-CONTRACT.md](SEED-COMMAND-CONTRACT.md) defines their shared behaviour and exit codes. `rer check --profile first-party` validates that contract structurally without dependencies or settings; it never claims hosted health.

## Local installation

Start it with `npx -y @runeditrun/rer dev just-every/run-orbit`, or run `rer dev` in an existing clone: it installs dependencies, prepares the local trial owner (`owner@run-orbit.test`, named after the `run-orbit` folder) and starts Orbit. Open `RER_OPEN` on this computer to sign in automatically. The optional explicit sequence is `rer install`, `rer setup --owner-email EMAIL`, `rer dev`. Stop dev and preview before CLI export, import, reset, build or verification.

| Path | Holds | Reset |
| --- | --- | --- |
| `.wrangler/state/` | The local D1 database: owner, workspace, records | removed |
| `.dev.vars` (0600) | `OWNER_EMAIL`, `AUTH_ORIGIN`, `AUTH_LOCAL=true`, `MAIL_PROVIDER=development`, `MAIL_FROM`, generated `SESSION_SECRET`, `SETUP_TOKEN` and `ORBIT_ENCRYPTION_KEY` | removed |
| `.rer/local/`, `.seed/installer/` | CLI bookkeeping, setup answers, private command logs and the checkout's dev key (`.rer/local/dev-key.env`) | removed |
| `exports/`, `.rer/deploy/` | Your archives and deployment state | kept |

`setup` builds the Worker with `.dev.vars` moved aside, applies `migrations/core` to `.wrangler/state`, starts the built Worker briefly, posts the private `SETUP_TOKEN` to `/auth/bootstrap` to claim the first owner (an existing owner is kept), requests an ordinary sign-in link and stops. The owner's workspace starts with reviewable defaults that the owner confirms at `/setup`; first-run completion is stored in D1 and survives later setups. `dev` serves Vite with the Cloudflare plugin on the saved loopback origin, runs the minute Cron Trigger locally and requests a fresh link before printing `RER_READY`. `preview` serves the fixed production build on the same state.

Sign-in is Base operator-auth over Orbit's own operators and sessions. `dev` opens signed in: `RER_OPEN` trades the checkout's dev key (`.rer/local/dev-key.env`, written by `setup`, replaced by `reset`) for a host-only cookie, and dev sign-in, the `seller` and `collaborator` personas answer 404 without that key, even through a tunnel. Dev sessions, and delegation credentials minted from one, count only behind the key; a deployment never has it. Local sign-in mail is never sent; sign-in is one click. Customer mail is real once its SendGrid settings are present. The CLI's own sign-in requests carry an HMAC proof keyed by `SESSION_SECRET`, so restarting `dev` never spends the owner's sign-in allowance; a person's requests still do.

Build output under `dist/` is disposable. Commands refuse a legacy store at `dist/server/.wrangler/state` before building, with exit 4, and never move or delete it: stop any app using it, copy what you need out of `dist/`, then remove it yourself. Settings, state and archive paths must stay inside the checkout without symlinks.

## Deploy

For current run instructions, open `/run/local` or follow [Local installation](#local-installation).

`rer deploy [--environment NAME]` builds locally, then uses the Base deploy kit against the owner's Cloudflare account. Stop `rer dev` in the checkout first (`rer dev --stop`); deploy refuses while dev holds the local state.

- Inputs: `CLOUDFLARE_ACCOUNT_ID` and an account API token in `CLOUDFLARE_API_TOKEN` with exactly Account · Workers Scripts · Edit and Account · D1 · Edit; the owner mailbox in `OWNER_EMAIL`. Hosted deployment requires both a verified SendGrid sender in `MAIL_FROM` and its `SENDGRID_API_KEY`. The account needs a workers.dev subdomain. README → [Deploy to your Cloudflare account](README.md#deploy-to-your-cloudflare-account) gives the dashboard pages and steps for each value. Pass them as environment variables or in an owned 0600 file with `--env-file` (the README uses `.dev.vars.deploy`, which git ignores).
- Optional secrets (`"optional": true` in `deploy.json`), uploaded only when present in the environment; the dry run lists them separately with the feature each turns on: `MAIL_REPLY_TO`, `CAPTURE_MAIL_ADDRESS`, `SENDGRID_UNSUBSCRIBE_GROUP_ID`, `RER_MAIL_RELAY_SECRET`, `SENDGRID_WEBHOOK_PUBLIC_KEY`, `SENDGRID_PARSE_PUBLIC_KEY`, `ORBIT_ENCRYPTION_KEY`, `OPENAI_API_KEY`, `AI_MODEL`, `AI_INPUT_COST_PER_MILLION`, `AI_OUTPUT_COST_PER_MILLION`, `AI_CACHED_INPUT_COST_PER_MILLION`.
- `deploy.json` declares the D1 binding, the minute Cron, `AUTH_ORIGIN` and the secrets. The kit creates and owns `sales-orbit-<environment>` and its `-db` database, applies migrations with hash-checked history, uploads the Worker and assets, and checks `/health`. It never adopts a resource it did not create. To move an installation that runs elsewhere, export its Records archive and import it into the new one.
- Deploy generates `SESSION_SECRET` once (Base sign-in links, step-up proofs and rate limits) and keeps the deployed one on later deploys, as it does `ORBIT_ENCRYPTION_KEY`. Set `IDENTITY_PROVIDER` to an Auth install's address to offer provider sign-in; the owner approves the link with a fresh email proof and turns provider sign-in on at `/auth/settings/identity`. Left empty, operators sign in by email link.
- After health passes, deploy claims the first owner with a one-use setup token, removes that secret and records its retirement in the deployment receipt. Later deploys retain the existing owner without generating a token or claiming again. When upgrading an older deployment with an unretired token, leave `SETUP_TOKEN` unset: Base rotates it, confirms the existing owner and retires it. Sign in at `/signin` with `OWNER_EMAIL`, then finish `/setup`.
- Exporting or importing a Records archive and erasing an operator need a fresh email confirmation from the signed-in operator (Base step-up, 10 minutes); for the terminal transfer helper below, sign in by email link shortly before the transfer.
- `.rer/deploy/<environment>.json` (0600) is the only proof of which resources the kit created. Keep it and back it up after every deploy; deploy from a committed checkout.
- `--dry-run` builds and validates the declaration against the packaged Worker with no provider request and says that nothing was deployed.

## Hosted sign-in and removal

Open the deployed origin's `/signin`, enter an active operator email, follow the emailed link and press **Confirm**. Change the owner email in Settings › Team › Owner email while signed in. Hosted sign-in requires a verified `MAIL_FROM` and `SENDGRID_API_KEY`; local dev keys never authenticate to hosted Orbit. If access fails, check the operator is active and the hosted mail configuration is complete. Restore retains current full operators and the active hosted owner, imports new archived operators as ordinary operators and keeps the target identity when IDs match. When the installation already has a different owner, the archive's own owner, the local trial owner and `rer dev` personas (`@dev.localhost`) are restored without access, for historical attribution only; their open opportunities become unassigned and their scheduled messages are cancelled. Matching mailboxes keep archive IDs for historical attribution and retain current access, name and owner status. An ID that conflicts with another current mailbox is refused before data changes; change the source operator email and export again. Collaborators need renewed invitations after restore. Sessions are revoked on success: request a fresh link to that owner's mailbox.

To remove this checkout's deployment after saving a private backup:

```sh
rer deploy --remove --yes --env-file .dev.vars.deploy
```

Add the same `--environment NAME` used to deploy. Preserve `.rer/deploy/<environment>.json`; it identifies the Worker and database created by the kit. Removal deletes the owned hosted resources and their data and reads back that they are gone. It does not remove local data or resources the kit did not create.

## Mail and providers

Hosted native sign-in requires `MAIL_FROM` and `SENDGRID_API_KEY`. Customer outreach also requires `MAIL_REPLY_TO` and `SENDGRID_UNSUBSCRIBE_GROUP_ID`. Configure the reply address's SendGrid Inbound Parse route to `/api/v1/mail/events/reply` with its `SENDGRID_PARSE_PUBLIC_KEY`. Delivery outcomes (delivered, bounced, dropped, unsubscribes and spam reports) need one of two connections. Settings › Mail › Delivery reports walks the owner through the usual one: a SendGrid signed Event Webhook posting to `/api/v1/mail/events/sendgrid`, with its verification key in `SENDGRID_WEBHOOK_PUBLIC_KEY`. It shows the exact Post URL, the events to tick and the deploy command, and reports connected/not connected with the time of the last signed event. A fleet can instead use the pinned Base event relay at `/api/v1/mail/events/relay` with `RER_MAIL_RELAY_SECRET`; the relay must forward only this product's events. Add a new Event Webhook rather than replacing another app's. Until one is connected, sent messages say “Accepted by SendGrid · delivery not tracked”. Email Activity access supports reconciliation of unknown submissions without another send. Sending to customers needs a configured provider in an ordinary installation. Under `rer demo`, reviewed sends return success without contacting the provider.

Settings › Mail › Sender shows the hosted commands with your deployment environment. `MAIL_FROM` is a public variable in `deploy.json`: apply a new or changed sender with a full `rer deploy --env-file .dev.vars.deploy`, adding the same `--environment NAME` used for that installation. The full deployment reads all four mail values from the private file. For later changes to just `SENDGRID_API_KEY`, `MAIL_REPLY_TO` or `SENDGRID_UNSUBSCRIBE_GROUP_ID`, the page also gives separate `--set-secret NAME` commands; run the matching line independently. `MAIL_FROM` cannot be applied with `--set-secret`. Return to Sender and choose **Check sender configuration**, and leave test mail unsent.

Verified SendGrid, inbound-reply and relay requests share a durable limit of 600 requests per minute, after cryptographic verification. Invalid traffic uses the 300-request public per-IP limit and cannot consume that provider quota. A known provider identity with changed contents is recorded in source diagnostics and acknowledged without applying the replacement. Storage failures remain retryable; each provider event's receipt and effects commit together.

## Signed sources, AI and the minute timer

Read-only mailbox and calendar capture is configured on **Capture**, separately from customer sending and native sign-in. The default needs no provider console: an operator creates a private Orbit address (BCC, forward or auto-forward customer mail to it) and adds a calendar by its private iCal link. The Orbit address needs one hosting step: set `CAPTURE_MAIL_ADDRESS` (for example `orbit@capture.example.com`) and route that mailbox to this Worker, either with Cloudflare Email Routing (a rule for the address with **Send to a Worker**, and **Subaddressing** on, so tagged `orbit+tag@` addresses reach the same rule) or with SendGrid Inbound Parse for its host posting the raw MIME message to `/api/v1/mail/capture`, signed with the same `SENDGRID_PARSE_PUBLIC_KEY` as the reply route. Without it, Capture says the address is not available and shows those steps. Mailbox access through the owner's own OAuth client stays available as a guided setup: [Gmail and Google Calendar](docs/CONNECT-GMAIL.md), [Outlook and Microsoft calendars](docs/CONNECT-OUTLOOK.md). Select labels/folders and calendars explicitly; calendars require a fixed date window. No provider intake occurs until that scope is saved. The app shows sync status and reviewed proposals, and disconnect deletes tokens immediately. Live-account acceptance remains the procedure in [OWNER-STEPS.md](OWNER-STEPS.md).

Provider access tokens, refresh tokens, client secrets and pending OAuth exchanges are encrypted with `ORBIT_ENCRYPTION_KEY`. Keep that key stable and private. Losing or replacing it requires reconnecting sources. Restored sources also require reconnecting because credentials, pending OAuth exchanges and sync leases are excluded from archives.

Signed signal sources need a persistent `ORBIT_ENCRYPTION_KEY` (32 random bytes, 64 hexadecimal characters) to encrypt their configured HMAC secrets in D1. Configure sources in Settings › Capture › Website and app events; clients sign the exact raw request body with the source's timestamp and HMAC as the source screen describes. Losing the encryption key requires reconfiguring the source secrets; it does not erase data.

AI is optional. Set `OPENAI_API_KEY`, `AI_MODEL`, `AI_INPUT_COST_PER_MILLION`, and `AI_OUTPUT_COST_PER_MILLION` to configure it. `AI_CACHED_INPUT_COST_PER_MILLION` applies the selected cached-input rate. Without that rate, estimates use the normal input rate and can overestimate. The operator previews the exact request before generation; no AI request approves mail.

The Worker runs a minute Cron for bounded provider capture, scheduled dispatch, timed queue transitions, retryable failures, reconciliation and removal of transfer copies left by an interrupted erasure. Operator mutations evaluate pending changes within their request. An ambiguous submission is reconciled by its durable key, never blindly resent. Monitor visible message states, source diagnostics and stale evaluations in the operator app. `/health` checks the D1 schema; provider readiness and workflow outcome checks are separate.

## Moving data

**For a move, [screen the source before preview](docs/imports/MOVING.md).** Preserve checkpoints and investigate uncertain outcomes. Never replay work or restore an older copy. The restore commands below are for [separate recovery](MIGRATION-RECOVERY.md#recover-into-an-empty-installation) with a verified current archive in an empty isolated installation. Keep sources disconnected and forms closed.

Archives restore another Orbit. To go on in another CRM or a spreadsheet, turn an archive into CSV files with [Take everything out of Orbit](tools/leave-orbit.md).

Local package-mode archives: `rer export --output exports/FILE` and `rer import --input exports/FILE` use Base portability over the local D1. Every Orbit table moves except installation-bound state: operator sessions and sign-in links, owner bootstrap records, rate limits, runtime controls, erasure signals, collaborator authority (`access_grants`, `access_invitations`, `access_form_authorities`, `access_write_guards`), mail and calendar capture credentials (`capture_credentials`, `capture_oauth`, `capture_locks`; reconnect a provider source after restore), delegation credentials (`delegation_*`), installation-bound agent door policy/approval/audit/event custody and Business person mappings (`agent_door_*`, `bs_*`, `orbit_agent_write_context`; reapply signed settings and policy at the destination; native record/timeline attribution remains in the archive), Records-archive bookkeeping (`archive_*`), private CSV originals, reviews, import jobs and undo custody (`ik_*`, `crm_import_*`). Signal source secrets are written as null; reconfigure them after restore. Full-text search is rebuilt from the restored rows. The receipt reports the content hash, row counts and exclusions; export, import and export again give the same content hash. Import only into a separate empty destination. Never reset the live installation. Then run `setup --owner-email` with the archive's owner.

**Verify that even the latest backup includes every stop and erasure before restoring.** An older one still holds everybody erased since, and none of the later stops. Orbit refuses an older backup with a later one as `--journal`, before anything changes, if somebody was erased, marked Do not contact, withdrew their consent or lost their access in between. Without `--journal`, an empty installation cannot know this, and the person or the permission comes back.

Local restore withdraws published contact forms because their capture authorization does not travel. Only after reconciliation and source screening, in Settings › Forms choose **Reopen latest publication**, confirm fresh capture terms (leave either the new-contact limit or expiry blank to keep it open), then **Approve reviewed page** and **Publish approved page**. The form text, reviewed page and existing submissions remain available.

Hosted copy in the local format: `rer export --target remote --output exports/FILE`, without a session file, signs in as the owner with the credentials of the deployment and saves the deployed installation in the format above, with the same exclusions. It only exports: `rer import` restores the file into an empty local Orbit. In a browser session, starting it needs an owner who signed in or confirmed in the last 10 minutes; an owner no mail reaches is not asked.

Hosted archives: Settings › Data › Export and restore prepares, resumes, downloads, restores and cancels the hosted installation's own archive. The CLI also supports this archive through Orbit's remote portability adapter. From a checkout with dependencies installed, sign in by an ordinary email link shortly before the transfer (archive operations require fresh email confirmation within 10 minutes). Put only `__Host-orbit_session=...` from that sign-in in an owned private (0600) file under the ignored `.rer/` directory and run:

```sh
rer export --target remote --origin https://your-origin.example --session-file .rer/orbit-cookie --output exports/orbit-hosted.json
rer import --target remote --origin https://empty-origin.example --session-file .rer/orbit-cookie --input exports/orbit-hosted.json
```

Remote export was observed working on Orbit v0.2.0 with rer 0.2.59 (an `orbit-export` version 3 archive). The current rer 0.2.72 pin explicitly accepts Orbit's remote-capable adapter; its hosted-export refusal applies only to adapters without remote support. Use the destination operator's fresh session file for import. Wait for `Verified archive saved` before treating an export as complete. These commands call Orbit's `scripts/installer/remote-transfer.mjs` helper over the authenticated Records archive API; they do not export the local D1 database. Without `--target remote`, CLI transfers use the separate local archive format above.

Raw D1 SQL export is not a supported Orbit backup: Orbit's FTS5 search tables prevent that export. Use one of the two hosted exports above, as described in [MIGRATION-RECOVERY.md](MIGRATION-RECOVERY.md). Worker secrets must be saved separately in private storage.

The hosted archive is an `orbit-export` version 3 JSON document (`orbit-fold-1`) framed as bounded lines. The reader retains version 2 compatibility; restore validates the archive against the supported native lineage and destination schema. A version 3 archive requires an edition supporting that generation and matching schema, not an arbitrary older checkout. The transfer streams it to disk, verifies every part checksum, and publishes the private file only after the closing record and manifest counts validate. Export keeps a private adjacent `.transfer.json` checkpoint and `.partial` download until verified completion; an interrupted transfer is resumed or discarded from Settings › Data › Export and restore with its transfer ID. The remote CLI commands above do not forward `--resume`; use Settings › Data › Export and restore to resume. After downloading, the immutable snapshot retains the transfer slot. A repeat export shows your active transfer ID: enter it under Settings › Data › Export and restore and choose Resume export to download the same snapshot, or Discard export, clear the ID and Prepare export to include later edits. Other operators cannot see your transfer ID. Export takes a consistent atomic snapshot before serializing; workspace edits can continue during preparation. Import requires an empty customer database, preserves the current hosted owner as active while importing archived operators, revokes sessions on success and never blindly retries an ambiguous write. Hosted archives exclude sessions, sign-in and identity proofs, owner bootstrap and first-run metadata, runtime and rate-limit state, delegation credentials, installation-bound agent door policy/approval/audit/event custody and Business mappings, collaborator grants/invitations/form authority, archive bookkeeping, private CSV originals and import custody, capture credentials/OAuth/leases, and search indexes. Signal source secrets are omitted; search is rebuilt. Published contact forms are withdrawn because their capture authorization does not travel. Only after reconciliation and source screening, in Forms choose Reopen latest publication, choose fresh capture terms (leave either the new-contact limit or expiry blank to keep it open), then Approve reviewed page and Publish approved page. Native operators, customer records and privacy matching contexts travel. Worker secrets do not. Keep the archive, checkpoint and partial files private (0600), copy completed backups to private storage outside the checkout, and remove session-cookie files when finished. See [MIGRATION-RECOVERY.md](MIGRATION-RECOVERY.md) for a clean separate restore. CLI local archives and Records archives use different formats. To move local records to hosted, export through Settings › Data › Export and restore in the local app and restore that archive through the same section on hosted.

Contact do-not-contact safety survives deletion through anonymous keyed matching proofs in the audit trail. Suppression and clear receipts are appended with their actual recorded times; clearing does not delete the earlier audit proof. The mailbox itself and its personal history are erased. Each installation generates a privacy matching context; it is available only in the authenticated private archive, so restoring an archive can still match previously suppressed addresses. Treat archives and their backup copies as confidential. Restore preserves existing safety contexts and proofs and restores the exact prior state on rollback. Ordinary record saves and imports cannot clear suppression. Never reset a stop to allow a send. Cancelled messages stay cancelled.

Contact erasure also retains anonymous keyed capture replay proofs and erasure times, without addresses, subjects, original message IDs or snippets. They can block recognised replays. New IDs or other addresses can still recreate someone. Screen before resync or re-import. These proofs and their private matching contexts travel in archives. Records restore preserves the destination's existing anonymous proofs for subsequent intake; restoring an owner-supplied historical archive retains the existing archive restoration behavior. Erasures completed before these proofs existed cannot gain replay protection for identities already removed.

Deleting a contact erases the person's data and makes every prepared or staged Records transfer copy unreachable in one atomic database batch (the transfer jobs, stored parts and segments are replaced by empty ones, so every copy belongs to a job that no longer exists). The orphaned copies and old parts are then removed in bounded batches (at most 20,000 narrow rows or 8 stored parts per statement), and the minute timer finishes any removal an interruption left behind.

## Verification

`rer verify` runs retained user flows within the 200-test seed budget and blocks failed or skipped checks; [TESTING.md](TESTING.md) lists its gates. Read [ACCEPTANCE.md](ACCEPTANCE.md) for the provider, capacity, deployment and owner-change requirements that local verification does not establish.

The minute timer also expires overdue agent requests and retires replay data in batches. Earlier requests with missing details can require individual reconciliation. A closed view does not prove that old labels are gone from storage. Expiry gives no permission to retry.

Hosted scheduling is available immediately. Cloudflare can take several minutes to activate a new Cron trigger. Until then, due sends and follow-ups are processed when a signed-in operator next opens Orbit or reads its API. A shared D1 lease bounds request work to one mail dispatch and reconciliation item per pass, with five seconds between completed passes and a thirty-second lease for interrupted work. Cron continues processing due work independently. Both paths use the same atomic message claim and current permission/content checks, so a request racing Cron cannot send the same attempt twice. The opportunity page shows the approved time and actual Cron health, and explains that due sends wait for the next use while the timer is starting.

### Managed mail and transfer resume

Managed and Assisted previews select `MAIL_PROVIDER=rer` with the assigned `MAIL_FROM`, `MAIL_RELAY_URL` and secret `MAIL_API_KEY`. Sign-in, sender tests and approved customer mail use that relay. Direct deployments continue to use the configured SendGrid key, reply address and unsubscribe group; local sign-in remains automatic while approved local customer mail uses SendGrid. Provider acceptance does not confirm delivery. An uncertain managed submission stays unresolved without automatic resend.

Settings › Data › Export and restore saves progress after each request. Returning to the panel resumes an unfinished export or an already uploaded restore. For a part-way upload, choose the same unchanged archive and tick the confirmation again. A content digest covers its validated manifest and ordered part hashes; the server checks the durable uploaded content before applying it. Completed exports say “Finished — ready to download”.

### Form capture terms and rollback

Only after reconciliation and source screening, in Settings › Forms choose **Reopen latest publication** to check the current
number of new contacts, limit and expiry. A blank term stays open when you
approve. At the limit, new contacts wait for fresh authority and existing
contacts can still submit. After expiry, the page closes. Confirm the new
terms, approve the reviewed page and publish again. A paired agent can do
this through the [signed forms tools](docs/AGENT-DOOR.md#publish-and-renew-an-enquiry-form).
A stored publication receipt alone never establishes current availability.

Keep migration `0101_form_capture_terms.sql` and all counters, deadlines,
revocations and installation-local delegation evidence. Versions before
0.4.46 cannot enforce these terms. Never drop the delegation column.

### Connected application rollback

**Historical procedure only.** Do not return to 0.4.46.

Before returning to signed 0.4.46, stop traffic and jobs and take a private
snapshot. Rehearse on a disposable copy of the same installation. Follow the
[revocation and code drain procedure](docs/DELEGATION-PROTOCOL.md#retained-store-rollback)
for **both** durations. Check that no incompatible grant or pending code
remains. Keep the installation identity, complete migration history, settings,
prior deadlines, revocations, records, publications and receipts. Reconnect
only with fresh consent. Never replay intake or messages.

### Optional form challenge

Forms use `SESSION_SECRET` for server-issued fill proofs and anonymous network rate buckets. To enable Cloudflare Turnstile for a form, enter the public site key in the form editor and set its matching secret as `ORBIT_FORM_TURNSTILE_SECRET` on the installation before publishing.

- On this computer, add the secret to the private `.dev.vars` file in the Orbit folder, then stop and restart local Orbit with `rer dev --stop` and `rer dev`.
- On your Cloudflare deployment, add the secret to the private `.dev.vars.deploy` file in the Orbit folder used for deployment. Run `rer deploy --env-file .dev.vars.deploy --set-secret ORBIT_FORM_TURNSTILE_SECRET` there. If you deployed with `--environment`, pass the same environment again.

Review and publish the protected revision. A form with an empty site key makes no Turnstile request. Missing or failed verification refuses the enquiry with a visible reason in Forms → Read spam and refusals. Full operators can release its saved original once or erase it. Withdrawn or expired publication authority blocks release.

Existing form artifacts compiled before abuse protection must be saved, compiled, reviewed and published again to supply the new fill proof. Their exact saved bytes remain unchanged; submissions without that proof are refused and available for review.
