# Orbit 0.4.70

Date: 2026-12-27

Previous version: 0.4.69

> [!WARNING]
> **Do not load or reload customer lists. Keep sending off. Preserve every stop.** Leave existing loads alone. This includes corrected exports, lead lists, unsubscribe files, send logs, previews and automatic pulls. Skip conflicting prompts in the app, move guides, agent instructions and earlier release notes. These controls can still run.

**One receipt now counts on one deal.** On 0.4.68 and 0.4.69 a payment that first matched a deal by email stayed there after the payment tool named another deal. A single $680 receipt could show on both. 0.4.70 credits only the deal the tool names, in either order and for saved history. **Known issue: figures read, copied or reported before this update can still be too high.**

## Check the receipts

Refresh `orbit.sales.list` and read each deal by ID with `orbit.records.read`, especially when titles match.

| What the payment tool said | What Orbit shows |
| --- | --- |
| It named one deal | That deal gets the credit. A deal matched earlier by email gets none. Its Activity keeps the earlier entry. |
| It named two deals for one receipt | One receipt overall, no credit on either deal, and a request on both to check with the owner. |
| Another tool sent the same number | Two receipts, each on its own deal. |

[Match each receipt to the issuer’s own record](MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid) with the owner. Leave a conflict unresolved. Do not record the payment again, change a deal’s outcome or lift a stop. Leave campaign credit open. A receipt shows that money arrived, not which campaign brought it.

Everything below is carried forward from 0.4.69 and still applies. After a merge and erasure you can see which deals lost work, check which workflow versions were withdrawn and use Activity to identify a repeated deal creation. **Already posted duplicates remain. Missing work stays missing.** The checks depend on surviving evidence. They cannot guarantee historical cleanup.

## Upgrade and recovery

From 0.4.69 or 0.4.68 there is no new migration, grant, setting, binding or dependency. Keep migration 0115, rer 0.2.282, Node 22.20.0 and pnpm 10.12.4.

1. Follow [the update table](MIGRATION-RECOVERY.md#from-the-version-you-have-to-the-newest). Agree on the outage with the owner. [Isolate the installation](#recovery) before switching. Record the commit and source lock, take a fresh private copy while stopped and rehearse separately. For hosted Orbit [record a restore point and ask the owner for a lasting copy](MIGRATION-RECOVERY.md#back-up-the-deployed-database).
2. Keep old writers stopped. Use one updated writer on the **current store** for the [history check](MIGRATION-RECOVERY.md#check-workflow-history). Keep the minute timer, other schedules, agents, **Process due runs**, approvals, imports and retries paused through reconciliation. A first read can change stored history. Never use Process, Resume, Undo or an approval to find out what happened.
3. [Check stops and erased people](MIGRATION-RECOVERY.md#check-stops-and-erased-people), [earlier send logs](MIGRATION-RECOVERY.md#check-earlier-send-logs) and [lasting permissions](MIGRATION-RECOVERY.md#check-lasting-permissions). Check scheduled work in every sender. Leave sending off and all list intake suspended.
4. [Check which deal each receipt paid](MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid) before using any deal total.

## Review a shared deal

**Before erasure**, check Tasks, including finished and recurring work, and each linked deal with the owner. Review pending task requests on Agents separately. A task linked only to a deal can disappear even if meant for someone else. An explicit link to a surviving contact can protect their work. A direct link to the erased person or their mailbox can still identify the task for removal.

**After erasure**, a full operator returning to Contacts can choose **Review the deal** or a numbered deal link. Each affected deal’s **Activity** records two counts separately when applicable.

| What the count covers | What to check |
| --- | --- |
| Existing tasks removed from this deal | Check the surviving buyer’s actual tasks. A removed task may have lost its history too. |
| Pending requests withdrawn because they named only this deal | Check who requested work and whether it already happened. These were proposals. Workflow approvals are separate. |

Even without a notice, check the intended contact, owner, due date and work still outstanding against independent records. A task lost on 0.4.68 or missed when a contact list was empty will not be backfilled. For confirmed missing work only, choose **Tasks › New task** and select **Contact** under **Link to**. Select the surviving contact and write fresh instructions without erased details.

## Check Workflows before Process

Have the owner open **Settings › Pipeline › Workflows** and choose **Refresh workflows**. Check these separately.

- **Versions withdrawn because a contact is unavailable.** Select the workflow and compare its active version. A reference to a merged or erased contact can withdraw an entire version, including its actions and preview. Other versions can still run. For confirmed future work choose **New workflow**, review the conditions and actions and preview afresh. Leave activation paused.
- **Execution history and Approvals.** A merge can stop a plan. Loss of the original buyer or contact list can stop work and expire decisions even if a new buyer now qualifies. Orbit keeps a missing primary out of the old snapshot. It cannot treat today’s buyer as the original one. Look for stopped runs even without a withdrawn version.
- **Activity on each deal.** A 0.4.68 merge could lose the run and write receipt and queue a replacement. A surviving workflow creation entry with the same workflow ID, version, event ID and write ID under a different run can stop the entire replacement and expire its pending approvals. A distinct later edit can still create a deal. An interrupted original run needs its own review.

**For possible duplicates**, compare deal IDs, original order, amounts, linked tasks and totals with the owner. Ask a maintainer to match IDs in stored evidence if the screens omit them. A matching title or buyer proves nothing. Preserve both records until independently reconciled. If the receipt and trustworthy Activity are gone, hold the rule and use permitted independent records. Never automatically undo posted work.

**For unfinished work**, check each step separately against current records and the receiving system’s own receipts. A stopped run may have changed a record or delivered a webhook. Do not replay a run or retry an unknown outcome.

## Check earlier erasures and imports

Erasing the survivor follows retained merge links, including imported records without a mailbox. Orbit checks known IDs, whole mailbox matches including case variants, and linked task and review IDs in agent decisions. It can remove retired IDs from redacted events and trace a copied value through a workflow receipt or verifiable direct copy in Activity. Unrelated contacts and later independent edits can survive on the same deal.

- **Missing attribution.** Older erasures can have lost the merge chain, exact workflow version or receipts. A copied title or custom field may remain searchable. Correcting the current field alone can leave historical snapshots. Use the [read-only query and review procedure](MIGRATION-RECOVERY.md#check-workflow-history). Hold uncertain records out of use. Have a maintainer check confirmed private history in snapshots, plans and approvals and verify search and history after restart. Preserve unrelated edits and receipts that prevent replay.
- **Refused buyer links.** Orbit blanks the refused row before storing it when it recognises an erased buyer link, even with a new deal ID or no People file. The immediate report can quote a source ID. Keep it private. Checks on older stores can withdraw a confirmed review and the affected job’s originals, even when the review is already gone. Existing deals, independent notes and stops remain. Never reapply a withdrawn review.
- **Missing source evidence.** A generic missing link needs the original row, known contact column, whole key or retained separator, and same-account erasure evidence without a live target. Have a maintainer check ambiguous mappings and gaps separately, including reviews, job plans and decoded originals after restart. Keep affected material isolated. **A new contact source ID can recreate an erased person even when the mailbox remains Do not contact.** Exclude erased people and links from working material. Never bypass a refusal with a new ID.

For agents, `removedDealTasks` and `withdrawnTaskRequests` in the native deletion result give per-deal counts. The owner’s native Workflows view includes `withdrawnVersions`. The active list in `orbit.workflows.list` alone cannot show what was withdrawn. Treat `subject_erased`, stale previews, conflicts and expired decisions as stops. Discard cached revisions and cursors. Fresh work needs current authority and fresh approval where required.

## If you come from before 0.4.64

Also review earlier opt-outs, returned contacts, unlinked or misattributed replies, cancelled letters, collaborator invitations, forms marked `rate_limit`, webhook receipts, offer withdrawals and amounts with thousands separators. See the 0.4.64 entry in [CHANGELOG.md](CHANGELOG.md) for background. The hold above overrides any older retry or resume instructions.

## Limits and known faults

- **A receipt whose tool named two deals stays open.** Orbit has no control that settles it yet. `orbit.sales.join` cannot, because both messages are already linked. An allocation the tool never sent cannot be recognised, and an email match can still be wrong.
- **Earlier use of a double credit is not undone.** This includes exports, reports, commissions and decisions made from the old figures.
- Existing files keep their original readings. A stop missed or lifted by an earlier undo does not return automatically. An unknown former address may escape matching. A sender or relay may have different evidence. Keep uncertain addresses blocked.
- A stored permission from before 0.4.67 can survive until its issuer withdraws it. **Ask first** cannot stop already approved mail. **Take back** only stops pending mail covered by that permission. Check in-flight outcomes independently. Mail already submitted may still arrive.
- A missing or unfamiliar status can count as a send. A stop in unusual wording or an ignored column can be missed. Old recipient counts, empty logs and replies give no permission to send.
- A Pipedrive deal that lost its value there can retain its old value here. A converted lead may appear separately as a deal. Closing a prospect as lost counts it as a lost deal.

### Other limits carried forward from 0.4.65

- **The import switch** is there only in an Orbit linked to a Business. It does not cover connected mailboxes and calendars, forms, events from other tools, one record saved by a person or an agent, and restoring Orbit’s own archive. A paused or ended link to the Business also closes imports.
- **A session from the claim or `rer signin`** can still approve a draft in Orbit, make a deals key and, shortly after signing in, a delegation. That was so before.
- **Backup age matters.** An empty installation may accept an older backup without detecting intervening stops or erasures. Never use one.
- **The lasting copy** starts with about 600 database queries in one request, which Cloudflare’s free plan may refuse. Then nothing is saved: take the Records archive instead. The copy goes back only into an empty local Orbit.
- **A removed colleague’s connected mailbox is still read.** Disconnect it by hand when you remove them.
- **Sign-in by email can be refused for a quarter of an hour** when too many links were asked for the same address. Wait and try again.
- **A calendar invitation can cancel a scheduled letter**, as a booked meeting does. Leave it cancelled.
- A form that has reached its contact limit still takes known people and refuses new ones. Raise the limit in time.
- Analysts and Sellers can read the text of email in the activity of the records they see. Guests cannot, unless notes are switched on for them. Choose the profile with that in mind.
- On the page that asks for a yes, a long value can stand above the record it is about. Read the whole page before you agree.
- An old key with the same arguments can return an earlier answer. Never change keys to repeat an action.
- A deal removed while its letter is at the provider answers 404 although the letter has left.
- A deal whose stage is hidden from the reader, or a hidden contact’s email address, gives an error instead of an explanation. A workflow task for a removed colleague fails with a technical message.
- An import reads 0x10 and 1e6 as numbers. Write amounts in plain digits.
- The Calendly connection was not tried with a real Calendly account.
- **Without a mail relay for the company, a letter can still leave between two of the agent’s rounds.** A stop said to another tool reaches Orbit only when that tool tells it or an agent brings it. Check each tool and the relay for any stops still missing.
- A stop never holds back a sign-in code.
- With a relay, a yes the person gives in Orbit after a stop is not honoured by the relay. Orbit says so on the letter.
- Stops for people Orbit does not know are counted and not named, so they cannot be read back from Orbit. If the relay was away when such a person was erased, their stop reaches it only when it is taken again.
- **An import can stop with `NATIVE_EDIT_CONFLICT`** when a record changes between review and Apply. Keep that review paused.
- **Undoing a CRM import** can leave deals with later calls, offers or payments and their people in place. Preserve every stop. Do not use Undo as recovery.
- **Values.** A deal without a price counts as 0 in totals. A deal in another currency counts at the rate you gave. The forecast page works in US dollars only.
- **Card deposits and refunds** from a payment tool were not tried on their own. Two installations talking to each other over the internet were not tried either.
- An event sent to a missing or misconfigured connection may be absent. Reconcile with the source without replay.
- Moving a deal to another stage can cancel its scheduled letter. Check for cancellations separately.
- A corrected draft after a returned letter is listed under neither the saved nor the unsent letters in `orbit.start.read`. Open it from the deal.
- **A large move needs Cloudflare’s paid Workers plan**, because the free one limits how much is written in a day.
- **A long history takes memory and time.** On one busy computer with a local Orbit, a HubSpot move with 2,000 emails took five minutes and 2.2 GB, one with 5,000 took 25 minutes and 3.6 GB. Both went in complete. A move with 400 emails was taken back complete in half a minute. The undo of the 2,000 was stopped after 18 minutes, unfinished and without an error, and the undo of the 5,000 was not tried. A move this long into a hosted Orbit was not tried at all. Keep earlier sources isolated.
- **An export downloaded from Settings** omits addresses named only by an import’s stop list. `counts.json` reports the gap. Keep independent stop evidence.
- A person whose email address is not valid stays behind, listed, until it is corrected in the file.
- Attachments, synced email, products, quotes, sequences and automations do not come.
- An agent can misread a stop. Keep sending off.
- Orbit can mistake an advertisement for a reply to an enquiry. The enquiry gives no marketing permission.
- Two addresses can count as two people. Verify each link independently before considering a merge.
- After a No the draft stays saved with a working send button for people. Discard it if nobody should send it.

Orbit records payments, refunds and costs without moving money. A bill recorded twice counts twice. Check `otherEntriesSameDay` against the original records.

The moves were tried with invented companies and the documented export shapes, never with a real account. No live relay has carried Orbit mail.

## Undo

A code change cannot restore erased evidence or removed tasks, reopen approvals or undo completed actions. Never replay, resend, clear a stop or reverse migrations. Leave imports and send logs in place.

If the owner requires a [paused source return](MIGRATION-RECOVERY.md#going-back), use only the original signed 0.4.69 with its own lock on the same current store, isolated for checks only. **Never re-sign 0.4.69.** Keep the old Worker and timer stopped. **0.4.69 shows the double credit again**, so do not use its deal totals or record payments there. Do not merge, erase, Process, import or approve anything there, and do not go further back to 0.4.68. Return forward paused. If an older writer ran even briefly, repeat the receipt, history, task, import and stop checks and account for every intervening effect.

## Recovery

Freeze writes and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, transfers and retries outside the Worker even under Stop. Drain in-flight work and reconcile receipts by ID and revision. Preserve the complete installation privately, including the serving Worker, identity, source and lock, settings, bindings, grants, revocations, deployment receipts, both mail stores and route tables, send logs, costs, audit, pending work, stops, erasures and migration history through 0115.

If validation fails or state is uncertain, stay isolated for a signed forward fix. Never swap Workers manually or restore a pre-erasure copy. The [bookmark exception](MIGRATION-RECOVERY.md#back-up-the-deployed-database) requires immediate failure and proof of no intervening change, including repairs. Separate disaster recovery requires a verified current archive in an empty compatible environment. The old 0.4.35 instructions to go back to 0.4.34 or restore D1 in place are withdrawn. Recovery across migrations 0097, 0098 and 0099 is forward-only.
