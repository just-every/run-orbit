# Changelog

## 0.4.79 — 2026-12-31

**Hold marked people and their queued drafts.** Open Settings › Mail › Before you switch on. Check every overlap, shared address and possible request to stop against the original files and every sender’s queue. Read replies and dropped columns even where there is no warning. A warning alone blocks nothing. Already approved mail can still go, so discard affected drafts before sending resumes. Record confirmed refusals as **Do not contact**. Never continue a sequence another tool began.

**One email in two files?** One export lists Bea’s email at midnight and another at 14:20 on the same day. Orbit used to count two. Now it shows **1 earlier email known, 1 more possible** and marks both entries **Possible overlap with other reports**. Period comparisons also separate what the files prove from what might be a copy. Different names, steps or hours across files alone prove little. Check the originals before counting another send.

**The count depends on the files.** A wrong address or a reply time labelled as a send time can mislead. Two emails alike in every kept field can still count as one, so even the possible count can fall short. Pending requests for approval keep their wording and counts. Updating alone leaves them valid, and they can still count a possible copy twice.

**Who replied?** A later file or linked mail can put **This mailbox replied** first and change the **Replied** count. A reply, stop or bounce that fits several sends stays with the mailbox and adds no email. Check who answered. If only one person at a shared address has a plan, Orbit names those still without one.

**How long ago?** Orbit now counts six and a half days as six full days on the workspace clock, including across clock changes. A send known only by date says **by date**.

**Which address is on that row?** Where available, the address now appears beside rows that hold someone or could not be read in full. For older files, read the originals again. Screen out erased people and related records before any preview or load. Where safe, choose the same file with the same settings and press **Add what is missing**. This adds missing details without doubling sends or changing stops. It cannot recover distinctions lost in earlier imports.

**A second payment or a second report?** In Activity and Recorded details, check the payment reference and event from the connected tool. A repeated report points to the earlier event and counts once. A correction names the amount and event it replaced. Totals are unchanged. Match receipts and refunds with the issuer. A deal estimate of exactly zero still looks missing because both are stored as zero.

**For agents**, check `replied`, `notPlanned`, `fileRows` and `sentOutside` in `orbit.switch_on.read`. Read `known`, `possible` and `unresolved` separately. In `orbit.switch_on.propose`, `sentBefore` now counts known outside sends plus Orbit’s own. Keep `mayAskToStop` on hold. In `orbit.stops.read`, `send_log_holds` lists local holds from files, separate from the company’s shared list. Check `payment` in `orbit.records.history`, `orbit.signals.list` and `orbit.signals.read`.

**Upgrade from 0.4.78.** No new migration, grant or dependency. Isolate and drain writers, agents, timers, decisions, imports and sending. Reconcile in-flight effects. Keep a private copy of the stopped installation, current store, history and lock. For hosted D1 record a restore point, serving Worker and bindings and arrange a lasting copy with the owner. Preserve the original 0108 bindings. Verify `0116_orbit_draft_requests.sql` after 0115 before any updated request or cleanup. Keep decisions, erasures, refusals, stops and holds. No rollout.

**Return only for owner-directed inspection.** Use original signed 0.4.78 with its own source lock, paused under enforced read-only access on the same isolated current store. Its counts can include one email twice, the badge omits replies and payment references disappear. An agent allowed to read the file list can see stored row addresses there. **Never erase anyone or write there.** Erasure in 0.4.78 would leave those addresses behind. Preserve all history and migrations. No old writers, setup, key commands, replay, further downgrade or restoration of older data. If uncertain, stay stopped for a forward fix. See RELEASE.md and MIGRATION-RECOVERY.md at this tag.

## 0.4.78 — 2026-12-30

**Did somebody ask you to stop, in your own notes?** Open Settings › Mail › Before you switch on. Say your send log has a Notes column and Juno’s row says “rang: please stop emailing me”. Orbit does not keep that column, and 0.4.77 stopped mentioning it once the file was loaded. Now the page says **Not kept: Notes** beside the file for as long as it is loaded. If a dropped column may hold a request to stop, the preview gives the row, the address and the column, and Juno’s entry says **May ask us to stop, in Notes**. The same line appears where you approve an email to Juno. A row your old tool skipped or could not send is checked too.

**It is a warning, not a stop.** Orbit blocks nobody for it, counts no opt-out and never keeps or shows the note. Read that row in the original file before anyone writes. If the person did ask, mark them **Do not contact**. The warning follows them to a new address or a merged contact, and goes when they are erased or the file is removed.

**No warning is no clearance to send.** Orbit recognises plain requests in English and some in German and Spanish. It misses hints such as “not interested”, misspellings and other languages, and it can warn about an innocent note. Read every column it did not keep yourself.

**Files loaded before 0.4.78** show their dropped columns at once but carry no warning, because Orbit never kept the words. Read the original file. You can also choose the same file again and press **Add the warnings**. That doubles no send and changes no stop.

**A sequence your old tool began stays there.** Orbit does not continue it. Finish it in the old tool and start Orbit with people that tool never wrote to. This was already so, and the page and the agent guide now say it.

**For agents**, `orbit.switch_on.load_sends` and `orbit.switch_on.read` return `mayAskToStop` with the row and column, and `orbit.switch_on.propose` returns it for the people you propose. Hold those people and ask the owner to read the original row. A reading without the field was never checked. A request for approval that was made before the warning arrived has to be asked again, so that the owner sees it. An email already approved and waiting for sending hours still goes. Discard its draft if it should not.

**Upgrade from 0.4.77.** No new migration, grant or dependency. Isolate and drain writers, agents, timers, decisions, imports and sending. Reconcile in-flight effects. Keep a private copy of the stopped installation, current store, history and lock. For hosted D1 record a restore point, serving Worker and bindings and arrange a lasting copy with the owner. Preserve the original 0108 bindings. Verify `0116_orbit_draft_requests.sql` after 0115 before any updated request or cleanup. Keep decisions, erasures, refusals, stops and holds. No rollout.

**Return only for owner-directed inspection.** Use original signed 0.4.77 with its own source lock, paused under enforced read-only access on the same isolated current store. It shows neither the dropped columns nor any warning on the owner’s page or on a request for approval. Write down the marked rows before you go back. The stored warnings stay in place and return with 0.4.78. Preserve all history and migrations. No old writers, setup, key commands, replay, further downgrade or restoration of older data. If reads could write, stay stopped for a forward fix. See RELEASE.md and MIGRATION-RECOVERY.md at this tag.

## 0.4.77 — 2026-12-29

**Who does that reply belong to?** Open Settings › Mail › Before you switch on. Say East got an offer at midnight, West got the same offer at 15:40 at the same address, and a file adds only that someone replied that day. 0.4.76 credited East. Now the reply is one entry of its own, **Recipient name unknown**, with **Possible overlap with other reports**. The same goes for a stop or a bounce, for a report with no time at all, and at any hour of the day. A stop still holds the whole address.

**How Orbit decides.** It reads each row by what that row says itself: its time or date, and any name, subject, step, campaign or message. If only one recorded send fits, the report joins it, so a reply timed 15:40 goes to West and a reply that names East goes to East. If more than one fits, it stays at the address. A date can now join a single send at any hour that day, and a report without a time can join the only send on record. Both used to be listed as a further entry.

**Check replies you have already acted on.** A reply that 0.4.76 or earlier showed for a person may now read as unassigned. Files loaded earlier are read again at once, so leave them loaded. Settle each one with the owner against the original files. When it loaded a file, 0.4.76 or earlier could also merge a reply without a name into a row for a named person with the same time and words. **Updating cannot separate those.** Only the original file shows them.

**No warning is no clearance to send.** It means only that the loaded files leave one reading. Settle every overlap and every differing name against the original files, and check the queue in each outside sender, before anyone writes to that address. Keep shared and uncertain addresses on hold until then.

**For agents**, an unassigned report in `orbit.switch_on.read` carries `possibleOverlap: true` and its own `status`. Count it as one reported reply at the mailbox with the recipient unknown. It is not a reply from either person and not proof of a further send. `sentBefore` includes it. Names stay on the owner’s page. Never pick a send or a name yourself.

**Upgrade from 0.4.76.** No new migration, grant or dependency. Stored files and their fingerprints are unchanged, and loading an old file again adds no send and loses no stop. Isolate and drain writers, agents, timers, decisions, imports and sending. Reconcile in-flight effects. Keep a private copy of the stopped installation, current store, history and lock. For hosted D1 record a restore point, serving Worker and bindings and arrange a lasting copy with the owner. Preserve the original 0108 bindings. Verify `0116_orbit_draft_requests.sql` after 0115 before any updated request or cleanup. Keep decisions, erasures, refusals, stops and holds. No rollout.

**Return only for owner-directed inspection.** Use original signed 0.4.76 with its own source lock, paused under enforced read-only access on the same isolated current store. This correction is lost there: a reply dated without a time can again be credited to a person the file does not name, without a warning. Preserve all history and migrations. No old writers, setup, key commands, replay, further downgrade or restoration of older data. If reads could write, stay stopped for a forward fix. See RELEASE.md and MIGRATION-RECOVERY.md at this tag.

## 0.4.76 — 2026-12-29

**What is left after refunds, job costs and spend?** Open Reports → Lead sources and choose **Compare payments**. **Payment net** no longer needs a booked estimate. Keep $135 of a payment after a refund, record $30 of job costs and $20 of spend, and it shows **$85** even if nobody saved a value on the deal. **Booked net** stays unknown there, because it does use the estimate. When payment net is unknown the row says which part is missing: a receipt, a job cost or spend.

**Who does that reply belong to?** Open Settings › Mail › Before you switch on. The same files now give the same history in whatever order you loaded them. In 0.4.75 a file with only dates, loaded before one with exact times, could hand a reported reply to the wrong send and drop the warning. A reply that fits more than one send now stays unassigned under **Possible overlap with other reports**. A date without a time joins a send at midnight only when no other send that day fits.

**One send, two names?** If one file lists the same send for two people, Orbit counts it once, shows both names and warns that names differ, whichever row came first. Through 0.4.75 the second name was dropped while the file was read. **Updating cannot bring it back**, and loading the same file again changes nothing. Find the rows listed under **Counted once** and compare them with the original file.

**A clean history is no clearance to send.** No warning means only that the loaded files do not contradict each other. Settle every overlap and every differing name against the original files, and check the queue in each outside sender, before anyone writes to that address. Keep shared and uncertain addresses on hold until then.

**For agents**, `orbit.sources.results` with `includeRetained: true` returns `retained.netCents` when receipts, job costs and spend are known, even while `netSoFarCents` is null. In `orbit.switch_on.read` an unassigned report carries `possibleOverlap: true`, and `identity: "ambiguous"` covers names that differ inside one file. A `repeated` report from `orbit.switch_on.load_sends` says when the names differ. Names stay on the owner’s page. Never pick a send or a name yourself.

**Upgrade from 0.4.75.** No new migration, grant or dependency. Files loaded earlier are read correctly at once. Leave them loaded. Isolate and drain writers, agents, timers, decisions, imports and sending. Reconcile in-flight effects. Keep a private copy of the stopped installation, current store, history and lock. For hosted D1 record a restore point, serving Worker and bindings and arrange a lasting copy with the owner. Preserve the original 0108 bindings. Verify `0116_orbit_draft_requests.sql` after 0115 before any updated request or cleanup. Keep decisions, erasures, refusals, stops and holds. No rollout.

**Return only for owner-directed inspection.** Use original signed 0.4.75 with its own source lock, paused under enforced read-only access on the same isolated current store. Both corrections are lost there: payment net goes unknown without an estimate, and load order can again give a reply to the wrong send. A send kept under two names can show there as two entries. Preserve all history and migrations. No old writers, setup, key commands, replay, further downgrade or restoration of older data. If reads could write, stay stopped for a forward fix. See RELEASE.md and MIGRATION-RECOVERY.md at this tag.

## 0.4.75 — 2026-12-29

**Which follow-ups are still in the plan?** Open Settings › Mail › Before you switch on. If two proposals share an address and a step, the last eligible one replaces the first. Seven inputs can leave six proposals. Different steps keep their own intended names. When the names differ, Orbit flags the mailbox for review. Keep it on hold until the owner resolves who each entry concerns.

**Check the original logs.** Two recorded sends can share the same second and subject. Orbit now shows both when the file distinguishes them by step, campaign or message. Repeated exports can fill gaps. A partial entry that could fit either send stays visible as a possible overlap. Check it before counting another send. A log cannot establish delivery or who read a message.

**For agents**, `orbit.switch_on.propose` returns the number kept from this batch in `saved`. Check `refused` and `superseded`. An `index` of 0 with `byIndex` 1 means the second input replaced the first. Read back with `orbit.switch_on.read`. Check `identity`, `possibleOverlap` and each proposal’s name. Bodies and names from the send log stay on the owner’s page. Updating cannot recover replaced proposals.

**Count tomorrow separately.** Check each planned time in the chosen time zone. Count proposals and destinations separately, including blocked addresses. Seven proposals at six addresses across all dates can mean six at five tomorrow. Check every sender’s queue even where the log shows no send. A proposal schedules nothing. The comparison cannot predict contact or grant permission.

**Upgrade from 0.4.74.** No new migration, grant or dependency. Isolate and drain writers, agents, timers, decisions, imports and sending. Reconcile in-flight effects. Keep a private copy of the stopped installation, current store, history and lock. For hosted D1 record a restore point, serving Worker and bindings and arrange a lasting copy with the owner. Preserve the original 0108 bindings. Verify `0116_orbit_draft_requests.sql` after 0115 before any updated request or cleanup. Keep decisions, erasures, refusals, stops and holds. Pause unscreened intake and uncertain contact. No rollout.

**Return only for owner-directed inspection.** Use original signed 0.4.74 with its own source lock, paused under enforced read-only access on the same isolated current store. It can overstate saved proposals, group names incorrectly and hide distinct sends. Reconcile original intentions and logs. Preserve all history and migrations. No old writers, setup, key commands, replay, further downgrade or restoration of older data. If reads could write, stay stopped for a forward fix. See RELEASE.md and MIGRATION-RECOVERY.md at this tag.

## 0.4.74 — 2026-12-29

**How much did you keep from a walk-in?** Open Reports → Lead sources, choose **Compare payments** and expand **No recorded source**. The row and each week now show assigned receipts after refunds. Refresh after a refund or correction. The amount changes in the week you created the deal. The booked win stays the same.

Suppose a customer paid $37 on a deal from a named source and $99 on a separate walk-in. A $19 refund leaves $80 on the walk-in. If the issuer then corrects the original $99 receipt to $94, the walk-in shows **$75 retained** and **$99 booked**. The source total stays **$37**. No source spend is assigned to the walk-in, so its payment net stays unknown. Give no campaign credit.

**Check the same wins.** `orbit.sources.results` still returns booked figures with `reports:read`. With `signals:read` as well, pass `includeRetained: true`. Read `noRecordedSource.retained.amountCents` and the retained amount on each entry in `noRecordedSource.weeks`. For the same dates, page `orbit.sources.deals` with `unattributed: true` and `state: "won"`. Match each deal ID to a fresh `orbit.sales.list` without filters. Check issuer, receipt ID, assignment, currency and refunds against originals. Leave missing, partial or conflicting evidence unresolved.

**Upgrade from 0.4.73.** No new migration, permission or dependency. Isolate and drain writers, agents, schedules, imports, decisions and sending. Reconcile in-flight effects at their destinations. Keep a private copy of the stopped installation and its current store, history and source lock. For hosted D1, record a restore point, serving Worker and bindings and arrange a lasting copy with the owner. Keep the original 0108 bindings. Verify `0116_orbit_draft_requests.sql` after 0115 before any updated request or cleanup. Reads can write. Keep every erasure, refusal, stop and hold. Pause unscreened intake and uncertain contact. No rollout.

**Return only for owner-directed inspection.** Use the original signed 0.4.73 with its own source lock on the same isolated current store, paused and read-only. It omits retained amounts on **No recorded source** and its weeks. Check the deals in fresh unfiltered Sales. Preserve all history and migrations. No old setup, writers or key commands. Do not step back to 0.4.72. Keep its restrictions in force there. Never replay work or restore an older copy. If you cannot exclude writes, stay stopped for a forward fix. See RELEASE.md and MIGRATION-RECOVERY.md at this tag.

## 0.4.73 — 2026-12-29

**Picking up a deal?** Check NOW and the deal’s Activity. A completed reply stays with the seller who handled it through reassignment and a month away. A new reply has its own signal ID and can still need an answer. A seller with read access to the deal and its linked records can see that a reply arrived. The reply body stays private. When a cancelled meeting moves, the deal shows the new start when known and labels the time of the change. Check the booking ID in the calendar. The earlier cancellation stays in Activity. Check separate bookings separately.

**Who may be contacted?** A permanent return after a temporary one on the same message now stops the linked contact. Older reports can say `stopped: true` without a stop. Reconcile the originals, actual contacts, prior stops, current, former and alternate addresses, all senders and any relay. A bounce alone proves no personal refusal. Keep affected or uncertain recipients paused across channels. Never replay reports, lift a stop or infer permission from a list.

- Exclude erased people, related history and changed IDs at source before preview or load. Pause unscreened intake, including forms and connected pulls. File and pasted lists omit recognised erasures. A matching form submission leaves an anonymous receipt without recreating the contact or offering the enquiry for release. A manually typed new opportunity can still create a fresh **Do not contact** record. If an addition or contact status is uncertain, check Records before doing anything else.
- Opening a saved HubSpot or Pipedrive pull or review can withdraw it, including a match only in a secondary address. Check partial and complete pulls. Reconcile previously applied copies and retained originals privately. Missing source fields, lost alternate addresses and erased decisions cannot be recovered automatically.
- On Agents → Keys, replace the confirmed key to keep the same agent. Check the sponsor, scope and full IDs after interruption. Stop ends that agent’s access. Never reuse an old setup command. Paste the key only at the current hidden prompt for Claude Code. If **Mail me a link** appears on Keys, stop there. It can fail before sending.
- A waiting request shows the proposed work. Closed views omit preview text. A closed decision may show the internal record ID it says it omits. Earlier labels, outcomes and reasons can remain in storage. An agent can withdraw its own waiting request. Leave expired requests expired. Keep one opaque key per intent and check an uncertain effect at its destination without replay.
- A prior No still applies to the same addressed email on another draft. Keep automatic contact off when refusal history is unclear, across the installation if the recipient is unknown. Private decisions stay with the installation. Reconcile them separately after any transfer.

**Upgrade under isolation.** Stop old writers, agents, imports, decisions, schedules, Process and sending. Drain and reconcile in-flight effects. Preserve the current store, lock and private history. For hosted D1, record the restore point, serving Worker and bindings and arrange a lasting copy with the owner. Apply `0116_orbit_draft_requests.sql` after 0115 **before the first request or cleanup**. Check decisions and erasures before starting one updated writer. Reads can write. Check Workflows first, then Activity, saved pulls, stops, pending mail and payment assignments. No new grant or dependency. A fresh installation without erasures can load screened lists. The business decides when to send under policy, permission and required approvals. No rollout or campaign credit.

**Return only for paused inspection** if the owner requires it. Use original signed 0.4.72 and its own lock on the same isolated current store. Keep 0116, erasures, decisions and every hold. No old writers, setup or key commands. If writes cannot be excluded, stay stopped for a forward fix. Never restore an older copy or replay work. See RELEASE.md and MIGRATION-RECOVERY.md at this tag.

## 0.4.72 — 2026-12-28

**Keep sending and intake off. Preserve every stop.** The hold continues, including where a prompt or guide names only 0.4.70 and 0.4.71. Do not load or reload customer lists. Skip lead and unsubscribe lists, send logs, previews, corrections, forms and automatic pulls. Leave reviews, decisions and retries paused. Keep refusals, replies and bounces private at their source. Suspend contact across channels and leave ambiguous replies for the owner. No rollout or campaign credit.

**Did the payments cover the spend?** In Reports → Lead sources, choose **Compare payments**. Booked net uses won value. Payment net starts with assigned receipts after returns and deducts the same recorded job costs and spend. Expand a source to check its weeks and deals. Back keeps the comparison on.

For example, three $99 wins, $180 spent and $0 entered for each job give **$117 booked net**. Refunds of $19 and $99 leave $179 retained and **−$1 payment net**. Refresh after a later $7.25 refund to see **−$8.25**, still in the week the leads arrived. The source alone cannot show why a deal closed.

- The default `orbit.sources.results` read still needs only `reports:read`. To compare, add `includeRetained: true` with `signals:read` as well. Read again after later events. An open report can be stale.
- A missing job cost on a win leaves net unknown, even with a known receipt. Missing receipts, unproved assignments, suspected copies, currency conflicts or partial sales evidence can leave both retained and payment net unknown. Keep gaps open.
- Check the original issuer, receipt ID, explicit deal assignment, earlier grouped reviews and each refund. Read `orbit.sales.list` without filters. Check `unassigned`, `possible_copies` and `balance_issues`, including `possible_payout`, against the originals. Never add successive `since` totals.
- Activity can show a repeat. A refund under its own ID can leave retained unknown. A resend with a new time can count twice without warning. Separate banks can share a reference. A real payment can be excluded or separate reports can count together.

No new migration, grant or dependency. [Isolate before opening](MIGRATION-RECOVERY.md#from-the-version-you-have-to-the-newest). Reads can write. Keep old writers stopped and timers, agents, Process and imports paused. If the owner requires a [source return](MIGRATION-RECOVERY.md#going-back), use only original signed 0.4.71 with its own lock, paused on the same isolated current store for checks only. The payment comparison disappears from Lead sources. Every hold stays. Never replay or restore an older copy.

## 0.4.71 — 2026-12-27

**Do not load or reload customer lists. Keep sending off. Preserve every stop.** The hold on 0.4.70 continues. The controls can still run.

**Recheck reports through 0.4.70.** On 0.4.68 and 0.4.69 one receipt could count on two deals. Version 0.4.70 fixed that double credit but could still credit an inferred match and leave a refund on the wrong deal. Orbit now recalculates from saved history. Earlier exports and decisions stay unchanged.

- In `orbit.sales.list` without filters, `came_in` includes each receipt and return once. Money without a clear assignment appears in `unassigned` and counts on no deal. Activity, an address, an offer or a contact review alone cannot assign money.
- Match the issuer and payment ID to the explicit deal ID. A review of that receipt and deal can also assign it. A linked return follows the receipt even if it arrived first. Each deal’s `retained` shows assigned money less returns per currency. An unknown amount leaves that balance null. An unknown currency affects every balance on the deal.
- Assigning a receipt cannot turn an agent copy into new money. Check `possible_copies` from either deal for excluded reports matching the reference, direction, currency and a current or earlier price. A report can also repeat a total of partial refunds. Check each return with the owner. Connected issuer IDs stay separate.
- `balance_issues` explains unknown balances. A return can count without a known receipt. When one priced issuer receipt has the reference on the assigned deal, a different agent amount or currency appears in `possible_copies`. Only the issuer receipt counts and the balance stays null. Check for conversion, fees or a separate bank entry. Reused references can still leave both reports counted. Names alone cannot settle the question.
- Reviewing a return alone leaves the receipt unassigned. A deal read shows the missing side and leaves the balance null. A reported deposit awaiting assignment calls for review with the owner. Do not ask the buyer to pay again.
- With `more: true`, deals or evidence can be missing. Never add successive `since` totals. A correction can report the full amount again.
- [Verify older grouped reviews with the issuer](MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid) even if they look assigned. Leave conflicts unresolved. Do not join or record money again, change outcomes or credit a campaign.

**Keep intake and sending off, including forms, mail and calendar pulls.**

- The installer, move guides and import screens now warn before list and send-log previews. Skip lead and unsubscribe files, corrected exports, dry runs and automatic pulls. Leave earlier loads in place.
- Agent discovery, startup and refusal prompts point to existing evidence. Keep original refusals, replies and bounces private at their source. A bounce alone cannot prove a personal refusal. Suspend contact across channels. Leave ambiguous replies for the owner even if `can_answer` is true. Do not retry or exchange stops.
- For a refused second touch, check the saved stop flag separately from the send count. A recent send can block a follow-up without a stop. An older unsubscribe still matters.
- On `/agents/keys`, **Mail me a link** still fails before sending. Stop there and tell the maintainer if you cannot stop a move key.

No new migration, permission or dependency. [Check history under isolation](MIGRATION-RECOVERY.md#check-workflow-history). Reads can change it. Keep old writers stopped and timers, Process, decisions and imports paused. [Returning to original signed 0.4.70 with its own lock](MIGRATION-RECOVERY.md#going-back) brings back attribution errors and conflicting instructions. Keep the same current store isolated and paused. Every hold still applies. Never replay or restore an older copy.

## 0.4.70 — 2026-12-27

**Do not load or reload customer lists. Keep sending off. Preserve every stop.** Every hold from 0.4.69 stays in force.

**Known issue in 0.4.68 and 0.4.69.** One receipt can count toward two deals. If a payment first matched a deal by email and the payment tool then named another deal, both deals showed the money. The overall total counted it once.

- Only the deal the payment tool names now gets the credit, whichever message arrived first. This also corrects saved history when you read it. Nothing is replayed, and the earlier match stays in Activity.
- If the tool names two deals for one receipt, the receipt counts once overall and on neither deal. Both deals ask for a check with the owner. Orbit does not choose.
- The same number from another payment tool is still a separate receipt. Repeated messages add nothing.
- Stops, deal outcomes and Activity do not change. No campaign gets credit from this.

Figures copied, reported or used before the update are not corrected. [Check each receipt with its issuer](MIGRATION-RECOVERY.md#check-which-deal-each-receipt-paid). There is no new migration, dependency or permission. Going back to 0.4.69 brings the double credit back. See [Going back](MIGRATION-RECOVERY.md#going-back).

## 0.4.69 — 2026-12-27

**Do not load or reload customer lists. Keep sending off. Preserve every stop.** This hold overrides earlier notes, prompts and move guides. Even a new ID for a blocked address can recreate an erased person.

- After a contact merge, erasing the survivor follows retained links into imports, tasks, agent decisions and workflow history. On return to Contacts, open the linked deals. Activity counts removed tasks separately from pending deal-only task requests withdrawn. Shared deals can lose work meant for a surviving buyer.
- Open **Settings › Pipeline › Workflows** with the owner. Review withdrawn versions, the active version, Execution history and Approvals. Losing a trigger’s original buyer can stop a run even when a different buyer remains. A stopped run may have completed steps.
- If a merge lost the write receipt, matching Activity can stop another run from creating the same deal for the same event. A separate edit can still create a deal. Orbit leaves posted duplicates in place. Confirm missing work independently, including tasks missed or lost on 0.4.68.
- The first checks also address traceable workflow copies, retired IDs in redacted events and confirmed refused buyer links in saved reviews and job originals. Gaps in old source history can leave private copies in search or snapshots. There is no general historical cleanup.

From 0.4.68 there is no new migration, dependency or permission. Follow [the history checks](MIGRATION-RECOVERY.md#check-workflow-history) with one updated writer on the current store. Keep old writers stopped and timers, Process, decisions and imports paused through reconciliation. Never replay work or restore a pre-erasure copy. See [recovery and the limits of a paused return](MIGRATION-RECOVERY.md#going-back).

## 0.4.68 — 2026-12-25

For a company that comes from Zoho, HubSpot or Pipedrive: somebody who said no, or was erased, stays that way through every file it loads.

- A list of sent mail also stops people for Blocked, Blocklisted, Dropped, Undeliverable and Remove me. Orbit says which rows are a wish for no more email and which only say that mail could not be delivered.
- Undoing an import keeps every stop it brought. The question before the undo and the request for a yes say so.
- A stop at an address somebody had before reaches them, also when only Orbit ever wrote to it. Erasing somebody covers those addresses too.
- An erased person's name leaves the search index at once. Migration 0115 takes out what earlier erasures left there.
- A newer export of the same old CRM loads without stopping on what changed. Orbit overwrites nothing and lists what is different. New rows, new history and new opt-outs come in, and rows of erased people are emptied.
- A company can name the last day on which its old tool still sends. Until that tool's mail up to today is loaded, an agent starts no email. With **No first emails until it has stopped** the owner holds every first email until then. A held one goes only when the old tool's list is complete, and comes back to its author if that tool wrote to the same person in the meantime.
- Reports, dashboards, lead sources and the forecast count deals only, and say beside them how many people are being approached who have no deal yet. The number of open deals can be lower after the update.
- A colleague who sees only part of Orbit gets the same mark from what they may read, so it does not hint at a private note, a cost or a forecast. Today opens for them, where it could show an error.
- A reply shows its first words on the deal, contact and company. A letter that waits for a second yes says that it has not left. The CSV move can be told once which way round a file writes its dates.
- A Pipedrive manifest with an `after` line is refused. Remove the line and plan again with a new receipt file.
- No new permission, setting or binding. The rer pin stays at 0.2.282.

### Upgrade and recovery

One migration, 0115, which changes no record. **Keep sending off until you have checked stops and erased people once**, as MIGRATION-RECOVERY.md says: lists loaded before the update keep their old reading, and a stop that an undo lifted does not come back by itself.

To go back, set **Sending outside the company** to **Ask first** and look at every scheduled email before that, because 0.4.67 does not know the hold on first emails. Then use signed 0.4.67 and its lock on the current store after a fresh backup, and leave 0115 in place. Do not undo an import there. [RELEASE.md](RELEASE.md) gives the steps and limits.

## 0.4.67 — 2026-12-24

- Taking back a lasting yes now holds also when an earlier yes was still on its way. That earlier yes still sends its own email once, but later ones no longer go out because of it.
- The Agents page and the answers agents read now say that company policy or a newer lasting yes can decide the next one.
- The agent guide names the right place, **Goes out without asking you**, and says which approved emails a take-back ends.
- No new permission, migration, setting or binding. The rer pin stays at 0.2.282.

### Upgrade and recovery

**The update does not remove a permission that came back before it.** Keep **Sending outside the company** on **Ask first** until the owner has looked under **Goes out without asking you** on Agents, taken back what should not be there and checked the approved emails that still wait. Keep every hold from 0.4.66 on sending and send logs until its own checks are done.

To go back, use signed 0.4.66 and its lock on the current store after a fresh backup. The fault returns with it, so set **Ask first** before that and answer with **Yes to this one only**. [RELEASE.md](RELEASE.md) gives the steps and limits.

## 0.4.66 — 2026-12-24

- **Before you switch on** now shows stops and reported replies separately from sends. Suppressed alone means zero sends and a stop. Sent with a separate unsubscribe keeps both. No reply and automatic replies add no replies.
- A new log can set **Do not contact**, including for a failed attempt, and put a waiting draft back up for review. Removing the file, undoing a separate CRM import or loading another send does not clear that stop.
- An agent with `prospects:write` can already load a log. Review that grant with the owner because a load can now stop mail. No new permission, migration or binding. The rer pin stays at 0.2.282.

### Upgrade and recovery

**Keep sending off.** Logs loaded through 0.4.65 keep their old reading. Check erasures and preview the originals. Load corrected files and reconcile both old and current addresses **before** removing earlier loads. Check waiting drafts, queued follow-ups and mail already in progress. Carry stops between Orbit and other senders in both directions until reconciled. A log hold alone does not report a personal opt-out to other tools.

To go back, use signed 0.4.65 and its lock on the current store after a fresh backup. Existing holds remain. Record new stops by hand there and check any intervening files again when returning to 0.4.66. [RELEASE.md](RELEASE.md) gives limits, undo and recovery.

## 0.4.65 — 2026-12-24

It holds every mend of 0.4.64. If you come from a version before that, update today and go through **Look once, after the update** in the notes of 0.4.64 below.

- A company’s own agent can connect with a key the owner makes under Settings › Team › Your own agent, without a Business. The owner chooses look only or look and work and up to 90 days, and stops it with one press. Such an agent sends no email: a letter it saved waits for a person.
- An agent can bring a company in by itself and take it back out. Every move command, for Pipedrive, HubSpot, any CSV export and a sheet with a mail folder, works with that key, and so does its undo. The new tools are orbit.imports.setup, plan, apply, read and undo. The new permissions imports:read and imports:write are in no existing grant.
- In an Orbit linked to a Business the owner can turn imports off and on under Agents, also in the middle of a move. Every import is then refused in plain words, mail and calendar files included. What is in stays in, and the undo still works.
- A move from Pipedrive brings planned visits, the price of each deal and who the seller is, also for sellers who have left. A company can keep Pipedrive in use beside Orbit, and the guide says how to go back.
- An approved call says what it did, on the request and to the agent. A request that waits ends only when a record it is about changes, and then the page names what changed.
- In an Orbit linked to a Business, only a session that shows the person is there answers requests, lets paused agents go on and makes keys. **Open** in the Business gives one without mail. An Orbit linked to no Business sees no change.
- Somebody who says stop again is kept with the later day, so that the company’s other tools and its mail relay learn of it. A person already on Do not contact can be recorded as having asked for no email.
- Orbit refuses to restore an older backup together with a later one that shows that somebody was erased or stopped since. Restore the latest backup alone.
- The lasting copy of a deployed Orbit needs no emailed link: `rer export --target remote` saves it as one file. It goes back into an empty local Orbit.
- Undoing an import keeps a refusal the person gave themselves, an interrupted undo of a Pipedrive move goes on where it stopped, and erasing somebody also takes their old name out of every copy an import keeps.
- The request for a yes to an import says what its deals are worth and how many new people may not be emailed. **Save forecast** waits until the page shows the current figures. A Records backup made with 0.4.64 or an older version can be restored into this one.
- Orbit runs on rer 0.2.282, with its parts for the agent door, sign-in, owner claim, export, import and Business settings taken whole.

### Upgrade and recovery

One migration, 0114, which adds one empty table and changes no existing row. No existing grant gains a use. Clients should list the tools again. Let the owner answer waiting requests, finish or undo an import that is still running, and back up the installation as MIGRATION-RECOVERY.md says. In an Orbit linked to a Business, a person signed in through the claim, `rer signin` or the owner key signs in once more before answering requests.

No known fault loses a record or moves money. The known faults of 0.4.64 stay open: above all, a stop noted only in a loaded list of earlier sent mail holds nobody back by itself, so mark those people Do not contact or have the agent bring their stops with `orbit.stops.take`. The import switch does not cover connected mailboxes, forms, events from other tools or the restore of Orbit’s own archive. Undoing a move takes back a stop that only the undone file brought, so keep the old tool’s list of unsubscribed people.

To go back, return to signed 0.4.64 on the same store: an agent’s own key and the import switch wait there and are as before after going forward again. RELEASE.md has the full upgrade, undo and recovery instructions, the limits and the known faults.

## 0.4.64 — 2026-12-24

**Update today.** This version only mends. It closes 30 faults and adds nothing to learn. They let people outside the company disturb connected tools, forms, mailboxes and pages, let a stop or an erasure not hold in some cases, showed some people more than they should see, counted some payments and offers wrongly, and left details out of the page that asks for a yes. There is no migration, no new permission, no new setting and nothing to grant.

**Look once, after the update.** The update does not change what older versions already saved or lost. An owner or an agent looks at these:

- **Stops.** Compare the unsubscribe and spam lists in SendGrid with Orbit and mark those people Do not contact. Opt-out links in letters sent before a deal was removed or two contacts were merged may have reached nobody.
- **Erased people.** Look for anybody you erased who is back because a connected tool sent an old enquiry again, and erase them again.
- **Captured replies.** Look again at replies that surprised you, and at letters cancelled because of one. Check who really sent them.
- **Collaborators.** Check each collaborator’s profile and save it once more. This ends older invitations, which otherwise run out within 30 days.
- **Forms.** Look in the spam list for real enquiries marked `rate_limit`. Website code that reads `reviewRequired` from a form’s answer has to change, because that field is gone.
- **Webhooks and Calendly.** Look at every workflow that sends a webhook, because they now really leave. Resume the runs that are held, and connect Calendly again if that failed.
- **Offers and approvals.** Have the offer tool send again any withdrawal Orbit refused. Requests that wait for a yes during the update probably have to be asked again.
- **Imported amounts.** Check imports in which a dot stood for thousands, such as 1.500.

**What you will notice.**

- A payment counts once, a signed offer keeps the price that was signed, a withdrawn offer is shown as withdrawn, and a deposit counts as paid only when all of it is there. Deals already saved show this at once.
- An unsubscribe holds for the address the letter went to and for the person’s present one. An address whose person was erased starts on Do not contact on any record.
- Email that a person refused is not sent to the same recipient from another draft with the same words.
- The page that asks for a yes shows the amounts, people and values it is about.
- People who may read only some fields of a record no longer see its activity, suggestions and notices.
- An import asks for a clear amount instead of guessing what 1.500 means, and refuses a closing day that is still to come.
- Changing the value of a won deal keeps both amounts in its history.

### Upgrade and recovery

No migration. Finish or undo an import that is still running, settle what waits for a yes, and back up the installation as MIGRATION-RECOVERY.md says. Coming from a version before 0.4.63, read the notes of the versions between first.

Some known faults stay open. A removed colleague’s connected mailbox is still read until you disconnect it by hand. Sign-in by email can be refused for a quarter of an hour. A calendar invitation can cancel a scheduled letter. A stop noted only in a loaded list of earlier sent mail holds nobody back by itself. RELEASE.md says what to do about each. No known fault loses a record or moves money.

To undo, return to signed 0.4.63 with its own source lock on the same store. Nothing is lost on the way back or forward again, but the faults closed here are open there. RELEASE.md has the full upgrade, undo and recovery instructions, the limits and the known faults.

## 0.4.63 — 2026-12-23

- A small firm can leave HubSpot, or a spreadsheet and a shared mail folder, for Orbit, and take everything out again as plain files. One set of rules decides the same person, the same deal, the seller, the dates and the undo for every source. One command reads every CSV export, a hand-kept sheet included. A HubSpot move takes two pipelines that share a stage name and more than 1,000 logged emails in one review, and lists who filled in an old form in the last 30 days and got no answer. Every plan shows deals and money for won, lost and open. A long import is applied and undone in steps that fit. A date that reads two ways, such as 03/04/2024, is refused. The moves were tested with invented companies, not a real account.
- The files that leave Orbit name every stopped address with when and where the person said it, who agreed to or refused a newsletter, payments, stages and form answers. They hold the totals to compare and can be brought into an Orbit again.
- Any calendar, offer tool or payment tool can say what happened to a call, an offer or a payment. It lands on its deal by itself, or stays open with its reason until one join. Agents read it with the new orbit.sales.list and settle it with orbit.sales.join. The new orbit.payments.record writes down a payment once, also when the payment tool reports it too. A company that connects nothing sees no change. Dial and Platter get the sending side in their next versions.
- A stop said to one tool of the company can hold in all of them. A connected tool can tell Orbit of a stop and ask before each letter, and an agent can carry stops both ways with the new orbit.stops.read and orbit.stops.take. The new permissions stops:read and stops:write are in no existing grant. Without a mail relay a letter can still leave between two of the agent’s rounds. A stop never holds back a sign-in code.
- The owner can switch on one email for each new enquiry in Settings › Mail. It goes to the owner only, holds none of the customer’s words and is off until then.
- SendGrid’s news reaches the email it belongs to. Before, a delivery, a bounce or an unsubscribe SendGrid reported was set aside as a conflict and stopped nobody.
- The waiting list keeps a person while an answer is saved and not sent, also after the deal is won or lost, and shows people whose last letter came with the history from an old CRM. A person can send a saved letter after its deal closed. An existing client who asks for something new through your own form gets a new deal. NOW names your overdue tasks and drops a deal once its passed close date is cleared or moved ahead. A person who closes a deal can say on which day it was decided. A deal value typed as 9.900,00 is no longer read as 9.90.

### Upgrade and recovery

No migration. Before updating, review grants with their issuer: records:write and signals:read gain uses without a new consent. Clients should list the tools again. Finish or undo an import that is still running, and back up the installation as MIGRATION-RECOVERY.md now says. Compare the unsubscribes and bounces in SendGrid with Orbit once, because news set aside earlier is not read again. Look once at deal values that were typed with a dot for thousands.

No known fault loses a record or moves money. Undoing a move keeps deals that have since got a call, an offer or a payment. It takes back a stop that only the undone file brought, so keep the old tool’s list of unsubscribed people. Rehearse a move with thousands of emails together with its undo.

To undo, return to signed 0.4.62 with its own source lock on the same store. Pause the tools that send calls, offers and payments first, because 0.4.62 refuses those events and other tools cannot tell it a stop or ask it for one. What is stored stays, and is back after going forward again. RELEASE.md has the full upgrade, undo and recovery instructions, the limits and the known faults.

## 0.4.62 — 2026-12-23

- A small firm that gets its customers through a web form can work a whole month in Orbit. An agent answers a customer from one read of the whole correspondence, also after the deal is won: orbit.drafts.read with thread true returns every letter both ways and the exact fields an answer takes. A refused letter says what is wrong with it. orbit.start.read names saved letters that never went. A handoff that cites a letter takes it off the waiting list.
- Mail that came back undelivered reaches the owner whichever way it was sent. An agent can record a return it was shown with the new orbit.outreach.record_returned. The deal returns to NOW, and a permanent return marks the person Do not contact.
- The new orbit.meetings.record keeps on its deal what a booking tool says about a meeting. orbit.opp.lifecycle takes closed_on, the earlier day on which the customer decided.
- NOW and the agent’s next steps say when a published form is closed to visitors. A request to publish a form shows its words, questions and rules instead of raw data. A company made from a form has the name the visitor typed.
- The new orbit.switch_on.replay compares a past period of the company’s own sends with what Orbit would have sent, names nobody and says what it could not compare.
- One command moves a company in from a Pipedrive export, planned visits included, and another from Zoho CRM or any other tool that exports CSV. Each plans first, lists what stays behind with its reason, and can be taken back with one command. Every import now follows the same rules: deals and tasks keep their seller, closed deals their closing day, other currencies come in at a rate you state, times are read on the workspace clock, a website address gives the company’s domain, and a later file finds what an earlier one brought. Undo takes back deals that only the timer moved and withdraws the notice to the seller. Orbit can also be taken out again as CSV files. The moves were tested with invented companies, not a real account.
- A deal that was stale leaves NOW once something happened on it. A deal that only changed hands stays.

### Upgrade and recovery

No migration, no new setting and no new permission. Before updating, review grants with their issuer: records:write, prospects:read, and drafts:read held with signals:read gain uses without a new consent. Clients should list the tools again. Finish or undo an import that is still running, and back up the installation.

No known fault loses a record or moves money. An import whose saved plan is between about 1.6 and 4 MB goes in but cannot be undone, so try the undo in a rehearsal or split the files. A deal without a price counts as 0, and one in another currency at the rate you gave.

To undo, return to signed 0.4.61 with its own source lock on the same store. Undo imports you no longer want first, because 0.4.61 keeps deals its timer has moved. Letters set aside with a handoff are back on the waiting list there. RELEASE.md has the full upgrade, undo and recovery instructions, the limits and the known faults.

## 0.4.61 — 2026-12-22

- Somebody who writes to the company can be answered at any hour, also the second time and at the weekend. A second enquiry from the same person permits its own answer: only email with them since that enquiry arrived closes it. An agent’s answer to a person’s own enquiry or latest letter goes at any time. First emails, follow-ups, new letters and sequences keep to weekday sending hours. The new orbit.waiting.list shows enquiries and replies nobody has answered, oldest first. Orbit does not yet email the owner about a new enquiry.
- A request from your agent that waits for your yes now waits 30 days, or as long as your company’s own policy says. Until now it ended with the agent’s key, usually after about five minutes. The policy is checked again at your yes, and a second yes does not run it again. After No, Stop, Pause, unpairing or a withdrawn key, agent or consent it does not run. Requests already waiting when you update keep their short deadline.
- The first email an agent starts to somebody who has not written to the company waits for the owner’s yes, even where one policy rule lets everything run. The owner says yes to that email or to later ones too, and can take it back. A company policy rule that names external sends and says autonomous already counts as that yes. The owner can say yes at any hour: an email approved outside sending hours, or over the sending limit, is kept, says when it goes and leaves once. A No holds for that exact email. A paired Business can show the exact email on the owner’s Today.
- Everybody who asked through a website form gets one answer, also when the page has since changed or gone. orbit.forms.withdraw takes stopAnswers for a page that was wrong or abused.
- Approved outreach can go out from the company’s own domain. Company mail needs a Business whose relay supports it; a company without it sees no change. Where the relay supports it, approved mail to customers and prospects is kept as a draft until the company’s owner turns on “Mail to customers and prospects” in Settings > Domain. A lost answer is settled by asking the relay, and mail that may have arrived is never sent again. A refusal recorded with orbit.contacts.record_refusal now also ends that person’s newsletters. No live relay has carried Orbit mail.
- An agent can carry on an ordinary correspondence with people who have written back and with clients, and can move a company from a HubSpot export into Orbit and work its next week there. Plain requests to stop in English, German or Spanish are obeyed in code. Nobody who refused, unsubscribed or bounced gets anything, someone who only asked a question gets the answer and no marketing, and someone the old CRM already wrote to gets no first email. An agent can read a record’s notes and history, and list, create and finish tasks. The HubSpot move was tested with one invented company, not a real account.

### Upgrade and recovery

Before updating, review grants with their issuer: outreach:send, outreach:answer, signals:read, records:read and records:write gain uses without a new consent. Clients should list the tools again. Read the company policy: a rule that names external sends and says autonomous counts as the owner’s yes to first emails from now on. Withdraw pages you took down for abuse again with stopAnswers. Back up the installation and apply migrations 0107 and 0113, which only add tables.

To undo, return to signed 0.4.60 with its own source lock on the same store, leaving the 0107 and 0113 tables in place. 0.4.60 does not know the owner’s yes and sends first emails without asking where policy lets everything run, so have policy ask first or keep agents paused. Tell owners not to answer old requests after going back: on 0.4.60 a yes given after the asking key ended closes the request and nothing runs. Do not retry a kept company email there. RELEASE.md has the full upgrade, undo and recovery instructions, the limits and the known faults.

## 0.4.60 — 2026-12-22

- Orbit now takes enquiries from another website tool, shows what each lead source costs and brings back, and shows what would be sent beside what your own scripts already sent before you switch sending on. Your agent can answer a website enquiry once when the person agreed to a reply. Agreement to a reply never permits marketing. Someone your scripts already wrote to gets no first email from an agent unless a person approves it. An agent can read what a person asked on any form and record a refusal or a refund. A connected source can report a missed or moved meeting and correct an attendance mark. A refused call names each wrong argument and what fits. An approval now ends when the agent’s credential does, often within minutes. New permission costs:write is in no existing grant. Existing grants for records:write, reports:read, signals:read, prospects:read, prospects:write and outreach:send gain the uses listed below. Migrations 0103, 0104 and 0108.

### Upgrade and recovery

Before updating, review these grants with their issuer. They gain uses without a new consent. records:write adds orbit.contacts.record_refusal, which stops all email to an address and which only a person can lift, and orbit.refunds.record. reports:read adds orbit.sources.results, orbit.sources.deals and orbit.costs.list, which show spend, job costs and won value. signals:read adds orbit.enquiries.list, orbit.enquiries.read and customer_words on orbit.signals.read. Company policy treats what the person wrote as sensitive. prospects:read adds orbit.switch_on.read. prospects:write adds orbit.switch_on.load_sends and orbit.switch_on.propose, which send nothing. outreach:send can now answer an enquiry from a source the owner marked as sending website enquiries. costs:write is the only new permission. It is in no existing grant and permits orbit.costs.record and orbit.costs.correct. All of these need a full operator as sponsor. Withdraw a grant, or have company policy ask for approval, if an agent should not have these uses.

Clients should list the tools again after updating. Tools and answers have changed. A write with an undeclared argument is refused as undeclared_arguments. A read still runs and names what it did not use in _notice. value_cents is null for a deal without a price. A workspace that never saved its own list of public mail domains now uses the common ones. Existing companies keep their records. The next time someone saves the workspace settings, a public mail domain stops identifying a company.

A held approval now ends with the credential of the agent that asked, often within minutes. Approve soon, or have the agent ask again. Requests already waiting during the update keep their earlier rules and deadline. A first policy is accepted only when the Business settings of the same installation are already saved. The Business must repeat every earlier withdrawal in each later policy. A policy that leaves one out is refused with 409, and an agent whose consent was withdrawn returns only under a new consent.

A website tool puts each agreement on its own line of consent.text. Only a line starting “Reply to this enquiry, not marketing: ” permits an answer, one per enquiry. Only a line starting “Email marketing: ” permits marketing. Any other wording permits neither and waits for a person. The older exact sentence “Please reply to me by email about this enquiry.” still permits one answer. An accepted answer means the mail provider took it. It is not known to be delivered or read. An enquiry gets one answer in all, on whichever deal it is linked to and whether Orbit or a person sent it. An agent can no longer send a researched email to someone who only asked a question or who withdrew an agreement to marketing.

In the source comparison a figure nobody recorded is shown as not recorded, never as zero. A source is where the lead was recorded as coming from. It does not show that the source caused the sale.

The page before switching on knows only the files that were loaded. Before sending from Orbit, stop the old scripts, export what they sent up to the end and load that last export. Load it again after a restore, because send logs and proposed emails stay out of a Records archive. Before importing a first stop list where the company also runs a newsletter tool, leave out anyone who confirmed again after leaving. Orbit stops everyone on the list, and only a person can lift that.

Back up the installation, then apply 0103_cost_entries.sql, 0104_switch_on.sql and 0108_agent_door_saved_authority.sql once, in that order, before starting 0.4.60. Migrations 0105 to 0107 do not exist in this release. The gap is expected. Do not add files to fill it.

To undo, return to signed 0.4.59 with its own source lock on the same store and keep the new tables. Do not reverse the migrations. Settle or reject waiting approvals and pause agents first. Orbit 0.4.59 then answers 409 to a renewed policy until the Business sends one with a higher sequence. If the Business cannot, run `UPDATE agent_door_state SET envelope=json_remove(envelope,'$.receipt_sha256') WHERE id=1;` once before starting 0.4.59. On 0.4.59 recorded costs, send logs and website enquiries are not used: an agent is no longer stopped by a loaded log, so keep first emails off. Do not export or restore a Records archive on 0.4.59 while the new tables exist. Send a higher policy sequence again after returning to 0.4.60.

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Preserve the complete installation privately, including both mail stores and their route tables, send logs, costs, migration history through 0108, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.59 — 2026-12-22

- Agents can now close deals. orbit.opp.lifecycle records an open deal as won or lost with a required reason. Every existing records:write grant held by a full operator’s agent includes it, so review those grants before updating. Company policy, approval, Pause and Stop apply. Only a person reopens a deal. An agent can also see what a new installation needs next (records:read), create a pipeline or change its stages (new pipelines:write scope, in no existing grant), save what another tool says about a proposal on its deal (records:write), and list, preview and save sales reports by calendar month. Sales report previews previously stopped with an error. A proposal record is what the agent reported, not proof of delivery, signature or payment, and it never closes a deal. No migration.

### Upgrade and recovery

Before updating, review every records:write grant with its issuer. It now includes closing a deal and recording a proposal. Withdraw the grant, or have company policy ask for approval, if an agent should not do either. records:read now includes orbit.start.read, and reports:read includes orbit.reports.list. pipelines:write is a new scope that no existing grant holds. Collaborators’ agents and delegated record access can use none of these. Closing cancels the deal’s scheduled email and reopening does not bring it back. Recording a proposal puts the buyer’s unsent drafts out of date, so a scheduled one is not sent. Earlier holds on answering, imports, automation and schedules still apply. A won deal establishes neither payment nor causation.

To undo, return to signed 0.4.58 with its own source lock on the same store. There is no migration to reverse. Deals already closed stay closed until a person reopens them, saved pipelines and stages stay, and email that closing cancelled stays cancelled. Proposal records stay on the deal’s Activity. 0.4.58 does not reserve their source, orbit-proposals, so do not connect a source under that ID. On 0.4.58 an agent can no longer close a deal, and sales report previews stop with an error again.

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Settle or reject held closing, pipeline and proposal requests before returning. Preserve the complete installation privately, including both mail stores and their route tables, migration history through 0102, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.58 — 2026-12-21

- The seller guide shows how to count replies, accepted originals, contacts and deals separately and check which deals entered a chosen stage after a reply and later won. A fixed mail cutoff leaves deal history and lifecycle live. Direct-only counts require independent route evidence. Documentation only. No new tools, permissions, migrations or changes to mail or reporting.

### Upgrade and recovery

Keep answering, imports, automation and schedules suspended. Use existing authorized reads only. Review sensitive correspondence access and current restrictions with the issuer. Keep managed attribution on hold. Discard stale comparisons, cursors and previews. Treat delivery gaps as unknown. A later win establishes neither payment nor causation.

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Preserve the complete installation privately, including both mail stores and their route tables, migration history through 0102, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures.

Use signed 0.4.57 with its own source lock only for isolated health on a disposable populated copy. Return paused to matching code and lock. Compare both stores and verify denials. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.57 — 2026-12-21

- Sellers can trace a qualifying signed reply to the exact accepted email in either mail store. New direct sends retain their submitted Reply-To and Message-ID locally. Header-only replies, earlier unbound sends and managed returns stay in review. Signed callbacks now report a disposition for each item. This changes attribution and can expose newly linked evidence through existing reads. No new permission to answer, send or automate.

### Upgrade and recovery

Keep answering, automation and imports suspended. Review existing correspondence grants, sensitive reads and access to callback results with the issuer. A linked reply can stop follow-up. Check current visibility, suppression and Stop on every page. Keep the same contact, deal and UTC cutoff. Earlier evidence cannot establish a missing wire route. Preserve historical matches separately.

Pause agents, rules and schedules. Isolate calls, callbacks, decisions, queues, timers, submissions, imports, exports and retries outside the Worker even under Stop. Drain writers. Reconcile each attempt and uncertain delivery against the original receipts. Resolve native holds separately by original ID and revision before retiring grants. Withdraw shared links and verify denial. Back up the complete installation privately, including both mail stores, identity, keys, bindings, settings, migration history, approvals, audit, evidence, receipts, pending work, revocations, erasures and suppression. Discard old previews, draft reviews, snapshots and cursors.

Apply 0102_outbound_return_routes.sql once before starting 0.4.57. Both route tables start empty and stay installation-local. Stop if migration history differs. Keep 0102 and both route tables for recovery. Rehearse signed 0.4.56 with its own lock only for isolated health on a disposable copy of the populated installation. It can credit unbound returns and its archive catalog predates these tables. Keep all activity isolated. Return paused to matching code and lock, compare both stores and verify access and denials. Never replay, resend, reset a stop, reverse migrations, restore erased data or restore D1 in place.

## 0.4.56 — 2026-12-21

- An owner can stop one delegated workflow by its version and consumed preview, even after consent changes or a newer draft hides it. Other activations can still edit. A reviewer can find older buyer replies beyond the latest 50 signals and check both mail stores at one cutoff. Receipts now require independent evidence. Read grants can reveal additional historical metadata. Answer and dispatch permissions are unchanged.

### Upgrade and recovery

No migration from 0.4.55. Keep answers, unattended schedules and imports suspended. Review existing read grants with the issuer. Dated reads can show receipt metadata without both timeline links and withhold unsupported or disputed evidence. Require independent decisions on access and any answer authority. Reconcile each activation separately. After processing, retired versions disappear from the manager list even with pending approvals or queued edits. On 0.4.55 generic Pause can report success without closing the retired original or can stop an active repeat instead. In 0.4.56 match workflow, version and consumed preview in Agent activations. Check every other version, run, approval and write. Never unpause or repeat for diagnosis.

Isolate new calls, approval decisions, retries, queues and jobs outside the Worker, even under Stop. Pause agents, rules and schedules. Reconcile attempted effects against original receipts, including uncertain delivery, without resubmitting. Resolve native holds separately. Reject unexecuted requests by their original ID and revision. Only then retire affected grants. Withdraw shared links and verify denial. Drain in-flight work, freeze ingress, writers and timers and back up privately. Discard comparison cursors, evidence versions, snapshots, previews and draft reviews. Rehearse signed 0.4.55 in isolation on the same retained installation. Preserve both isolated mail stores, timers, queues, ledger, audit, grants, revocations, erasures, suppression, keys, bindings, evidence, receipts and all migrations through 0101. Verify access, data and the prior limits on discovery and pause. Keep newer calls isolated because the older door can ignore extra fields. Leave automation and imports suspended. Never replay, resend, reverse migrations, restore erased data or restore D1 in place. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.55 — 2026-12-21

- A manager can answer a clear current request in the buyer’s language after reviewing the complete verified thread and exact draft, even after eleven acknowledgments. Answers now require separate outreach:answer consent alongside outreach:continue, signals:read and drafts:read. A standing continuation grant still permits one eligible unanswered follow-up. Old answer approvals cannot run. The review digest binds evidence and copy. Only the manager judges intent.

### Upgrade and recovery

No migration from 0.4.54. Review standing continuation grants and external policy with the owner before enabling answers. Obtain fresh answer consent and a new signed review for each draft. First contact and internal workflows stay separate. Keep imports paused. Isolate new calls, approval decisions, retries, queues and jobs outside the Worker, even under Stop. Pause agents, rules and schedules. Reconcile attempted effects against original receipts, including uncertain delivery, without resubmitting. Resolve native holds separately. Reject unexecuted requests by their original ID and revision. Only then retire affected grants. Withdraw shared links and verify denial. Drain in-flight work, freeze ingress, writers and timers and back up privately. Discard comparison cursors, evidence versions, snapshots, previews and draft reviews. Rehearse signed 0.4.54 in isolation on the same retained installation. Preserve both mail stores, timers, queues, ledger, audit, grants, revocations, erasures, suppression, keys, bindings, evidence, receipts and all migrations through 0101. Verify access, data and the prior English question and ten-reply restrictions. Keep newer calls isolated because the older door can ignore extra fields. Leave automation and imports suspended. Never replay, resend, reverse migrations, restore erased data or restore D1 in place. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.54 — 2026-12-21

- An agent sponsored by the installation owner can preview, recheck, activate and pause scheduled changes to a contact’s timezone or job title under company policy. The grant conveys no outreach permission. Prospect and form comparisons now agree when a reply names two retained messages and one acceptance was recorded late. Leave that reply uncredited.

### Upgrade and recovery

No migration from 0.4.53. Discard old comparison cursors, evidence versions and snapshots. Review each new workflow scope separately. Keep outreach:continue separate from first contact. Before returning, pause delegated rules and schedules, pause agents, reconcile original approvals and receipts, reject outstanding holds and only then retire grants. Freeze traffic, jobs, writers and timers. Back up privately and rehearse signed 0.4.53 in isolation on the retained installation. Preserve both mail stores, evidence, suppression, erasures, audit, grants, keys, revocations, jobs, receipts and all migrations through 0101. Keep delegated automation and affected comparisons suspended. Check access and data before resuming ordinary work. Require a fresh preview before future activation. Never replay, resend or restore erased data. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.53 — 2026-12-21

- Compare repeat enquiries and supplied prospects against both retained mail histories. Inspect reply links and coverage gaps without counting an ambiguous response as a conversion. Separately authorize a manager to answer an eligible verified question or send one follow-up after a single unanswered acceptance.

### Upgrade and recovery

No migration from 0.4.52. Start fresh comparisons and grant outreach:continue separately only if intended. Before rollback pause agents and schedules, reconcile every original approval and mail receipt, reject outstanding holds and retire continuation grants. Freeze writers and timers, back up privately and rehearse signed 0.4.52 on the retained installation. Preserve both mail stores, evidence, suppression, erasures, keys, revocations, jobs, receipts and all migrations through 0101. Keep comparisons and continuation suspended. Discard old cursors and snapshots for these comparisons. Verify data and access before resuming ordinary work. Never replay intake, resend mail or restore erased data. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.52 — 2026-12-20

- Review a narrow workflow across more than 1,000 records and retained events. The owner can activate a complete, current preview. Scheduled checks resume across passes and avoid repeat writes. Confirmed contact deletion now redacts large groups of event receipts in the same guarded transaction, preserving anonymous cursor positions.

### Upgrade and recovery

No migration from 0.4.51. Preview drafts again. Resolve held requests and pause affected workflows, traffic and timers before rollback. Back up privately and rehearse signed 0.4.51 on a disposable copy of the retained store. Keep the same installation, bindings, migration ledger through 0101, jobs, cursors, checkpoints, erasure markers, Stop, grants, revocations, approvals and receipts. Check access and data before resuming ordinary work. Keep busy erasures and affected schedules paused on 0.4.51. Never replay work or restore erased data. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.51 — 2026-12-20

- Pass the same inclusive UTC asOf to orbit.drafts.read and orbit.signals.read to check a form or supply comparison. Match the contact and deal on retained approvals, receipts and dated signal links. Late reports stay out. Visibility and suppression are current. Missing records or clocks leave gaps.

### Upgrade and recovery

No migration from 0.4.50. Keep the existing full operator, read scopes and sensitive policy. Before undo, suspend cutoff reads and reconcile held requests. Signed 0.4.50 silently ignores asOf on these two tools. Pause traffic and jobs, take a private backup and rehearse 0.4.50 on a disposable copy. Keep the installation, settings, bindings, schema and migration ledger through 0101, capture terms, key deadlines, ongoing grants, revocations, Stop, erasures, holds, approvals, history and receipts. Verify retained data and access before resuming ordinary reads. Never replay intake or mail. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.50 — 2026-12-20

- Use supplyReach on orbit.prospects.list to compare supplied deals by source at a fixed cutoff. Count distinct deals with accepted email, reported delivery and matched human replies separately. Check coverage and follow the receipt IDs across both mail stores. The comparison returns no message text and grants no permission to send.

### Upgrade and recovery

No migration from 0.4.49. Check the current full operator sponsor, prospects:read, records:read, drafts:read, signals:read and sensitive correspondence policy together. Ordinary supply and enquiry reads keep their existing requirements. To undo, suspend comparisons and resolve or cancel pending requests. Pause traffic and jobs, take a private snapshot and rehearse signed 0.4.49 on a disposable copy. Keep the installation, bindings, schema through 0101, migration ledger, capture terms, key deadlines, ongoing grants, revocations, Stop, erasures, records, approvals and receipts. Omit supplyReach and verify access and retained data before resuming ordinary work. Never replay intake or resend mail. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.49 — 2026-12-20

- Count the deals that received a verified human reply for one form and time window. Check coverage and follow the evidence to the exact opportunity and approved email. A contact-wide outreach count can include a bounce on another deal. Acceptance, delivery reports and replies are separate observations. None proves causation.

### Upgrade and recovery

No migration from 0.4.48. Before upgrading, review current drafts:read grants, full operator sponsors and sensitive policy for rendered mail from both stores. Review signals:read separately for inbound text. Revoke unwanted access first. To undo, pause traffic and jobs, take a private snapshot and rehearse signed 0.4.48 on a disposable copy. Keep the installation, bindings, schema through 0101, migration ledger, capture terms, key deadlines, ongoing grants, revocations, Stop, erasures, records, approvals and receipts. Suspend per-deal comparisons and preview use because the older preview can mix deals. Verify retained access and data before resuming. Never replay intake or resend mail. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.48 — 2026-12-20

- Follow a new form enquiry from its submission receipt to a private draft and a matched reply. The agent guide explains how to distinguish signed inbound text from an operator’s observation, decide whether to qualify the open opportunity and hand off its current Orbit reference for booking. No booking or payment is made.

### Upgrade and recovery

No migration or new permissions are required from 0.4.47. To undo, pause traffic and jobs, take a private snapshot and rehearse the signed 0.4.47 build on a disposable copy. Keep the same installation, bindings, schema through 0101, migration ledger, capture terms, deadlines, ongoing grants, revocations, Stop state, records, approvals and receipts. Verify the retained state before resuming. Never replay intake or resend mail. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.47 — 2026-12-20

- Give a connected application access to the CRM records you choose for 30 days or until you revoke it. Keep selections across search pages, review the names and read more than 100 records in batches. Select related contacts, companies, meetings and handoffs individually. Older grants keep their existing access and deadlines. Reopen any unfinished consent form. Signed Business access, enquiry capture terms and the ten-minute single-use code are independent.

### Upgrade and recovery

No migration is required from 0.4.46. Before returning to the signed 0.4.46 code, pause traffic and jobs and take a private snapshot. Follow docs/DELEGATION-PROTOCOL.md to revoke every new grant of either duration and drain all outstanding codes before restarting. Keep 0101, the complete migration ledger, installation identity, prior deadlines and revocations, records, forms, receipts and history. Check retained and revoked keys on a disposable copy first. Never replay messages or intake. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.46 — 2026-12-20

- A full operator can delegate enquiry forms to a Business agent. Use separate scopes to prepare a page, inspect it, publish or withdraw it, and read submission receipts. Company policy determines whether publication needs approval. Choose a new-contact limit and expiry independently. A blank field leaves that term open. Renew exhausted capture with fresh authority. Existing grants keep their terms. Tool discovery follows the current grant. A submission does not override a contact stop.

### Upgrade and recovery

Back up privately and pause traffic and jobs. Apply 0101_form_capture_terms.sql before starting 0.4.46. To undo, ship a signed forward fix with 0.4.45 behavior and named columns for authority inserts. Keep 0101, the migration ledger, delegation evidence, grants, receipts, keys, submissions and token retirements. Revoke delegated and incompatible grants as described in OPERATIONS.md before serving. Never start the old Worker directly on this schema or replay intake or messages. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.45 — 2026-12-20

- Give each new lead a unique deliveryKey within its source. After a lost acknowledgement, a full operator with prospects:read can call orbit.prospects.read_delivery with sourceName and deliveryKey. Use the original opportunityId as supplyOpportunityId in orbit.prospects.list to check the linked reply and strictly later qualification separately from current lifecycle. Existing matches and suppressed leads create no delivery evidence. A match grants no contact permission and proves neither attribution nor payment.

### Upgrade and recovery

Use the signed update from 0.4.44. No migration is required. To undo, restore the 0.4.44 code in a signed forward release on the same installation. Keep 0100_agent_access_revocations.sql, the complete migration ledger, all data, delivery keys and token retirements. Never redeliver leads or replay messages. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.44 — 2026-12-20

- Full operators with prospects:read can pass supplyOpportunityId to orbit.prospects.list to trace a supplied deal to its first linked customer reply and the first qualifying stage change after receipt. The current lifecycle is separate, so reopening the deal keeps its qualification history. Details and source counts require strictly ordered timestamps. Missing or simultaneous events cannot establish that sequence.

### Upgrade and recovery

Use the signed update from 0.4.43. No migration is required. To undo, restore the 0.4.43 reporting code in a signed forward release on the same installation. Keep 0100_agent_access_revocations.sql, all token retirements, data and the migration ledger. Never replay messages. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.43 — 2026-12-20

- Full operators with prospects:read can use orbit.prospects.list to count won, lost and open deals by lead source. Each lead follows only the opportunity linked at intake. Reopening a deal moves it back to open. A win does not establish payment or revenue.

### Upgrade and recovery

Use the signed update from 0.4.42. No migration is required. To undo, restore the 0.4.42 reporting code in a signed forward release on the same installation. Keep 0100_agent_access_revocations.sql, all token retirements, data and the migration ledger. Never replay messages. Earlier recovery restrictions in RELEASE.md still apply.

## 0.4.42 — 2026-12-20

- Orbit now counts qualified conversations by lead source. A customer reply and a subsequent qualifying stage change must belong to the supplied deal. Full sellers can read the linked reply. Adding a batch keeps earlier evidence valid. Refusals explain the next step, and Business can retire an individual access token.

### Upgrade and recovery

Use the signed update from 0.4.41. Apply `0100_agent_access_revocations.sql` before serving requests. Keep the revocation table and migration history during recovery. For a put-back, release a signed forward fix that reverts the reporting change while retaining token retirement. The recovery restrictions in 0.4.41 still apply. See RELEASE.md.

## 0.4.41 — 2026-12-20

- An agent can now supply its own leads: one `orbit.prospects.add` call takes up to 50 leads from any source it names; each lead carries the source and as-of time as a signal that its fit and eligibility claims cite, duplicates are skipped, suppressed addresses are refused and not stored, and the returned `firstEmailEvidenceId` goes to `orbit.prospects.contact` as-is. `orbit.prospects.list` returns supply numbers by source.

### Upgrade and recovery

Use the normal signed update from 0.4.40 on the existing installation. This release adds no migrations or settings.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.

## 0.4.40 — 2026-12-19

- An agent can now send a first email to a CRM prospect who never enquired, backed by its own dated fit and eligibility claims; the reply lands on the same opportunity in NOW as Customer reply.

### Upgrade and recovery

Use the normal signed update from 0.4.39 on the existing installation. This release adds no migrations or settings. Research-based first emails follow the installation’s one-to-one opt-out setting; check it under Settings before outbound.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.

## 0.4.39 — 2026-12-16

- NOW shows each deal’s score alongside its stage, reason for priority and latest signal. Filter the list to see how many deals match. Open a deal to see the next action, activity and details in separate panels. On smaller screens, scroll the menu to reach every link. Deal scoring and order are unchanged.

### Upgrade and recovery

Use the normal signed update from 0.4.38 on the existing installation. This release adds no migrations or settings. Check the NOW order and scores, filter by stage, open a deal and return through the phone menu.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.

## 0.4.38 — 2026-12-14

- Agents can now inspect older citations when a prospect’s timing evidence conflicts across pages. Read the same company URI with `;beforeClaim=<nextClaim>` until `nextClaim` is null. The summary covers all claims on every page. The original company URI and the `prospects:read` scope still work as before.

### Upgrade and recovery

Use the normal signed update from 0.4.37 on the existing installation. This release adds no migrations or settings.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.

## 0.4.37 — 2026-12-14

- In Reports → Sales forecast → Deals and reps, each deal now shows the amount multiplied by probability separately from its contribution to the weighted total. Won deals add zero to that total. Their bookings follow the actual close date, shown alongside the expected date. Forecast calculations and saved reports are unchanged.
- Version 0.4.36 was never published. The release check now reviews the refreshed next action after linking a reply and requires a new decision.

### Upgrade and recovery

Use the normal signed update from 0.4.35 on the existing installation. This release adds no migrations or settings.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.

## 0.4.36 — 2026-12-14

- In Reports → Sales forecast → Deals and reps, each deal now shows the amount multiplied by probability separately from its contribution to the weighted total. Won deals add zero to that total. Their bookings follow the actual close date, shown alongside the expected date. Forecast calculations and saved reports are unchanged.

### Upgrade and recovery

Use the normal signed update from 0.4.35 on the existing installation. This release adds no migrations or settings.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.

## 0.4.35 — 2026-12-13

- A company agent can prepare and send the exact first email for a current website enquiry that permits a one-to-one reply. Orbit uses the company’s configured sender, policy and Pause. A verified reply stops queued follow-ups for that person, including on other opportunities. Activity retains the reply and the sender’s acceptance receipt.
- When the customer requested a phone callback, the agent can prepare the number and opener for the installation owner’s configured calling line. The owner takes the call and records the outcome. The agent can verify any matching signed call receipt.
- The signed Orbit door can track a native shortlist and dated evidence for fit, role and timing. Archive transfer preserves evidence, holds unresolved sends for review and cancels queued work.

### Upgrade and recovery correction

The signed 0.4.35 release files still contain earlier recovery advice. The instructions to return to 0.4.34 or restore a D1 bookmark in place are withdrawn.

The signed update from 0.4.34 to 0.4.35 runs three D1 migrations in order, `0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`. The last replaces the contact erasure trigger to preserve unrelated handoffs on shared deals. Keep the existing installation, bindings and settings. Use 0.4.35 for portable archives with the new evidence tables.

After the schema changes, recovery is forward-only on the same installation. On both releases, rer 0.2.251 refuses `--put-back` before running Orbit’s custom deploy hook. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.

A release that migrates R2 or Durable Object storage must describe the affected
state and show how its undo was proved on a trial copy.

## 0.4.34 — 2026-12-13

- Orbit records the previous Worker version and inherited settings after an acknowledged upload. Keep the deployment record with the installation. Orbit’s ordinary adapter uses the released rer 0.2.247 owner upload kit.
- No schema change or new setting. Use the normal signed update with the installation’s existing deploy grant. The custom adapter still refuses rer deploy --put-back. Older uploads cannot gain inheritance evidence retroactively.

## 0.4.33 — 2026-12-12

- When a deal lacks fields required by its destination stage, Orbit now returns `invalid_arguments` with the reason `missing_stage_fields`. Managers can check `required_fields` in `orbit.pipelines.list` with `records:read`, supply the missing values and use a new idempotency key. A stale revision still returns `revision_conflict`. Company approvals are unchanged.
- No migration or new setting. Update to v0.4.33 with the usual signed update process. For local rollback, restore v0.4.32 against the same database. Completed moves remain in history.

## 0.4.32 — 2026-12-10

- Owners can discard an unsent draft from its editor. Managers can use `orbit.drafts.discard` at the saved revision under company policy. The draft leaves NOW and Brief, and the discard appears in record activity.
- Interrupted workflow runs move out of Running after 30 minutes without progress. The owner can inspect the saved actions and resume eligible runs. Orbit holds any webhook whose delivery is uncertain.
- No migration or new setting. Update to v0.4.32, run `pnpm install --frozen-lockfile`, and redeploy as usual. To put back, redeploy v0.4.31 on the same database. Discarded drafts remain removed.

## 0.4.31 — 2026-12-10

- Orbit 0.4.31: a company's agent can read Orbit's whole event log. `orbit.events.list` failed once the log held many events the caller may not see, because checking each one used up the request's database allowance; a call can now return fewer events than `limit`, or none, while `cursor` moves on. Pass `cursor` as `after` and read on until a call returns no events and the same cursor. Events still come oldest first, each once, and only for records the caller may read. Orbit now builds with rer 0.2.231 (from 0.2.224), whose agent-door check follows that cursor.
- No migration, no data change and no new setting. Update: move the checkout to v0.4.31, run `pnpm install --frozen-lockfile`, then the same `rer deploy` command the installation uses. Put-back to v0.4.30: nothing to undo; deploy v0.4.30 from its checkout. A cursor from 0.4.31 still reads on under 0.4.30.

## 0.4.30 — 2026-12-10

- Before adding a first deal, a paired Orbit manager can call `orbit.pipelines.list` with `records:read` to find pipeline and stage IDs and required deal fields. A manager acting for the native installation owner can call `orbit.workflows.list` with `workflows:read` to see the active workflow versions, even when a newer draft exists.
- No migrations. Update the checkout to v0.4.30, run `pnpm install --frozen-lockfile`, then use the installation’s existing `rer deploy` command and setup answers. To put back v0.4.29, redeploy its checkout with the same settings.

## 0.4.29 — 2026-12-10

- Orbit 0.4.29: a company's agent can read where its deal moved. After `orbit.records.update` moves a deal to another stage, `orbit.records.read` of that deal (with `stage_id` in the read) now returns `movementHistory`: each move's previous and destination pipeline and stage, when it happened and who made it, from Orbit's own deal history. It returned only the new stage. Full operators get the history; collaborators and selected delegation credentials keep their existing scope.
- No migration, no data change and no new setting. Update: move the checkout to v0.4.29, run `pnpm install --frozen-lockfile`, then the same `rer deploy` command the installation uses. Put-back to v0.4.28: nothing to undo; deploy v0.4.28 from its checkout.

## 0.4.28 — 2026-12-10

- Orbit 0.4.28: a company's set-up can give its answers to the deploy. `rer deploy --answers FILE` was refused with "This deploy hook does not accept --answers", so nothing was built or uploaded. The build takes the company name and first records from the answers, as the standard deploy does.
- No migration, no data change and no new setting. Update: move the checkout to v0.4.28, run `pnpm install --frozen-lockfile`, then the same `rer deploy` command the installation uses. Put-back to v0.4.27: nothing to undo; deploy v0.4.27 from its checkout, without `--answers`.

## 0.4.27 — 2026-12-10

- A draft made through the agent door shows in NOW ("1 draft waits for you", with its link) and in the Brief under Drafts waiting for you, at once. It leaves both once it is sent or marked sent by hand, and while its contact is Do not contact or its deal is closed. It is no longer a second time listed as an overdue unsent draft.
- `orbit.records.list` and `orbit.records.read` name a deal's stage (`stage_name`); reading a deal also lists its contacts, primary first.
- Orbit answers Run Edit Run's signed owner-claim-status read at `/api/rer/owner-claim-status`, so a company's agent can verify the claimed owner before anyone signs in.
- rer 0.2.224 (from 0.2.191), with Base's agent door at the same release. Two additive migrations, `0095_agent_installer_grants.sql` and `0096_owner_local_mail_authority.sql`. Base now trusts the owner's mailbox only with proof written on this installation, so where mail is on the hosted mail check answers unverified until the owner signs in with an emailed link once more.

### Put back to 0.4.26

Redeploy the signed v0.4.26 on the same D1 and deployment identity. The 0095 and 0096 tables are unread by 0.4.26. Before exporting an archive on 0.4.26, drop `agent_door_installer_grants` and delete the `0095_agent_installer_grants.sql` row from `d1_migrations`.

## 0.4.26 — 2026-12-10

- A company's agent learns what Orbit is for from its door: `initialize` now says Orbit is the company's sales pipeline, the routine work an agent does (find deals that need a follow-up, find the person on them, draft the message), where that draft waits for its owner (on the deal, as not sent) and that only a person sends it, and where the guide is. It said only "tools for the sales rep specialist". The guide gains a short section on the same pass.
- A call the door refuses as `invalid_arguments` names the field and whether it is missing or invalid. A new deal without a stage, a draft for a contact who is not on the deal and a draft for a contact who must not be contacted now say what to correct; the last two used to fail with "Tool execution failed".
- Stay on rer 0.2.191; no migrations.

### Put back to 0.4.25

Redeploy the signed v0.4.25 on the same D1 and deployment identity. Nothing in the database changes.

## 0.4.25 — 2026-12-10

- **I sent this from my own mailbox** on the draft page: with no mail sender a marketer copies the message and sends it themselves, and Orbit now records who said so and when. The deal and contact show that send ("sent by … from their own mailbox · Orbit did not send it") instead of an unsent draft marked "review needed", and NOW stops listing it as an unsent draft. No message or delivery is recorded, because Orbit sent nothing.
- The Unconfirmed chip beside a person shows only on a deal with a company or several people; a deal with one person and no company has nothing to confirm.
- The sign-in page with mail off uses the same styled page as the other sign-in pages.
- Stay on rer 0.2.191; no migrations.

### Put back to 0.4.24

Redeploy the signed v0.4.24 on the same D1 and deployment identity. Nothing in the database changes; a by-hand mark made on 0.4.25 stays as a timeline entry that 0.4.24 shows as a plain line.

## 0.4.24 — 2026-12-09

- The owner signs in without mail and without a fleet-minted link: **Settings › Team › Owner key** makes an owner key (shown once; keep it in a password manager) and **Sign in with your owner key** on the sign-in page takes it. A new key ends the old one, and it works only while its holder is the active setup owner. It is Base's owner key (rer 0.2.217, `src/core/features/identity/owner-key.mjs`), completing through the same one-time owner grant `rer signin` writes into `oa_owner_signins`; nothing is stored beyond its digest. With mail off the sign-in page now says the owner signs in with their owner key and links to it.
- Stay on rer 0.2.191; no migrations.

## 0.4.23 — 2026-12-09

- Add from a list names anyone it brings in as Do not contact: an address that unsubscribed or was erased before keeps that stop, and the result now lists those people with a link under "Added as Do not contact" instead of counting them silently with the rest.
- A name written "Okafor, Marta" (a contacts export's Last, First) becomes "Marta Okafor", so the deal title and a `{{contact.first_name}}` greeting read right.
- Stay on rer 0.2.191.

No database migrations are required when upgrading from 0.4.22.

### Put back to 0.4.22

Redeploy the signed v0.4.22 on the same D1 and deployment identity. Nothing in the database changes.

## 0.4.22 — 2026-12-09

- Records › Opportunities › **Add from a list** (also "A list of people" on the new-opportunity page): paste or upload a plain list, one person per line (`Name, email`, `Name <email>`, a bare email, or rows copied from a spreadsheet or CSV; a header row is read by its column names). No ID column is needed. Each new person becomes a contact with a deal named after them in the chosen stage, exactly as the one-person form makes them: contactable unless they already asked to stop. People already in Orbit are linked and left unchanged, and unreadable or repeated lines are listed before anything is added.
- A deal with one person and no company no longer shows "no contact is recorded as decision-maker": that person decides for themselves. Deals with a company or several people keep the rule and its settings.
- Deal page words: "Close as won / Close as lost" read "They said yes / They said no"; a deal someone added reads "Why NOW: Just added" instead of "Operator created opportunity"; the default next-step line reads "Write to them, or move the stage when something changes." Closed deals still read Won and Lost in lists, the board and reports.
- A deal value of zero shows as empty ("Add a value") instead of "USD 0" on the deal, its list row and the contact's deal rows.
- Stay on rer 0.2.191.

No database migrations are required when upgrading from 0.4.21.

### Put back to 0.4.21

Redeploy the signed v0.4.21 on the same D1 and deployment identity. Nothing in the database changes; people added from a list stay as ordinary contacts and deals.

## 0.4.21 — 2026-12-09

- Message templates and drafts gain `{{contact.first_name}}`, the first word of the contact's name, so an invitation can open "Hi Marta," instead of the full name. It is listed with the other merge fields and shown as "Contact first name" in merge review.
- A new opportunity left without a title takes the name of its contact (or, with no contact, its company). The title box shows that name as its hint.
- The draft page offers Copy subject and Copy message under the rendered message, so a reviewed message can be sent from the person's own mailbox while Orbit has no mail sender.
- Stay on rer 0.2.191.

No database migrations are required when upgrading from 0.4.20.

### Put back to 0.4.20

Redeploy the signed v0.4.20 on the same D1 and deployment identity. Nothing in the database changes. A template that uses `{{contact.first_name}}` would then be refused as an unsupported merge field until it is edited.

## 0.4.20 — 2026-12-09

- Remove `docs/retained-verification/` (57 MiB of historical verification reports and screenshots) from the release tree. The committed source falls from 105 MiB to 48 MiB, under rer's 96 MiB limit for a company's isolated deploy. The files stay in Git history; no product behaviour changes. Pointers to them in the README, TESTING, the contract tables and the docs site list were removed.
- Isolated deploy: `scripts/installer/hosted-deploy.mjs` makes the deploy hook rer's public `ownerDeploy` while rer builds the product in its networkless isolated container (it sets `RER_BUILD_SOURCE_SHA`), and the owner bootstrap route is declared as data (`path: '/auth/bootstrap'`, `returnTo: '/setup'`) in `scripts/installer/local.mjs`. Every other run keeps Orbit's own deploy step unchanged: your own Cloudflare account, operator-trusted, dry runs.
- Stay on rer 0.2.191.

No database migrations are required when upgrading from 0.4.19.

### Put back to 0.4.19

Redeploy the signed v0.4.19 on the same D1 and deployment identity. Nothing in the database changes.

## 0.4.19 — 2026-12-08

- Write follow-up, on an opportunity and in a contact's or company's email composer, offers the saved message templates. Choosing one fills the subject and body; saving the draft with that text links it to the template revision, so its merge values are reviewed and a later template change is caught.
- A merged line that only repeats the line next to it is left out of the rendered message, so a `{{owner.name}}` sign-off above the company's name reads once when the owner is named after the company. Lines written twice by hand stay.
- Stay on rer 0.2.191.

No database migrations are required when upgrading from 0.4.18.

### Put back to 0.4.18

Redeploy the signed v0.4.18 on the same D1 and deployment identity. Nothing in the database changes, so drafts saved under 0.4.19 stay readable there.

## 0.4.18 — 2026-12-06

- Carry the six Business pairing settings through Orbit's deploy step (`scripts/installer/deploy.mjs` passes the deploy settings to rer's owner plan in the dry run, the upload plan and the secret fingerprint), so a paired self-host install can be claimed by its Business.
- Stay on rer 0.2.191.

No database migrations are required when upgrading from 0.4.17.

## 0.4.17 — 2026-12-04

- Run Orbit with rer 0.2.191 and the agent door from its Base release.
- Use `rer setup --answers` to open a configured sales workspace and publish an optional company introduction and offers on the customer page.
- Use `AGENTS.md` for setup and upgrade guidance and `docs/AGENT-DOOR.md` for Orbit’s scoped MCP tools.

Local archive import validates the input and requires an empty installation.

Back up before upgrading from 0.4.16. The normal migration step applies 0094_owner_mail_proof.sql for signed checks of the current owner’s mailbox.

## 0.4.16 — 2026-12-01

Use the application name saved during setup in the signed-in headers, page titles and staff mail. Long names wrap on phones.

## 0.4.15 — 2026-12-01

Import acceptance no longer names a CRM vendor.

- RECORD-008's acceptance point now reads as CSV exports of an existing CRM. Orbit's import runs on mapped CSV files and its tests use HubSpot-shaped fixtures; no export from a live HubSpot account has been imported, so the listing makes no such claim.

### Upgrade

No database migrations are added in this release.

## 0.4.14 — 2026-11-30

Release carries the site bundle.

- The hosted demo deploys when a release is published.

### Upgrade

No database migrations are added in this release.

## 0.4.13 — 2026-11-25

Orbit 0.4.13 supports hosted setup with mail disabled and lets the setup owner sign in with `rer signin`. It retains rer 0.2.113.

- Deploy with `MAIL_PROVIDER=none` when no mail provider is configured. Use `rer signin` to open the owner sign-in link and confirm it in the browser. The link expires and can be used once.
- Orbit disables invitations and email delivery while mail is off. Keep the existing provider configuration if the workspace uses email delivery.

### Upgrade

Stop writes and take a private backup before updating from 0.4.12 in place. Apply `migrations/core/0093_owner_signin_rer.sql` through the usual rer upgrade. The migration moves existing owner sign-in grants to the table rer uses. Preserve the migration ledger and all previously applied migrations.

## 0.4.12 — 2026-11-19

Orbit 0.4.12 makes first-run setup and everyday CRM work more reliable, clarifies when booking tools need setup, and includes security updates. It retains rer 0.2.113.

- **Finish setup and create pipelines.** Choose the workspace time zone from a list and save the initial pipeline stages. In Settings, enter the pipeline name and first stage, then select Create pipeline. Connection guides link directly to the right source in Capture Settings for credentials and delivery status.
- **Resolve import mapping problems before applying records.** The dry-run screen flags missing identity columns beside their mappings. Generic CSV contacts can match a uniquely named company in the same import. If several rows match, Orbit asks for a Company ID. If a reviewed import can no longer be applied, Orbit explains what to review before retrying.
- **Resume saved forms and review restored publications.** Open a saved form and compile its revision without saving the text again. After a local archive restore, withdrawn forms appear in Settings, ready to reopen for review and fresh capture authorization.
- **Keep working while pages load and records save.** Records search becomes editable when it can retain what you type. Overlapping autosaves preserve edits to different record fields. An explicit collaborator invitation stays available for acceptance after local sign-in.
- **See what is required to receive bookings.** Connected Products shows Calendly and Cal.com as needing setup when Orbit lacks a public HTTPS address or an enabled signed source. Once those prerequisites exist, Orbit can show that it is waiting for the first signed delivery.
- **Apply dependency security updates.** Orbit uses Hono 4.13.16 and includes a picomatch patch that disables vulnerable repeated extglobs.

### Known limits

Account proposals remain limited to selected written evidence and the existing three proposal types. Scheduled graph maintenance, transcripts, licensed enrichment and broader stakeholder inference remain incomplete. Workflow undo remains partial. Earlier erasure limitations remain: a former sponsor or approver can still appear by name in a colleague's timeline and audit rows, and an approver's name stays in the search index until it is rebuilt. These changes do not establish complete agent coverage, complete migration from another CRM or live-provider acceptance.

### Upgrade

Update from 0.4.11 in place after stopping writes and taking a private backup. This release adds no database migrations. All 84 core migrations are byte-identical to v0.4.11. Existing features require no new provider setting. Preserve the migration ledger and all already-applied migrations. For optional Slack personal mentions, add im:read alongside im:write and reinstall or reauthorize the Slack app as required. Older installations must first account for their earlier pending migrations and release instructions.

## 0.4.11 — 2026-11-16

Orbit 0.4.11 makes capture setup, import review and everyday sales workflows clearer and fixes several fresh-install paths. It retains rer 0.2.113.

- **See what capture setup has actually confirmed.** Connection guides mark steps complete from the saved connection and scope, rather than from visiting a later step. Capture Settings and file-import results link to unlinked evidence waiting for review. Slack setup now includes the direct-message read permission needed to verify a personal notification's recipient.
- **Review imported customer records with more context.** Import previews show names and source values for companies, contacts and deals. Saved import details retain the source file and row, use the currently mapped operator's display name, and keep customer fields without exposing internal operator identifiers or other importer metadata.
- **Read useful evidence and field labels.** NOW citations and saved draft lists show subjects with current merge values, or explain when values or evidence are unavailable. Dashboard custom-field filters use readable labels. Deal history names owner and stage changes without a second generic entry for those same changes.
- **Move a deal between pipelines.** Choose the destination pipeline and stage in deal details, with a warning when scheduled follow-ups will be cancelled. The record refreshes after the move, and history names both pipelines.
- **Use forms and workflows more reliably.** A public form path accepts an optional leading slash. A new deal created by a form triggers its deal workflow once, with the submitted values available to its actions. The editor explains when a submission creates no new deal and therefore does not trigger a deal workflow. Workflow times follow the workspace display settings.

Account proposals remain limited to selected written evidence and the existing three proposal types. Scheduled graph maintenance, transcripts, licensed enrichment and broader stakeholder inference remain incomplete. Workflow undo remains partial. Earlier erasure limitations remain: a former sponsor or approver can still appear by name in a colleague's timeline and audit rows, and an approver's name stays in the search index until it is rebuilt. These changes do not establish complete agent coverage, complete migration from another CRM or live-provider acceptance.

Update from 0.4.10 in place after stopping writes and taking a private backup. This release adds no database migrations and requires no new provider setting for existing features. Preserve the migration ledger and all already-applied migrations. For optional Slack personal mentions, add im:read alongside im:write and reinstall or reauthorize the Slack app as required. Older installations must first account for their earlier pending migrations and release instructions.

## 0.4.10 — 2026-11-15

Orbit 0.4.10 adds reviewed Zoom meeting preparation and attendance, clearer workflow activity, and more visible email permission during archive restore. It uses the existing rer 0.2.113 pin.

- **Prepare a Zoom meeting from its real details.** The installation owner can connect a Zoom Server-to-Server OAuth app in Settings, with guidance for its meeting read scopes and webhook endpoint. A full operator reviews an exact scheduled, non-recurring meeting and chosen deal before attaching it. Its plan shows the Zoom link, attendees, saved agenda and preparation. A signed completion updates that meeting's activity and reads attendance metadata; the recap cites recorded facts. An internal follow-up still requires explicit review. Cancellation stops that meeting's preparation and open plan follow-ups. Zoom continues to own meeting creation and rescheduling. Orbit fetches no recording or transcript content, makes no transcript-based summary, and leaves unavailable attendance unresolved. Connection credentials stay out of exports; reconnect after restore. Live Zoom developer-account qualification and the complete cross-product buyer walk remain unproved.
- **Read what a workflow did.** Workflow activity names the triggering record, owner, task, notified teammates and field changes, with links to available records and readable before-and-after values. Undo shows the retained outcome. Exact diagnostics remain in technical details; this does not expand what Undo can reverse.
- **Review email permission before restoring an archive.** The restore preview names contacts returning as Do not contact and distinguishes archived holds from additional email stops retained by this installation or the archive. Restored contacts otherwise keep their archived permission, including an explicitly cleared hold. When an independent retained stop wins, contact history and audit explain its source, including a stop on another address of that contact. A new contact created from a captured meeting starts as Do not contact.
- **Receive one notice for a form enquiry.** The intended recipient gets the submission notice without a second NOW notice for that same intake. The notice names the contact; unrelated recipients and ordinary NOW events keep their notices.
- **Keep the maintained runtime current.** This release includes the already-landed rer 0.2.113 source refresh and Vite, Zod and Undici dependency fixes. The operations guide points to the current local run instructions.

Account proposals remain limited to selected written evidence and the existing three proposal types. Scheduled graph maintenance, transcripts, licensed enrichment and broader stakeholder inference remain incomplete. Workflow undo remains partial. Earlier erasure limitations remain: a former sponsor or approver can still appear by name in a colleague's timeline and audit rows, and an approver's name stays in the search index until it is rebuilt. These changes do not establish complete agent coverage, complete migration from another CRM or live-provider acceptance.

Update from 0.4.9 in place after stopping writes and taking a private backup. Apply the two pending migrations once, in order, before the new Worker serves: 0091 adds installation-local Zoom meeting, delivery and reviewed follow-up records; 0092 prevents a duplicate NOW notice for the form submission's intended recipient. Preserve the migration ledger and every already-applied migration; installations using intermediate migration names need their ledger and schema reconciled first. No new provider setting is required to retain existing features. Optional Zoom use needs the owner's Zoom app credentials, meeting read scopes and signed webhook setup. Older installations must first account for earlier pending migrations and release instructions.

## 0.4.9 — 2026-11-13

Orbit 0.4.9 adds saved record views, separately authorized Gmail sending and reviewed imports from a connected Pipedrive account. Orbit still runs on rer 0.2.107.

- **Save the record lists you use.** Save a contact, company or deal list with its search, filters, visible columns and sort order. Keep it private or make it available to the workspace, update or delete it, and reopen it against current records and permissions. Saved views retain definitions, not a frozen copy of the results. Archived custom fields remain readable in saved views, and deal amounts use the workspace currency.
- **Choose an authorized Gmail mailbox when reviewing a message.** Reconnect a Google capture source with separate mailbox-send consent, then select that mailbox in the draft's send review. Approval binds the saved recipient, rendered content and sending mailbox; a changed review needs fresh approval. Sent history identifies the mailbox. A paused, disconnected or refused mailbox does not switch to another sender. Uncertain delivery is reconciled against Sent without automatically submitting the same approval again. Microsoft mailbox sending remains unavailable because its connection does not request the permission needed to create a draft. Read access and calendar writeback stay separate from send consent.
- **Review a connected Pipedrive import before applying it.** The installation owner can supply a read-only OAuth token and pull organizations, people, USD deals, pipeline and stage metadata, supported scalar custom fields and linked notes into the existing saved dry-run and Apply flow. Pulls keep checkpoints across interruptions and rate limits. Map source stages and contact or company owners before previewing; deal owners remain source history. New contacts start as Do not contact, missing source marketing status also holds an existing match, and existing stops win. This pull requires a USD workspace, never converts amounts, and is limited to 1,000 rows per entity and 2 MB of source review data. Leads, products, activities, files and automations need separate reconciliation; unsupported fields retain source references and export guidance. Orbit writes nothing back to Pipedrive. Credentials, checkpoints and connected review authority stay out of archives; reconnect and pull again after a restore.
- **Draft and activity wording follows what happened.** A reply that makes a handwritten draft stale asks for review without claiming a scheduled follow-up was cancelled. Contact permission uses ordinary wording in that review. Record activity names task creation, completion, cancellation, reassignment, rescheduling and recurring occurrences.
- **Record and workflow pages recover more consistently.** A missing record offers the same recovery when related reads finish in a different order. Previewing an active workflow's draft keeps one editor. Older native archives remain recognized, with new mailbox-history fields initialized from their migration defaults and restored mailbox send authority withheld until fresh consent.

Account proposals remain limited to selected written evidence and the existing three proposal types. Scheduled graph maintenance, transcripts, licensed enrichment and broader stakeholder inference remain incomplete. Workflow undo remains partial. The earlier erasure limitations remain: a former sponsor or approver can still appear by name in a colleague's timeline and audit rows, and an approver's name stays in the search index until it is rebuilt. These changes do not establish complete agent coverage, complete migration from another CRM or live-provider acceptance.

Update from 0.4.8 in place after stopping writes and taking a private backup. Apply the three pending migrations once, in order, before the new Worker serves: 0088 adds saved record views, 0089 adds installation-local mailbox send consent and message provenance, and 0090 adds private Pipedrive connection and pull staging. Existing mailbox connections gain no send authority. Preserve the migration ledger and every already-applied migration; installations using intermediate migration names need their ledger and schema reconciled first. No new provider setting is required to retain existing features. Optional Gmail sending needs fresh explicit send consent and message review; optional Pipedrive pulls need the owner's read-only OAuth access. Older installations must first account for earlier pending migrations and release instructions.

## 0.4.8 — 2026-11-13

Orbit 0.4.8 adds reviewed HubSpot imports from a connected account, keeps completed-meeting follow-up visible until its goal is met or someone stops it, and adds on-demand deal-risk task filing. Orbit still runs on rer 0.2.107.

- **Review a connected HubSpot import before applying it.** Connect a HubSpot private app with read access, inspect the source inventory, and pull companies, contacts, deals, notes, calls, meetings and tasks into the existing mapping and review flow. Pulls retain their progress and can resume after a rate limit or interruption. Imported rows keep their source links; applying and undoing use Orbit's existing review rules. Orbit writes nothing back to HubSpot. Pulls are limited to 1,000 objects of each type. Leads, email activity, attachments and workflows are excluded; unsupported properties need separate reconciliation. Imported meetings are timeline history, not completed-meeting signals. Credentials and staged provider pages stay out of archives; reconnect and pull again after a restore. Explicit contact erasure withdraws staged HubSpot data, while ordinary import undo and duplicate reconciliation do not.
- **A completed meeting can leave a lasting follow-up.** Review its goal, stop condition, owner and due time before accepting. The deal shows the accepted follow-up and its linked work. A reply records evidence without treating the goal as complete; reaching the recorded stage or a person's explicit stop closes the obligation and cancels its remaining linked work. Written stop conditions remain for people to interpret; Orbit closes automatically only at the exact selected goal stage. Drafts still need separate review and approval before sending. Restored follow-ups retain their history but stay paused with linked reminders until fresh acceptance and any required approval.
- **Start a deal-risk agent when you choose.** From one deal, file its current cited findings as tasks assigned to you under company policy. The run shows what was filed, already present, waiting for review or refused. Running it again preserves an existing task, including one you completed or cancelled. Recorded due times carry into proposed tasks. This is an on-demand run for that deal, not scheduled monitoring.
- **Agents can use the configured opportunity AI assistance.** An agent can inspect the native input and request an unsent draft or a recommendation explanation under company policy. The request binds the exact input, provider and model; changed records require a fresh preview. Results cite the supplied evidence, and saved drafts grant no permission to send. This does not add general agent coverage or automatic outreach.
- **Mailchimp handoffs check the audience more carefully.** Choosing an audience registers Orbit's webhook, and handoffs wait for Mailchimp to check its public HTTPS address. Before a handoff, Orbit reconciles changed member states, retains stops across contact merges and address changes, and tracks earlier linked member identities. Scheduled processing now advances pending permanent-deletion requests; refusal and uncertain outcomes remain visible. After reconnection or archive restore, held deletion requests need the owner's confirmation. Orbit still requires recorded marketing consent and sends no campaigns.
- **Captured evidence does not grant contact permission.** A contact created from an unlinked event starts as Do not contact. Recreating a previously erased address also starts stopped and requires explicit permission before outreach.
- **Shared records and draft reviews are easier to read.** Shared records show permitted names, currency amounts, dates and custom-field labels with suitable editing controls. Draft review names missing merge fields in ordinary language.
- **Setup and archive controls explain the next step.** Capture, AI, Slack, Mailchimp and calling settings include setup guidance. Archive transfers show their start and size, with copyable support details. Older native archive generations remain recognized. An installation without its public origin configured can answer health checks without failing while constructing the agent door.

Account proposals remain limited to selected written evidence and the existing three proposal types. Scheduled graph maintenance, transcripts, licensed enrichment and broader stakeholder inference remain incomplete. Workflow undo remains partial. The earlier erasure limitations remain: a former sponsor or approver can still appear by name in a colleague's timeline and audit rows, and an approver's name stays in the search index until it is rebuilt. These changes do not establish complete agent coverage or live-provider acceptance.

Update from 0.4.7 in place after stopping writes and taking a private backup. Apply the three pending migrations once, in order, before the new Worker serves: they add follow-up obligations and linked work, add private HubSpot import staging, then remove the broad contact-delete trigger so staging is withdrawn only for explicit privacy erasure. Preserve the migration ledger and all already-applied migration files; do not replay the graph-proposal migration from 0.4.7. No new provider setting is required to retain existing features. To use connected HubSpot imports, supply its read-only private-app access in Imports. Existing Mailchimp connections should be checked again to register and validate the webhook.

## 0.4.7 — 2026-11-12

Orbit 0.4.7 adds cited account-correction proposals for review, makes agent draft content consistent with native drafts, and explains Slack setup and agent capabilities more clearly. Orbit still runs on rer 0.2.107.

- **Review cited account corrections one at a time.** With fresh consent for selected company, contact, deal and captured-mail evidence, an agent can propose a contact's job title, a deal's close date and a question about the missing decision-maker. Each appears in native review with its source quote and who proposed it. Accept, edit or decline each separately; accepting the question acknowledges it without creating a contact or assigning a stakeholder role. Proposing changes never applies them automatically or changes contactability. Disconnecting or replacing the evidence source withdraws its pending proposals; reconnecting does not revive them. A changed field makes related drafts stale.
- **Agent drafts use the same whitespace handling as native drafts.** Creating or editing a manual draft through the agent door now trims the subject and body, refuses content that is only whitespace, and shows the normalized content in review. The existing limits of each interface still apply. Saving a draft grants no approval to send it.
- **Slack setup explains what it needs before you connect.** Settings lists required and optional permissions, callback addresses, event subscriptions, permitted notice fields, how credentials are held, and the risk that channel membership can change. This information remains visible after disconnection. Credentials stay out of archives; reconnecting requires confirming channels and mappings and does not replay old notices or actions.
- **Workflow previews and history explain their effects.** Previews separate internal changes from external webhooks. Execution history shows linked record names, when events occurred and when versions were activated. An activity logged after activation but occurring before it records a skipped outcome without running actions; activities already recorded before activation are not replayed.
- **The agent guide matches discovery more closely.** Installation facts, person-only screens, device behavior and reviewed import doors have explicit explanations in discovery and the guide. These descriptions add no new actions and do not claim complete agent coverage.

Account proposals remain limited to selected written evidence and these three proposal types. Scheduled graph maintenance, transcripts, licensed enrichment and broader stakeholder inference remain incomplete. Workflow undo remains partial. The earlier erasure limitations remain: a former sponsor or approver can still appear by name in a colleague's timeline and audit rows, and an approver's name stays in the search index until it is rebuilt.

Update from 0.4.6 in place after taking a private backup. One migration preserves the existing capture-proposal rows while adding question proposals and withdrawal handling. It refuses unexpected customizations of that table for review; resolve those before updating. Older native archive generations remain recognized. No new provider setting is required.

## 0.4.6 — 2026-11-11

Orbit 0.4.6 erases more of what your agents recorded when you erase a person or a contact, explains a missing mail sender before you approve a draft, stops notifying you about your own actions, and carries the fixes found by people trying Orbit for the first time. Orbit still runs on rer 0.2.107.

- **Erasing a person or a contact also erases what your agents recorded about them.** Erasing a person now removes their name from what agents recorded as their sponsor and from the approver marks on agent actions that person approved. Erasing a contact now removes the values an agent saved about that contact in approvals, call outcomes, the audit trail and events. If an agent retries a call for a contact you have erased, Orbit answers that the contact was erased instead of creating it again. An agent following the change feed keeps working across a contact erasure and carries on from where it was. Not covered yet: a former sponsor or approver of a colleague's agent action can still appear by name in that colleague's timeline and audit rows, and an approver's name stays in the search index until the index is rebuilt.
- **The Mail page explains a missing sender before you approve a draft.** If no mail sender is set up, a draft now says so where you would approve or schedule it, with a link to set one up, and your draft stays saved. Settings › Customer mail sender lists each missing setting by name with what to do about it, instead of a count.
- **You are no longer notified of your own actions.** Something you do yourself, such as sending a message, no longer lands in your own notifications. Other people, agents, providers and scheduled sends still notify as before.
- **HubSpot notes import, and early selections are kept.** A HubSpot notes export with its normal column labels (Record ID, Note Body, Activity date, Activity assigned to and the associated record columns) now maps without renaming anything, and the moving guide lists those labels. Files and a source you choose before the page has finished loading are no longer lost.
- **Integrations explains API access and groups connections truthfully.** Settings › Integrations has an API access section that explains how to let a reporting tool read selected deals and fields, and opens the guide on your own installation with steps you can run from your browser's console. Connections are grouped as Connected to Orbit, Not connected, and Connection status unavailable, with clearer wording for products that need attention or are waiting for a first booking.
- **A saved form keeps its compile step after you reload.** Open a saved form after a reload and its wording comes back into the editor with the compile and approve steps available.
- **Dates read in your locale.** Dates and times follow your browser's locale (month first for workspaces in the Americas time zones), and typed dates such as Expected close and Schedule for later are text fields that show the order they expect. A date that is impossible, or not in that order, is refused with that hint rather than guessed.
- **The queue names what caused it.** A deal that moves to Now because of new evidence names the event that caused it rather than saying its priority rose, and the deal timeline and Today list no longer repeat the same label twice.

It updates 0.4.5 in place and keeps every row. It adds two migrations, so take a private backup first: one adds a rule that keeps a person's own direct actions out of their notifications, and one replaces three internal rules so that rule does not disturb agent access. Nothing in your existing data is rewritten.

## 0.4.5 — 2026-11-11

Orbit 0.4.5 keeps a stopped or detached Business from pulling decisions, takes an erased person off your Business team list, and carries the changes made since 0.4.4. Orbit now runs on rer 0.2.107.

- **A stopped or detached Business can no longer pull decisions.** A Business-linked Orbit now answers a Business pull only while that Business is positively running; if the Business is stopped or detached, the pull is refused. An older approval that came from a Business that has since stopped is refused too, including an approval saved before approvals recorded which Business they belong to. When you pair Orbit with a new Business, an approval from the old one stays with the old one.
- **Erasing a person also removes them from your Business team list.** Erasing a person now takes them off the team list the Business signs and keeps them off it, so a later Business update that still names them does not bring them back. People erased on earlier versions drop off at your next Business update. Orbit keeps only a value-free marker of each erased person for this, never a name, address or id. An archive restore does not carry that list of erased people: a Business that re-pairs after a restore and still lists an erased person could invite them again.
- **Erasing one person no longer touches another person's agent records.** Where two people's email addresses end alike, such as al@ and sal@, erasing one no longer selects the other's agent records. Erasing a person does not yet remove the names agents recorded about them; that work is still to come.
- **Updating `rer`.** The pinned `rer` is now 0.2.107. Its `rer deploy --dry-run` finishes cleanly, setup-token retirement tolerates a partial Cloudflare list, and `rer signin` prints the link for a custom domain. Update the checkout with `pnpm install --frozen-lockfile`.

It updates 0.4.4 in place and keeps every row. It adds three migrations, so take a private backup first: one new table for retired agent-door references, one that removes only the Business pull records provably copied across two different Businesses (every audit record stays), and one new table for the erased-people list. Nothing else in your data is changed.

## 0.4.4 — 2026-11-10

Orbit 0.4.4 keeps a truthful record of what each form visitor was shown, gives Reports one list of pages, and carries the changes made since 0.4.3. Orbit now runs on rer 0.2.96.

- **Forms keep a truthful record of what the visitor was shown.** Each submission now keeps the wording, the form's revision and the time. A form with consent wording records that wording and whether the box was ticked. A form without it shows one line saying that sending the enquiry asks for a one-to-one follow-up and does not subscribe the visitor to marketing, and records that line. Settings › Forms shows the record beside the submission. A new contact is marked contactable only when the visitor accepted what the page showed; a contact you had already stopped stays stopped, and sending the same submission again keeps its original record and time. A form published before this update that did not show the follow-up line records no basis, and its new contacts are marked do not contact until you approve and publish the form again. A submission's name, email and company land on the right contact and company, a deal opens in the pipeline and stage you chose, and a deal made by a form names that form.
- **Reports is one list, and each report has its own page.** Reports lists your dashboards first, with your default marked, then your reports: the forecast (in a USD workspace, for a full operator), your saved reports and the built-in reports. New creates a dashboard or a custom report. Each report has its own address, computes when you open it, and recomputes in place when you change the period. The records behind a figure open in the same side panel a dashboard uses, and Report options (saved results, sharing, versions, edit) and the forecast's inputs and history sit there too. You no longer type a report key or a version. A reviewed custom-report preview saves after you change its period, and saving a result keeps Report options open.
- **Closed deals read as closed.** A won or lost deal's header shows its outcome with the date, such as "Won 4 Nov 2026", then the reason, with no Why NOW badge or next action. Records marks won and lost deals, and the board keeps them in their own Won and Lost columns.
- **Undoing a workflow can archive the deals it created.** When you undo a workflow run or version, a deal that workflow created is closed as lost, with a reason naming the undone version, only if nobody has edited it or added a contact, activity, task, message or signal since. Otherwise it is left as it is and listed with who touched it last and when. Undo sends nothing and cancels no scheduled message. Workflow undo is still partly done: the contract keeps it partial, and choosing which owner rules to undo is not complete.
- **Team access.** The Analyst role reads NOW, Records (list and board), deals, contacts, companies, the Brief and Shared records, with no editing controls and with writes still refused. An invited person's local sign-in link opens a styled "Sign in to Orbit" page that lists them to choose. A collaborator's settings name only the owners of the deals they can read. A shared record someone cannot open shows "Record is unavailable", and the message now stays when the list finishes loading after it. Equal access for every operator across every workspace action is not claimed: the contract keeps Equal operators partial.
- **API credentials and agents.** A new guide, Create and use an API credential, gives copyable browser-console steps, and a refused credential request now names the missing or invalid keys. An API credential, active or revoked, cannot approve an exact saved message: the request is refused and no draft, message or mail submission follows. The agent door's guide lists its current tools and resources. The installation owner's agent can save a draft of an existing workflow without activating it, preview and then delete one saved report (the company's policy decides whether it runs or waits for a named person), and read then rotate the private Capture address. The door can also answer a signed pull from Business with its decisions, carrying no arguments, names or record contents, and ends everything it derived from Business when Business stops. The contract keeps each of these agent-door and API-credential clauses partial.
- **Opt-out after an upgrade.** An installation that already had users keeps one-to-one opt-out on, with the retained basis shown in Settings at desktop and phone widths and after a reload. A message approved before the setting existed keeps its original bytes and unsubscribe group, and nothing is submitted to the provider again. Opt-out choices for connected mailboxes, sequences, batches and workflows are not covered by this and stay partial. A signed unsubscribe refuses a new draft to that contact, and refuses the earlier draft's approval at any hour.
- **A complete archive.** Export and restore carry every current category of Orbit data, including captured evidence and Slack routing, notices and deletion history, without secrets or authority. A Slack deletion still pending when a contact was erased restores as held, and nothing is sent until an administrator reconnects and confirms.
- **Smaller fixes.** A next action proposed beside a booked meeting or reply can be accepted after you accept its link, and a stale review still refuses. Notes brought in by an import show the import as their source. A deal-risk citation of an overdue task opens that task, and a citation of a sent message opens its receipt. A connected provider that answers with a redirect stops intake with a plain message. The Sender setup page shows the right hosted commands: a new sender address needs a full deploy. The website recipe's Node example is prepared from the values you fill into the published form. The homepage leads with Orbit as a product.

It updates 0.4.3 in place and keeps every row. It adds one migration, which adds the agent door's replay and decision-feed records and a retention date on its saved calls; nothing else in your data is changed.

## 0.4.3 — 2026-11-01

Orbit 0.4.3 starts first-run setup from what the platform already knows, and carries the changes made since 0.4.2.

- **First-run setup starts filled in.** The first-run form now starts with the Business name, your name and the time zone the platform already knows, so you confirm them instead of typing them again. A value the platform has not set reads as before.
- **A dashboard can be removed.** In Edit tiles, the dashboard's owner or the installation owner can remove a dashboard after one confirmation. Its versions, sharing, schedule and everyone's default go with it, and Slack notices still waiting to send for it are held. The saved reports and forecast views behind its tiles stay.
- **Report periods read as dates.** A report's Period, in previews and saved history, shows dates and times in the workspace's time zone instead of raw timestamps. The open-opportunities report, which has no period, says when it was read.
- **The current month follows the workspace's time zone.** A new forecast or dashboard starts on the current month in the workspace's time zone, not in UTC, so it no longer opens on the wrong month at the turn of a month. Calendar capture windows use the same dates in every browser time zone.
- **Disconnecting Mailchimp asks first.** Disconnect Mailchimp now explains that it deletes the saved key and the webhook address, and that Mailchimp's unsubscribes stop reaching Orbit until you connect again, then waits for you to confirm.
- **Clearer focus, readable small text, bigger phone targets.** A focused text field, menu or text box shows focus on its own border instead of a second ring around it. Text that was smaller than 13 px is now 13 px. At phone width, every button, link and expandable row you tap is at least 44 px tall.
- **A white content area.** The main content area under the header is now plain white; the header keeps its paper tone.
- **Behind the scenes.** The contract's test-coverage map was updated for the rer 0.2.94 reader, and the edition source lock was regenerated. Orbit still runs on rer 0.2.93.

It updates 0.4.2 in place with no migration and keeps every row.

## 0.4.2 — 2026-10-30

Orbit 0.4.2 is a security release. The agent door now refuses a still-valid access token whose email claim no longer matches the subject's current native email, with a typed 401 or 403 instead of serving the request (conformance point BASE-AGENT-004.sponsor.changed-email). It also carries the record changes made since 0.4.1: each deal's page opens on its next action, with one Activity list and its details beside the work; opportunities, contacts and companies each have their own address, and every record has its own page; record values and workspace settings save as you change them; and each sent message states what Orbit knows about its delivery. Orbit now runs on rer 0.2.93. It updates 0.4.1 in place with no migration and keeps every row.

## 0.3.0 — 2026-10-20

Changes since v0.2.0 (2026-10-18). An independent release gate ran every homepage job on commit `7c2a636` before this record: once locally at desktop and phone widths, started with the README's one line, and once on a hosted Cloudflare installation with real SendGrid mail. On the hosted installation it took a backup, removed the deployment, deployed again and restored every row. Sending budgets, opt-out links and the end of follow-up on stage moves landed after that gate, so their journeys were run again on commit `0b2bb14`, locally at both widths with real SendGrid mail, and a populated 0.2.0 installation was updated in place to that commit with every row kept. Mentions and the move to rer 0.2.72 landed after that, so the mentions journey was run on commit `ee5d210`, locally at both widths, a populated 0.2.0 installation was updated in place to that commit with every row kept, and an archive made by 0.2.0 restored into it with every row unchanged.

### What you get

- **Deal risks.** Each deal lists what puts it at risk, and cites the record behind each finding: no contact recorded as decision-maker (or another role you require on that deal), overdue promises and tasks, a stage past its stale interval, and reported opens with no reply. If you configure an AI provider, a previewed check also looks for conflicting dates and prices in what you recorded; it sends only those lines and fails whole if a citation is not exact. You can dismiss a finding or change a deal's required roles, each with a reason, and you approve any task it proposes. Nothing here changes the deal or sends mail.
- **Form spam protection.** Published forms refuse submissions that fill a hidden field, arrive too fast or come too often from one form or network. You can also turn on Cloudflare Turnstile for a form. Each refusal is counted with its reason, and suspected spam waits in a list under Forms → Read spam and refusals, where a person can release or erase it.
- **Honest reply and open tracking.** Timelines keep provider acceptance, reported delivery, inferred open reports and real replies apart, with their source and time. An automatic reply (an out-of-office, say), a reply from someone else or an ambiguous one never stops or completes a follow-up. Orbit adds no open or click tracking of its own.
- **Everything travels in an archive.** Export and restore carry every current kind of data: custom fields and relationships, pipelines and stage history, recurring tasks, reviewed form submissions and spam, captured mail and agent handoff decisions. Restored scheduled messages lose their send approval, so nothing goes out until you approve it again.
- **Follow-up ends when the deal moves.** A scheduled follow-up is cancelled in the same step as any stage move, a won or lost close, a genuine reply or booking, an unsubscribe, a permanent bounce or do-not-contact, and says why. Reopening the deal or replaying the event never brings it back. Each deal's Approved outreach shows Follow-up outcomes: messages the provider accepted, reported deliveries, human replies, meetings booked, stage advances and the deal outcome, each counted on its own, with opens and automatic replies listed as not counted.
- **Sending budgets for each person.** Each user has their own one-to-one budget (1,000 messages a rolling day by default), so one person's volume never holds up another's, under a shared rate of 100 messages a minute. Settings → Sending capacity shows what each person has used and lets the owner change both; each change is audited. A message over a limit stays unsent and names the limit, its value and when it may be sent.
- **Opt-out links by message type.** Settings → Opt-out links decides, for one-to-one email, sequence steps and workflow email, whether Orbit adds List-Unsubscribe headers and an unsubscribe link. One-to-one email starts without them on a new installation; an updated installation keeps them on, as 0.2.0 sent them, until you change it. A rep can remove opt-out from one message as relationship or transactional mail, or add it, and the draft is reviewed again. The approval binds that choice, and the message is delivered exactly so. Each change is audited.
- **Mentions.** Type `@` in a note, a logged call or meeting, a task note or a handoff to mention a colleague; autocomplete offers your active operators and the collaborators who accepted their invitation. Each colleague you mention gets one notification that opens the exact entry, editing notifies only people newly mentioned, and deleting the entry withdraws notifications not yet read. A collaborator who cannot see the record cannot be mentioned until you share it with them or remove the mention; a mention never grants access. Notifications → Mentions lists every entry that mentions you. Mentions stay internal: they never reach a customer or an AI request.
- **Connected products.** Settings → Connected products names the products Orbit works beside (booking, meetings, calling, support, signatures, billing, accounting, Slack, Mailchimp and Buoy), the job each one owns, and whether it reaches Orbit. Today signed Calendly and Cal.com bookings do; the rest say plainly that they are not available in Orbit.
- **Setup-owner protection.** Another operator cannot remove the operator who set Orbit up, and the last administrator cannot remove themselves.
- **Update in place.** An installation on 0.2.0 updates without a reset and keeps every operator, record and setting.

### Not in this release

The homepage calls Orbit an alternative to HubSpot, Pipedrive and Salesforce. CONTRACT.md describes that full product, and the code is still behind it: all 79 published clauses are done, but 20 target clauses are missing and 24 are partial (see the Status table). In particular:

- Mail is sent only through SendGrid (or the managed relay), one recipient at a time. There is no sending from your own Gmail or Microsoft 365 mailbox (OUT-013), no CC, BCC or reply-all (OUT-019), no templates (OUT-014) and no opt-in open or click tracking (OUT-016). There are no multi-step sequences yet (SEQUENCE-001 is partial), and bulk enrollment is missing (SEQUENCE-003).
- Every operator sees every record. Roles and private records are partial (TEAM-005). Only deals have owners; contacts, companies and custom records do not (RECORD-016).
- There are no quotes or signatures (QUOTE-001), no weighted forecasts (FORECAST-001), no shared dashboards (REPORT-002), no workflows that write records (AUTO-002) and no file attachments (RECORD-018).
- Forms are fixed contact forms. Mapping fields to company, deal or custom properties and posting directly from your own site are still to come (FORM-001 is partial).
- There is no Salesforce migration (MIGRATE-003). Orbit has no Zoom, Slack, billing, accounting, help-desk, Mailchimp or Buoy integrations (INTEGRATE-002 to INTEGRATE-008), and Connected products lists them as not available. Booking tools reach Orbit through Sources (INTEGRATE-001 is partial). Calling is partial (CALL-001, CALL-002).
- Mentions are partial (RECORD-017): a mentioned collaborator has no notification inbox yet, so they cannot open their mention; there are no team mentions (TEAM-005), and mentions notify in the app only, not by email, push or Slack (NOTIFY-003).
- Sending budgets cover one-to-one mail today. Sequence budgets and pacing per mailbox arrive with sequences and mailbox sending (OUT-018).
- This release makes no capacity promise. The limits in `seed.json` are estimates until a load test runs.
- The release gate did not exercise live Google or Microsoft capture, inbound mail to an Orbit address, delivery outcomes from a SendGrid Event Webhook, the managed mail relay, Cloudflare Turnstile on a form, or the AI conflict check. Each needs the owner's own accounts, keys, domain or Managed hosting.

### Fixed before release

- The release qualification's full-capacity archive check compared the restored installation with the source and found one extra operator, membership and provision. Restore keeps the restoring installation's own operator on purpose, so that whoever restores is never locked out; the check now sets that operator's rows aside and checks them exactly, and every other table must still match the source row for row.
- Verification occasionally failed to start a test Worker ("Emitted Worker exited before readiness"): the test chose a free port and released it, and Wrangler's own listeners could take that port first. Test ports now come from a range the operating system never hands out on its own.
- An archive made by 0.2.0 could not be restored into this release: the opt-out migration (`0047_opt_out_settings.sql`) keeps one-to-one opt-out on for an installation that already has people, and the restore refused to skip that step. Orbit now runs on rer 0.2.72, which applies that step to the restored data, so a 0.2.0 archive restores with every row and one-to-one opt-out kept on.

### Known issues

- On the managed mail relay (Managed hosting), Orbit cannot add opt-out links yet, so it refuses every message that needs one with "This relay cannot carry your opt-out link yet (OUT-013)". Only a reply in a thread the recipient has answered is sent there, labeled as sent without opt-out. A one-to-one message without opt-out (the setting off, or opt-out removed as relationship or transactional mail) is sent as before. Your own SendGrid account carries opt-out normally.
- A restore brings back imported contacts and companies, but not their import history: archives leave out the import tables, so an import made before the backup cannot be undone on the restored installation.
- Scheduling a draft that was written before another message to the same deal was sent is refused with "Revision already approved, changed, or is no longer permitted". The refusal is correct (the deal's recommendation changed), but the message does not say so; write a new draft.
- While a restore holds the workspace, notification polling answers 503 and fills the browser console. It stops when the restore ends.
- The 0.2.0 known issues this gate did not re-check still stand: a resumed hosted restore needs its confirmation ticked again; a generic `marketing_consent` column is offered as a custom field, not as permission to contact; a deal's contributions can add up past the score's cap of 100 without saying so; after a reload the form page hides its next step behind **Edit saved form** or **Reopen latest publication**; with the managed relay an uncertain send stays delivery-unknown; and the in-app delivery page does not mention the `RER_MAIL_RELAY_SECRET` alternative.

### Back up first, then update

1. Back up and keep the archive private, outside the checkout. Locally, stop `rer dev` and run `rer export --output exports/before-0.3.0.rer`. On a hosted installation, sign in and use Records → Import, duplicate review and data export → Export archive → Prepare export; Orbit emails you a "Confirm it's you" link first, then Download completed archive. `wrangler d1 export` cannot read Orbit's search tables (MIGRATION-RECOVERY.md).
2. Check out v0.3.0, then run `rer install` and `rer setup`. Orbit 0.3.0 pins `@runeditrun/rer` 0.2.72. Locally, setup applies the three pending migrations and keeps your owner, operators, settings and every row; if you changed the owner email under Settings, set `OWNER_EMAIL` in `.dev.vars` to that address first, as setup asks. For a hosted installation, run `rer deploy --env-file .dev.vars.deploy` (with your `--environment NAME`, if you gave one), which applies the same migrations there. Never reset to update.
3. No new setting is needed. `ORBIT_FORM_TURNSTILE_SECRET` is optional, only for a form you opt in to Cloudflare Turnstile. Check Settings → Sending capacity and Settings → Opt-out links once: default limits rise to 100 messages a minute shared and 1,000 a user per rolling day, and one-to-one opt-out stays on until you change it.
4. Check your records, custom fields, drafts and scheduled messages before you resume work.

### Migrations

- `0045_form_abuse.sql`: adds two tables for refused form submissions, one for refusal details and one for the suspected-spam values a person can release or erase. No existing table changes.
- `0046_sending_capacity.sql`: adds an empty table for the owner's changes to the shared sending rate and each user's one-to-one budget; without a row the defaults apply. No existing table changes.
- `0047_opt_out_settings.sql`: adds the opt-out setting for each message type, each draft's opt-out choice and the opt-out state each approval binds. An installation that already has users keeps one-to-one opt-out on; messages approved before the update keep their original unsubscribe group. No existing table changes.

## 0.2.0 — 2026-10-18

Changes since v0.1.0 (2026-10-13). An independent release gate ran every homepage job on commit `5c72dc8` before this record: once locally at desktop and phone widths and once on a hosted Cloudflare installation with real SendGrid mail. It also updated a v0.1.0 installation in place, and every row was kept.

### What you get

- **Start in one line.** Install `rer` with the one-line installer, then `rer dev` opens Orbit signed in as you. First-run setup asks for your name, business name and time zone. On a hosted installation you sign in with an emailed link and press Confirm; a used link is refused.
- **Customer mail from your own SendGrid account.** Settings → Customer mail sender walks you through the sender, API key, reply address and unsubscribe group. It gives you the exact private lines to save and, on a hosted installation, the exact `rer deploy … --set-secret` commands for that installation. It then checks the configuration and sends you a test email. Settings → Delivery outcomes connects SendGrid's Event Webhook, so a hosted Orbit can show Delivered, Bounced or Not delivered.
- **Customer records with your own fields.** Contacts, companies and deals, with custom fields you name yourself. Sales pipelines have stage rules and reviewed moves. Deals record stakeholders and buying context. Sales tasks can recur and come with in-app reminders. You can search records and timeline text, and filter by state, stage, owner, band and queue.
- **Your contact form.** Write the form, compile it, approve the exact page and publish it. Each enquiry lands on the matching contact, and a new enquirer becomes a deal in NOW.
- **Signals from your tools.** Sources gives step-by-step recipes for website forms, booking tools and Zapier or Make, with a signing secret that is shown once. Capture takes uploaded `.eml`, mbox and `.ics` files. It can also use a private Orbit address (a hosted Orbit with your own domain on Cloudflare), a calendar link, and read-only Gmail, Google Calendar, Outlook and Microsoft Calendar connections through your own OAuth app.
- **Every email is reviewed before it's sent.** You approve one exact revision, confirm explicitly when a send falls outside the recipient's working hours, and can schedule it for later. A reply, a booked meeting, an unsubscribe or a permanent bounce cancels what you scheduled for that person. Approving the same message twice, even at the same moment, sends it once. A draft written against a recommendation that has since been replaced is refused.
- **Every score shows its working.** A score adds up what customers did: a reply adds 40 and a form 25. Older activity counts for less, falling to nothing over 30 days, and the total stops at 100. The deal page lists what each signal added.
- **Today's brief and meeting plans.** A brief built from your records lists new replies and meetings, overdue promises and items waiting for review. If you configure an AI provider, you can also get previewed account summaries.
- **Import a CSV.** HubSpot and Pipedrive exports or any spreadsheet: map the columns, run a dry run, tick the review and apply. Every import keeps its history and can be undone. Imported contacts are marked Do not contact unless the file says they agreed to email.
- **Export and restore.** A complete archive of your workspace, through Records → Export archive or `rer export`. Restore it into an empty installation. If you leave in the middle, progress is saved. An interrupted hosted restore carries on when you choose the same archive again.
- **Invite your team.** Every operator sees every customer. Removing someone revokes their sessions at once. The removal review lets you hand their open deals, sales tasks and handoffs to another operator or leave them unassigned, and it cancels their scheduled messages.
- **Managed previews.** Run Edit Run's managed previews send sign-in and reviewed customer mail through the Run Edit Run mail relay (`MAIL_PROVIDER=rer`). Your own direct SendGrid deployment works unchanged.
- **Update in place.** An installation on 0.1.0 updates without a reset and keeps every operator, record and setting.

### Not in this release

The homepage calls Orbit an alternative to HubSpot, Pipedrive and Salesforce. CONTRACT.md describes that full product, and the code is still behind it: 21 of its target clauses are missing and 30 are partial (see the Status table). In particular:

- Mail is sent only through SendGrid (or the managed relay), one recipient at a time. There is no sending from your own Gmail or Microsoft 365 mailbox (OUT-013), no CC, BCC or reply-all (OUT-019), and no templates (OUT-014). Sequences are partial (SEQUENCE-001, SEQUENCE-002), and bulk enrollment is missing (SEQUENCE-003).
- Every operator sees every record. There are no roles or private records yet (TEAM-005). Only deals have owners; contacts, companies and custom records do not (RECORD-016).
- There are no quotes or signatures (QUOTE-001), no weighted forecasts (FORECAST-001), no shared dashboards (REPORT-002), no workflows that write records (AUTO-002), no file attachments (RECORD-018) and no mentions (RECORD-017).
- There is no Salesforce migration (MIGRATE-003). Orbit has no Zoom, Slack, billing, accounting, help-desk, Mailchimp or Buoy integrations (INTEGRATE-002 to INTEGRATE-008). Booking tools reach Orbit through Sources (INTEGRATE-001 is partial). Calling is partial (CALL-001, CALL-002).
- Sending limits are 3 messages a minute for the whole installation and 100 a day per operator (OUT-010). Per-user budgets and mailbox pacing are OUT-018.
- This release makes no capacity promise. The limits in `seed.json` are estimates until a load test runs.
- The release gate did not exercise live Google or Microsoft capture, inbound mail to an Orbit address, delivery outcomes from a SendGrid Event Webhook, or the managed mail relay. Each needs the owner's own accounts, domain or Managed hosting.

### Known issues

- Resuming a part-way hosted restore needs the confirmation ticked again. The page says so.
- While a restore holds the workspace, notification polling answers 503 and fills the browser console. It stops when the restore ends.
- A generic CSV column such as `marketing_consent` is offered as a custom field, not as permission to contact. Rows are imported as Do not contact unless you map that column.
- A deal's contributions can add up past 100 while the score shows 100. The deal page doesn't say that scores stop at 100.
- After a reload, the form page hides its next step. Compile appears only after **Edit saved form**, and Publish only after **Reopen latest publication**.
- Once a deal leaves NOW you return to it from Records. Its drafts and outreach are under **Evidence and outreach**.
- With the managed mail relay, a send whose acceptance is uncertain stays delivery-unknown, because the relay offers no lookup. Check with the recipient before you send it again.
- At SendGrid's webhook limit, Orbit keeps showing "delivery not tracked". The in-app page doesn't mention the `RER_MAIL_RELAY_SECRET` alternative that the deploy dry run lists.
- Stranger journey 10 (on `32e485e`) also reported two text slips that were not re-checked for this release. Hosted "Choose where replies arrive" still speaks as if Orbit runs locally, and a scheduled time repeats its time-zone wording.

### Back up first, then update

1. Back up and keep the archive private, outside the checkout. Locally, stop `rer dev` and run `rer export --output exports/before-0.2.0.rer` (on 0.1.0: `node scripts/rer.mjs export --output exports/before-0.2.0.rer`). On a hosted installation, sign in and use Records → Import, duplicate review and data export → Export archive → Prepare export → Download completed archive. `wrangler d1 export` cannot read Orbit's search tables (MIGRATION-RECOVERY.md).
2. Install the `rer` command with the one-line installer from the Run page if you don't have it. Orbit 0.2.0 pins `@runeditrun/rer` 0.2.59 and replaces `node scripts/rer.mjs`.
3. Check out v0.2.0, then run `rer install` and `rer setup`. Locally, setup applies the eight pending migrations and keeps your owner, operators, settings and every row. For a hosted installation, run `rer deploy --env-file .dev.vars.deploy` (with your `--environment NAME`, if you gave one), which applies the same migrations there. Never reset to update.
4. Check your records, custom fields, drafts and scheduled messages before you resume work. Reconnect each source (Sources → Reconnect source) only if you restored from an archive.

### Migrations

- `0036_capture_providers.sql`: installation-local tables for Google and Microsoft capture sign-in and intake leases. Nothing in them travels in archives.
- `0037_owner_signin.sql`: stores only the digest of an owner sign-in grant.
- `0038_import_kit_v22.sql`: extends the import tables additively and carries existing import jobs into them, so earlier imports keep their history and Undo.
- `0039_sales_pipelines.sql`: adds pipelines and stage rules, and puts your existing stages into one default Sales pipeline.
- `0040_sales_tasks.sql`: adds sales tasks, kept apart from delegated handoffs.
- `0041_buying_context.sql`: adds stakeholder roles, buying context and secondary company relationships.
- `0042_record_ownership.sql`: changes nothing. A first version, briefly on main, added owner columns. It is declared as a reviewed rewrite in `migrations/rewrites.json`, and an installation that applied it keeps those columns.
- `0044_archive_content_identity.sql`: records each hosted restore's archive digest, so an interrupted restore resumes only with the same archive. It holds no customer data. There is no 0043.

## 0.1.0 — 2026-10-13

First release.

## 2026-10-28 — Contract source record

The following evidence and judgement notes retain their original wording. They describe prior work; current status is in CONTRACT.md.

### TEAM-001 — prior judgement note

Restricted sellers, managers and analysts are TEAM-005. The v0.2.0 release gate exercised the restated clause through its public door on 5c72dc8.

### TEAM-002 — prior judgement note

—

### TEAM-003 — prior judgement note

Persisted US timezone, USD, working hours and intervals exercised with multiple pipelines through Settings and Records at 1440/390.

### TEAM-004 — prior judgement note

Ownership handover of contacts, leads, companies and custom records is RECORD-016; sequence enrollments are SEQUENCE-001. The v0.2.0 release gate exercised the restated clause through its public door on 5c72dc8.

### RECORD-002 — prior judgement note

Primary and explicit secondary company associations, reviewed deal stakeholders, reassociation history and merge/erasure handling are implemented without rewriting prior customer history.

### RECORD-006 — prior judgement note

The 500 ms first page at declared capacity is qualified separately and not promised. The v0.2.0 release gate exercised the restated clause through its public door on 5c72dc8.

### RECORD-007 — prior judgement note

Contact, lead, company and custom-object owners and assignment notifications are RECORD-016. The v0.2.0 release gate exercised the restated clause through its public door on 5c72dc8.

### RECORD-010 — prior judgement note

Implemented source and exercising tests; file attachments are tracked under RECORD-018; live hosted/provider acceptance remains separate.

### RECORD-011 — prior judgement note

Company and contact projections link related records; company totals include only open deals and reconcile after explicit reassociation while historical entries, deal owner and lifecycle remain intact.

### RECORD-012 — prior judgement note

Implemented source and exercising tests, including the contactable default for a hand-created contact and do-not-contact on normalized recreation of a suppressed address; unattributed opt-outs from multi-recipient messages are inherited by OUT-019. Live hosted/provider acceptance remains separate.

### SIGNAL-007 — prior judgement note

Implemented source and exercising tests for the no-tracker rule; OUT-016's opt-in mail tracking exception is tracked under OUT-016. Live hosted/provider acceptance remains separate.

### CAPTURE-001 — prior judgement note

Implemented source and exercising tests; captured attachments are tracked under RECORD-018; live hosted/provider acceptance remains separate.

### CAPTURE-002 — prior judgement note

Implemented source and exercising tests for file and address capture; the connected-source new-prospect path is tracked under CAPTURE-012. Live hosted/provider acceptance remains separate.

### CAPTURE-005 — prior judgement note

Implemented source and exercising tests; the explicit contactability choice on accepting a new-prospect proposal is tracked under CAPTURE-012. Live hosted/provider acceptance remains separate.

### CAPTURE-007 — prior judgement note

Implemented source and exercising tests; attachment portability and erasure are tracked under RECORD-018; live hosted/provider acceptance remains separate.

### OPP-001 — prior judgement note

The v0.2.0 release gate exercised the restated clause through its public door on 5c72dc8.

### OPP-003 — prior judgement note

Every opportunity save and every linked weighted signal evaluates in the same write. The v0.2.0 release gate exercised the restated clause through its public door on 5c72dc8.

### OPP-009 — prior judgement note

Native named pipelines, ordered stages, probabilities, required fields, stage stale intervals, guarded moves/history and occupied deletion refusal exercised; board/list share filters. Workflow engine remains tracked under AUTO-002.

### ACTION-001 — prior judgement note

The v0.2.0 release gate exercised the restated clause through its public door on 5c72dc8.

### ACTION-002 — prior judgement note

The v0.2.0 release gate exercised the restated clause through its public door on 5c72dc8.

### ACTION-003 — prior judgement note

Implemented source and exercising tests for drafts on an opportunity's recommendation; drafting from a contact, lead or company record is tracked under OUT-017. Live hosted/provider acceptance remains separate.

### ACTION-004 — prior judgement note

Implemented source and exercising tests for a single recipient; To, CC and BCC lists are tracked under OUT-019. Live hosted/provider acceptance remains separate.

### OUT-001 — prior judgement note

Exact reviewed single sends support the selected RER relay and direct SendGrid, including visible rejected and uncertain outcomes; batch approval is tracked under SEQUENCE-003 and multi-recipient To/CC/BCC approval under OUT-019. Live hosted/provider acceptance remains separate.

### OUT-003 — prior judgement note

The v0.2.0 release gate exercised the restated clause through its public door on 5c72dc8.

### OUT-004 — prior judgement note

Implemented source and exercising tests for opportunity-linked sends; threading of deal-less sends is tracked under OUT-017, and replies from CC and BCC recipients under OUT-019. Live hosted/provider acceptance remains separate.

### OUT-005 — prior judgement note

Implemented source and exercising tests for sends linked to an open opportunity; the deal-less awaiting-response obligation is tracked under OUT-017. Live hosted/provider acceptance remains separate.

### OUT-006 — prior judgement note

Transient retries, exhaustion, permanent failure and the permanent-bounce stop are each exercised by the cited tests.

### OUT-007 — prior judgement note

Implemented source and exercising tests; pausing for an unattributed multi-recipient stop request is inherited by OUT-019; live hosted/provider acceptance remains separate.

### OUT-010 — prior judgement note

Per-user one-to-one budgets and the team-scaled shared rate are exercised by OUT-018's journey; sequence budgets and mailbox pacing remain OUT-018 obligations inherited by the sequence and mailbox clauses.

### OUT-011 — prior judgement note

Live Email Activity lookup depends on the owner's SendGrid account and was not exercised.

### OUT-012 — prior judgement note

Implemented source and exercising tests for single-recipient messages, which carry opt-out where OUT-020's per-type setting puts it (messages approved before that setting keep the unsubscribe group); the single-recipient managed-relay handler is OUT-020; the multi-recipient opt-out scope is inherited by OUT-019. Live hosted/provider acceptance remains separate.

### PUBLIC-001 — prior judgement note

The v0.2.0 release gate exercised the restated clause through its public door on 5c72dc8.

### DATA-001 — prior judgement note

Target-feature additions are DATA-003. The v0.2.0 release gate round-tripped both archive doors on 5c72dc8: a local Records archive restored into an empty hosted installation (resumed after an interruption) and exported again, and a .rer export imported after reset with an identical content hash.

### DELEGATE-001 — prior judgement note

Scoped delegation exists; never grants outreach authority.

### TEAM-005 — prior judgement note

Implemented first slice: author-controlled privacy for a note, logged call/meeting, task note or handoff; collaborator record/shared/search/mention/notification reads withhold private entries regardless of the record grant. Visibility changes are audited, flags round-trip through the CLI archive and disappear with deleted entries. Private entry, task-note and handoff controls and collaborator Shared records are exercised at 1440 and 390. FORM-001 round robin retains its explicit active full-operator lists; ownership alone grants no current access. Native teams, team mentions, restricted sales roles, team queues and chosen-user/team notifications remain gaps. Default adopted: every active full operator keeps equal access, authors alone change entry privacy, and private entries grant collaborators no visibility.

### RECORD-014 — prior judgement note

Owner-defined text, number, date and picklist fields on contacts, companies and deals retain required/unique validation, affected-record preview and read-only archived values. Settings now reads immutable definition revisions with their original labels, types, choices, required/unique and archived state; paged native HTTP reads and fresh-session reads after local archive restore preserve that meaning. This is definition history, not a claim of per-record value history. Custom objects and explicit relationships/layouts, lead qualification/conversion preserving source, activities and consent, saved filtered lists with column choice and sorting, reviewed bulk field edits with individual failures, and field-value history naming the user/import/capture/API source remain gaps. Workflow-change approval and workflow/version history inherit AUTO-002. The saved-list rendering slice needs the held list/filter JSX at src/core/features/operator/ui/records-page.tsx:42 in cloud/uip-orbit-s2-records; no overlapping edit was made. Future lead/custom-object intake retains FORM-001 notification, consent, abuse, export and erasure duties, with no custom-object intake carve-out. Default adopted: installation-owner administration, explicit preview/apply and no data rewrite; no lead/custom-object obligation is removed.

### RECORD-015 — prior judgement note

Explicit multi-role stakeholders, human verification, missing-role disclosure, secondary company relationships, products, next step and mutual commitments are implemented. Relationship changes preserve identity, history, lifecycle, owner and contact permission.

### RECORD-016 — prior judgement note

Contact/company record-page and list/search bulk assignment, attributed history, per-item refusals, guarded undo and grouped native in-app notices ship. Full operators retain existing workspace access; collaborators receive no new ownership mutation authority or content-bearing assignment notice. CSV owner mapping, My/Unassigned default views, owner grouping and report/dashboard filters, company/first-email assignment rules, deal assignment notices and removal handover remain gaps. Leads/custom objects inherit RECORD-014; restricted sellers inherit TEAM-005 and owners never grant access; email/push/Slack delivery inherits NOTIFY-003; connected-mailbox writes inherit OUT-013/CAPTURE-010/CAPTURE-012, workflows AUTO-001 and public responses API-001. Import-provider mappings remain MIGRATE-001/002/003.

### RECORD-017 — prior judgement note

Mentions in notes, logged calls and meetings, task notes and handoffs, autocomplete, the share-or-remove prompt, the audited "Include notes, calls and meetings" grant option (off by default) and its ask before saving, one notification per colleague opening the exact entry, a collaborator's own scoped notifications and count opening the entry on Shared records read-only, hidden on revocation and shown again on a new grant, the edit and delete rules, the Mentions view, AI and customer exclusion and export and erasure are proven through public HTTP and at 1440/390. Team mentions and per-entry private visibility are TEAM-005's and email, push or Slack delivery NOTIFY-003's.

### RECORD-018 — prior judgement note

No implementation found. There is no file storage, upload route or Files list on any record or activity, and src/core/features/capture/mime.ts skips every Content-Disposition: attachment part when parsing captured mail, so captured attachments are dropped; migration presets carry no files.

### MIGRATE-001 — prior judgement note

Reviewed HubSpot CSV presets cover core records/deals/prepared notes; connected migration and full activity/owner/pipeline and attachment coverage are missing.

### MIGRATE-002 — prior judgement note

Pipedrive core CSV presets exist; complete connected migration, products, activity history and files remain missing.

### MIGRATE-003 — prior judgement note

No implementation found. No implementation of this complete target flow was found.

### CAPTURE-010 — prior judgement note

Durable provider reads retain their selected-scope and OAuth safeguards. The owner chooses held review (default), most recently active open deal or all open deals for exact-contact connected mail; trusted message identity retains priority. Automatic evidence names its rule, and one reviewed action moves or removes deal links without rewriting the original. No-open-deal mail links only the contact and primary company. Reviewed corrections permit any deal the current full operator may view and change, including closed deals and deals unrelated to the captured contact; the original contact and company history remain. TEAM-005 retains real administrator and restricted-record policy; current full operators retain existing workspace access and collaborators gain no capture door. Live Gmail and Microsoft acceptance requires the owner's authorized journey and remains unmeasured; attachments inherit RECORD-018, unknown-participant proposals CAPTURE-012, and the fixed calendar window still needs explicit extension. Implemented first slice: the installation owner acts as administrator until TEAM-005 supplies sales roles. An open deal's activity is the latest recorded source or operator timeline entry, or its creation time when no later entry exists; ties use deal identity order. Active full operators may move captured mail to any currently accessible, changeable deal or remove its deal links. A fingerprint binds the reviewed association, correction history and offered deal revisions; stale reviews return 409, unavailable targets return 403, and collaborators or restricted roles are refused. Replay repeats no mutation or audit. Ownership grants no access. ct approved this first slice at 02:08Z on 24 October 2026. Default adopted: held review for automatic association; current full-workspace operators only for corrections, with denied access and stale reviews refused.

### CAPTURE-011 — prior judgement note

Implemented first slice: separate opt-in OAuth write consent requests Google calendar.events or Microsoft Calendars.ReadWrite; exact saved attendees, message and times are reviewed before one create, reschedule or cancellation attempt. Provider revisions and source/customer authority fence writes; provider edits become conflicts for fresh review, ambiguous outcomes remain held, and cancelling one written occurrence leaves the other intact. Activities retain one entry per written meeting. Google and Microsoft consent screens show the requested read scopes and add write scope only after separate opt-in, at 1440 and 390; their native form submissions request those exact scopes. Read-only tokens contain no write scope, unsolicited write grants are refused, and read-only consent cannot authorize writeback. Invitation review and conflict screens are exercised at 1440 and 390. Writeback currently changes single meetings created by Orbit; provider-captured meeting editing, recurring-series authoring and live-account proof remain gaps. Default adopted: read-only unless separately consented to Google calendar.events or Microsoft Calendars.ReadWrite; no automatic invitation, retry or conflict overwrite.

### CAPTURE-012 — prior judgement note

CAPTURE-012: connected unknown-participant proposals, explicit reviewed contactability basis, exclusion and retention enforcement, all named back-fill doors, replay and erasure, authorized Gmail and Microsoft proof, provider qualification and jurisdiction-specific legal qualification remain unproved. Same-thread mailbox sending remains OUT-013, record composition OUT-017, reply all OUT-019, expanded roles TEAM-005 and ownership behavior RECORD-016.

### FORM-001 — prior judgement note

Implemented first slice: Reviewed fixed forms retain consent, atomic intake, honeypot, signed fill proof, per-form/network limits, optional Turnstile, counted refusals, erasable spam and exactly-once release. Allowlisted HTTPS direct posts use the same admission without cookies or tracking. Required and optional free-text and picklist fields map to contact/company/new-deal native and custom JSON properties; exact business domains link/create companies, chosen stages enter NOW, empty values fill and populated differences wait as CAPTURE-004 proposals. A picklist accepts only its reviewed choices. Hidden fields carry a fixed value from the reviewed definition or one declared query parameter, read from the hosted page address, copied from the embedding page by the generated framed embed or sent by a direct post; publication review lists them, and a saved definition change takes effect only after its new revision is compiled, reviewed and published. Forged choices, undeclared names and fixed-value overrides are refused as invalid_fields without a customer or proposal write. Existing contact owners remain; fixed, durable active-user round robin and unassigned rules record each choice and notify the selected full operator once per accepted submission. Team selection, team queues and team notifications inherit TEAM-005; explicit full-operator lists are used meanwhile. Lead/custom-object kinds inherit RECORD-014 and email/push delivery NOTIFY-003. No new collaborator publication or content-notification authority is granted. ct approved these hidden-field defaults at 03:36Z on 24 October 2026. Default adopted: a fixed hidden value comes only from the reviewed definition and is not written into the published page; a query value is optional, at most 500 characters, keyed by its declared field and validated by the mapped property type, an invalid one refusing the enquiry as invalid_fields; hidden fields cannot set a contact email or company domain and never select owners, teams, stages, recipients or permissions.

### OUT-013 — prior judgement note

No implementation found. No implementation of this complete target flow was found.

### OUT-014 — prior judgement note

Owner-admin shared content and full operators’ private entries; collaborators refused. Missing/stale merge values and changed library revisions block approval; exact rendered recipient/subject/body/signature and OUT-020 review, hashed approved snapshots and exact dispatch bytes proven. Records/CLI round trips and released-data upgrade preserve content. TEAM-005 inherits teams/restricted sharing; RECORD-018 inherits attachment selection/limits/access failures/preview/sent-version records and authorized/forbidden attachment acceptance; SEQUENCE-001 and SEQUENCE-003 each inherit expansion and approval hashing.

### OUT-015 — prior judgement note

Current acceptance/delivery/inferred provider reports/human replies retain source/time; automatic, foreign and ambiguous replies never stop follow-up. No tracking collection added. OUT-013/016/019 and SEQUENCE-002 inherit their expanded journeys before shipping; ct approved historical-report-only retention at 06:03Z on 19 October.

### OUT-016 — prior judgement note

OUT-016: the complete original tracking journey, token and retention controls, classification and notification behavior, authorized provider acceptance and legal qualification remain unproved. Mailbox delivery remains OUT-013, sequence execution SEQUENCE-001 and SEQUENCE-003, additional notification channels NOTIFY-003 and multi-recipient behavior OUT-019.

### OUT-017 — prior judgement note

Reviewed manual composition from contacts, companies and closed deals uses one explicitly selected recipient, an optional current open-deal link and separate closed-deal history; sending creates or reopens no deal. Exact rendered approval, active/contactable identity, shared sending budgets, clocks, scheduling, reconciliation and contact-wide stops apply to the additive mail store. One accepted activity links reviewed content and provider identity to the contact, primary company and linked/history deal; verified native message headers thread one genuine reply, while missing headers are held. An unlinked accepted message opens one sender-owned contact promise, due in workspace working days and shown in Today when overdue; human replies, booked meetings, later acceptance and explicit sender completion close it. Automatic replies do not; permanent bounce suppresses and cancels contact schedules. Sender/owner reply notices and contact outcomes are native in-app. Full operators retain current authority and collaborators get no new mail door. Record AI drafting from contacts and explicitly selected company contacts uses the assistance preview, exact unchanged evidence and configured instructions through ai.provider.v1, validated citations and length, durable editable unsent drafts and ai_calls accounting; unavailable providers fail visibly. Existing held-reply review attaches genuine or automatic replies to the contact and primary company or dismisses them once with operator attribution; automatic replies and dismissal leave promises open. Removal review includes open contact promises, explicit receiving full operator or unassignment, stale-set refusal and atomic handover with one attributed contact/company entry; original sender attribution remains, receiving overdue promises appear in Today, and unassigned promises remain on their contact. Remaining gaps: additional To/CC/BCC and reply-all inherit OUT-019, mailbox sending and live replies OUT-013, leads RECORD-014, provider-thread capture CAPTURE-010, sequence steps SEQUENCE-001/003 and tracking choice OUT-016.

### OUT-018 — prior judgement note

Twelve users on a simulated clock: one user's volume never holds another's mail, an owner-lowered budget applies to the next claim with an audit row, and every deferral names its limit, value and time; usage is shown at 1440/390. Default throughput rose from 3 a minute to 100 a minute (4 per declared user) and from 100 to 1,000 a user per rolling day, with approvals unchanged (OUT-001). Sequence budgets, pace, priority and draining (SEQUENCE-001/003, AUTO-001), mailbox pacing (OUT-013) and per-team budgets (TEAM-005) are inherited; seed.json stays estimated-until-load-tested until the load journey is measured.

### OUT-019 — prior judgement note

No implementation found. Drafts and outbound messages hold a single recipient_email matched to one contact_id, and the dispatcher in src/core/features/outreach/service.ts joins on it; there are no CC or BCC lists, internal or one-off recipients, reply-all pre-fill or per-recipient landing.

### OUT-020 — prior judgement note

Existing audited settings, new/upgrade defaults, approved per-message choices and SendGrid behavior are retained. ct's 20 October 07:15Z ruling authorizes the independent opaque-capability managed path, GET nonmutation, idempotent POST, recipient-only atomic suppression/stops, erasure invalidation and otherwise indefinite lifetime. HTTP/relay-edge tests passed on 20 October 2026; review, settings, confirmation, unsubscribed and invalid pages were inspected at 1440/390. Records and CLI archive round-trips preserve the capability. Applying the additive migration to the released v0.3.0 schema preserved all 125 existing rows across 203 tables, with no foreign-key violations. No live relay delivery is claimed. OUT-019 inherits multi-recipient and unattributed requests; SEQUENCE-001/003 and AUTO-001 inherit their settings, execution and stops; OUT-013 inherits mailbox reuse.

### TASK-001 — prior judgement note

Assigned record-linked tasks, priorities, local-time recurring occurrences, calendar, notifications, reminders and reviewed removal handover are implemented. In-app reminders are the declared personal channel; personal email, push and Slack reminders await NOTIFY-003. Administrator-routed Slack due-work channel notices are INTEGRATE-005.

### NOTIFY-003 — prior judgement note

No implementation found. No implementation of this complete target flow was found. Implemented first slice: RECORD-016 assignment and FORM-001 submission notices use native in-app delivery. Assignment notices by email, push and Slack according to user preference, and form notices by email and push, remain NOTIFY-003 gaps with their existing deduplication, current-access, replay, undo and erasure duties retained. ct confirmed at 02:08Z on 24 October 2026 that in-app-only delivery stays MISSING. Default adopted: native in-app assignment and form notices only; external delivery remains a NOTIFY-003 gap.

### SEQUENCE-001 — prior judgement note

Reviewed single scheduled messages exist; multi-step definitions, rep authoring and sharing, deal-less enrollments, step threading, internal CC and manual step execution are missing.

### SEQUENCE-002 — prior judgement note

Single scheduled messages exit in the event's commit on genuine reply, booking, unsubscribe, bounce, any stage move and won/lost, never revive on reopen, replay or late dispatch, and the deal shows separate outcomes at 1440/390. ct ruled on 19 October that removal cancels (fresh approval) and pause belongs to enrollments. SEQUENCE-001/003, AUTO-001, OUT-019, OUT-013 and REPORT-001 inherit enrollment exits, pauses, thread-participant exits and sequence reports before shipping.

### SEQUENCE-003 — prior judgement note

No implementation found. Reviewed single scheduled messages exist under OUT-009; sequences, batch rendering and batch approval do not.

### AUTO-001 — prior judgement note

Fixed reviewed proposals and handoffs exist; configurable workflow authoring, unattended record updates (AUTO-002) and durable run management are missing.

### AUTO-002 — prior judgement note

No implementation found. No workflow engine writes records: the only writes outside a person's own edit are capture proposals accepted one at a time in src/core/features/capture/proposals.ts, whose compare-and-set fence on the current value is the guard this clause extends to unattended workflow writes.

### CALL-001 — prior judgement note

Implemented first slice: owner-managed encrypted Twilio configuration, replacement and disconnect; contact and linked-deal exact-number review with one attempt; signed ordered callbacks, replay refusal, outside-Orbit logs and owner review of unknown numbers; one call per Rep activities row; contact erasure replay fences and credential-free Records/CLI archives. Calling settings, held review, contact/deal call review and logs are exercised at 1440 and 390. A Twilio test-credential application receipt (sd-orbit-hk1, 26 October 2026) ran the built Worker at an HTTPS loopback origin: the owner saved the account's test credentials through the calling-settings door, and the real dial door made one Calls request, which Twilio accepted with a call receipt (attempt submitted); replaying that operation key was refused before any second request; each of Twilio's documented test refusals (invalid, unroutable, internationally unpermitted and blocked To; invalid From) made one request, returned Twilio's error code and was recorded as an uncertain attempt with no call. Test credentials place no call and send no callbacks, so callbacks, inbound and outside-Orbit logging remain proven only by the signed network-edge fixtures, which cover completed and ringing events; no-answer, busy, canceled and failed dispositions have neither a provider proof nor a fixture. Aircall, a live-account call to an authorized test number with its real callbacks and dispositions, a distinct failed state for Twilio's definite refusals (recorded as uncertain today) and the complete inherited buyer journey remain gaps. Default adopted: owner-only setup and unknown-number matching; no automatic dialing or retry, and uncertain calls require provider inspection.

### CALL-002 — prior judgement note

CALL-002: recording and participant-consent enforcement, cited transcripts and speaker review, stale proposals, transcript-based risk evidence, current-access playback, retention, local derivatives and confirmed provider deletion, original buyer-walk steps, provider qualification and state-specific legal qualification remain unproved. Dialing authority remains CALL-001; the complete cross-product steps remain with BOUNDARY-001’s named receiving clauses.

### REPORT-001 — prior judgement note

Ten built-in versioned sales definitions over native deals, recorded stage movement, notes/calls/meetings, reviewed messages with SEQUENCE-002 outcomes, TASK-001 tasks and signed bookings, by local month in the workspace's US timezone. Every figure drills through to the exact rows it counts under the viewer's current access; sharing grants no record access and the installation owner administers it until TEAM-005. Saved results keep their definition and show late-arriving evidence beside the original; Records and local archives carry definitions, shares and results, and erasure withdraws a result naming the erased record. SEQUENCE-001, TEAM-005, RECORD-016, CALL-001 and REPORT-002 carry their named parts.

### REPORT-002 — prior judgement note

Nine-tile composition, viewer-fenced figures/drill rows, Owner/Pipeline/US date/Region filters, named/workspace sharing, personal defaults, unavailable/error/no-value/late evidence, PDF and tile CSV, versioned custody, paused restore and erasure are implemented. TEAM-005 inherits team filter/sharing/default/restricted sellers; RECORD-016 later owner kinds; NOTIFY-003 the later delivery model. Owner-chosen Dashboard ready routing and separately audited owner enablement send one generic Slack notice and authenticated link per occurrence/channel; replay, rate limits, failure/retry, held uncertainty and non-resuming safety suspension are proven. Email remains paused: the relay rejects attachments and no system notification sender exists; weekly recipient-specific email, next-send email revocation, email attempts and email retry/uncertain behavior remain gaps. PDF rejects text outside WinAnsi. Live forecasts apply the workspace calendar day and shared-field bindings; saved forecasts keep their original UTC definition and measured result. Every composed response rechecks its original dashboard, saved sources and permitted source rows after the final metadata read. The sd-orbit-c24 UI round judged every dashboard screen and state against the picked Tile board (PICK-DASHBOARD.md, SPEC-DASHBOARD.md) at 1440/390 on its own demo and fixed each difference: operator and collaborator boards, the drill drawer and its full-screen phone form, Share, Schedule, Edit tiles, empty, loading/refetch, unavailable, saved result with late evidence, error, no value and Reports' Dashboards section, with no serious, critical or moderate axe finding (the heading-order findings are fixed) and no text under 13px, one-sided rounded border, nested field border, icon-only control without a tooltip, horizontal overflow or phone target under 44px. uip's UI-pass gate on the candidate is pending. Real team roles, audiences/defaults and restricted sellers remain TEAM-005; daily/weekly/monthly recipient-specific email and its revocation, failure, uncertainty and no-resend provider proof remain blocked on the system sender and attachment transport. No real provider delivery or release acceptance is claimed.

### FORECAST-001 — prior judgement note

Owner administers current stage/deal reviews, per-rep monthly/quarterly quotas and one-time/recurring schedules. TEAM-005 inherits real team membership, team access and quota comparison; QUOTE-001 inherits product/quote-line linkage. Immutable as-of snapshots retain inputs/results; erasure withdraws affected snapshots in full.

### QUOTE-001 — prior judgement note

No implementation found. No implementation of this complete target flow was found.

### INTEGRATE-001 — prior judgement note

Calendly signed booking ingestion and guided callback registration exist; native Dial links and complete reschedule/completion lifecycle are missing.

### INTEGRATE-002 — prior judgement note

No implementation found. No implementation of this complete target flow was found.

### INTEGRATE-003 — prior judgement note

No implementation found. No implementation of this complete target flow was found.

### INTEGRATE-004 — prior judgement note

No implementation found. No implementation of this complete target flow was found.

### INTEGRATE-005 — prior judgement note

Ct 20 October 18:20Z and 19:12Z identity/audience conditions implemented. Native fixture and adapter acceptance pass; the held-bot run is separately recorded. Live inbound clicks, Slack Connect conversion and hosted callbacks are not claimed. Named future event and team/audience inheritors remain with their receiving clauses.

### INTEGRATE-006 — prior judgement note

No implementation found. No implementation of this complete target flow was found.

### INTEGRATE-007 — prior judgement note

INTEGRATE-007: both of its own Acceptance sentences have public-door assertions, including Mailchimp member deletion on erasure, and a held-key live run on the built Worker of a named commit; the uip UI gate on the deletion list and ct’s judgement are pending. Remaining: the consent and member ledger is not yet reconciled by a populated DATA-003 export and restore comparison; refusals for a non-owner administering the connection and for a collaborator handing off are not asserted; Settings reads connected before Mailchimp has checked the webhook address; an unchanged member gets no provider read; Orbit shows its webhook address and the owner adds it in Mailchimp (Orbit does not register it), and only a quick tunnel to a loopback harness has received Mailchimp’s calls, not a hosted installation; Mailchimp’s optional webhook signing is not verified, so the unguessable address is the authority; merging contacts does not carry consent or member links to the survivor, which previews as unknown until consent is recorded again; one handoff makes at most 100 provider requests and reports what remains; the installation owner administers the connection until TEAM-005; Mailchimp deletions are sent after Orbit’s accepted changes and on the owner’s confirmation, not by the scheduled Worker run. The third Acceptance sentence, the complete US buyer walk, belongs to whichever BOUNDARY-001 clause ships last and is not met here: INTEGRATE-001, CALL-001 and CALL-002 are partial, and INTEGRATE-002, INTEGRATE-003, INTEGRATE-004, INTEGRATE-006, INTEGRATE-008 and QUOTE-001 are missing.

### INTEGRATE-008 — prior judgement note

No implementation found. No implementation of this complete target flow was found.

### ENRICH-001 — prior judgement note

Captured evidence proposes field changes; licensed sources, scheduled news/job signals and enrichment waterfalls are missing.

### API-001 — prior judgement note

API-001: the remaining original versioned resource surface and complete acceptance journey, outbound subscription security, delivery and replay controls, their custody and erasure, provider security and legal qualification remain unproved. The standalone scoped deal credential journey is asserted; current inbound-source authority remains SIGNAL-009; narrow application delegation remains DELEGATE-001; later resource behavior remains with its named owning clauses.

### MOBILE-001 — prior judgement note

Responsive native web journeys exist; native mobile apps, offline conflict handling, push reminders and phone composing under OUT-017/OUT-019 are missing.

### DATA-003 — prior judgement note

Every current category round-trips with content digests and anonymous audit; export access is independent and restored schedules lose dispatch approval through Records and local CLI archives, including older local archives. Erasure covers current public reads and replay. The named future clauses above inherit data/derivative, integrity, erasure, external-deletion and fresh-authority obligations before shipping; no external recall or completed provider deletion is claimed.

### OPS-001 — prior judgement note

Implemented first slice: installation-owner per-domain requirements on the linked OIDC provider; atomic active full-operator and matching verified-email admission; policy, operator and linked-provider fences on subsequent requests; an uninvited or unverified identity is refused. The existing /auth/oidc/auth/callback remains unchanged. Required domains fence non-owner email sessions while owner email recovery and unrestricted-domain magic links remain available. Policy and refused sign-in screens are exercised at 1440 and 390. Direct Google Workspace/Microsoft Entra account proof and the remaining operational, connector and mobile surface remain gaps. Default adopted: required-domain non-owners sign in only through the selected OIDC provider and cannot obtain a session by magic link or email recovery; owner email recovery and unrestricted-domain magic links remain available.

### AGENT-001 — prior judgement note

Reviewed provenance-bound capture updates exist; call/enrichment graph maintenance and stakeholder inference are not complete.

### AGENT-002 — prior judgement note

Cited findings for no recorded decision-maker, overdue promises and tasks, stage stalls and reported opens without reply, an exact-quote AI conflict check for recorded dates and prices, reasoned dismissal, per-deal role rules and person-approved tasks exist with no deal, forecast or mail change, at 1440/390. Missing stakeholder means no recorded role (ct, 08:38Z 19 October). QUOTE-001 and CALL-002 inherit quote and transcript evidence.

### AGENT-003 — prior judgement note

Brief promises, handoffs and reviewed scheduled outreach exist; durable cross-step quote-to-close outcome supervision is missing.

### AGENT-004 — prior judgement note

AGENT-004: configurable selected-account research, licensed adapter qualification, allowlisted MCP tools, exact egress preview, enforceable USD budgets, cited schema-valid workflow proposals, hostile-content and revocation journeys, custody, provider retention and legal qualification remain unproved. Purchased enrichment remains ENRICH-001, workflow execution AUTO-001 and AUTO-002, narrow delegation DELEGATE-001 and expanded roles TEAM-005.

### BOUNDARY-001 — prior judgement note

Current signed booking intake, manual call logging, exact-message review and send, unchanged USD amounts and US timezone/DST behavior (OUT-008, TASK-001, TEAM-003) are proven; Connected products shows Calendly/Cal.com delivery, Slack connected or unresolved setup, and every unbuilt product as not available in Orbit at 1440/390. The full cross-product walk moved to INTEGRATE-001–008, CALL-001/002 and QUOTE-001, each carrying its step in its own text and acceptance (ct, 06:03Z 19 October).

### TEAM-001 — prior evidence

`src/core/features/access/service.ts`; `src/core/features/records/routes.ts`; `newtests/t096/collaborator-lifecycle.test.ts`; `newtests/t096/browser-journeys.test.ts`

### TEAM-002 — prior evidence

`src/core/features/access/service.ts`; `src/core/features/records/routes.ts`; `newtests/t096/collaborator-lifecycle.test.ts`; `src/core/features/settings/repository.ts`; `src/core/features/settings/removal-handover.ts`; `tests/core/today-brief.test.ts`; `tests/core/local-owner.test.ts`

### TEAM-003 — prior evidence

`tests/core/records-search.test.ts`; `src/core/features/pipelines/`; `tests/evidence/contract/TEAM-003/`

### TEAM-004 — prior evidence

`src/core/features/settings/removal-handover.ts`; `src/core/features/tasks/handover.ts`; `tests/core/today-brief.test.ts`; `tests/evidence/contract/TEAM-004/`

### RECORD-001 — prior evidence

`src/core/features/records/routes.ts`; `src/core/features/records/repository.ts`; `tests/core/crm-import.test.ts`

### RECORD-002 — prior evidence

`src/core/features/relationships/`; `src/core/features/records/repository.ts`; `tests/core/records-search.test.ts`; `tests/core/records-merge-review.test.ts`; `tests/evidence/contract/RECORD-002/`

### RECORD-003 — prior evidence

`src/core/features/records/routes.ts`; `src/core/features/records/repository.ts`; `tests/core/crm-import.test.ts`

### RECORD-004 — prior evidence

`src/core/features/records/merge-review.ts`; `tests/core/records-merge-review.test.ts`

### RECORD-005 — prior evidence

`src/core/features/records/routes.ts`; `src/core/features/records/repository.ts`; `tests/core/crm-import.test.ts`

### RECORD-006 — prior evidence

`src/core/features/records/repository.ts`; `tests/core/records-search.test.ts`; `tests/performance/records-capacity.ts`

### RECORD-007 — prior evidence

`src/core/features/records/routes.ts`; `src/core/features/records/repository.ts`; `tests/core/crm-import.test.ts`; `tests/core/records-search.test.ts`

### RECORD-008 — prior evidence

`src/core/features/imports/contracts.ts`; `tests/core/crm-import.test.ts`; `tests/core/crm-import-erasure.test.ts`; `tests/e2e/imports.spec.mjs`

### RECORD-009 — prior evidence

`src/core/features/records/import-merge.ts`; `tests/core/records-merge-review.test.ts`

### RECORD-010 — prior evidence

`src/core/features/records/manual.ts`; `tests/core/today-brief.test.ts`

### RECORD-011 — prior evidence

`src/core/features/records/repository.ts`; `src/core/features/operator/ui/records-page.tsx`; `tests/core/records-search.test.ts`; `tests/evidence/contract/RECORD-011/`

### RECORD-012 — prior evidence

`src/core/features/records/suppression.ts`; `src/core/features/records/repository.ts`; `tests/core/launch-suppression.test.ts`; `tests/core/outreach-limits.test.ts`

### RECORD-013 — prior evidence

`src/core/features/records/data.ts`; `tests/core/records-complete.test.ts`; `tests/core/contact-erasure.test.ts`

### SIGNAL-001 — prior evidence

`src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts`

### SIGNAL-002 — prior evidence

`src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts`

### SIGNAL-003 — prior evidence

`src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts`

### SIGNAL-004 — prior evidence

`src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts`

### SIGNAL-005 — prior evidence

`src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts`

### SIGNAL-006 — prior evidence

`src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts`

### SIGNAL-007 — prior evidence

`src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts`

### SIGNAL-008 — prior evidence

`src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts`

### SIGNAL-009 — prior evidence

`src/core/features/ingestion/routes.ts`; `src/core/features/ingestion/repository.ts`; `tests/core/signals-outreach.test.ts`

### CAPTURE-001 — prior evidence

`src/core/features/capture/intake.ts`; `src/core/features/capture/proposals.ts`; `tests/core/capture-intake.test.ts`

### CAPTURE-002 — prior evidence

`src/core/features/capture/intake.ts`; `src/core/features/capture/proposals.ts`; `tests/core/capture-intake.test.ts`

### CAPTURE-003 — prior evidence

`src/core/features/capture/intake.ts`; `src/core/features/capture/proposals.ts`; `tests/core/capture-intake.test.ts`

### CAPTURE-004 — prior evidence

`src/core/features/capture/proposals.ts`; `tests/core/capture-review.test.ts`

### CAPTURE-005 — prior evidence

`src/core/features/capture/providers/oauth.ts`; `tests/core/capture-providers.test.ts`; `tests/core/capture-boundaries.test.ts`

### CAPTURE-006 — prior evidence

`src/core/features/capture/providers/service.ts`; `tests/core/capture-providers.test.ts`; `tests/core/capture-connector.test.ts`

### CAPTURE-007 — prior evidence

`src/core/features/capture/privacy.ts`; `tests/core/capture-data.test.ts`; `tests/core/capture-upgrade.test.ts`

### CAPTURE-008 — prior evidence

`tests/core/capture-no-console.test.ts`

### CAPTURE-009 — prior evidence

`tests/core/capture-no-console.test.ts`

### OPP-001 — prior evidence

`src/core/features/opportunities/repository.ts`; `src/core/features/workbench/repository.ts`; `tests/core/signals-outreach.test.ts`

### OPP-002 — prior evidence

`src/core/features/records/repository.ts`; `tests/e2e/operator.spec.mjs`

### OPP-003 — prior evidence

`src/core/features/opportunities/repository.ts`; `src/core/features/workbench/repository.ts`; `tests/core/signals-outreach.test.ts`; `src/core/features/workbench/policies.ts`; `src/core/features/records/repository.ts`

### OPP-004 — prior evidence

`src/core/features/opportunities/repository.ts`; `tests/e2e/operator.spec.mjs`

### OPP-005 — prior evidence

`src/core/features/opportunities/repository.ts`; `src/core/features/workbench/repository.ts`; `tests/core/signals-outreach.test.ts`

### OPP-006 — prior evidence

`src/core/features/opportunities/repository.ts`; `tests/e2e/operator.spec.mjs`

### OPP-007 — prior evidence

`src/core/features/opportunities/repository.ts`; `src/core/features/workbench/repository.ts`; `tests/core/signals-outreach.test.ts`

### OPP-008 — prior evidence

`src/core/features/opportunities/repository.ts`; `src/core/features/workbench/repository.ts`; `tests/core/signals-outreach.test.ts`

### OPP-009 — prior evidence

`migrations/core/0039_sales_pipelines.sql`; `src/core/features/pipelines/`; `tests/core/records-search.test.ts`; `tests/evidence/contract/OPP-009/`

### ACTION-001 — prior evidence

`src/core/features/assistance/provider.ts`; `src/core/features/drafts/service.ts`; `tests/core/assistance.test.ts`; `tests/core/signals-outreach.test.ts`

### ACTION-002 — prior evidence

`src/core/features/assistance/provider.ts`; `src/core/features/drafts/service.ts`; `tests/core/assistance.test.ts`; `src/core/features/workbench/action-repository.ts`; `tests/core/signals-outreach.test.ts`

### ACTION-003 — prior evidence

`src/core/features/assistance/provider.ts`; `src/core/features/drafts/service.ts`; `tests/core/assistance.test.ts`

### ACTION-004 — prior evidence

`src/core/features/drafts/service.ts`; `tests/e2e/operator.spec.mjs`

### ACTION-005 — prior evidence

`src/core/features/drafts/service.ts`; `tests/e2e/stale-review.spec.mjs`; `tests/core/capture-boundaries.test.ts`

### OUT-001 — prior evidence

`src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts`; `tests/core/source-onboarding.test.ts`; `tests/rer/onboarding.test.mjs`

### OUT-002 — prior evidence

`src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts`

### OUT-003 — prior evidence

`src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts`; `src/core/features/workbench/routes.ts`

### OUT-004 — prior evidence

`src/core/features/outreach/reply-matching.ts`; `tests/core/launch-reply-authority.test.ts`; `tests/core/launch-reply-sender.test.ts`

### OUT-005 — prior evidence

`src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts`

### OUT-006 — prior evidence

`src/core/features/outreach/service.ts`; `tests/core/outreach-limits.test.ts`; `tests/core/signals-outreach.test.ts`

### OUT-007 — prior evidence

`src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts`

### OUT-008 — prior evidence

`src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts`

### OUT-009 — prior evidence

`src/core/features/outreach/scheduler.ts`; `tests/core/outreach-limits.test.ts`

### OUT-010 — prior evidence

`src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts`; `tests/core/outreach-limits.test.ts`

### OUT-011 — prior evidence

`src/core/features/outreach/service.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/signals-outreach.test.ts`; `src/core/platform/outbound-mail.ts`

### OUT-012 — prior evidence

`tests/core/outbound-boundaries.test.ts`; `tests/core/outreach-limits.test.ts`

### AI-001 — prior evidence

`src/core/features/assistance/provider.ts`; `tests/core/assistance.test.ts`

### AI-002 — prior evidence

`src/core/features/assistance/provider.ts`; `tests/core/assistance.test.ts`

### AI-003 — prior evidence

`src/core/features/assistance/provider.ts`; `tests/core/assistance.test.ts`

### AI-004 — prior evidence

`src/core/features/assistance/provider.ts`; `tests/core/assistance.test.ts`

### BRIEF-001 — prior evidence

`src/core/features/today/brief.ts`; `src/core/features/today/promises.ts`; `tests/core/today-brief.test.ts`

### BRIEF-002 — prior evidence

`src/core/features/today/brief.ts`; `src/core/features/today/promises.ts`; `tests/core/today-brief.test.ts`

### BRIEF-003 — prior evidence

`src/core/features/today/brief.ts`; `src/core/features/today/promises.ts`; `tests/core/today-brief.test.ts`

### BRIEF-004 — prior evidence

`src/core/features/today/brief.ts`; `src/core/features/today/promises.ts`; `tests/core/today-brief.test.ts`

### BRIEF-005 — prior evidence

`src/core/features/today/brief.ts`; `tests/delegation/brief-handoff.test.ts`

### NOTIFY-001 — prior evidence

`src/core/features/notifications/routes.ts`; `tests/core/assistance.test.ts`; `tests/e2e/zz-notifications.spec.mjs`

### NOTIFY-002 — prior evidence

`src/core/features/notifications/routes.ts`; `tests/core/assistance.test.ts`; `tests/e2e/zz-notifications.spec.mjs`

### PUBLIC-001 — prior evidence

`src/base/lobby.ts`; `tests/e2e/baseline.spec.mjs`

### PUBLIC-002 — prior evidence

`src/demo.ts`; `tests/core/public-demo.test.ts`

### PUBLIC-003 — prior evidence

`src/base/lobby.ts`; `tests/e2e/baseline.spec.mjs`

### PUBLIC-004 — prior evidence

`src/core/features/identity/index.ts`; `tests/core/identity.test.ts`; `tests/core/prior-auth-upgrade.test.ts`

### DATA-001 — prior evidence

`src/core/features/records/archive-export.ts`; `src/core/features/records/archive-import.ts`; `tests/core/archive-transfer.test.ts`; `newtests/t096/archive-import-recovery.test.ts`; `src/core/shared/archive-identity.ts`

### DATA-002 — prior evidence

`src/core/features/records/data.ts`; `tests/core/contact-erasure.test.ts`; `tests/core/crm-import-erasure.test.ts`

### DELEGATE-001 — prior evidence

`src/core/features/delegation/protocol.ts`; `tests/delegation/authority-regressions.test.ts`; `tests/delegation/archive-regression.test.ts`

### TEAM-005 — prior evidence

`src/core/features/records/entry-privacy.ts`; `src/core/features/records/shared-entries.ts`; `src/core/features/notifications/collaborator.ts`; `newtests/t096/collaborator-lifecycle.test.ts` — TEAM-001 private-entry extension in `newtests/t096/private-entries-proof.ts`; `tests/delegation-browser/records-layout.test.ts` — private-entry journey

### RECORD-014 — prior evidence

`src/core/features/records/typed-fields.ts`; `src/core/features/records/typed-field-history.ts`; `src/core/features/operator/ui/typed-field-settings.tsx`; `src/core/features/operator/ui/typed-field-history.tsx`; `tests/core/records-complete.test.ts` — “RECORD-014 typed fields validate edits and preserve paged archived definition meaning through public history and export” in `tests/support/typed-fields-proof.ts`; `newtests/t096/forms-native.test.ts` — existing mapped capture with typed definitions; `tests/delegation-browser/records-layout.test.ts` — existing emitted Worker record/NOW registration, extended by typedFieldsJourney in `tests/delegation-browser/typed-fields-journey.mjs` for rename, archive and earlier definition meaning at 1440/390

### RECORD-015 — prior evidence

`src/core/features/relationships/`; `src/core/features/operator/ui/buying-context.tsx`; `tests/core/records-search.test.ts`; `tests/evidence/contract/RECORD-015/`

### RECORD-016 — prior evidence

`src/core/features/ownership/`; `migrations/core/0054_record_ownership.sql`; `tests/core/records-search.test.ts` — “RECORD-016 reviewed owners and guarded bulk undo”; `tests/support/record-ownership.ts`; `newtests/t096/forward-upgrade.test.ts`; `newtests/t096/ownership-upgrade.ts`; `newtests/t096/browser-ownership.ts`

### RECORD-017 — prior evidence

`src/core/features/records/mentions.ts`; `src/core/features/records/manual.ts`; `src/core/features/access/grant-entries.ts`; `src/core/features/notifications/collaborator.ts`; `src/core/features/records/shared-entries.ts`; `src/core/features/access/shared-entries.tsx`; `src/core/features/operator/ui/mention-field.tsx`; `tests/core/today-brief.test.ts` — “BRIEF-004 RECORD-010 RECORD-017 OUT-001 a booked meeting gets a cited plan with unresolved attendees shown, notes saved as one editable note, and plan lines become next actions without sending anything; a mention notifies once, asks to share the deal with its notes, calls and meetings before notifying a collaborator, who then reads only their own mention and opens the entry on Shared records until the grant is revoked; it withdraws on delete and never reaches AI or a customer”; `tests/evidence/contract/RECORD-017/`

### RECORD-018 — prior evidence



### MIGRATE-001 — prior evidence

`src/core/features/imports/contracts.ts`; `tests/core/crm-import.test.ts`; `tests/e2e/imports.spec.mjs`

### MIGRATE-002 — prior evidence

`src/core/features/imports/contracts.ts`; `tests/core/crm-import.test.ts`

### MIGRATE-003 — prior evidence



### CAPTURE-010 — prior evidence

`src/core/features/capture/providers/`; `src/core/features/capture/mail-association.ts`; `src/core/features/capture/mail-rule.ts`; `src/core/features/capture/deal-links.ts`; `migrations/core/0057_capture_mail_rule.sql`; `tests/core/capture-mail-rules.test.ts`; `tests/core/capture-providers.test.ts`; `tests/support/capture-rule-custody.ts`; `newtests/t096/forward-upgrade.test.ts`; `newtests/t096/browser-capture-rule.ts`; `tests/core/capture-mail-rules.test.ts` — “CAPTURE-010 workspace mail rules and one-action corrections preserve CAPTURE-006 selected scope, crash replay, incremental reads and unknown-mail exclusion” (Verify core-0); `newtests/t096/browser-capture-rule.ts` via `newtests/t096/browser-journeys.test.ts` (Verify fold-domain-0), 1440/390 closed unrelated deal moves

### CAPTURE-011 — prior evidence

`src/core/features/capture/providers/writeback.ts`; `src/core/features/capture/providers/writeback-reconcile.ts`; `tests/core/capture-providers.test.ts` — “CAPTURE-006 provider deletion respects occurrence and erasure; CAPTURE-011 read-only and writeback consent request and store distinct scopes” (shard core-4), extended in `tests/support/calendar-writeback.ts`; `tests/delegation-browser/records-layout.test.ts` — calendar journey

### CAPTURE-012 — prior evidence

`src/core/features/capture/intake.ts`; `src/core/features/capture/routes.ts`; `src/core/features/capture/sources.ts`; `tests/core/today-brief.test.ts`

### FORM-001 — prior evidence

`src/core/features/forms/`; `src/core/features/forms/field-values.ts`; `src/core/features/forms/embed-code.ts`; `migrations/core/0055_form_assignment.sql`; `src/core/features/capture/proposals.ts`; `newtests/t096/forms-native.test.ts`; `newtests/t096/forms-mapped-journey.ts`; `newtests/t096/forms-mapped-custody.ts`; `newtests/t096/browser-form-mapping.ts`

### OUT-013 — prior evidence



### OUT-014 — prior evidence

`src/core/features/drafts/`; `src/core/features/outreach/approval-repository.ts`; `src/core/features/outreach/service.ts`; `migrations/core/0050_message_library.sql`; `tests/core/signals-outreach.test.ts` — “OUT-014 missing merge fields block; template revisions never rewrite approved content”; `tests/core/onboarding-archive.test.ts`; `newtests/t096/forward-upgrade.test.ts`

### OUT-015 — prior evidence

`tests/core/launch-reply-authority.test.ts` — “OUT-015 automatic/foreign replies never stop follow-up; inferred reports and untracked opens stay distinct”; `tests/core/signals-outreach.test.ts`; `src/core/features/outreach/provider-replies.ts`; `src/core/features/operator/ui/mail-evidence.tsx`

### OUT-016 — prior evidence



### OUT-017 — prior evidence

`src/core/features/outreach/`; `src/core/features/assistance/record-routes.ts`; `src/core/features/assistance/record-preview.ts`; `migrations/core/0056_record_mail.sql`; `migrations/core/0066_record_mail_completion.sql`; `src/core/features/operator/ui/record-mail.tsx`; `src/core/features/operator/ui/unlinked-replies.tsx`; `src/core/features/settings/removal-handover.ts`; `src/core/features/operator/ui/operator-removal-review.tsx`; `tests/core/signals-outreach.test.ts` — “OUT-017 record mail preserves exact approval”; `tests/support/record-mail.ts`; `tests/support/record-mail-ai.ts`; `tests/support/record-mail-held-replies.ts`; `tests/support/record-mail-handover.ts`; `tests/support/record-mail-custody.ts`; `tests/core/operator-erasure.test.ts`; `newtests/t096/forward-upgrade.test.ts`; `tests/support/record-mail-upgrade.ts`; `newtests/t096/browser-record-mail.ts`

### OUT-018 — prior evidence

`tests/core/outreach-limits.test.ts` — “OUT-010 OUT-018 one user's volume never consumes another's budget and every deferral names its limit”; `src/core/features/outreach/sending-limits.ts`; `src/core/features/outreach/service.ts`; `src/core/features/outreach/approval-repository.ts`; `src/core/features/operator/ui/sending-capacity.tsx`; `tests/evidence/contract/OUT-018/`

### OUT-019 — prior evidence



### OUT-020 — prior evidence

`src/core/features/outreach/opt-out.ts`; `src/core/platform/outbound-mail.ts`; `src/core/platform/managed-outbound-mail.ts`; `src/core/features/operator/ui/opt-out-settings.tsx`; `src/core/features/operator/ui/draft-opt-out.tsx`; `tests/core/outbound-boundaries.test.ts` — “OUT-020 managed opt-out is approval-bound, suppresses only its recipient and stops replayed dispatch”; `tests/evidence/contract/OUT-020/`

### TASK-001 — prior evidence

`src/core/features/tasks/`; `tests/core/today-brief.test.ts`; `tests/evidence/contract/TASK-001/`

### NOTIFY-003 — prior evidence



### SEQUENCE-001 — prior evidence

`src/core/features/outreach/scheduler.ts`; `src/core/features/drafts/service.ts`; `tests/core/outreach-limits.test.ts`

### SEQUENCE-002 — prior evidence

`tests/core/signals-outreach.test.ts` — “OUT-007 OUT-009 SEQUENCE-002 stage move, close and genuine reply end scheduled follow-up atomically; automatic reply and open report do not”; `src/core/features/pipelines/movement.ts`; `src/core/features/records/repository.ts`; `src/core/features/outreach/follow-up-outcomes.ts`; `src/core/features/operator/ui/follow-up-outcomes.tsx`; `tests/evidence/contract/SEQUENCE-002/`

### SEQUENCE-003 — prior evidence



### AUTO-001 — prior evidence

`src/core/features/capture/proposals.ts`; `src/core/features/delegation/effects.ts`; `tests/core/capture-review.test.ts`

### AUTO-002 — prior evidence



### CALL-001 — prior evidence

`src/core/features/calls/`; `tests/core/today-brief.test.ts` — CALL-001 owner-managed dialing in `tests/support/twilio-calls.ts`; `tests/delegation-browser/records-layout.test.ts` — calling journey; `newtests/t096/collaborator-lifecycle.test.ts` — CLI credential exclusion; Twilio test-credential application receipt (sd-orbit-hk1, 26 October 2026)

### CALL-002 — prior evidence

`src/core/features/records/manual.ts`; `src/core/features/capture/proposals.ts`; `tests/core/capture-review.test.ts`

### REPORT-001 — prior evidence

`src/core/features/analytics/sales-report.ts`; `src/core/features/analytics/sales-population.ts`; `src/core/features/analytics/sales-measures.ts`; `src/core/features/analytics/sales-access.ts`; `src/core/features/analytics/report-shares.ts`; `src/core/features/analytics/native-sources.ts`; `migrations/core/0052_report_shares.sql`; `newtests/t096/report-disclosure.test.ts` — “REPORT-002 a manager’s Tile board composes viewer-fenced reports and exports; REPORT-001 a US monthly two-pipeline report reconciles won/lost/open deals, reasons and rep activities by drill-through, discloses its basis, and leaks nothing after revocation or late evidence”; `newtests/t096/browser-sales-report.ts`; `newtests/t096/sales-report-archive.ts`

### REPORT-002 — prior evidence

`src/core/features/dashboards/`; `migrations/core/0053_dashboards.sql`; `newtests/t096/report-disclosure.test.ts`; `newtests/t096/dashboard-access-proof.ts`; `newtests/t096/dashboard-archive.ts`; `newtests/t096/forward-upgrade.test.ts`; `tests/core/source-onboarding.test.ts`; `src/core/features/dashboards/read-fences.ts`; `newtests/t096/dashboard-backend-proof.ts` through the existing period-boundary registration — workspace-day forecast filters, missing-field disclosures, named edits without amount authority, cadence/DST/restart definitions and mid-export data/access/source changes. Backend proof does not accept the UI or discharge the team-role, email/export or provider gaps.

### FORECAST-001 — prior evidence

`src/core/features/forecast/`; `migrations/core/0048_forecasts.sql`; `newtests/t096/browser-journeys.test.ts` — “FORECAST-001 USD weighted value, override, quotas and recurring schedules preserve prior snapshots”; `newtests/t096/forward-upgrade.test.ts`

### QUOTE-001 — prior evidence



### INTEGRATE-001 — prior evidence

`src/core/features/ingestion/booking-webhooks.ts`; `src/core/features/ingestion/calendly-setup.ts`; `tests/core/source-onboarding.test.ts`

### INTEGRATE-002 — prior evidence



### INTEGRATE-003 — prior evidence



### INTEGRATE-004 — prior evidence



### INTEGRATE-005 — prior evidence

`src/core/features/slack/`; `migrations/core/0051_slack_notices.sql`; extended INTEGRATE-005 / BOUNDARY-001 public HTTP case in `tests/core/source-onboarding.test.ts`; `tests/support/slack-notices-proof.ts`; `tests/support/slack-actions-proof.ts`; `tests/support/slack-archive-proof.ts`

### INTEGRATE-006 — prior evidence



### INTEGRATE-007 — prior evidence

`src/core/features/marketing/`; `src/core/features/settings/connected-products.ts`; `src/core/features/operator/ui/mailchimp-settings.tsx`; `src/core/features/operator/ui/mailchimp-preview.tsx`; `tests/core/launch-suppression.test.ts` — “INTEGRATE-007 Mailchimp receives only consented contacts, its unsubscribes stop Orbit outreach and no replay re-subscribes; RECORD-012 DATA-001 manual, source and provider stops preserve anonymous suppression through export and restore” (first Acceptance sentence: a preview of subscribed, unknown and stopped contacts, where a consent attempt without its confirmation, source or basis is refused and leaves the contact unknown and a withdrawn consent is a stop; only the consented subset is sent, by PUT with status_if_new and never status, with only the selected fields and ORBITCONS equal to the recorded source and basis, cut to 255 characters, which the Mailchimp member stores; a consent change sends exactly one new PUT carrying the new value; an unchanged re-sync makes no provider request and keeps one member per subscriber hash; Orbit unsubscribes the Mailchimp member by PATCH both for a Do not contact edit on a subscribed member and for a Mailchimp unsubscribe webhook that arrives while the member is still subscribed, and three later syncs, including after a replayed and a late subscribe, keep it unsubscribed with no PUT; Mailchimp unsubscribe and cleaned webhooks become the existing do-not-contact stop with source mailchimp; replays change nothing; one-to-one outreach stays refused; no unknown, withdrawn, Do not contact, unsubscribed, cleaned or anonymously suppressed re-created address ever gets a PUT or subscribing write; erasure through DELETE /api/v1/records/contact/:id sends Mailchimp’s permanent delete for each linked member, tracked apart from the erasure with its outcome in Settings: deleted on 204, failed with its reason on a refusal and sent again only on the owner’s confirmed retry, uncertain without an answer and retried by Orbit’s processor on the next change, where a 404 for a member of an audience Mailchimp still holds is a verified deletion; none for a contact Mailchimp never held; the stored member IDs are gone once Mailchimp confirms; archives carry no key or webhook token; a restored pending deletion waits while Mailchimp is not connected, is held after reconnecting until the owner confirms and is then deleted; restore and disconnect read unresolved setup); `tests/core/source-onboarding.test.ts` — the existing BOUNDARY-001 walk case “REPORT-002 explicitly enabled Slack schedules respect DST, hold uncertainty and never resume; email stays paused; INTEGRATE-005 Slack notices carry only allowed fields, replay once, withhold private data and refuse unmapped, foreign and replayed actions; BOUNDARY-001 current USD sales journey respects product boundaries and exposes unresolved provider setup; SIGNAL-001 SIGNAL-009 OPP-004 OPP-007 OUT-001 source onboarding authenticates inert connection tests, ranks real evidence and preserves customer reply through reviewed send” (second sentence: the walk’s consented US buyer previews as subscribed with source and basis, alone joins the audience and carries exactly that consent in ORBITCONS; Connected products links the audience in Mailchimp, names Mailchimp’s campaign ownership and shows a disconnected account as unresolved setup); held-key live run `tests/evidence/contract/INTEGRATE-007/mailchimp-live-2026-10-27.json` on the Worker built from commit 4e174284f78e3be6dae040a423290648cd1aae60 with a clean tree, at a TLS loopback origin (Mailchimp again refused a disposable audience with 403, and read-only checks found no automation or journey, so four synthetic members used the existing audience: three consented members were created by PUT with status_if_new only, each storing its exact recorded consent in ORBITCONS, and the contact without consent was never created; a Do not contact edit made Orbit PATCH that member to unsubscribed; Mailchimp's real unsubscribe webhook through a quick tunnel stopped the third contact, and the next two handoffs made no PUT and left it unsubscribed; erasing the first contact through the public door sent Orbit's own permanent delete (204, read back 404) and Settings showed it deleted; a contact erased while Mailchimp was disconnected waited with no provider request, was held after reconnecting and was deleted on the owner's confirmation (204, read back 404); the remaining member, the webhook and the consent field were deleted and read back, and the audience kept its one member)

### INTEGRATE-008 — prior evidence



### ENRICH-001 — prior evidence

`src/core/features/capture/intake.ts`; `src/core/features/capture/proposals.ts`; `tests/core/capture-review.test.ts`

### API-001 — prior evidence

`src/core/features/ingestion/routes.ts`; `src/core/features/delegation/protocol.ts`; `tests/core/source-onboarding.test.ts`; `tests/delegation/authority-regressions.test.ts`; `src/core/features/api/credentials.ts`; `src/core/features/api/routes.ts`; `migrations/core/0065_api_credentials.sql`; `tests/support/api-credentials-proof.ts`; `tests/delegation/authority-regressions.test.ts` — “API-001 native credential lifecycle and delegation D1 reject ambient cookies, scope escalation, expiration, disable and revocation on every read and write”; `tests/core/archive-transfer.test.ts` — “API-001 credential custody and DATA-002 contact erasure invalidate exports, downloads and restore copies and fences a snapshot created during discovery”; `tests/core/onboarding-archive.test.ts` — “API-001 credentials stay local while DATA-001 local archive restores records and keeps the hosted owner able to sign in by mail without reviving sessions”; `tests/core/operator-erasure.test.ts` — “OUT-017 BASE-DATA-003 operator erasure redacts only the erased operator's own whole name and mailbox; another person's text never changes”; `newtests/t096/forward-upgrade.test.ts` — “API-001 credential storage and RECORD-016 ownership and accepted main and released v0.3.0 advance with every native value, custom DDL, live identity and pre-forecast archive schema intact”; `tests/core/contact-erasure.test.ts` — “DATA-002 RECORD-013 erasing one contact preserves distinct same-name customer history and AI accounting (opportunity deleted first: false)”; `tests/core/contact-erasure.test.ts` — “DATA-002 RECORD-013 erasing one contact preserves distinct same-name customer history and AI accounting (opportunity deleted first: true)”. Native administration issues a named credential with explicit principal, deal operations, records, fields and bounded expiry; path and query refusals, rotation, stale and revoked reviews, expired rotation, current principal and session races, hidden verifiers, audit without secrets, archive exclusion and contact and operator erasure are asserted. Standalone credential requests through /api/rest/v1/ create, update, read and list only scoped deals without an owner session; the existing authority registration asserts cursor pagination, exact filtering, schema refusals, rate-limit headers and enforcement, idempotent creation, stale-write refusal, operation, field and record denial, immediate rotation and revocation, expiry, and transaction-time credential, principal, installation, restore and record-scope fences. The existing archive custody registration asserts the HTTP read before contact erasure and refusal on its next request, alongside export absence. Outbound subscriptions and the remaining resource surface remain pending.

### MOBILE-001 — prior evidence

`tests/e2e/operator.spec.mjs`; `tests/delegation-browser/viewport.test.ts`; `newtests/t096/report-disclosure.test.ts`

### DATA-003 — prior evidence

`tests/core/capture-data.test.ts` — “DATA-003 current sales capabilities round-trip without authority and erase across public reads”; `tests/support/current-sales-data.ts`; `tests/support/current-sales-archive.ts`; `tests/support/current-sales-local.ts`; `scripts/installer/portability-policy.mjs`; `newtests/t096/forms-native.test.ts`; `tests/core/crm-import-erasure.test.ts`

### OPS-001 — prior evidence

`src/core/features/identity/accounts.ts`; `src/core/features/identity/domain-policy.ts`; `src/core/features/identity/store.ts`; `tests/core/provider-redirects.test.ts` — “OPS-001 required domains deny magic-link and recovery sessions while selected OIDC, owner recovery and unrestricted email remain admitted” (shard core-3), with a local signed OIDC issuer in `tests/support/sign-in-domains.ts`; `tests/delegation-browser/records-layout.test.ts` — policy and refusal screens

### AGENT-001 — prior evidence

`src/core/features/capture/intake.ts`; `src/core/features/capture/proposals.ts`; `tests/core/capture-review.test.ts`; `tests/delegation/brief-handoff.test.ts`

### AGENT-002 — prior evidence

`tests/core/today-brief.test.ts` — “AGENT-002 absent decision-maker and conflicting recorded commitments yield cited risks, dismissal and reviewed tasks”; `tests/core/launch-reply-authority.test.ts`; `src/core/features/risks/`; `src/core/features/operator/ui/deal-risks.tsx`; `src/core/features/operator/ui/deal-risk-finding.tsx`; `src/core/features/today/promises.ts`; `tests/evidence/contract/AGENT-002/`

### AGENT-003 — prior evidence

`src/core/features/today/promises.ts`; `src/core/features/today/plan-actions.ts`; `src/core/features/outreach/scheduler.ts`; `tests/core/today-brief.test.ts`; `tests/core/signals-outreach.test.ts`

### AGENT-004 — prior evidence

`src/core/features/assistance/provider.ts`; `src/core/features/delegation/protocol.ts`; `tests/core/assistance.test.ts`; `tests/delegation/authority-regressions.test.ts`

### BOUNDARY-001 — prior evidence

`tests/core/source-onboarding.test.ts` — “REPORT-002 explicitly enabled Slack schedules respect DST, hold uncertainty and never resume; email stays paused; INTEGRATE-005 Slack notices carry only allowed fields, replay once, withhold private data and refuse unmapped, foreign and replayed actions; BOUNDARY-001 current USD sales journey respects product boundaries and exposes unresolved provider setup”; `src/core/features/settings/connected-products.ts`; `src/core/features/operator/ui/connected-products.tsx`; `src/core/features/ingestion/booking-webhooks.ts`; `tests/core/signals-outreach.test.ts`; `tests/support/sales-tasks.ts`; `tests/evidence/contract/BOUNDARY-001/`

### Prior claim-boundary record

# Orbit claims

## Forecast claims

FORECAST-001 covers reviewed USD forecasts on current deals. The installation owner administers stage probabilities and categories, deal overrides, one-time and recurring schedule lines, and monthly or quarterly per-rep quotas. Current full operators can read; collaborators cannot. The [contract](../CONTRACT.md) and [acceptance](../ACCEPTANCE.md) retain TEAM-005’s real team membership, team access and team quota comparison, and QUOTE-001’s product/quote-line linkage and schedule comparison. Current deal schedules do not wait for those clauses.

Reports separates open unweighted value, amount × reviewed probability, forecast categories, closed-won bookings, one-time/recurring scheduled amounts, MRR, ARR and quota attainment. Engagement score never supplies probability. Dates use UTC calendar days with the end excluded. These are sales forecast measures, never recognized accounting revenue.

Reviews retain actor, reason, time and every prior revision. Saved as-of snapshots retain their original inputs and results after later overrides and wins. Current access is checked on every read; erasure withdraws affected snapshots and review streams in full, preserving unrelated snapshots. Records and local archives carry the forecast data without sign-in authority.

The existing browser journey “FORECAST-001 USD weighted value, override, quotas and recurring schedules preserve prior snapshots” exercises the USD 15,000 example, an override, quotas, schedules, a win, missing/stale inputs, refused access, archive round trips and erasure. Its forecast, override and history screenshots (FORECAST-001) are kept in Git history Released v0.3.0 row preservation is exercised in the existing forward-upgrade case. No tests were added to the 200-flow budget, and these claims do not establish completion of the remaining CRM target clauses.

## Opt-out claims

This supplement records the OUT-020 claim boundary; the complete inventory remains [CONTRACT.md](../CONTRACT.md#status) and the journeys remain [ACCEPTANCE.md](../ACCEPTANCE.md). It adds no homepage claim.

| Claim | Clause and evidence boundary |
| --- | --- |
| Opt-out settings and per-message choices preserve the state approved for each unsent message. | OUT-020 retains audited type settings, new-installation/upgrade defaults, permitted removal and addition, stale review and approved-unsent counts. |
| Single-recipient managed mail may carry an installation-origin opt-out capability. | Authorized by ct on 20 October 2026 at 07:15Z. Approval binds the opaque message/recipient capability; the visible footer and both list headers use it at `AUTH_ORIGIN`. GET confirms without mutation; plain-button and RFC 8058 POST are idempotent and suppress only the bound contact while atomically canceling that contact's scheduled outbound work. No identity enumeration; erasure invalidates; otherwise no expiry. The HTTP/relay-edge test and built-Worker journey passed at 1440/390, so OUT-020 is DONE for this path plus the named inheritors. |
| Managed transport preserves prior approvals. | Older SendGrid and pre-setting opt-out-on approvals stay on after a switch; explicit removed/off approvals stay off; a historical `transport` marking retains refusal. |
| Additional execution paths retain named obligations. | OUT-019 carries multi-recipient/unattributed requests; SEQUENCE-001/003 and AUTO-001 carry their settings, execution and stops; OUT-013 carries mailbox reuse. They are not claimed complete by this supplement. |

Proof: `tests/core/outbound-boundaries.test.ts` — “OUT-020 managed opt-out is approval-bound, suppresses only its recipient and stops replayed dispatch”; screenshots `tests/evidence/contract/OUT-020/`. The HTTP/relay-edge test and screenshots were exercised on 20 October 2026. Records and CLI restores carry capabilities, and the released v0.3.0 additive upgrade kept all 125 existing rows across 203 tables unchanged. A passing relay-edge test establishes submitted bytes and local behavior, not live relay delivery.

Source provenance: `e28c7c16fe14b3523b0bb035f84e5a771911a7d1` (20 October 2026). The existing 200-case cap is unchanged.

## Sales-content claim boundary

OUT-014 covers permission-controlled templates, snippets and signatures with a reviewed fixed list of contact/company/deal merge fields. Current full operators may read and use workspace-shared entries and create and edit their own private entries. Only the installation owner may create or edit workspace-shared entries. Collaborators are refused library reads, authoring, sharing and application. The installation owner acts as administrator until TEAM-005 supplies real teams and restricted sharing. Sharing content never grants record or field access.

Missing or stale merge values block approval and sending until a fresh render is reviewed. Review includes the exact rendered recipient, subject, body, signature and OUT-020 opt-out state. Approval retains an immutable rendered-byte snapshot and content hash; a later template, snippet or signature revision cannot rewrite approved content. OUT-001's dispatch revision and staleness fences still apply.

RECORD-018 inherits authorized/versioned attachment selection, size/type limits, explicit access/size failures, exact preview before approval and before files ship, the sent-version record on recipients' records, and acceptance sending an authorized attachment and refusing a forbidden one. TEAM-005 inherits real team membership, restricted sharing and role/record/field checks. SEQUENCE-001 and SEQUENCE-003 each inherit template expansion, per-recipient/per-step rendered review, immutable approved snapshots and approval hashing with missing/stale merge-field blocks.

Implementation source `94f7f436624918937fa5a422d379ababf9349e88` (20 October 2026) classifies OUT-014 as DONE. The existing `tests/core/signals-outreach.test.ts` journey “OUT-014 missing merge fields block; template revisions never rewrite approved content” covers the public HTTP path and exact dispatch bytes; the extended file passed 16/16. Migration `migrations/core/0050_message_library.sql`, Records/CLI archive round trips, released v0.3.0 and previous-main row preservation, erasure tests and typecheck passed. Library, rendered review, missing/stale values and the approved snapshot after a library revision were exercised and inspected at 1440/390; screenshots (OUT-014) are kept in Git history Counts move from 90 done / 22 partial / 19 missing to 91 / 22 / 18, with the 200-flow test inventory unchanged. This adds no homepage claim and establishes no live mailbox delivery.

CI follow-up: the prior-capture upgrade retains every original column/value and checks the new defaults. Both existing native onboarding journeys passed at 1440/390, asserting accepted approval responses and exact saved recipient/subject/body before and after reload for direct and managed mail. The former transient-status checks were replaced; no case was added, deleted or weakened.


## Slack sales notices

INTEGRATE-005 implements encrypted installation-local Slack setup, bot-member workspace-internal channel selection, per-channel event choices, audited Slack team/enterprise/app/user-to-operator mappings and fixed-field sales notices. The installation owner administers it until TEAM-005 supplies real administrator/team channel and audience rules. Messages include only event kind, deal/company display name, stage from/to, owner display name, due date, task type/priority and a token-free Orbit link requiring sign-in. Person names and restricted record details are withheld; generic private notices carry only event kind and link. Notes, calls, handoff text, free-text task titles, contact details and amounts never enter a notice.

Signed inbound actions acknowledge or create an internal task under the mapped active operator. Unmapped/revoked/removed identities, foreign teams/channels/messages, stale/unsigned requests and replays are refused. Slack actions never approve, edit or send customer mail. Durable per-event/per-channel delivery states expose rate limits, unaccepted failures and uncertainty; an uncertain submission is held for human inspection, never blindly resent. Disconnect/revocation appears as unresolved setup while manual work remains available. Archives carry configuration, mappings and history without bot tokens, signing secrets or unconsumed action capabilities. Restore requires fresh route/mapping confirmation. Underlying record erasure redacts stored notice content and issues tracked chat.delete requests.

Existing BOUNDARY-001 steps carry internal booking, call/meeting, accepted handoff and won-deal notices. QUOTE-001 inherits the signed-quote notice, INTEGRATE-003 the billing notice and INTEGRATE-008 the Buoy-handoff notice. The clause shipping last retains the full BOUNDARY-001 buyer journey; this change adds no homepage claim.

The one existing BOUNDARY/source-onboarding case is extended and retitled “INTEGRATE-005 Slack notices carry only allowed fields, replay once, withhold private data and refuse unmapped, foreign and replayed actions”. No case was added or deleted; the budget remains 198 cases plus two qualification flows, total 200. The final recorded live run covers two real bot messages, authenticated links, replay, public erasure with two tracked chat.delete successes, empty channel readback and independent repeat deletes returning message_not_found. The earlier two posts were also deleted; four were posted in total. Ct’s 19:12Z ruling permits an omitted is_frozen flag alone to mean false; the observed shape is retained as a recorded run. Every other missing safety flag and malformed/frozen/shared/archived metadata remains refused. Signature/identity/refusal, rate/failure/timeout, private data, archive and erasure proof uses the fake Slack network edge. Additional rendered error-state screenshots use test-only data in the real emitted Worker. No live Slack-originated click is claimed; the app-console step remains in OWNER-STEPS.md.

Ct answered at 18:20Z on 20 October 2026, approving all three questions with conditions: complete tenant/app/user identity binding, audited definition-only mappings, generic private notices, single-use actions, channel safety-event suspension, tracked chat.delete and named inheritance. Native fixture and real adapter acceptance determine implementation status; live-provider and hosted tiers remain separately reported.

Implementation source `5b296b65c14b895d2728abcc1ff802be825d9c08` (21 October 2026) moves INTEGRATE-005 from missing to done: 91/22/18 becomes 92 done / 22 partial / 17 missing. Ct’s sole omitted-is_frozen ruling is applied; all other missing or malformed safety flags remain refused. Migration 0051 preserves released v0.3.0 and accepted-main rows. No homepage surface or claim changed.

CI follow-up preserves all assertions and the archive browser’s 90-second restore deadline. The historical onboarding fixture now removes post-generation Slack tables before constructing pre-library inventories. The native restore engine skips empty clear positions within its existing table-step budget while retaining each nonempty clear, full schema/capacity fences and rollback. Onboarding archive (1/1), archive transfer/erasure (4/4), the revised Slack case (1/1), typecheck and the unchanged archive browser journey (1/1) passed; its 1440/390 end states are retained. Literal evidence references name the three existing support files. No case was added or removed.

## Sales reports

REPORT-001 covers a built-in sales report suite over Orbit's native records: open pipeline value and count by pipeline, stage and owner; won and lost reasons from the recorded close reason; closed-won revenue in the workspace currency; stage-to-stage conversion from recorded stage movement, and win rate as won ÷ (won + lost); stage age and sales cycle; rep activities (notes, logged calls and meetings, reviewed sent messages) by author; task completion by assignee with overdue tasks shown separately; meetings booked through signed booking intake; and follow-up outcomes of reviewed scheduled messages. Each is a saved, versioned definition that an operator opens, filters by pipeline and rep, groups and saves. Months are local calendar months in the workspace timezone.

Every preview, saved result, history entry and export discloses its period, timezone and month boundaries, definitions, source fields, currency, missing data, access and freshness. Every total, group, reason and month opens the exact deals, stage moves, activities, messages, tasks or bookings it counts, and they reconcile to the figure shown. Figures use only the records and fields the viewer may read now: a hidden amount is never summed, a hidden row is never counted or labelled, and a revoked grant changes the reopened report and its export on the next request. Follow-up outcomes count delivered messages, genuine replies, meetings, stage advances and wins separately. Reported opens are inferred and never count as success; automatic replies never count as replies.

A report is private, shared with named operators or shared with the workspace. Sharing never grants record access, and the installation owner administers sharing until TEAM-005. Until roles exist every full operator reads every record and a collaborator sees only their grants. Saved results keep their definition and rows; evidence recorded later appears beside them as late-arriving, and recomputing creates a separate result. Records and local CLI archives carry definitions, shares and results without authority, and erasing a contact, company or deal that a saved result names withdraws that result in full.

SEQUENCE-001 inherits enrollment-level sequence reply reports, TEAM-005 manager team scope, team sharing and restricted-seller totals, RECORD-016 owner grouping with "Unassigned", CALL-001 provider call activity, and REPORT-002 dashboard composition. None of them is claimed complete here.

The existing report-disclosure case is extended and retitled “REPORT-001 a US monthly two-pipeline report reconciles won/lost/open deals, reasons and rep activities by drill-through, discloses its basis, and leaks nothing after revocation or late evidence”; all of its earlier custom-report assertions are kept. Its screens (REPORT-001) are kept in Git history Implementation source `6e9a079a814e5312458f9a1834a61df4d6be6568` (21 October 2026) moves REPORT-001 from partial to done: 92 done / 22 partial / 17 missing becomes 93 / 21 / 17. Migration 0052 adds only the report-sharing table and keeps every released v0.3.0 row. The 200-flow test inventory is unchanged, and no homepage surface or claim changed.

CI follow-up: the first branch Verify (39569731861) found the deployment spec without migration 0052, now republished from the build, and an axe contrast finding sampled while an opened drill figure was mid-way through the shared button colour transition. Drill figures now change state at once; every assertion is kept and no case was added or removed.

## Shared dashboard claim boundary

REPORT-002 is partial. Dashboards compose saved REPORT-001 definitions and FORECAST-001 views in a phone-reflowing grid. Every current viewer calculation, drill, CSV and PDF uses the source engines and current access. Definition sharing gives no record access, and inaccessible sources disclose no name, version, period or figure. Definitions, filters, shares, defaults and schedules are portable without authority; schedules restore paused and erasure withdraws affected saved-result pointers. The built public journey and screenshots are at REPORT-002.

Every saved schedule version starts paused. The installation owner can separately enable its Slack destination for an eligible channel that explicitly chose Dashboard ready. Slack receives only fixed event kind and a token-free authenticated link: no dashboard name, figure, count, PDF, CSV or image. Durable occurrences deduplicate; Retry-After, failed-only retry, uncertainty holds and pre-post safety checks apply. Restore, reconnect and safety suspension require an explicit enable again and replay no old notice. Email stays paused: the managed relay cannot carry attachments and Orbit has no system notification sender. Weekly recipient-rendered email, next-send email revocation and email attempts/retry/uncertainty remain gaps. PDF export supports WinAnsi and refuses unsupported characters. No real provider call or consent was used.

TEAM-005 retains the team filter, team sharing, administrator team default with personal override and restricted sellers. RECORD-016 retains Owner filtering for future owned record types; NOTIFY-003 retains the later dashboard delivery model. Each receiving duty appears in both CONTRACT and ACCEPTANCE. These paragraphs add no homepage or release claim.

## Contact and company owners

RECORD-016 is partial at implementation source `3e97dfcc5d71e74da5e5f81f65fbcd6b130db574` (23 October 2026). Migration 0054 uses separate ownership and history tables, preserving populated released v0.3.0, accepted-main and historical native-0042 installations without removing native columns. The public record route assigns, reassigns and unassigns; one reviewed batch lists individual refusals and supports revision-fenced undo. A 20-contact review with one contact erased before application changes 19 records and records 19 entries; undo restores those 19 prior owners. Grouped in-app notices exclude self-assignment, unchanged owners, replay and undo. Record and retired-owner erasure remove attributed copies; Records and local archives restore history without live review authority.

The existing records/search, forward-upgrade and browser cases are extended and retitled with RECORD-016; none is added or deleted. The inventory stays 198 cases plus two qualification flows, total 200. Typecheck, populated upgrades, authenticated archive/restore and erasure pass; 1440/390 screens cover contact/company assignment, timeline, bulk review/undo and the notification inbox. Counts become 93 done / 23 partial / 15 missing. Import mapping, default views, report grouping/filtering, rules and removal handover remain gaps, with RECORD-014, TEAM-005, NOTIFY-003 and the connected-mailbox/workflow/API clauses carrying their existing named duties. No homepage claim changed and no real provider call or consent was used.

## Mapped form enquiries

FORM-001 remains partial at implementation source `8a91ec3e4730c9957e32276dd3b5debc625c390c`. Reviewed forms admit exact allowlisted HTTPS direct posts with the existing abuse checks and no cookie or tracking script. Contact, company and new-deal native/custom properties map explicitly; populated contact/company differences wait as reviewed proposals. Existing owners stay, and fixed, durable active-user rotation and unassigned rules record their choice. One in-app notice reaches the selected full operator per accepted submission.

Real D1 HTTP journeys cover mapping, review, rotation across restart, inactive members, origin revocation during external verification, consent, replay, Records/local CLI transfer and erasure of quoted mailbox copies in mapped fields. Inspected 1440/390 screens show the builder, hosted form, receipt and owner inbox. The existing four form cases and shared browser registration are extended; the suite remains 200. TEAM-005 teams and queues, RECORD-014 lead/custom-object kinds and NOTIFY-003 email/push remain gaps. No real provider call or consent was used.

Picklist and hidden fields follow the same reviewed revision. A picklist accepts only its published choices; a hidden field carries a fixed value kept in the reviewed definition or one declared query parameter of the hosted page, the embedding page (copied by the generated framed embed) or a direct post. Forged choices, undeclared names and fixed-value overrides are refused without a customer or proposal write, and a changed definition takes effect only after its new revision is reviewed and published. Inspected 1440/390 screens show the builder, hidden-value review, hosted picklist, a hosted receipt and the framed embed; no migration was needed and the suite remains 200.

## Mail from contacts and companies

OUT-017 remains partial. Contacts, explicitly selected company contacts and closed-deal history use the existing reviewed mail path without requiring or creating an open deal. Record AI requests show exact fields, linked customer signals, exchanged mail and instructions before generation through ai.provider.v1. Validated results retain citations in the draft activity and open the unsent editable composer; provider failures produce no fallback content, and generation never approves mail.

The existing held-reply review now attaches to a contact and their primary company or dismisses once with attribution. Automatic mail never becomes a genuine response. Removal review includes open contact promises beside opportunities, tasks and handoffs, requires a receiving full operator or explicit unassignment, and refuses changed work. Revocation, cancellation and handover commit together; historical senders remain attributed, transferred overdue promises appear in the receiver’s Today, and unassigned promises remain visible on their contacts. Migration 0066 adds current ownership while preserving prior columns and values.

The extended existing outreach, operator-erasure, populated-upgrade and built-Worker cases cover these flows with model and mail fakes only at network edges. Inspected 1440/390 screens show the AI preview, contact held review and promise removal review. Registrations remain 198 plus two qualification flows (200/200); statuses remain 93/24/14 of 131 with OUT-017 partial. Remaining gaps are OUT-019 recipients/reply-all, OUT-013 mailbox sends/live replies, RECORD-014 leads, CAPTURE-010 provider threading, SEQUENCE-001/003 and OUT-016 tracking. No real provider acceptance or complete OUT-017 Acceptance is claimed.

## Connected-mail association rules

CAPTURE-010 remains partial at implementation source `0864a0fc4c86b21bc2ccbfa56f82872aff0e9da2`. The installation owner chooses held review, most recently active open deal or all open deals for new exact-contact connected mail. Trusted message identity takes priority. Recorded source/operator activity determines recency with creation as the initial activity and deal identity as the tie-breaker. Automatic timeline evidence names the rule; a full operator can move its deal association to an open deal of the same contact or remove deal links in one action, retaining the immutable captured original and attributed correction history. A contact without an open deal receives contact/company evidence only.

Both real provider adapters run against their network-edge fixtures, covering restart, each rule, strict identity priority, correction replay and refusals. Records and local CLI archives carry the setting and corrections without provider authority; contact erasure removes their captured originals and derivatives. Migration 0057 keeps populated rows and fresh bootstrap. The existing provider case moves unchanged in registration count to its own measured shard; no case is added or deleted from the 200-flow budget. The emitted Capture and record timeline screens are exercised at 1440/390. Live Gmail/Microsoft consent and acceptance remain unmeasured; attachments, unknown-participant proposals and the calendar-window extension remain gaps. No real provider call or consent was used.
