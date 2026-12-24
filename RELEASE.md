# Orbit 0.4.66

Date: 2026-12-24

Previous version: 0.4.65

**Keep sending off while you check earlier send logs.** Orbit now carries stops from newly loaded files of sent mail. Files you loaded with 0.4.65 or earlier keep their old reading. The update does not reread them or apply the stops they missed.

## What you see

Open **Settings › Mail › Before you switch on**. Choose an export to preview it. Preview changes nothing. Loading it creates no contact and sends no mail.

| What the file says | Sends | What else Orbit records |
| --- | --- | --- |
| Suppressed alone, or Failed with Suppressed | 0 | A stop, even if nobody at that address is in Orbit yet |
| Sent under Status and Unsubscribed under Event | 1 | A stop for future customer mail |
| Sent with No reply | 1 | No reported reply |
| Replied | 1 | A reported reply for the comparison |

The preview gives the row numbers of stops. Each stopped address counts once per file, even if already blocked. Each address with a reported reply on a send counts once unless the file also stops it. “Unanswered” and “Auto-reply” add no replies. The comparison can use a reported reply or linked mail. A file supplies no verified conversation and adds nothing to Orbit's own sent, reply or deal totals.

A new stop marks a matching contact **Do not contact**. It can cancel scheduled or queued mail and make a waiting draft require review. Check the draft on the deal and the queue in every tool. An approval cannot override the hold.

## Upgrade and recovery

From 0.4.65 there is no migration, new binding, setting or permission to grant. Orbit keeps rer 0.2.282, Node 22.20.0 and pnpm 10.12.4. **Review existing agents with `prospects:write`.** Their `orbit.switch_on.load_sends` can now stop customer mail under the existing import controls and company policy. Clients should list the tools again. For an earlier version follow [the update table](MIGRATION-RECOVERY.md#from-the-version-you-have-to-the-newest), including the steps for 0.4.65.

1. Pause sending and other writes, settle waiting approvals and finish or undo any import in progress. Record the current commit and source lock. Back up the stopped installation and rehearse on a separate copy. For a deployed Orbit, [take a restore point and a lasting copy](MIGRATION-RECOVERY.md#back-up-the-deployed-database).
2. After updating, [check earlier send logs](MIGRATION-RECOVERY.md#check-earlier-send-logs). Compare the original exports with current permissions, stops and erasures. If an erased person has reappeared in Orbit, erase them again. Remove their details from working files and handle erasure in other tools and copies. Preview the originals you can still use. A repeat load with the same text and time settings changes nothing, even after renaming the file. Missing stop or reply counts on older loads are unknown.
3. **Load a corrected export before removing the old one.** The old send may be the only link to a moved contact. Check former and current addresses, actual sends, reply counts, stop rows and **Do not contact** while both loads are present. If the original must be loaded unchanged, secure every stop by hand first, then remove, reload and check again. If the original is missing, keep the old load and check independent records with the owner. Keep doubtful addresses blocked.
4. Review waiting drafts and queued follow-ups everywhere. Cancel unsafe work and reconcile uncertain deliveries with the provider. [Carry stops in both directions](docs/AGENT-DOOR.md#carry-stops-from-a-send-log) until Orbit and every other sender agree. Pass on actual refusals with their time and source. A log hold alone does not tell the relay or the other tools that somebody opted out. Keep sending off until you have checked.

## Look once, if you come from a version before 0.4.64

The update does not change what older versions already saved or lost. An owner or an agent looks at these. The notes of 0.4.64 in [CHANGELOG.md](CHANGELOG.md) say more about each:

- **Stops.** Compare the unsubscribe and spam lists in SendGrid with Orbit and mark those people Do not contact. Opt-out links in letters sent before a deal was removed or two contacts were merged may have reached nobody.
- **Erased people** who are back because a connected tool sent an old enquiry again. Erase them again.
- **Captured replies** that surprised you, and letters cancelled because of one. Check who really sent them.
- **Collaborators.** Check each collaborator’s profile and save it once more, which ends older invitations.
- **Forms.** Look in the spam list for real enquiries marked `rate_limit`. Website code that reads `reviewRequired` from a form’s answer has to change.
- **Webhooks and Calendly.** Look at every workflow that sends a webhook, because they now really leave. Resume the runs that are held, and connect Calendly again if that failed.
- **Offers and approvals.** Have the offer tool send again any withdrawal Orbit refused. A No given before the update covers only that draft.
- **Imported amounts.** Check imports in which a dot stood for thousands, such as 1.500.

## Limits and known faults

### Reading a send log

- Up to 10,000 data rows and 2 MB of UTF-8 text per file. Split larger exports with the headers on each part. An agent call waiting for approval holds 1.8 MB. The plan shows up to 1,000 planned emails at a time.
- A recipient is required. A missing time leaves a send undated. A missing or unfamiliar status can count as a send. Orbit can miss a stop in unfamiliar words or an ignored column. Check all row reports, guessed columns and copied recipients. A stop on a row covers everyone Orbit can read on it. Separate recipients with different outcomes.
- Counts belong to each file. The comparison combines identical sends across files. Changing the time or subject can make the same send appear twice. Check the overlap before removing a file. The comparison cannot establish delivery or what happened outside the files' coverage.
- Only a link Orbit still holds can connect an old address to today's contact. A stopped address with no contact can stay blocked without a name to read back. The send time cannot date a refusal. Check later consent before loading a file, because a newly loaded stop can set a cleared hold again.
- Mail already with a provider may still arrive. A log cannot recall it or cancel work at another sender. An empty send list or a reported reply gives no permission to send.

### Other limits carried forward from 0.4.65

- **The import switch** is there only in an Orbit linked to a Business. It does not cover connected mailboxes and calendars, forms, events from other tools, one record saved by a person or an agent, and restoring Orbit’s own archive. A paused or ended link to the Business also closes imports.
- **A session from the claim or `rer signin`** can still approve a draft in Orbit, make a deals key and, shortly after signing in, a delegation. That was so before.
- **Take a backup back alone.** An older backup together with a later one is now refused when the later one shows that somebody was erased or stopped since. A stop that was lifted again is refused too. Restore the latest backup alone.
- **The lasting copy** starts with about 600 database queries in one request, which Cloudflare’s free plan may refuse. Then nothing is saved: take the Records archive instead. The copy goes back only into an empty local Orbit.
- **A removed colleague’s connected mailbox is still read.** Disconnect it by hand when you remove them.
- **Sign-in by email can be refused for a quarter of an hour** when too many links were asked for the same address. Wait and try again.
- **A calendar invitation can cancel a letter** scheduled to the customer it names, as a booked meeting does. Look at cancelled letters, and save and schedule again those that should go.
- A form that has reached its contact limit still takes known people and refuses new ones. Raise the limit in time.
- Analysts and Sellers can read the text of email in the activity of the records they see. Guests cannot, unless notes are switched on for them. Choose the profile with that in mind.
- On the page that asks for a yes, a long value can stand above the record it is about. Read the whole page before you agree.
- An agent that works under a second consent needs new idempotency keys. With an old key and the same arguments it gets the earlier answer.
- A deal removed while its letter is at the provider answers 404 although the letter has left.
- A Guest with workspace pages can meet an error on Today. A deal whose stage is hidden from the reader, or a hidden contact’s email address, gives an error instead of an explanation. A workflow task for a removed colleague fails with a technical message.
- An import reads 0x10 and 1e6 as numbers. Write amounts in plain digits.
- The Calendly connection was not tried with a real Calendly account.
- **Without a mail relay for the company, a letter can still leave between two of the agent’s rounds.** A stop said to another tool reaches Orbit only when that tool tells it or an agent brings it. Check each tool and the relay for any stops still missing.
- A stop never holds back a sign-in code.
- With a relay, a yes the person gives in Orbit after a stop is not honoured by the relay. Orbit says so on the letter.
- Stops for people Orbit does not know are counted and not named, so they cannot be read back from Orbit. If the relay was away when such a person was erased, their stop reaches it only when it is taken again.
- **An earlier file brought again after a second import** can stop with NATIVE_EDIT_CONFLICT. Nothing is written twice or lost. Go on with the next file, or undo the later import first.
- **Undoing a CRM import** keeps deals that have since got a call, an offer or a payment, with their people. A refusal the person gave themselves stays. A stop that only the undone CRM import brought goes with it, unless `orbit.stops.read` has already told another tool of it. Keep the old tool’s list of unsubscribed people, and load it again before you write to anybody.
- **Values.** A deal without a price counts as 0 in totals. A deal in another currency counts at the rate you gave. The forecast page works in US dollars only.
- **Card deposits and refunds** from a payment tool were not tried on their own. Two installations talking to each other over the internet were not tried either.
- An event a tool sends while its connection is wrong or removed is not kept. Send it again after connecting.
- Moving a deal to another stage cancels a letter already scheduled on it, also when the letter has nothing to do with the stage. The deal says so. Save the letter again and send or schedule it.
- A corrected draft after a returned letter is listed under neither the saved nor the unsent letters in `orbit.start.read`. Open it from the deal.
- **A large move needs Cloudflare’s paid Workers plan**, because the free one limits how much is written in a day.
- **A long history takes memory and time.** On one busy computer with a local Orbit, a HubSpot move with 2,000 emails took five minutes and 2.2 GB, one with 5,000 took 25 minutes and 3.6 GB. Both went in complete. A move with 400 emails was taken back complete in half a minute. The undo of the 2,000 was stopped after 18 minutes, unfinished and without an error, and the undo of the 5,000 was not tried. A move this long into a hosted Orbit was not tried at all. Rehearse it with its undo, and keep the old tool until you have looked at the result.
- **An export downloaded from Settings** leaves out addresses that only an import’s stop list named. `counts.json` says how many are missing. Use `rer export` for the way out, or bring the old stop list along.
- A person whose email address is not valid stays behind, listed, until it is corrected in the file.
- Attachments, synced email, products, quotes, sequences and automations do not come.
- A stop in unusual words can be missed, and the agent can misread it. Have company policy ask for approval of letters and read the agent’s reading before you approve.
- Someone who asked a question, never agreed to marketing and wrote back can be sent an advertisement, because Orbit cannot tell one from an ordinary letter. Refuse such a letter when you approve.
- Someone the old tool wrote to can get a second first email if its email history was not imported, so keep first emails to those people off.
- Two addresses can count as two people. Check the links to the contact and merge confirmed duplicates first.
- After a No the draft stays saved with a working send button for people. Discard it if nobody should send it.

Known money faults: none is known. Orbit moves no money: `orbit.payments.record`, `orbit.refunds.record` and `orbit.costs.record` only write down what happened elsewhere. The same bill recorded twice counts twice, so check otherEntriesSameDay and correct it with `orbit.costs.correct`.

The moves were tried with invented companies and the documented export shapes, never with a real account. No live relay has carried Orbit mail.

## Undo

**To undo a load**, choose **Remove** beside it and confirm **Remove file**. Orbit forgets sends held only there. Recorded stops survive removal, undo of a separate CRM import, re-import and a later file saying Sent. Only a person can clear **Do not contact** after checking permission. Clearing it never restarts cancelled mail. Review any draft afresh.

**To undo the update**, stop sending, traffic and jobs, pause agents, settle pending work and make a fresh private copy. Return to signed 0.4.65 with its own source lock on the current store. Leave migration 0114 and the rest of the history in place. Follow [Going back](MIGRATION-RECOVERY.md#going-back). Replacing the store with a pre-update backup would lose later stops, erasures and mail history.

Existing holds and the waiting draft's review survive. In 0.4.65 a new file can count a suppressed attempt as a send and miss its stop. Defer new loads, record stops by hand and check queued mail in both systems. Carry stops both ways. On returning to 0.4.66, reconcile any files loaded in the meantime before sending again.

The local rehearsal used invented records, built versions of the operator page and a copy for rollback. It covered the old reading, corrected files, a moved contact, a waiting draft, removal, CRM import undo, re-import and restart. It did not test hosting or live mail.

## Recovery

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Preserve the complete installation privately, including both mail stores and their route tables, send logs, costs, migration history through 0114, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place.

The one exception is the restore point noted just before this update, when the update itself fails before any mail, enquiry or stop has been recorded since. MIGRATION-RECOVERY.md says how. It loses everything recorded after it.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
