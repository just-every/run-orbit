# Updating and recovering Orbit

**Orbit 0.4.79.** These [checks for loading and sending](#check-stops-and-erased-people) replace earlier blanket warnings. A fresh installation without prior erasures can load lists and decide when to send after respecting stops. An update still requires isolation and reconciliation.

## From the version you have to the newest

One update goes from your version straight to the newest. Do not install the versions in between. `package.json` says which version you have. This way was tried from 0.4.50 to 0.4.62 and back on a local installation with a month of invented data, and from 0.4.63 to 0.4.65 and back with one record of each new kind. The local 0.4.65 to 0.4.66 rehearsal used a populated database and a separate copy for the return. 0.4.67 changes no stored format and no migration, and its step from 0.4.66 was not rehearsed on its own. The step from 0.4.67 to 0.4.68, back and forward again was tried on one local store that 0.4.67 made, with a planned first email, a stop from an import, an erased person and a former address. The step from 0.4.69 to 0.4.70, back and forward again was tried on local stores that 0.4.69 made, with two deals, one receipt and two stops. These checks did not cover hosting.

1. Read [the release notes](RELEASE.md) and every applicable row below with the owner. Agree on the outage, review pending work and check the grants below. Never approve an old request to get through an update.
2. **Isolate before switching.** Stop the old Worker and every other writer. Block normal traffic, calls, forms, callbacks, agents, source pulls, workflows, timers, queues, schedules, retries, decisions, imports and delivery outside Orbit, even under Pause or Stop. Include local dev timers and other senders. Drain in-flight work, then match original receipts by ID and revision. If you cannot maintain isolation, stay stopped.
3. **Keep the current store.** Record the commit and lock. Make a fresh private copy of the stopped local installation, including `.wrangler/state` and `.dev.vars`. For hosted Orbit [record a restore point and ask the owner for a lasting copy](#back-up-the-deployed-database) under controlled backup access. A records export omits installation-bound state, including import custody and pending agent requests. Never put an older copy over the live store.
4. **Rehearse separately** with isolated synthetic data and no external connections. Check the exact signed source and its lock. Keep owner changes and every applied migration. `rer setup` or hosted `rer deploy` applies missing migrations in order. 0102 came with 0.4.57, 0103, 0104 and 0108 with 0.4.60, 0107 and 0113 with 0.4.61, 0114 with 0.4.65, 0115 with 0.4.68 and 0116 with 0.4.73. 0105, 0106 and 0109 to 0112 do not exist.
5. **Switch once** at the agreed time. For a local update merge the reviewed source and run `rer install` and `rer setup` under isolation. [Verify 0116 and the refusal history](#preserve-mail-decisions) before the first request, timer or cleanup. Allow only one updated writer for the [history check](#check-workflow-history) on the current store. A read can change stored evidence. Keep timers, **Process due runs**, approvals and imports paused through reconciliation. Keep old writers stopped.
6. [Reconcile receipts and refunds](#check-which-deal-each-receipt-paid), including reports from 0.4.70. Compare open and won deals, tasks, permissions, pending mail, pages, stops and erasures with independent records. Check [earlier logs](#check-earlier-send-logs) and [lasting permissions](#check-lasting-permissions). If any outcome is uncertain, keep it stopped. The owner must review any future automation separately. Only after reconciliation may the owner decide which screened sources and verified recipients to resume. Keep all other work paused.

Since 0.4.65, in an Orbit linked to a Business, a person signed in through the claim, `rer signin` or the owner key needs a new sign-in by mailed link, company sign-in or **Open** in the Business before answering requests or making an agent key. Existing checks can withdraw workflows, approvals and reviews.

| If you come from a version before | This changes for a company that is already working |
|---|---|
| 0.4.79 | No new migration or grant. [Check earlier sends and replies](#check-earlier-send-logs) against originals. Hold marked people and queued drafts. Row addresses can now be stored with the file. |
| 0.4.78 | No new migration or grant. Each loaded send log now names the columns Orbit did not keep. Files loaded earlier carry no warning about requests to stop in them. [Read the originals](#check-earlier-send-logs), or load the same file again to add the warnings. |
| 0.4.77 | No new migration or grant. A reply, stop or bounce that 0.4.76 or earlier showed for a person can now be unassigned with a warning. [Settle it against the original files](#check-earlier-send-logs) and undo any follow-up planned on the earlier reading. Leave the files loaded. |
| 0.4.76 | No new migration or grant. **Payment net** can now show an amount on wins without a booked value. Check it against the original receipts, costs and spend. A reported reply that load order gave to a send can now be unassigned with a warning. [Check it in the original files](#check-earlier-send-logs) and undo any follow-up planned on the earlier reading. Leave the files loaded. |
| 0.4.75 | No new migration or grant. [Check shared mailboxes](#check-earlier-send-logs). Reconcile each surviving proposal with the original intentions. Compare earlier sends with the original files. Keep shared or uncertain destinations paused and check outside queues separately. |
| 0.4.74 | No new migration or grant. Refresh **Compare payments** and expand **No recorded source**. The retained amount now includes later refunds and corrections in the deal’s original week. Check each won deal against [fresh unfiltered Sales](#check-which-deal-each-receipt-paid). Booked value and source totals stay the same. No campaign gets credit. |
| 0.4.73 | [Preserve mail decisions](#preserve-mail-decisions) with 0116 before cleanup. [Check saved CRM pulls](#check-saved-crm-pulls) before continuing a move. Opening a checkpoint or review can withdraw it. [Check the handoff](#check-the-handoff) against Activity and the original returns. No new grant. Check existing keys by full ID. |
| 0.4.72 | No migration or new grant. In Reports → Lead sources, compare booked wins with payments after returns. The default agent read still uses `reports:read`. Comparing payments also requires `signals:read`. Refresh after later events. [Check original receipts and refunds](#check-which-deal-each-receipt-paid), including possible copies and payout conflicts. |
| 0.4.71 | No migration or grant. [Check receipts and returns](#check-which-deal-each-receipt-paid) even from 0.4.70. A deal can lose inferred credit or gain a linked refund. Compare agent copies across deals, partial refunds, unknown balances and older grouped reviews with the issuer. [Check original evidence with the owner](#check-stops-and-erased-people). Do not return to 0.4.70. It can credit the wrong deal. |
| 0.4.70 | No new migration or grant. Deals can show less money than before, because one receipt no longer counts on two deals. [Check which deal each receipt paid](#check-which-deal-each-receipt-paid). |
| 0.4.69 | No new migration or grant. [Check workflow history](#check-workflow-history), deals already created, missing tasks and withdrawn imports even if you ran 0.4.68 only briefly. [Check stops once before sending](#check-stops-and-erased-people). |
| 0.4.68 | One migration, 0115, and nothing to grant. It clears search index remnants of deleted records. A private value copied into a surviving record can still be found. Keep unfinished imports isolated for review. [Check stops and erased people](#check-stops-and-erased-people). The update does not reread lists or bring back a stop that an undo lifted. **The number of open deals can be lower**, because somebody you only approached no longer counts as a deal. A Pipedrive manifest with an `after` line is refused. Keep that manifest out of use. |
| 0.4.67 | No migration and nothing to grant. Taking back a lasting yes now holds also when an earlier yes finishes late. A permission that came back before the update is still there: [check lasting permissions](#check-lasting-permissions) with agents paused. |
| 0.4.66 | No new migration. Review agents with `prospects:write`. Loading a send log can now set **Do not contact** and stop waiting mail. [Check earlier send logs](#check-earlier-send-logs) without uploading files. Their stored readings have not changed. |
| 0.4.65 | One migration, 0114, and rer 0.2.282. No grant allows more. Keep unfinished imports isolated for review. In an Orbit linked to a Business, sign in once more before answering requests, as said above. |
| 0.4.64 | It holds only mends. No migration and nothing to grant. Update today, and before that look at every workflow that sends a webhook, because they now really leave. Afterwards look once at stops, erased people, captured replies, collaborators' profiles, forms and imported amounts, as the notes of 0.4.64 in CHANGELOG.md say: the update does not change what older versions already saved or lost. |
| 0.4.63 | Agents' grants allow more, see below. Keep unfinished imports isolated for review. Look once at deal values typed with a dot for thousands, since 9.900,00 was read as 9.90, and at deals from files with dates such as 03/04/2024: the update does not change what is saved. Compare the unsubscribes and bounces in SendGrid with Orbit once, and mark those people **Do not contact**: news that an older version set aside is not read again. |
| 0.4.62 | Agents' grants allow more, see below. Keep unfinished imports isolated for review. |
| 0.4.61 | **Requests that wait for the owner's yes:** an email an agent asked for before the update is not sent by a yes after it. The yes closes the request with `approval_evidence_changed`. Hold the request. Never repeat the call under a new key. |
| 0.4.61 | **First emails:** a company policy rule that names `external` and says `autonomous` counts as the owner's yes to first emails to strangers. Read the policy. Other rules let the first one wait for the owner. |
| 0.4.61 | **Withdrawn pages:** a page taken down for abuse must be withdrawn again with `stopAnswers`, or its visitors can still be answered. |
| 0.4.60 | The paired Business must repeat every earlier withdrawal in each policy it sends. Check each stop independently. |
| 0.4.57 | **Answers to email sent before the update** no longer reach their deal by themselves, and no notice goes out. They wait in Today and under Review (`/app/review`), and agents see them with `orbit.waiting.list` as `unlinked`. A person links each one to its deal. Look there every day until those conversations have ended. |

A request that waits for the owner may not survive an update: a yes given afterwards can close it, and then nothing runs. Compare each request with its original effect. Leave unresolved decisions paused and never replay them.

The following earlier updates expanded existing grants without new consent. Company policy, approval, Pause and Stop still apply. The table describes capabilities only. Keep calls paused during the update.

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

### Preserve mail decisions

Stop every writer and drain outstanding requests first. Apply `0116_orbit_draft_requests.sql` on the current store after 0115, while earlier evidence is still available. Check the migration history before starting Orbit or allowing any timer, erasure, request or cleanup. Keep the original 0108 markers for earlier waiting Business requests. A marker supplies no new grant.

- The installation keeps a private link from a prospect mail request to the draft, revision, recipient and a digest of the addressed wording where known. The decision itself remains in the approval. Check prior Nos, uncertain matches, pending requests and erasures with the owner. A No can also cover a copy on another draft. A later No can stop an approved message still waiting to leave. It cannot recall mail already submitted.
- Keep automatic contact off wherever earlier evidence is incomplete. If the recipient is unknown, keep it off for the installation. Do the same after a transfer until prior decisions, stops, erasures and pending effects have been reconciled. Private approval facts are absent from portable archives. Do not rebuild a missing decision from today’s draft or restore erased details.
- Once normal scheduling is authorized, the minute timer expires requests and removes eligible payloads in batches. A backlog can take several ticks. Old requests missing arguments can remain unsettled until checked individually. An expired request and an active one closed by Stop have different outcomes. Neither authorizes another attempt. Check interrupted writes at the destination. Never retry to determine the result.
- [Check each agent’s keys](tools/agent-key.md#replace-an-existing-key) against the original sponsor, access and full IDs. A replacement retains the agent. Stop affects its successor too. Reconcile local clients privately. Never run an earlier setup block.

### Check saved CRM pulls

Keep the current store isolated with one updated writer. After the [history check](#check-workflow-history), have the original operator check **Settings › Data › Move in** with the owner. Keep unscreened sources, sends and uncertain records paused.

1. Check **Import history**, the latest HubSpot pull and **Saved Pipedrive pulls**, including partial and complete pulls saved **after** an erasure. Open a saved review or checkpoint to check it. Do not resume to find out. On older versions even zero erased rows or a withdrawn review could leave the person in saved pages. The update checks the source when accessed. It does not scan every idle copy at installation.
2. A matching saved row withdraws that entire pull and its unstarted reviews. The count describes matching source rows, never the number of people erased or customers imported. Other pulls keep their own checkpoints. If a job started, reconcile the job state, native customers, notes, linked history, stops, private originals and any earlier copies with the owner. Previously applied records and reversal evidence can remain. Isolate suspected copies for individual privacy review. Do not undo, replay, infer identity or erase a group.
3. Check every previous ID and address independently at the source. An earlier erasure can leave a mark for a former primary but lose an address known only as an alternate. HubSpot could omit additional addresses even when it listed the property. Nothing in the update recovers absent values or creates a mark from a name, note or stop.
4. For [the remaining customers](docs/imports/MOVING.md#saved-hubspot-and-pipedrive-pulls), reconcile independent totals and links, preserve all stops and exclude erased people and their history at source. Use a fresh screened selection for withdrawn work. Keep any uncertainty out of use.

If this repair must be backed out, stop the updated writer first. Inspect only on the same isolated **current** store with the verified previous source and its own lock. Earlier code can reuse unsafe pages. Do not continue a pull, review, apply or undo there. Never restore an older copy or replay work. Return forward to one updated writer and repeat the checks before resuming.

### Check the handoff

Compare NOW and the deal’s Activity with the seller who finished the work. Check the author, outcome and note on a completed or skipped action. Reassignment and older evidence losing its score do not by themselves call for another answer. A fresh reply has its own signal ID, even if the subject and time match. Requesting a new recommendation can deliberately bring the same evidence back.

For a moved meeting, match the source, booking ID, occurrence time and new start. A cancellation stays in Activity after a move. Check other bookings separately and preserve the dates on outstanding handoffs. Cite the signal behind the action in NOW. A later calendar change cannot answer a customer reply. Resolve unknown identities with the owner.

For any earlier temporary then permanent return, [check the contact and every sender](#check-stops-and-erased-people). The update does not replay old reports. An earlier writer can suggest finished work again or miss the later stop. On an isolated source return, inspect only. Do not complete work, submit reports or send there.

### Check stops and erased people

**Before preview or load.** If anyone was erased, exclude them at source before selecting files, pasting rows, planning a move or starting a pull. Check old and alternate addresses, merged records, new source IDs, links, notes and history. Include corrected exports, unsubscribe lists and send logs. A dry run can save the file. A new ID can recreate a person even if their mailbox is blocked. If you cannot guarantee exclusion, pause that intake, including forms, mail and calendar pulls. A switch on Agents alone cannot screen these sources.

**Once after updating from 0.4.68 or earlier, before sending**, compare stops with the original evidence. Do this even if there were no erasures. The update cannot recover a stop lifted by an earlier import undo or reread an old log.

1. With the owner, compare **Settings › Data › Move in** history, including undone imports, and [earlier send logs](#check-earlier-send-logs) against the original unsubscribes, refusals, complaints, bounces and replies. Work from permitted evidence at source without uploading files to test a match.
2. Check **Do not contact** on the actual contact, current, former and alternate addresses, and suppression in every sender, including the old tool and any relay. A stop counted as `taken` can match nobody. An address saved as text can leave the main one contactable. Check pending, scheduled and in-flight mail separately.
3. Flag gaps to the owner. If an erased person returned, isolate the record and source. Check identity, tasks, approvals and copies before any further erasure. Never recreate a contact to record a stop or restore a pre-erasure copy.

**Whenever a temporary return is followed by a permanent one for the same message**, even on a new installation without erasures, match the message ID and address to the original reports. Keep each time, status and exact reason private. In 0.4.72, `orbit.outreach.record_returned` can mark the message bounced on the temporary (4.x.x) report. The later permanent (5.x.x) report can say `changed: false` and `stopped: true` without setting **Do not contact**. From 0.4.73 a new permanent report applies the stop to a linked contact and reports its actual status. It does not replay old reports. Reconcile earlier stops for every address. Check the actual contact and every sender and relay. A bounce alone does not prove a personal refusal.

**Decide person by person.** Respect every refusal, including those without a matching contact. Preserve the exact words, address, time and channel privately at source. Leave ambiguous replies to the owner even if `can_answer` is true. Keep affected or uncertain recipients paused across channels. Never retry, switch addresses or channels, reset stops or infer consent from approval or a missing entry. Each send still requires current permission, company policy and the applicable review.

For an authorized move, [check key access](tools/agent-key.md#the-owners-steps). If **Mail me a link** appears on `/agents/keys`, stop there. It can fail before sending.

### Check which deal each receipt paid

**Recheck reports from 0.4.70 too.** On 0.4.68 and 0.4.69, a receipt matched by email could count on two deals after the issuer named a different one. Version 0.4.70 stopped that double credit. It could still treat a match as an assignment or leave a refund on the wrong deal. Version 0.4.71 recalculates from saved events. The original Activity stays in place. Other checks on read can write, so keep the installation isolated.

1. **Start with the whole business.** After the owner checks Workflows, read `orbit.sales.list` without `since` or `opportunity_id`. Compare `came_in` by currency with independent records. It includes `unassigned` once. Never add those lines again. Use `since` only to spot recent events. An allocation or correction can report the whole receipt again. A review that only linked an older event can be missing. Never add successive totals.
2. **Check coverage.** With `more: true`, the deal list can be short or older facts can be missing. Raising `limit` to 100 only expands the deal list. The view starts from at most 5,000 recent facts and has no next page. Check affected deals by ID, compare the issuer’s complete records and leave gaps open. Deal reads alone miss money with no deal.
3. **Compare the originals.** Check the issuer’s `source_id`, payment `id`, kind, currency, amount, time and returns. Different issuer IDs stay separate. In `possible_copies`, compare each excluded agent report with its `matches` by signal ID, even across deals. Check each component of a refund total. A second bank can use the same reference and amount. A different reference can leave two entries counted. Confirm both statements with the owner before relying on the total. Never add back a suspected second receipt or refund by hand.
4. **Verify the assignment.** Look for an explicit deal ID for that receipt or a review selecting the receipt and deal. An address, contact, offer, price, single open deal or review of the return alone cannot assign the receipt. Earlier grouped reviews could mark every related receipt `Joined by a person`. Orbit honors those saved links. Verify each with the issuer even when the balance looks right.
5. **Check both deals by ID.** Titles can match. Compare `orbit.sales.list` with `opportunity_id` and `orbit.records.read` to Activity. An earlier match can remain on a deal that gets no money. A linked return follows the same issuer’s assigned receipt even if it arrived first. Each deal’s `retained` subtracts assigned returns per currency. Check `balance_issues` for missing receipts, held returns, split assignments and overlapping amounts. A return can count even when the balance is null. A missing currency makes every balance on the affected deal uncertain.
6. **Leave disputed money unresolved.** Check `unassigned`, its `reason` and `next`, and each deal’s `todo`. A reported deposit may already cover the bill. Never chase payment on an incomplete view. Leave open reviews held. A linked receipt missing a deal needs explicit issuer evidence for that same payment ID. A conflicting assignment stays disputed even after another report. `orbit.sales.join` cannot fix a linked receipt. Do not join, record again, replay, change an outcome or lift a stop.

**Refresh Lead sources after later events.** Back from a deal keeps the comparison selected. A new payment, refund or correction can change the amount for an earlier week. Activity can repeat a report. A refund reported with its own ID can leave retained unknown. A resend with a different time can count twice without warning. Check each original, including separate banks that use the same reference. Keep unproved assignments and missing amounts unresolved.

**Check issuer corrections in place.** A later amount for the same receipt can replace the earlier amount. An allocation can omit the price. An earlier agent copy can still be excluded if it matched the old price. Check the original events, dates, currencies and [return identities](SIGNALS-AND-OUTREACH.md#check-which-deal-a-receipt-paid).

**Check payouts against the original receipt.** For `possible_payout` in `balance_issues`, only the issuer amount counts in `came_in` and `paid`. The agent reported a different amount or currency under the same reference on the same deal. Find the excluded report in `possible_copies`. The balance stays unknown. Several receipts sharing a reference can leave both amounts counted. Compare gross amounts, conversions, fees and net deposits privately at their sources. If evidence is missing, a separate bank entry was excluded or a correction conflicts, preserve both originals privately and report the gap to the owner and maintainer. There is no override for these cases in the sales view.

Compare earlier reports, exports, commissions and decisions separately. Orbit does not revise them. Give no campaign credit. [See a worked example](SIGNALS-AND-OUTREACH.md#check-which-deal-a-receipt-paid).

### Check workflow history

1. **Open Workflows first.** Keep the old Worker stopped and all timers, Process, approvals, imports and delivery paused. With one updated writer on the current store, have the owner open **Settings › Pipeline › Workflows** and choose **Refresh workflows**. The first check can repair stored history and linked imports. Record and import reads can trigger checks too. Processing checks workflow history before collecting work. Do not press Process to test it. On failure stay isolated and have the maintainer investigate.
2. **Compare versions and decisions.** Expand **Versions withdrawn because a contact is unavailable**. Select each workflow, note the withdrawn version and check which version is active. Another version may still act. Look in **Execution history**, **Approvals** and each affected deal’s **Activity**. A merge can stop a plan. Losing the original primary or contact list can stop a run and expire an approval even if the deal has another buyer today. An erased association cannot establish that the original list was empty. The recent history and approvals views each show at most 100 entries. Ask the maintainer for older evidence or IDs missing from the screen.
3. **Check deal creation before Process.** A 0.4.68 merge could lose the original run and write receipt, then queue the same creation again. Orbit checks a workflow creation in Activity against the planned write. With the same workflow ID, version, event ID and write ID under a different run, it stops the replacement and expires its pending approvals. A subsequent edit is a different event. Do not edit a deal just to test this.

   **Already posted deals stay, including duplicates.** With the owner, match both deal IDs, the trigger, run and write evidence to independent order records and each receiving system’s receipts. Check value, stage, linked work and totals before deciding which deal represents the sale. Record any confirmed correction once under current authority. Never infer a duplicate from a title or buyer, automatically undo a sale or replay a run. If both receipt and reliable Activity are missing, keep the rule paused and the outcome unresolved until independently verified.
4. **Check missing work separately.** A stopped run can have completed other steps. Check each action, including webhooks, against the current records and external receipts. Older versions could miss a task when the contact list was empty or remove another buyer’s task. Neither is backfilled. Before an erasure inspect Tasks, including recurring and finished work, and pending requests on Agents. Afterwards follow **Review the deal** or the numbered links on Contacts. Activity gives separate counts for tasks removed from each deal and pending deal-only task requests withdrawn. These counts cannot tell you who still needs work. Check even without a notice.

   Verify the surviving contact, owner, due date and unfinished step independently. Only for confirmed missing work use **Tasks › New task**, choose **Contact** under **Link to**, and write fresh instructions without erased details. Do not repeat an approval. Defer new workflows, previews and activation.
5. **Check saved imports as a full operator.** Orbit can withdraw an older review with a confirmed refused buyer link and remove the affected job’s originals, even if the review is already gone. Existing deals, independent notes and stops remain. A withdrawn review cannot be applied again. Do not start a new review, undo the import or try a different key. A new deal ID cannot validate the link. A new **contact** source ID can recreate a person even if the address stays **Do not contact**. Keep any immediate row report private because it can quote a source ID.

   A generic missing buyer without a contacts file needs the original row, a recognisable contact column, the whole key or a recorded separator, and erasure evidence for that source account without a live destination. A quoted error alone proves nothing. If the mapping, original, separator or history is missing or ambiguous, hold the material out of use. Have a maintainer check reviews and jobs separately, use the installation’s erasure procedure for confirmed private copies and verify both plans and decoded originals after restart. Preserve unrelated checkpoints and every stop.
6. **Check earlier copies.** A merge used to drop the workflow write receipt. A direct copy may still be traceable if the timeline identifies a single contact and the exact action can be verified against that version. Later independent edits stand. Without reliable attribution, copied titles or custom fields can remain searchable. This includes copies passed through another record. There is no general historical cleanup.

Keep the affected rules paused. Ask the maintainer to list deals touched by copy or create workflows during the affected period. This read-only query can help narrow the review. It lists references, without field values. The chain can include earlier rules and can itself be missing. It does not prove a copy.

```sql
SELECT DISTINCT s.record_id AS deal, e.occurred_at, step.value AS workflow
FROM workflow_event_snapshots s
JOIN workflow_events e ON e.id = s.event_id
JOIN json_each(e.chain_json) step
WHERE s.record_type = 'opportunity'
ORDER BY e.occurred_at, deal;
```

Check each deal against independent, permitted business records with the owner. Correct confirmed copies in the deal editor. Editing the current value alone can leave historical snapshots. Have the maintainer isolate the matching record, field and event IDs, remove confirmed private history from the affected snapshots, plans and approvals under the installation’s erasure procedure, and verify the deal, search, history and pending work again after restart. Preserve unrelated fields and run receipts that prevent replay. If attribution remains uncertain, keep those records out of use and escalate to the owner. Never infer ownership from a matching string or reload an older copy to find the person.

### Check lasting permissions

From 0.4.61 to 0.4.66 a lasting yes the owner took back could return when an earlier yes finished late. The update stops that. It does not take back what is stored.

1. Before the update, set **Sending outside the company** to **Ask first** under **Agent policy** on Agents (`/agents`), or with **Manage policy in Business**. Keep any stricter rule. Check rules for a single agent too, because a narrower rule wins. **Allow** is itself a yes to every first email.
2. Let every yes already pressed show its outcome. If one is unknown, do not press again or resend.
3. After the update, the owner opens **Goes out without asking you** on Agents and chooses **Take back** on whatever should ask again. Only the person who gave the yes can do that. If the section is not there, none of theirs is left.
4. Open each approved email that still waits for sending hours or a sending limit. **Ask first** does not stop it. **Take back** stops it only if its own yes gave that permission. Discard the draft of each one that should not go. **Pause agents** ends every approved agent email that still waits, and the agent then has to ask again.
5. During reconciliation keep agents paused and delivery off. Review the meaning of `first_email` in `orbit.start.read` with the owner. A policy that asks about the next first email cannot protect mail already approved.

### Check earlier send logs

1. During this check keep all senders off. In **Settings › Mail › Before you switch on**, check the existing readings. Treat absent stop and reply counts as unknown. Files loaded through 0.4.65 could miss stops. Nothing rereads them now.
2. Compare recipients, copied addresses, status meanings and earlier addresses against permitted independent evidence with the owner. Include Blocked, Blocklisted, Dropped, Undeliverable and Remove me. A send time cannot date a refusal. Preserve old loads because they may be the only link to a former address. Do not overwrite the only evidence or reload a log to repair a missing stop. The one use of the same file again is in step 8.
3. Check drafts, approvals, scheduled work and in-flight outcomes in every sender. Compare confirmed stops by time and source in each system without copying or exchanging them. A hold in one tool may never have reached the others. Preserve every stop and keep uncertain addresses blocked.
4. Match the plan to the original intentions by address, step and time. Only the last eligible proposal for an address and step survives. Earlier versions could count replaced proposals as saved. Keep original revisions privately. Updating cannot recover them. Count tomorrow in the relevant time zone separately from the whole plan, including blocked destinations.
5. Compare names, steps, campaigns and message details in the original logs. Two sends can share a subject and second. Earlier versions could show only one under the wrong name. Check possible overlaps with the owner before counting separate sends. Keep shared addresses paused. Even with no prior send, check each outside queue separately.
6. Look for **Possible overlap** and **Names differ** again after updating to 0.4.76. Before that, a reported reply could sit on the wrong send, depending on which file was loaded first. Files loaded through 0.4.75 also lost the second name when one file listed the same send for two people. The store does not hold it, and loading the same file again changes nothing. Compare the rows under **Counted once** with the original file and record who each send was for with the owner. No warning is no clearance to send.
7. After updating to 0.4.77, look again at every reply, stop or bounce you had put down to a person at a shared address. If a file gave only its date, 0.4.76 could credit whoever had a send recorded at midnight. It now stays with the address when more than one send fits. Files loaded through 0.4.76 may also have merged a reply without a name into a named row with the same time and words. The store cannot separate them, so compare the original file.
8. After updating to 0.4.78, look at **Not kept** beside every loaded file. A notes, comments or reason column can hold a request to stop that no status shows. Read it in the original file for every person you mean to write to. For a file loaded earlier, choosing the same file again under **Export from your old tool** offers **Add what is missing**. That keeps every stored send and stop. The warnings catch plain wording only, so read the column even where there is none.

9. After updating to 0.4.79, check every possible copy and every reply against the originals. Hold marked people and queued drafts. Never continue another tool’s sequence. Older files lack row addresses. Only after screening for erasures, choose the same original with the same settings and use **Add what is missing** to add them. Never replay mail.

### Going back

**Keep the current store intact.** If validation fails or the version or outcome is uncertain, stay isolated. Preserve the installation for the maintainer. Do not swap Workers manually, undo migrations, reset live data, replay decisions or restore a pre-erasure copy.

If the owner requires a source return from 0.4.79, isolate and drain first. Account for in-flight work and take another private copy. Use only the **original signed 0.4.78 with its own source lock**, paused for inspection under enforced read-only access on the **same isolated current store**. Never re-sign it. Keep the original 0108 bindings, 0116 after 0115, all earlier migrations, history, decisions, revocations, stops, erasures, holds and refusal facts intact. Keep old writers, including the old Worker, stopped. Do not run old setup or client commands. Leave timers, agents, **Process due runs**, imports, decisions and retries paused. Reads can write. If writes cannot be excluded, do not go back.

- In 0.4.78 a single email can count twice, the badge omits replies and payment references disappear. Never write or erase there. Agents with file access can see stored row addresses, and erasure there would leave them behind.
- Do not step back again. In 0.4.77 the page does not name the columns a loaded file dropped, and nobody is marked when one may hold a request to stop. A request for approval does not say so either. Write down the marked rows first, and keep those people on hold. The stored warnings are kept.
- In 0.4.76 a reported reply that gives only a date can be credited to a person the file does not name, without a warning. Use the original files. Keep those addresses on hold. Every stop still applies.
- In 0.4.75 payment net is unknown on any win without a booked value. Work it out from the original receipts, refunds, job costs and spend. Load order can give a reported reply to the wrong send without a warning, and one send kept under two names can show as two entries. Use the original files. Keep those addresses on hold.
- In 0.4.74 a batch can report seven proposals saved when only six survive. One name can hide another and a comparison can omit a send. Match original intentions, revisions and log entries outside that comparison. Keep the mailbox on hold and check every sender’s queue separately. If writes cannot be excluded, stay stopped for a forward fix.
- In 0.4.73 **No recorded source** and its weeks omit retained receipts. The missing amount is unknown. Compare the won deal IDs with a fresh unfiltered `orbit.sales.list` on the isolated current store under enforced read-only access. If a safe read is impossible, stay stopped for a forward fix. Keep the original 0108 bindings and all history.
- Do not step back again to 0.4.72. Its own restrictions on intake, sending and replay still apply there. Earlier code can miss a prior No, reuse unsafe saved pulls, report a stop it did not apply, offer a completed reply again or cite the old cancellation. Never continue a pull or act on these results. Keep replacement keys private. Return forward under isolation with one verified updated writer.
- Keep intake and sending off and preserve every stop. Leave originals at source. Never replay or restore an older copy.
- Do not go further back. Version 0.4.70 can credit an inferred match, hide an independent bank entry or leave a linked return on another deal. **0.4.69 shows the double credit again.** One receipt can count on both deals and conflicting allocations go unflagged. Do not rely on those totals, record or join payments there. 0.4.68 can also miss withdrawn versions, accept stale work, drop receipts on merge, duplicate a deal, leave private copies and refused links, or remove another buyer’s tasks. Changing source cannot restore removed tasks, reopen lost history or recall any effect.
- On any older code, do not merge, erase, edit, approve, Process, import, undo or send.
- If an old writer ran even briefly, stop it. Return forward with one verified updated writer, still isolated, and repeat [the history check](#check-workflow-history), [receipt check](#check-which-deal-each-receipt-paid) and [stop review](#check-stops-and-erased-people). Account for every intervening edit, approval, task, deal, import and delivery by ID. Hold unresolved items for the owner. Keep delivery and intake paused during reconciliation.
- Earlier rollback recipes do not apply. 0.4.67 and 0.4.66 can release held first emails and undo can lift stops. Earlier versions can also restore revoked permissions or ignore newer holds. Across 0097, 0098 and 0099, recovery is forward-only. The old 0.4.35 advice to return to 0.4.34 or restore D1 in place is withdrawn.

## Before a hosted update

Preserve the serving Worker, deployed commit and lock, `.rer/deploy/<environment>.json`, identity, settings, bindings, secrets, grants, revocations, both mail stores and route tables, logs, audit, costs, receipts, import custody, pending work, stops, erasures and migration history privately. Isolate traffic, callbacks, agents, decisions, schedules, timers and retries outside the Worker as above, including any triggers the update could start. Keep the installation intact. Allow only controlled backup and validation access. Never replay a message to test the update.

## Back up the deployed database

Before every update, take a restore point and a lasting copy.

**1. Record the restore point.** Note the bookmark this prints, with the time and the deployed commit:

```sh
npx wrangler d1 time-travel info sales-orbit-production-db
```

The database is named `sales-orbit-<environment>-db`, and `production` is the default environment. `.rer/deploy/<environment>.json` lists the exact name under `owned.d1`. The command uses the Cloudflare account and token of the deployment. A restore point is not a copy to keep: it stays inside the same database, goes when the database is deleted, and Cloudflare drops it after 30 days (7 on its free plan).

The only bookmark exception is an immediate update failure with proof that **nothing** has changed since the point was recorded, including repairs on first read, mail, enquiries, decisions, stops and erasures. Replacing D1 loses everything after the bookmark. Never restore erased data. Keep traffic, writes and delivery isolated. If there is any doubt, preserve the current store and recover forward.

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

Deploy the candidate with `rer deploy --environment NAME`, which applies migrations and uploads the matching Worker. A completed owner claim stays completed on updates. Verify customer records, drafts, outbound states, provider IDs and audit history under isolation. Follow the history and stop checks above. Keep affected or uncertain work paused. Preserve applied migration names and bytes and the owner's recorded intent.

`0042_record_ownership.sql` is the one reviewed exception, declared in `migrations/rewrites.json`. Its first release (17 October 2026) added owner columns to `contacts` and `companies`, which cannot apply where an owner has already filled `contacts` to D1's 100-column limit. It now changes no schema, and record ownership is withdrawn until it returns in separate ownership tables. An installation that applied the first release keeps that migration recorded as applied, with its added columns and tables left in place and unused, and `rer deploy` accepts it. The replacement migration will copy any owners from those columns into the new tables before it removes the columns.

## Recover into an empty installation

This is separate disaster recovery. Use only a verified current archive in an isolated empty installation with a compatible edition. Even the latest archive is unsafe if it would revive erased data or lose stops. Never restore an older copy to find out what happened. If validation fails or current coverage is uncertain, preserve the installation and stay stopped and consult the maintainer. Version 2 archives retain supported native-lineage compatibility. Version 3 requires its supported generation and matching schema.

1. From the saved committed checkout, deploy a new environment, for example `rer deploy --environment recovery`. Keep its deployment receipt separate. Supply authentication mail only; leave customer delivery, provider relays, capture intake and AI inactive. The temporary recovery owner signs in through an actual native email link; do not add customer records.
2. Copy the source archive into that checkout's private `exports/` directory. Save the recovery owner's fresh cookie in its own 0600 `.rer/recovery-cookie` file. Restore through Settings › Data › Export and restore, or:

   ```sh
   rer import --target remote --origin https://recovery-origin.example --session-file .rer/recovery-cookie --input exports/orbit-before-update.json --yes
   ```

3. Finish or resume the transfer under Settings › Data › Export and restore using the same archive; Find unfinished restores lists it by start time and size. A successful restore retains current full operators, imports new archived operators as ordinary operators and keeps the current hosted owner active, preserving access through the recovery owner's real mailbox. It revokes all sessions; request a new native sign-in link for that owner at `/signin`, follow it and press **Confirm**. Matching operator IDs keep the target identity. Matching mailboxes retain the archive ID for historical attribution and keep current access, name and owner status; an ID that conflicts with another current mailbox is refused before changes. Resolve that collision in the source and export again. Confirm access before activation.
4. Compare restored records, outbound states and audit history with the backup, allowing the restore audit entry. Re-export and verify the domain inventory if needed. Keep source intake, timers, approvals and customer delivery off. Reconcile pending work separately. Do not subscribe a recovery test Worker to production relays or replay pending messages.

Changes accepted after the backup need explicit reconciliation. Retain the source until the recovery has been verified and intentionally activated. Remove private cookie files when finished.

## Local installations

Stop `dev` and `preview` before a local backup. Local installations use `rer export --output exports/before-update.rer`. Only for separate disaster recovery, use a verified current archive in an empty, isolated compatible checkout with `rer import --input exports/before-update.rer --yes` and `rer setup --owner-email` with the archive’s owner. Never reset the live installation. A later `--journal` can cause Orbit to refuse an older backup. Without it an empty installation cannot detect later erasures and stops. CLI local archives and hosted Records archives are different formats.

Migration `0006_signals_outreach.sql` preserves outbound IDs, drafts, revisions and states while extending the schema. Existing IDs become durable idempotency keys and determine stable RFC message IDs; approval time uses original creation time. It does not send or resubmit messages. The existing `tests/core/migration-recovery.test.ts` checks the migration's transactional rollback on disposable local databases; its SQL fixture is a migration test, not the hosted backup procedure.
