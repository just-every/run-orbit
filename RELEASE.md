# Orbit 0.4.79

31 December 2026 · Previous version 0.4.78

## Earlier emails and payment reports

**Hold marked people and their queued drafts.** Open Settings › Mail › Before you switch on. Check every overlap, shared address and possible request to stop against the original files and every sender’s queue. Read replies and dropped columns even where there is no warning. A warning alone blocks nothing. Already approved mail can still go, so discard affected drafts before sending resumes. Record confirmed refusals as **Do not contact**. Never continue a sequence another tool began.

**One email in two files?** One export lists Bea’s email at midnight and another at 14:20 on the same day. Orbit used to count two. Now it shows **1 earlier email known, 1 more possible** and marks both entries **Possible overlap with other reports**. Period comparisons also separate what the files prove from what might be a copy. Different names, steps or hours across files alone prove little. Check the originals before counting another send.

**The count depends on the files.** A wrong address or a reply time labelled as a send time can mislead. Two emails alike in every kept field can still count as one, so even the possible count can fall short. Pending requests for approval keep their wording and counts. Updating alone leaves them valid, and they can still count a possible copy twice.

**Who replied?** A later file or linked mail can put **This mailbox replied** first and change the **Replied** count. A reply, stop or bounce that fits several sends stays with the mailbox and adds no email. Check who answered. If only one person at a shared address has a plan, Orbit names those still without one.

**How long ago?** Orbit now counts six and a half days as six full days on the workspace clock, including across clock changes. A send known only by date says **by date**.

**Which address is on that row?** Where available, the address now appears beside rows that hold someone or could not be read in full. For older files, read the originals again. Screen out erased people and related records before any preview or load. Where safe, choose the same file with the same settings and press **Add what is missing**. This adds missing details without doubling sends or changing stops. It cannot recover distinctions lost in earlier imports.

**A second payment or a second report?** In Activity and Recorded details, check the payment reference and event from the connected tool. A repeated report points to the earlier event and counts once. A correction names the amount and event it replaced. Totals are unchanged. Match receipts and refunds with the issuer. A deal estimate of exactly zero still looks missing because both are stored as zero.

**For agents**, check `replied`, `notPlanned`, `fileRows` and `sentOutside` in `orbit.switch_on.read`. Read `known`, `possible` and `unresolved` separately. In `orbit.switch_on.propose`, `sentBefore` now counts known outside sends plus Orbit’s own. Keep `mayAskToStop` on hold. In `orbit.stops.read`, `send_log_holds` lists local holds from files, separate from the company’s shared list. Check `payment` in `orbit.records.history`, `orbit.signals.list` and `orbit.signals.read`.

## Requests to stop in columns Orbit did not keep

**Did somebody ask you to stop, in your own notes?** Open Settings › Mail › Before you switch on. Say your send log has a Notes column and Juno’s row says “rang: please stop emailing me”. Orbit does not keep that column, and 0.4.77 stopped mentioning it once the file was loaded. Now the page says **Not kept: Notes** beside the file for as long as it is loaded. If a dropped column may hold a request to stop, the preview gives the row, the address and the column, and Juno’s entry says **May ask us to stop, in Notes**. The same line appears where you approve an email to Juno. A row your old tool skipped or could not send is checked too.

**It is a warning, not a stop.** Orbit blocks nobody for it, counts no opt-out and never keeps or shows the note. Read that row in the original file before anyone writes. If the person did ask, mark them **Do not contact**. The warning follows them to a new address or a merged contact, and goes when they are erased or the file is removed.

**No warning is no clearance to send.** Orbit recognises plain requests in English and some in German and Spanish. It misses hints such as “not interested”, misspellings and other languages, and it can warn about an innocent note. Read every column it did not keep yourself.

**Files loaded before 0.4.78** show their dropped columns at once but carry no warning, because Orbit never kept the words. Read the original file. You can also choose the same file again and press **Add what is missing**. That doubles no send and changes no stop.

**A sequence your old tool began stays there.** Orbit does not continue it. Finish it in the old tool and start Orbit with people that tool never wrote to. This was already so, and the page and the agent guide now say it.

**For agents**, `orbit.switch_on.load_sends` and `orbit.switch_on.read` return `mayAskToStop` with the row and column, and `orbit.switch_on.propose` returns it for the people you propose. Hold those people and ask the owner to read the original row. A reading without the field was never checked. A request for approval that was made before the warning arrived has to be asked again, so that the owner sees it. An email already approved and waiting for sending hours still goes. Discard its draft if it should not.

## Reported replies and names in send logs

**Who does that reply belong to?** Open Settings › Mail › Before you switch on. Say East got an offer at midnight, West got the same offer at 15:40 at the same address, and a file adds only that someone replied that day. 0.4.76 credited East. Now the reply is one entry of its own, **Recipient name unknown**, with **Possible overlap with other reports**. The same goes for a stop or a bounce, for a report with no time at all, and at any hour of the day. A stop still holds the whole address.

**How Orbit decides.** It reads each row by what that row says itself: its time or date, and any name, subject, step, campaign or message. If only one recorded send fits, the report joins it, so a reply timed 15:40 goes to West and a reply that names East goes to East. If more than one fits, it stays at the address. A date can now join a single send at any hour that day, and a report without a time can join the only send on record. Both used to be listed as a further entry.

**Check replies you have already acted on.** A reply that 0.4.76 or earlier showed for a person may now read as unassigned. Files loaded earlier are read again at once, so leave them loaded. Settle each one with the owner against the original files. When it loaded a file, 0.4.76 or earlier could also merge a reply without a name into a row for a named person with the same time and words. **Updating cannot separate those.** Only the original file shows them.

**One send, two names?** If one file lists the same send for two people, Orbit counts it once, shows both names and warns that names differ, whichever row came first. Through 0.4.75 the second name was dropped while the file was read. **Updating cannot bring it back**, and loading the same file again changes nothing. Find the rows listed under **Counted once** and compare them with the original file.

**No warning is no clearance to send.** It means only that the loaded files leave one reading. Settle every overlap and every differing name against the original files, and check the queue in each outside sender, before anyone writes to that address. Keep shared and uncertain addresses on hold until then.

**For agents**, an unassigned report in `orbit.switch_on.read` carries `possibleOverlap: true` and its own `status`. Count it as one reported reply at the mailbox with the recipient unknown. It is not a reply from either person and not proof of a further send. `sentBefore` excludes it. Names stay on the owner’s page. Never pick a send or a name yourself.

## Payment net without a booked estimate

**What is left after refunds, job costs and spend?** Open Reports → Lead sources and choose **Compare payments**. **Payment net** no longer needs a booked estimate. Keep $135 of a payment after a refund, record $30 of job costs and $20 of spend, and it shows **$85** even if nobody saved a value on the deal. **Booked net** stays unknown there, because it does use the estimate. When payment net is unknown the row says which part is missing: a receipt, a job cost or spend.

Check each receipt, refund and cost against its original before spending again. Missing or foreign spend, a win without a job cost, a receipt under review or an incomplete sales list still leaves it unknown. The source does not show what caused the sale.

**For agents**, `orbit.sources.results` with `includeRetained: true` returns `retained.netCents` when receipts, job costs and spend are known, even while `netSoFarCents` is null. In `orbit.switch_on.read`, `identity: "ambiguous"` covers names that differ inside one file. A `repeated` report from `orbit.switch_on.load_sends` says when the names differ.

## Shared mailboxes

**Which follow-ups are still in the plan?** Open Settings › Mail › Before you switch on. If two proposals share an address and a step, the last eligible one replaces the first. Seven inputs can leave six proposals. Different steps keep their own intended names. When the names differ, Orbit flags the mailbox for review. Keep it on hold until the owner resolves who each entry concerns.

**Check the original logs.** Two recorded sends can share the same second and subject. Orbit now shows both when the file distinguishes them by step, campaign or message. Repeated exports can fill gaps. A partial entry that could fit either send stays visible as a possible overlap. Check it before counting another send. A log cannot establish delivery or who read a message.

**For agents**, `orbit.switch_on.propose` returns the number kept from this batch in `saved`. Check `refused` and `superseded`. An `index` of 0 with `byIndex` 1 means the second input replaced the first. Read back with `orbit.switch_on.read`. Check `identity`, `possibleOverlap` and each proposal’s name. Bodies and names from the send log stay on the owner’s page. Updating cannot recover replaced proposals.

**Count tomorrow separately.** Check each planned time in the chosen time zone. Count proposals and destinations separately, including blocked addresses. Seven proposals at six addresses across all dates can mean six at five tomorrow. Check every sender’s queue even where the log shows no send. A proposal schedules nothing. The comparison cannot predict contact or grant permission.

Check [earlier send logs](MIGRATION-RECOVERY.md#check-earlier-send-logs) without reloading files. Keep the original plan revisions and log rows. A stop can apply without any send. An unsubscribe can also accompany a recorded send. Reconcile both with the owner, including earlier addresses and every sender and relay. [Read the agent guide](docs/AGENT-DOOR.md) before replacing a plan.

## Payments on deals without a recorded source

**How much did you keep from a walk-in?** Open Reports → Lead sources, choose **Compare payments** and expand **No recorded source**. The row and each week now show assigned receipts after refunds. Refresh after a refund or correction. The amount changes in the week you created the deal. The booked win stays the same.

Suppose a customer paid $37 on a deal from a named source and $99 on a separate walk-in. A $19 refund leaves $80 on the walk-in. If the issuer then corrects the original $99 receipt to $94, the walk-in shows **$75 retained** and **$99 booked**. The source total stays **$37**. No source spend is assigned to the walk-in, so its payment net stays unknown. Give no campaign credit.

**Check the same wins.** `orbit.sources.results` still returns booked figures with `reports:read`. With `signals:read` as well, pass `includeRetained: true`. Read `noRecordedSource.retained.amountCents` and the retained amount on each entry in `noRecordedSource.weeks`. For the same dates, page `orbit.sources.deals` with `unattributed: true` and `state: "won"`. Match each deal ID to a fresh `orbit.sales.list` without filters. Check issuer, receipt ID, assignment, currency and refunds against originals. Leave missing, partial or conflicting evidence unresolved.

The original week and the whole row use the same Sales calculation. `retained.netCents` stays `null` for these deals. A missing receipt or an incomplete comparison can also leave `retained.amountCents` unknown. Never substitute the business total or a different deal with the same buyer.

Read [Upgrade and recovery](#upgrade-and-recovery) and [Undo](#undo) before switching.

## Checks carried forward from 0.4.73

**Picking up a deal?** Check NOW and the deal’s Activity. A completed reply stays with the seller who handled it through reassignment and a month away. A new reply has its own signal ID and can still need an answer. A seller with read access to the deal and its linked records can see that a reply arrived. The reply body stays private. When a cancelled meeting moves, the deal shows the new start when known and labels the time of the change. Check the booking ID in the calendar. The earlier cancellation stays in Activity. Check separate bookings separately.

**Who may be contacted?** A permanent return after a temporary one on the same message now stops the linked contact. Older reports can say `stopped: true` without a stop. Reconcile the originals, actual contacts, prior stops, current, former and alternate addresses, all senders and any relay. A bounce alone proves no personal refusal. Keep affected or uncertain recipients paused across channels. Never replay reports, lift a stop or infer permission from a list.

- Exclude erased people, related history and changed IDs at source before preview or load. Pause unscreened intake, including forms and connected pulls. File and pasted lists omit recognised erasures. A matching form submission leaves an anonymous receipt without recreating the contact or offering the enquiry for release. A manually typed new opportunity can still create a fresh **Do not contact** record. If an addition or contact status is uncertain, check Records before doing anything else.
- Opening a saved HubSpot or Pipedrive pull or review can withdraw it, including a match only in a secondary address. Check partial and complete pulls. Reconcile previously applied copies and retained originals privately. Missing source fields, lost alternate addresses and erased decisions cannot be recovered automatically.
- On Agents → Keys, replace the confirmed key to keep the same agent. Check the sponsor, scope and full IDs after interruption. Stop ends that agent’s access. Never reuse an old setup command. Paste the key only at the current hidden prompt for Claude Code. If **Mail me a link** appears on Keys, stop there. It can fail before sending.
- A waiting request shows the proposed work. Closed views omit preview text. A closed decision may show the internal record ID it says it omits. Earlier labels, outcomes and reasons can remain in storage. An agent can withdraw its own waiting request. Leave expired requests expired. Keep one opaque key per intent and check an uncertain effect at its destination without replay.
- A prior No still applies to the same addressed email on another draft. Keep automatic contact off when refusal history is unclear, across the installation if the recipient is unknown. Private decisions stay with the installation. Reconcile them separately after any transfer.

Read [the upgrade and recovery steps](#upgrade-and-recovery) before switching. In particular, [preserve earlier decisions](MIGRATION-RECOVERY.md#preserve-mail-decisions) with migration 0116 before cleanup. A new installation without earlier erasures can load screened lists. The business decides when to send under current policy, permissions and required approvals. This release grants no access or rollout.

[Check saved pulls](MIGRATION-RECOVERY.md#check-saved-crm-pulls) and [the handoff](MIGRATION-RECOVERY.md#check-the-handoff). In Agents, use [the current key instructions](tools/agent-key.md#replace-an-existing-key). If a response is lost, reload Keys and match the full predecessor and successor IDs. Replace only the confirmed active key. Creating another agent with the same name gives a different identity. Keep client files, clipboard and backups private.

## Did the payments cover the spend?

In **Reports → Lead sources**, choose **Compare payments**. Expand a source to see its weeks and open its deals. Back closes the drawer and keeps the comparison on. **Refresh after later events.** An open report can be stale. A refund can change the result for the week the lead arrived even when it came much later.

For example, three $99 wins with $180 spent and a recorded $0 job cost for each give the following results.

| Evidence on a fresh read | Booked net | Retained after returns | Payment net |
| --- | ---: | ---: | ---: |
| Three $99 receipts | $117 | $297 | $117 |
| Refunds of $19 and $99 | $117 | $179 | −$1 |
| Another $7.25 refunded | $117 | $171.75 | −$8.25 |

Booked net uses won value. Payment net uses assigned receipts after returns for the same wins. Both deduct recorded job costs and spend. The recorded source cannot establish why a deal closed. Give no campaign credit.

- With `reports:read`, `orbit.sources.results` still returns the booked report by default. Ask for `{"includeRetained":true}` with `signals:read` as well for `retained.amountCents` and `retained.netCents`. Use the same dates when reading again.
- A missing job cost on a win, a missing won value or missing spend leaves net unknown. A recorded zero job cost is different. Missing receipts, unresolved assignments, possible copies, incompatible currencies, no wins or incomplete sales evidence leave the payment comparison unknown. [Check the receipts](#check-the-receipts) even when the figures look complete.
- Match won deal IDs from `orbit.sources.deals` to `orbit.sales.list` without filters. Check each issuer, receipt, explicit assignment and refund against originals. Verify older grouped reviews, `possible_copies`, `unassigned` and `balance_issues`, including `possible_payout`. Never add successive `since` totals.
- Activity can show a repeated report. A refund under its own ID can leave retained unknown. A resend with a new time can count twice without warning. Separate banks may share a reference. A real payment can be excluded or reports can count together. Leave gaps open.

**Keep existing holds in force.** A ready sender, approval, retry time or tool in `next` cannot lift a stop. Leave expired work closed.

## Returning to an existing installation

1. Keep old writers stopped and timers, agents, **Process due runs**, decisions, imports and retries paused. [Isolate before opening Orbit](MIGRATION-RECOVERY.md#from-the-version-you-have-to-the-newest). Even a read can repair history or withdraw a review. Have the owner check Workflows and deal Activity first with one updated writer on the current store.
2. [Check original evidence](MIGRATION-RECOVERY.md#check-stops-and-erased-people) privately at its source. Honor a refusal across channels even without a contact. Keep the words, address, time and channel. Keep a bounce with the message ID, recipient, time, status and reason. Failed delivery alone cannot prove a personal refusal. Suspend contact. Report gaps across current, former and extra addresses, senders and any relay. A stop counted as `taken` can match nobody.
3. Leave ambiguous replies unresolved for the owner even if `can_answer` is true. Do not retry, supply a new reading, change channels, record a refusal or exchange stops to fill gaps. For authorized moves, [check key access](tools/agent-key.md) with the owner. If **Mail me a link** appears on `/agents/keys`, stop there. It still fails before sending. Tell the maintainer if a key cannot be stopped.

## Check the receipts

**What changed since 0.4.70.** On 0.4.68 and 0.4.69 one receipt could count on two deals. Version 0.4.70 fixed that double credit, but an email or offer match could still give the wrong deal credit. A refund could stay on one deal while the payment counted on another. Version 0.4.71 recalculates both from saved evidence. Earlier reports, exports and decisions stay as they were.

Under isolation, [compare the books with the owner](MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid). Read `orbit.sales.list` without `since` or `opportunity_id`. Match the issuer’s `source_id`, payment `id`, amount, currency and returns to the original receipt and explicit deal ID. Two issuers can use the same receipt number. Check each deal by ID with `orbit.records.read`.

With `more: true`, deals or older evidence can be missing. Check the full issuer records. Use `since` only to find recent events. Never add successive totals. A correction or assignment can show the same receipt at its full amount again. A review linking an older event can be missing.

| What you find | How to read it on 0.4.79 |
| --- | --- |
| An address, signed offer, matching price, contact review or only open deal | Activity can show the match. Without a specific assignment the money appears in `unassigned`. It counts once in `came_in` for the business and on no deal. |
| The issuer named a deal for that payment ID, or a reviewer selected that receipt and deal | That deal gets the credit. A linked refund for the same issuer and receipt follows it, even if the refund arrived first. Earlier Activity stays in place. |
| Only the return names a deal, including a review of the return | The return counts as money given back. A missing or held receipt leaves `retained` null. Check `balance_issues` and `unassigned` even on the return’s deal. A linked receipt needs explicit issuer evidence. |
| A receipt and a possible return are on different deals | Check both deal IDs in `balance_issues`. An agent report cannot move an issuer’s payment or refund. Leave the affected balances unknown. |
| Conflicting assignments | The disputed payment or refund counts once overall and on neither deal. Check `unassigned` and each deal’s `todo`. Leave open reviews held. `orbit.sales.join` cannot fix an already linked conflict. |
| Missing amounts | Each deal’s `retained` is its assigned receipts less returns per currency. An unknown amount makes that balance `null`. An unknown currency makes all balances on the deal uncertain. Never assume zero. |

**Assigning a receipt adds no cash.** Suppose an agent recorded $425.37 on one deal under “Till card payments”. Till reports that receipt by address and later names another deal without repeating the price. The business still shows **$425.37** received. Only the deal Till named gets credit. Check `possible_copies` and `todo` from either deal. The agent’s original report stays in Activity. The same check applies to deposits and refunds. With only an address or offer, the money stays unassigned. Do not chase a deposit.

**Compare each return.** One linked $106.34 refund leaves **$319.03**. Two at different times leave **$212.69**. If the agent reported their $212.68 total under the same reference, both issuer returns count and the agent report appears in `possible_copies` with both signal IDs. For several prices at the same instant, only the latest counts. Check `balance_issues` for a correction or separate partials. Review the [matching limits](SIGNALS-AND-OUTREACH.md#check-which-deal-a-receipt-paid) with the owner.

**Check payouts before using a balance.** Suppose the issuer assigns receipt R1 for USD 425.37 to one deal. An agent reports R1 on that deal as GBP 330.00 or USD 415.37. With one receipt for that reference on the deal, `came_in` and `paid` show only USD 425.37. Compare the excluded report in `possible_copies` with the receipt. The deal’s `todo` shows both amounts in minor units and `retained` stays null. Verify any conversion, fee or separate deposit with the owner.

**A subtotal can still be too high or too low.** Compare each excluded report with its issuer `matches`. A different bank can use the same reference, direction, amount and currency. Connected issuer IDs always count separately. Names alone cannot identify a copy. A separate bank entry can be excluded. When several receipts share the reference on the deal, different amounts can still count together. Check refunds separately too. Check `balance_issues` for the movements behind a null balance. Different references can repeat one movement without warning. Leave gaps open with the owner.

**Verify older grouped reviews even when nothing appears in `unassigned`.** Earlier versions could mark every receipt brought along with an offer or a return as `Joined by a person`. Orbit honors those saved links. Check each one with the issuer before relying on the balance. Leave gaps unresolved. Do not join, re-enter or replay payments or refunds, change outcomes or lift stops. Give no campaign credit.

The history checks from 0.4.69 still apply. After a merge and erasure you can see which deals lost work, check which workflow versions were withdrawn and use Activity to identify a repeated deal creation. **Already posted duplicates remain. Missing work stays missing.** The checks depend on surviving evidence. They cannot guarantee historical cleanup.

## Upgrade and recovery

There is no new migration since 0.4.78. Preserve the original 0108 bindings. Verify `0116_orbit_draft_requests.sql` from 0.4.73 after 0115 and before any updated request or cleanup. No new grant, setting, binding or dependency. Keep rer 0.2.282, Node 22.20.0 and pnpm 10.12.4. The agent door comes from [Base 2b469d4b](https://github.com/runeditrun/base/commit/2b469d4bf9e96730eee0e341d27b7e33b9e53608), an untagged source revision with Orbit’s recorded adaptations.

1. Follow [the update table](MIGRATION-RECOVERY.md#from-the-version-you-have-to-the-newest). Agree on the outage with the owner. [Isolate the installation](#recovery) before switching. Record the commit and source lock, take a fresh private copy while stopped and rehearse separately. For hosted Orbit [record a restore point and ask the owner for a lasting copy](MIGRATION-RECOVERY.md#back-up-the-deployed-database).
2. Keep old writers stopped. Verify 0116, waiting requests, refusals and erasures. Use one updated writer on the **current store** for the [history check](MIGRATION-RECOVERY.md#check-workflow-history). Keep the minute timer, other schedules, agents, **Process due runs**, approvals, imports and retries paused through reconciliation. A first read can change stored history. Never use Process, Resume, Undo or an approval to find out what happened.
3. [Check stops and erased people](MIGRATION-RECOVERY.md#check-stops-and-erased-people), [earlier send logs](MIGRATION-RECOVERY.md#check-earlier-send-logs) and [lasting permissions](MIGRATION-RECOVERY.md#check-lasting-permissions). Check scheduled work in every sender. Keep sending and intake paused throughout reconciliation.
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

- **Versions withdrawn because a contact is unavailable.** Select the workflow and compare its active version. A reference to a merged or erased contact can withdraw an entire version, including its actions and preview. Other versions can still run. Defer new workflows, previews and activation.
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

Also review earlier opt-outs, returned contacts, unlinked or misattributed replies, cancelled letters, collaborator invitations, forms marked `rate_limit`, webhook receipts, offer withdrawals and amounts with thousands separators. See the 0.4.64 entry in [CHANGELOG.md](CHANGELOG.md) for background. Keep affected work paused.

## Limits and known faults

- **A receipt whose tool named two deals stays open.** Orbit has no control that settles it yet. `orbit.sales.join` cannot, because both messages are already linked. An inferred Activity link can still be wrong. A missing assignment can leave money unassigned even when the deal looks obvious.
- **Earlier figures need a separate review.** Check exports, reports, commissions and decisions that used duplicate credit or assigned payments and refunds to the wrong deal.
- Existing files keep their original readings. A stop missed or lifted by an earlier undo does not return automatically. An unknown former address may escape matching. A sender or relay may have different evidence. Keep uncertain addresses blocked.
- A stored permission from before 0.4.67 can survive until its issuer withdraws it. **Ask first** cannot stop already approved mail. **Take back** only stops pending mail covered by that permission. Check in-flight outcomes independently. Mail already submitted may still arrive.
- For a blocked follow-up, `already_contacted` with `reason: second_touch` can reflect a recent send or an earlier unsubscribe. Check `stopped` separately. Preserve the old log. Neither a count nor an absent flag clears an address.
- A missing or unfamiliar status can count as a send. A stop in unusual wording or an ignored column can be missed. Old recipient counts, empty logs and replies give no permission to send.
- A Pipedrive deal that lost its value there can retain its old value here. A converted lead may appear separately as a deal. Closing a prospect as lost counts it as a lost deal.

### Other limits carried forward from 0.4.65

- **The import switch** is there only in an Orbit linked to a Business. It does not cover connected mailboxes and calendars, forms, events from other tools, one record saved by a person or an agent, and restoring Orbit’s own archive. A paused or ended link to the Business also closes imports.
- **A session from the claim or `rer signin`** can still approve a draft in Orbit, make a deals key and, shortly after signing in, a delegation. That was so before.
- **Backup age matters.** An empty installation may accept an older backup without detecting intervening stops or erasures. Never use one.
- **The lasting copy** starts with about 600 database queries in one request, which Cloudflare’s free plan may refuse. Then nothing is saved: take the Records archive instead. The copy goes back only into an empty local Orbit.
- **A removed colleague’s connected mailbox is still read.** Disconnect it by hand when you remove them.
- **Sign-in by email can be refused for a quarter of an hour** when too many links were asked for the same address. The separate **Mail me a link** failure on `/agents/keys` happens before sending. Do not retry it.
- **A calendar invitation can cancel a scheduled letter**, as a booked meeting does. Leave it cancelled.
- A form that has reached its contact limit still takes known people and refuses new ones. Leave capture paused.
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
- An agent can misread a stop. Keep uncertain recipients paused.
- Orbit can mistake an advertisement for a reply to an enquiry. The enquiry gives no marketing permission.
- Two addresses can count as two people. Verify each link independently before considering a merge.
- After a No the draft stays saved with a working send button for people. Discard it if nobody should send it.

Orbit records payments, refunds and costs without moving money. A bill recorded twice counts twice. Check `otherEntriesSameDay` against the original records.

The moves were tried with invented companies and the documented export shapes, never with a real account. No live relay has carried Orbit mail.

## Undo

A code change cannot restore erased evidence or removed tasks, reopen approvals or undo completed actions. Never replay, resend, clear a stop or reverse migrations. Leave imports and send logs in place.

If the owner requires a [paused source return](MIGRATION-RECOVERY.md#going-back), isolate and drain first, then take a fresh private copy. Use only the **original signed 0.4.78 with its own source lock on the same isolated current store** under enforced read-only access for inspection only. Preserve the 0108 bindings, 0116, all history, decisions, erasures, stops and every hold. Never re-sign 0.4.78. Reads can write. Stay stopped if writes cannot be excluded.

In 0.4.78 a single email can count twice, the badge omits replies and payment references disappear. Never write or erase there. Agents with file access can see stored row addresses, and erasure there would leave them behind.

Do not step back further. In 0.4.77 nothing on the owner’s page names the columns a loaded file dropped or warns of a request to stop in them. Write down the marked rows first, keep those people on hold and read the original files.

In 0.4.76 a reply, stop or bounce that gives a date and no time can be credited to a person the file does not name, without a warning. A stop still holds the address. Read the original logs instead and keep those addresses on hold.

In 0.4.75 payment net is unknown on any win without a booked value, and the order in which files were loaded can give a reported reply to the wrong send without a warning. Read the original receipts, costs, spend and logs instead. A send kept under two names can show there as two entries.

In 0.4.74 the plan can report a replaced proposal as saved and a shared mailbox can show one name or omit a send. Compare the original intentions and revisions with the logs and outside queues. Keep uncertain destinations paused.

Do not step back to 0.4.73. In 0.4.73 the no-source row and its weeks omit retained amounts. Check the same won deal IDs against fresh unfiltered Sales under enforced read-only access. A missing amount cannot be treated as zero. Do not go back to 0.4.72. On that version keep sending, list previews, forms, imports and pulls stopped.

Keep all old writers stopped. Do not run old setup or client commands. Leave timers, agents, Process, imports, decisions and sending paused. Earlier code can lose sight of a refusal, trust a withdrawn source, show a false stop or suggest a completed reply again. Never act on those results. Do not go further back. Return forward isolated and reconcile every intervening effect with the owner.

## Recovery

Freeze writes and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, transfers and retries outside the Worker even under Stop. Drain in-flight work and reconcile receipts by ID and revision. Preserve the complete installation privately, including the serving Worker, identity, source and lock, settings, bindings, grants, revocations, deployment receipts, both mail stores and route tables, send logs, costs, audit, pending work, stops, erasures and migration history through 0116.

If validation fails or state is uncertain, stay isolated for a signed forward fix. Never swap Workers manually or restore a pre-erasure copy. The [bookmark exception](MIGRATION-RECOVERY.md#back-up-the-deployed-database) requires immediate failure and proof of no intervening change, including repairs. Separate disaster recovery requires a verified current archive in an empty compatible environment. The old 0.4.35 instructions to go back to 0.4.34 or restore D1 in place are withdrawn. Recovery across migrations 0097, 0098 and 0099 is forward-only.
