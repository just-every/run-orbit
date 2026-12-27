# Updating and recovering Orbit

## From the version you have to the newest

One update goes from your version straight to the newest. Do not install the versions in between. `package.json` says which version you have. This way was tried from 0.4.50 to 0.4.62 and back on a local installation with a month of invented data, and from 0.4.63 to 0.4.65 and back with one record of each new kind. The local 0.4.65 to 0.4.66 rehearsal used a populated database and a separate copy for the return. 0.4.67 changes no stored format and no migration, and its step from 0.4.66 was not rehearsed on its own. The step from 0.4.67 to 0.4.68, back and forward again was tried on one local store that 0.4.67 made, with a planned first email, a stop from an import, an erased person and a former address. These checks did not cover hosting.

1. **Read** the table below, then [RELEASE.md](https://github.com/just-every/run-orbit/blob/main/RELEASE.md) of the newest version. You need the notes of a version in between only where a row names it.
2. **Ask the owner** once, before you touch anything, with the list under the table.
3. **Copy** the installation while Orbit is stopped: for a local one the whole folder, with `.wrangler/state` and `.dev.vars`. Keep it private. This copy is your backup. A `rer export` archive is a way to move records, not a way back: it leaves out waiting requests, sessions, published pages, API keys, connected applications and source secrets, pauses workflows and cancels planned email. A hosted installation has no such copy; take a restore point and a lasting copy as in [Back up the deployed database](#back-up-the-deployed-database).
4. **Rehearse** in a second copy with [Take an update](https://github.com/just-every/run-orbit/blob/main/AGENTS.md#take-an-update). First set `MAIL_PROVIDER=development` in the `.dev.vars` of that copy and take `SENDGRID_API_KEY` out, so that it cannot write to real customers. If a Gmail mailbox is allowed to send, also start the copy without a network connection. `rer setup`, or `rer deploy` on a hosted installation, applies every missing migration in order: 0102 came with 0.4.57, 0103, 0104 and 0108 with 0.4.60, 0107 and 0113 with 0.4.61, 0114 with 0.4.65, 0115 with 0.4.68. 0105, 0106 and 0109 to 0112 do not exist.
5. **Switch** at the time the owner agreed. If you have earlier send logs, keep all sending off through [reconciliation](#check-earlier-send-logs). Stop, merge, `rer install`, `rer setup`, start. The rehearsal shows how long that takes.
6. **Check** with the owner's own numbers: open and won deals, who must not be contacted, planned email, scheduled tasks, published pages, a sign-in, an agent call. List the agent's tools again.

Nobody has to sign in again to read and work. One exception, since 0.4.65: in an Orbit linked to a Business, a person signed in through the claim, `rer signin` or the owner key signs in once more, by a mailed link, the company's sign-in or **Open** in the Business, before they can answer requests or make an agent's key. Keys, grants, connected applications, published pages, planned email, tasks, workflows and stops stay as they are. The update sends nothing by itself.

| If you come from a version before | This changes for a company that is already working |
|---|---|
| After 0.4.68 (unreleased) | No new migration or grant. If you ever used contact merges, erasure, workflow copies or repeated imports, [check workflow history](#check-workflow-history) before letting work resume. Check for deals already created and withdrawn imports even if you ran 0.4.68 only briefly. |
| 0.4.68 | One migration, 0115, and nothing to grant. It takes the names of erased people out of the search index and changes no record. Finish or undo an import that is still running. [Check stops and erased people](#check-stops-and-erased-people) before sending: the update does not reread lists or bring back a stop that an undo lifted. **The number of open deals can be lower**, because somebody you only approached no longer counts as a deal. A Pipedrive manifest with an `after` line is refused: remove the line and plan again. |
| 0.4.67 | No migration and nothing to grant. Taking back a lasting yes now holds also when an earlier yes finishes late. A permission that came back before the update is still there: [check lasting permissions](#check-lasting-permissions) before agents send again. |
| 0.4.66 | No new migration. Review agents with `prospects:write`. Loading a send log can now set **Do not contact** and stop waiting mail. [Check earlier send logs](#check-earlier-send-logs) before sending. Their stored readings have not changed. |
| 0.4.65 | One migration, 0114, and rer 0.2.282. No grant allows more. Finish or undo an import that is still running. In an Orbit linked to a Business, sign in once more before answering requests, as said above. |
| 0.4.64 | It holds only mends. No migration and nothing to grant. Update today, and before that look at every workflow that sends a webhook, because they now really leave. Afterwards look once at stops, erased people, captured replies, collaborators' profiles, forms and imported amounts, as the notes of 0.4.64 in CHANGELOG.md say: the update does not change what older versions already saved or lost. |
| 0.4.63 | Agents' grants allow more, see below. Finish or undo an import that is still running. Look once at deal values typed with a dot for thousands, since 9.900,00 was read as 9.90, and at deals from files with dates such as 03/04/2024: the update does not change what is saved. Compare the unsubscribes and bounces in SendGrid with Orbit once, and mark those people **Do not contact**: news that an older version set aside is not read again. |
| 0.4.62 | Agents' grants allow more, see below. Finish or undo an import that is still running. |
| 0.4.61 | **Requests that wait for the owner's yes:** an email an agent asked for before the update is not sent by a yes after it. The yes closes the request with `approval_evidence_changed`. Let the owner answer before the update. For what is still open afterwards, the agent makes the same call again with a new `idempotency_key` and the owner answers that one. |
| 0.4.61 | **First emails:** a company policy rule that names `external` and says `autonomous` counts as the owner's yes to first emails to strangers. Read the policy. Other rules let the first one wait for the owner. |
| 0.4.61 | **Withdrawn pages:** a page taken down for abuse must be withdrawn again with `stopAnswers`, or its visitors can still be answered. |
| 0.4.60 | The paired Business must repeat every earlier withdrawal in each policy it sends. Before you import a first stop list, read the notes of 0.4.60. |
| 0.4.57 | **Answers to email sent before the update** no longer reach their deal by themselves, and no notice goes out. They wait in Today and under Review (`/app/review`), and agents see them with `orbit.waiting.list` as `unlinked`. A person links each one to its deal. Look there every day until those conversations have ended. |

A request that waits for the owner may not survive an update: a yes given afterwards can close it, and then nothing runs. Let the owner decide waiting requests before the update, or let the agent ask again after it.

Grants keep their name and allow more, without a new consent. Company policy, approval, Pause and Stop still decide each call.

| The agent already has | It can now also | Since |
|---|---|---|
| `records:write` | close deals as won or lost, save what a proposal says | 0.4.59 |
| | record a refusal, which stops all email to that person, and record a refund | 0.4.60 |
| | create and finish tasks | 0.4.61 |
| | record a meeting and returned mail | 0.4.62 |
| | record a payment, and put a call, offer or payment on its deal | 0.4.63 |
| `records:read` | read what the company still has to set up, notes, history and tasks | 0.4.59, 0.4.61 |
| `signals:read` | read every enquiry in the customer's own words, and who still waits for an answer | 0.4.60, 0.4.61 |
| | read the calls, offers and payments of each deal | 0.4.63 |
| `reports:read` | read spending, job costs and won value for each source | 0.4.60 |
| `outreach:send` | answer website enquiries, under the conditions in the notes | 0.4.60, 0.4.61 |
| `outreach:answer` with `outreach:continue` | write new letters to people who have written back and to clients | 0.4.61 |
| `drafts:read` with `signals:read` | read the whole correspondence of a deal at once | 0.4.62 |
| `prospects:read`, `prospects:write` | compare and load what older scripts already sent | 0.4.60, 0.4.62 |
| `prospects:write` | set Do not contact from a send log, including a row with no send | 0.4.66 |

New permissions are in no older grant until its issuer adds them: `outreach:continue` (0.4.53), `workflows:preview`, `workflows:activate` and `workflows:pause` (0.4.54), `outreach:answer` (0.4.55), `pipelines:write` (0.4.59), `costs:write` (0.4.60), `stops:read` and `stops:write` (0.4.63), `imports:read` and `imports:write` (0.4.65).

**Only the owner can:** agree to the stop and its time; answer or reject what waits on `/agents`; say whether each agent may keep a grant that now allows more, or withdraw it at its issuer; read the policy rule for `external`; and decide on going back.

### Check stops and erased people

Through 0.4.67 a few stops could be missed, lifted or not reach a person, and an erased person could come back with an old address. The update stops that. It does not reread what is stored. Keep sending off until this is done. If you never loaded a list of sent mail or an import and never erased anybody, there is nothing to do here.

1. **Lists of sent mail.** For each file under **Settings › Mail › Before you switch on**, look in the original for Blocked, Blocklisted, Dropped, Undeliverable, Remove me and the like. If it has such rows, load a corrected export or mark those people **Do not contact** by hand. The same file again changes nothing. To load it unchanged, secure its stops first, then remove it and load it again.
2. **Imports you undid.** If the file or its list named people who said no and who are still in Orbit, mark them **Do not contact**, or load the old tool's list of unsubscribed people once more.
3. **People who changed their address.** Load the old tool's list of unsubscribed people again. A stop at an address Orbit wrote to or an import brought now reaches them under the address they have today.
4. **Erased people.** Search for everybody you erased. Whoever came back with an older address, through a list or a tool, is erased again. An address that Orbit was never told belonged to them cannot be recognised: take them out of the old files too.

### Check workflow history

1. Stop the old Worker and its timer. Keep other writers, imports and deliveries off. Start the updated code on the **current** store. Have the owner open **Settings › Pipeline › Workflows** before resuming automation. The first read checks saved work and linked imports. Workflow processing also checks its history before collecting or dispatching work. If a repair fails, keep work stopped and retry with one writer.
2. Check **Versions withdrawn because a contact is unavailable**, **Execution history**, **Approvals** and each affected deal’s Activity. Losing the original primary or contact list can stop work and close an approval even if the deal now has another buyer. A different version may still be active. Check the current buyer and stops, then preview a new rule or recreate only confirmed missing tasks. Review any work already carried out by the old version separately. An update cannot recall it.
3. **Check deal creation before Process.** On 0.4.68 a merge could lose the run and write receipt, then queue the same event again. If a creation in Activity has the same workflow ID, version, event ID and write ID under a different run, Orbit stops the replacement and expires its pending approvals. A later edit can still start new work. Check any remaining steps individually. Already posted deals stay in place, including duplicates. Have the owner reconcile them before changing either deal. If the receipt and the Activity entry are both missing, pause the rule and match the original event and intended work against independent business records. A matching buyer or title alone cannot establish a duplicate.
4. **Check imports as a full operator.** The first check withdraws older reviews with a confirmed refused buyer link and removes the affected job’s originals. Previously applied notes and stops remain. A withdrawn review cannot be applied again. Remove erased people and links from your working files, start a fresh review under the same source account and check the remaining rows and stops. A new deal ID cannot make the link valid. An existing deal still accepts independent notes. The immediate row report can quote a source ID. Keep it private.

   If an older file had no contacts sheet and the contact column, ID separator or source history cannot be established, keep the affected import out of use. Have the maintainer check the saved mapping, source account, file and row against permitted evidence, withdraw confirmed private copies through import erasure and verify the review, job and decoded originals after restart. Do not edit job checkpoints or remove a stop to get a file through.
5. **Check earlier copies.** A merge used to drop the workflow write receipt. Orbit can still trace a direct copy when the timeline identifies one source contact and the exact action can be verified against that version. A later independent edit stays. If both the receipt and usable timeline evidence are gone, Orbit cannot tell a copied job title from an independently chosen deal title. It leaves the value in place. This can also affect custom fields and copies passed through another record.

For that last case, keep the affected rules paused. Ask the maintainer to list deals touched by copy or create workflows during the affected period. This read-only query can help narrow the review. It lists references, without field values. The chain can include earlier rules and can itself be missing. It does not prove a copy.

```sql
SELECT DISTINCT s.record_id AS deal, e.occurred_at, step.value AS workflow
FROM workflow_event_snapshots s
JOIN workflow_events e ON e.id = s.event_id
JOIN json_each(e.chain_json) step
WHERE s.record_type = 'opportunity'
ORDER BY e.occurred_at, deal;
```

Check each deal against independent, permitted business records with the owner. Correct confirmed copies in the deal editor. Editing the current value alone leaves historical snapshots. Have the maintainer isolate the matching record, field and event IDs, remove confirmed private history from the affected snapshots, plans and approvals under the installation’s erasure procedure, and verify the deal, search, history and pending work again after restart. Preserve unrelated fields and run receipts that prevent replay. If attribution remains uncertain, keep those records out of use and escalate to the owner. Never infer ownership from a matching string or reload an older copy to find the person.

### Check lasting permissions

From 0.4.61 to 0.4.66 a lasting yes the owner took back could return when an earlier yes finished late. The update stops that. It does not take back what is stored.

1. Before the update, set **Sending outside the company** to **Ask first** under **Agent policy** on Agents (`/agents`), or with **Manage policy in Business**. Keep any stricter rule. Check rules for a single agent too, because a narrower rule wins. **Allow** is itself a yes to every first email.
2. Let every yes already pressed show its outcome. If one is unknown, do not press again or resend.
3. After the update, the owner opens **Goes out without asking you** on Agents and chooses **Take back** on whatever should ask again. Only the person who gave the yes can do that. If the section is not there, none of theirs is left.
4. Open each approved email that still waits for sending hours or a sending limit. **Ask first** does not stop it. **Take back** stops it only if its own yes gave that permission. Discard the draft of each one that should not go. **Pause agents** ends every approved agent email that still waits, and the agent then has to ask again.
5. Have the agent read `first_email` in `orbit.start.read`. Then choose the policy you want and let agents work again. `first_asks` or `each_asks` means that the next first email asks.

### Check earlier send logs

1. Stop sending in Orbit, the old tool and any scripts. Open **Settings › Mail › Before you switch on**. Each file loaded through 0.4.65 keeps its old reading. Treat missing stop and reply counts as unknown. The update does not reread files.
2. Find the original exports and the current stop and erasure lists. If an erased person has returned, erase them again in Orbit and check the other tools too. Remove erased people and references to them from working copies. Preview each permitted original. Compare recipients, copied addresses, ignored columns, row reports, stops, sends and reported replies. An identical load keeps the old reading, even under a new filename.
3. Check old and current addresses and any later consent. Load a corrected export **while the old load is still there**. An older send may be the only link to a moved contact. Confirm **Do not contact** and the corrected totals before removing the old file. Removal forgets sends held only there and keeps recorded stops. If you lack an original, keep the old load, reconstruct the missing stops with the owner from independent records and keep uncertain addresses blocked.
4. Check waiting drafts, approvals and queued or scheduled follow-ups in every sender. Cancel unsafe work. Check the provider for mail already in progress. [Carry stops](docs/AGENT-DOOR.md#carry-stops-from-a-send-log) in both directions until the lists agree. Pass on actual refusals with their time and source. A log hold alone does not tell the relay or every other tool. Keep sending off until you have reconciled the differences.

### Going back

**Going back to 0.4.68 after the workflow repair.** Reverting the code does not recover removed history or reopen approvals. Keep the current store. Never restore a copy from before an erasure. The old Worker can act on incomplete evidence, accept stale work and lose copy history on a merge. Keep it and its timer stopped on live data. If an older version ran, stop it, return to the repaired version and repeat [the history check](#check-workflow-history), including tasks and decisions made in between.

**Returning from 0.4.68 to 0.4.67, or to 0.4.66.** Neither knows **No first emails until it has stopped**. Before you go back, set **Sending outside the company** to **Ask first** and look at every scheduled email. One whose time has not come yet leaves at that time there: withdraw it if it should wait. One that Orbit already held stays held until the old tool's last day has passed, and then leaves once without looking at the old tool's list. Then stop sending, take a fresh private copy and return to the signed version with its own lock on the current store. Keep migration 0115. Stay on **Ask first** there. Do not undo an import there, because that lifts the stops it brought, and mark people from new lists with Blocked, Dropped or Remove me by hand. Stops and erasures from 0.4.68 stay in force. [Check stops and erased people](#check-stops-and-erased-people) again when you return to 0.4.68.

**Returning from 0.4.67 to 0.4.66.** A yes that finishes late can bring back a permission there. Before you go back, set **Sending outside the company** to **Ask first**, take back every lasting yes under **Goes out without asking you** and wait until every yes shows its outcome. Then stop sending, take a fresh private copy and return to signed 0.4.66 with its own lock on the current store. Keep migration 0114. Answer with **Yes to this one only** while you are there, and stay on **Ask first**. [Check lasting permissions](#check-lasting-permissions) again when you return to 0.4.67.

**Returning from 0.4.66 to 0.4.65.** Stop sending and take a fresh private copy. Return to the previous source and its lock on the current store. Keep migration 0114. Existing holds and draft reviews remain. The old version does not apply stops from new logs and can count suppressed attempts as sends. Keep new loads on hold, record new stops by hand and check every queue in both systems. Carry stops both ways. When you return to 0.4.66, [check any files loaded in the meantime](#check-earlier-send-logs) before sending.

Tell the owner this before the update. The release notes let a company work again on 0.4.58 or newer, on the same data. For 0.4.57 and older they allow only a test on a separate copy. 0.4.56 and older can put an answer on the wrong deal. Versions before 0.4.60 do not use the send logs an agent loaded, so keep first emails off there. A return from 0.4.62 to 0.4.50 in one step, and forward again, did work on a local installation with invented data. So below 0.4.58 going back is the owner's risk, for a short time only; mending the newer version is better.

1. Settle or reject waiting requests. Check every approved email that has not left yet. It may go when due on 0.4.65 to 0.4.67. Even if an older version keeps it as a draft, it may go when you switch forward again. Withdraw what should not go. If other tools send Orbit calls, offers, payments or stops, pause that there: versions before 0.4.63 refuse them, and a refused one is not sent again. Let an agent's import or undo end: versions before 0.4.65 do not know an agent's own key and have no switch for imports, so imports are open there.
2. Stop, and copy the installation again.
3. Return the source to your commit from before the update, with its own source lock. Leave `.wrangler/state` or the hosted database as it is. Never reverse a migration.
4. Run `rer install` and `rer setup`, and start. The hosted way is `rer deploy` from that source; it was not tried over this jump. For a return across migrations, do not run `rer export` or restore an archive there. The older version refuses data with newer migrations.

Everything entered since the update stays: deals an agent closed stay closed and refusals still stop email. Costs, lasting approvals and other newer records stay stored but unseen. The older version loses its newer protections too: 0.4.60 and earlier send first emails without asking where policy lets everything run.

Below 0.4.60, agents stop within minutes after going back, because the older version refuses the company policy that the newer one renewed (409 `policy_stale`). They go on once the owner sends the policy again: save it again in the Business, or turn Pause on and off there.

Do not go back by putting the copy from step 3 of the update in place once work went on. It forgets everything since, including email already sent, and sends planned email again. Keep it for the case that the data itself is damaged.

## Before a hosted update

Before an update, save the deployed edition commit and source lock, `.rer/deploy/<environment>.json`, and the Worker secret configuration in private storage. Keep the source installation intact. Wait for pending sends and reconciliation to settle, pause source intake and scheduled processing, and stop customer writes until validation finishes. Do not replay messages to check an update.

## Back up the deployed database

Before every update, take a restore point and a lasting copy.

**1. The restore point is the quick way back.** Note the bookmark this prints, with the time and the deployed commit:

```sh
npx wrangler d1 time-travel info sales-orbit-production-db
```

The database is named `sales-orbit-<environment>-db`, and `production` is the default environment. `.rer/deploy/<environment>.json` lists the exact name under `owned.d1`. The command uses the Cloudflare account and token of the deployment. A restore point is not a copy to keep: it stays inside the same database, goes when the database is deleted, and Cloudflare drops it after 30 days (7 on its free plan).

Use it only for an update that fails at once, before any mail, enquiry or stop has been recorded since. Later, return to the earlier version on the same database as its release notes say. To go back, stop sending and other writes, then run:

```sh
npx wrangler d1 time-travel restore sales-orbit-production-db --bookmark BOOKMARK
```

This replaces the live database and loses everything recorded since, including which messages were sent. Check the mail provider before sending again. Put back the edition that was running at that point, because an older database does not match the newer Worker.

**2. The lasting copy is a file.** Ask the owner once, before the update: the file holds everything about their customers. Then run this in the checkout that deployed Orbit, with the same Cloudflare account and token:

```sh
rer export --target remote --output exports/orbit-before-update.rer
```

It needs no emailed link: `rer` signs in as the owner with the credentials of the deployment and signs out again. The deployed Orbit must already run 0.4.65 or newer; before that, take the Records archive below. This only exports. It starts with about 600 database queries in one request, which Cloudflare's free plan may refuse; then nothing is saved and the Records archive is the way. The file goes back into an empty local Orbit with `rer import`, as under [Local installations](#local-installations). From there the owner can move it to a hosted one.

The owner can also save Orbit's Records archive, in the browser under Settings › Data › Export and restore › Prepare export, or with their own session:

```sh
rer export --target remote --origin https://your-origin.example --session-file .rer/orbit-cookie --output exports/orbit-before-update.json
```

This one needs an owner who signed in by an emailed link in the last 10 minutes, and it can go straight into an empty hosted Orbit. For the command, save only the current `__Host-orbit_session=...` cookie in an owned 0600 file under ignored `.rer/`.

The usual `npx wrangler d1 export sales-orbit-production-db --remote --output exports/DATE.sql` does not work here. Cloudflare refuses to export a database with full-text search tables, and Orbit has three.

Pick a quiet moment. Either file is one snapshot, so later changes are not in it. Orbit keeps no files in object storage, so none are missing. Neither file holds the Worker secrets; keep these separately in private storage:

- `SESSION_SECRET` and `ORBIT_ENCRYPTION_KEY`
- Mail: `OWNER_EMAIL`, `SENDGRID_API_KEY` or `MAIL_API_KEY`, `MAIL_REPLY_TO`, `CAPTURE_MAIL_ADDRESS`, `SENDGRID_UNSUBSCRIBE_GROUP_ID`, `RER_MAIL_RELAY_SECRET`, `SENDGRID_WEBHOOK_PUBLIC_KEY` and `SENDGRID_PARSE_PUBLIC_KEY`
- AI: `OPENAI_API_KEY`, `AI_MODEL`, `AI_INPUT_COST_PER_MILLION`, `AI_OUTPUT_COST_PER_MILLION` and `AI_CACHED_INPUT_COST_PER_MILLION`
- Forms: `ORBIT_FORM_TURNSTILE_SECRET`

The download link and the file hold customer data. Keep both private: never paste them into a chat, an issue or a commit.

Both files go back only into an empty installation; for the Records archive see [Recover into an empty installation](#recover-into-an-empty-installation). This was tried locally only: a Records archive went back into a database without customer records, and the first file, taken over HTTPS from a locally running Worker in its hosted configuration, went back into an empty checkout with its records, search and stops. Neither the restore point nor these exports have been run on managed hosting yet.

### Finish and keep the archive

Wait for `Verified archive saved` and copy the completed 0600 archive outside the checkout into private backup storage. Keep partial downloads and checkpoints private too. A previously prepared export is an immutable snapshot: in Settings › Data › Export and restore, choose Find unfinished exports, Use export (listed by start time and size) and Resume export to download it, or explicitly Discard export and Prepare export for a current backup. The remote CLI does not forward `--resume`; interrupted transfers resume through Settings › Data › Export and restore. Never assume a repeated export includes later edits.

The hosted format is `orbit-export` version 3, generation `orbit-fold-1`. It retains native operators, domain records, anonymous suppression/erasure proofs and their private matching contexts. It excludes sessions and identity proofs, owner bootstrap/first-run metadata, rate limits and runtime state, collaborator grants/invitations/form authority, delegation credentials, capture credentials/OAuth/leases, private CSV originals and import custody, archive bookkeeping and search indexes. Signal source secrets are omitted. Search is rebuilt on restore. Worker secrets are separate; reconnect capture sources and reconfigure signal source secrets afterwards. [OPERATIONS.md](OPERATIONS.md) describes the transfer and exclusions. Archives contain confidential customer data, not a transferable signed-in session.

## Update

Deploy the candidate with `rer deploy --environment NAME`, which applies migrations and uploads the matching Worker. A completed owner claim stays completed on updates. Verify customer records, drafts, outbound states, provider IDs and audit history before resuming work. Preserve applied migration names and bytes and the owner's recorded intent.

`0042_record_ownership.sql` is the one reviewed exception, declared in `migrations/rewrites.json`. Its first release (17 October 2026) added owner columns to `contacts` and `companies`, which cannot apply where an owner has already filled `contacts` to D1's 100-column limit. It now changes no schema, and record ownership is withdrawn until it returns in separate ownership tables. An installation that applied the first release keeps that migration recorded as applied, with its added columns and tables left in place and unused, and `rer deploy` accepts it. The replacement migration will copy any owners from those columns into the new tables before it removes the columns.

## Recover into an empty installation

If validation fails, keep processing stopped and preserve the failed installation for diagnosis. Restore into a **separate clean environment**, using the saved edition that produced the archive or a verified compatible edition. Do not run an older Worker against a newer schema to diagnose or repair it; when one may run on newer data at all is said under [Going back](#going-back). Version 2 archives retain supported native-lineage compatibility; version 3 restore requires its supported generation and matching schema.

1. From the saved committed checkout, deploy a new environment, for example `rer deploy --environment recovery`. Keep its deployment receipt separate. Supply authentication mail only; leave customer delivery, provider relays, capture intake and AI inactive. The temporary recovery owner signs in through an actual native email link; do not add customer records.
2. Copy the source archive into that checkout's private `exports/` directory. Save the recovery owner's fresh cookie in its own 0600 `.rer/recovery-cookie` file. Restore through Settings › Data › Export and restore, or:

   ```sh
   rer import --target remote --origin https://recovery-origin.example --session-file .rer/recovery-cookie --input exports/orbit-before-update.json --yes
   ```

3. Finish or resume the transfer under Settings › Data › Export and restore using the same archive; Find unfinished restores lists it by start time and size. A successful restore retains current full operators, imports new archived operators as ordinary operators and keeps the current hosted owner active, preserving access through the recovery owner's real mailbox. It revokes all sessions; request a new native sign-in link for that owner at `/signin`, follow it and press **Confirm**. Matching operator IDs keep the target identity. Matching mailboxes retain the archive ID for historical attribution and keep current access, name and owner status; an ID that conflicts with another current mailbox is refused before changes. Resolve that collision in the source and export again. Confirm access before activation.
4. Compare restored records, outbound states and audit history with the backup, allowing the restore audit entry. Re-export and verify the domain inventory if needed. Reconfigure required Worker secrets and source connections separately, then deliberately review pending outreach before enabling customer delivery. Do not subscribe a recovery test Worker to production relays or replay pending messages.

Changes accepted after the backup need explicit reconciliation. Retain the source until the recovery has been verified and intentionally activated. Remove private cookie files when finished.

## Local installations

Stop `dev` and `preview` before every local CLI export or import. For local installations the separate format is `rer export --output exports/before-update.rer`. After `rer reset --yes`, restore with `rer import --input exports/before-update.rer --yes`, then `rer setup --owner-email` using the archive's owner. Restore the latest backup alone: an older one brings back people erased since and loses later stops, and Orbit refuses it when `--journal` names a later backup that shows this. CLI local archives and Records archives are different formats. To move local data to hosted, use Settings › Data › Export and restore › Export archive in the local app, then Settings › Data › Export and restore › Restore archive on hosted as above.

Migration `0006_signals_outreach.sql` preserves outbound IDs, drafts, revisions and states while extending the schema. Existing IDs become durable idempotency keys and determine stable RFC message IDs; approval time uses original creation time. It does not send or resubmit messages. The existing `tests/core/migration-recovery.test.ts` checks the migration's transactional rollback on disposable local databases; its SQL fixture is a migration test, not the hosted backup procedure.
