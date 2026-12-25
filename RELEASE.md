# Orbit 0.4.68

Date: 2026-12-25

Previous version: 0.4.67

**Somebody who said no, or was erased, stays that way through every file you load.** This version is for a company that comes from Zoho, HubSpot or Pipedrive, and works in the old tool a little longer. It closes five gaps in stops and erasures. Three of them can have left something behind in your Orbit, so [check stops and erased people](MIGRATION-RECOVERY.md#check-stops-and-erased-people) once after the update.

## What you see

**Stops hold.**

- A list of sent mail also stops people for **Blocked**, **Blocklisted**, **Dropped**, **Undeliverable** and **Remove me**, as it did for **Unsubscribed**. **Not blocked** or **Unsubscribed: no** stops nobody. **Before you switch on** says for each row whether somebody wants no more email or the mail could not be delivered.
- Undoing an import keeps every stop it brought. Only a hold because the file gave no permission ends, for people who leave Orbit with that import. The question before the undo, and the request for a yes to it, say so.
- A stop at an address somebody had before reaches them, also when only Orbit ever wrote to it. Mail that failed there holds that old address, not the person's present one.

**Erased people stay erased.**

- Erasing somebody covers the addresses they had before. A list loaded later with one of them does not bring them back.
- Their name leaves the search index at once. Names that earlier erasures left there go with this update, without anybody doing anything. Search never showed them, but they were still in the database file.

**A newer export of the old tool loads.** Bring the same export again whenever you like. New rows come in, and a row that is the same changes nothing. Orbit never overwrites a record that is different: the review names the field, what Orbit has and what the file says. A new opt-out in it stops the person, also under an earlier address. Rows of erased people are emptied, and the others load.

**The old tool may go on for a while.** Name its last day when you load its list of sent mail. Until its mail up to today is loaded, an agent starts no email. With **No first emails until it has stopped** you hold every first email, also your own and scheduled ones, until that day has passed. Afterwards a held email goes once the old tool's list is loaded to its end. If that list says that the old tool wrote to the same person in the meantime, the email comes back to its author. Answers and follow-ups go as before.

**Your numbers count deals only.** Someone you wrote to, or a lead an agent found, no longer counts as a deal worth nothing. Reports, dashboards, lead sources and the forecast leave them out, and Today and the pipeline report say beside the deals how many **people being approached** have no deal yet. An answer, a value, a call or your own edit makes it a deal. So the number of open deals can be lower after the update. Nothing was removed.

A colleague who sees only part of Orbit gets this from what they may read. If only a private note, a job cost, a deal forecast or a note not shared with them makes it a deal, they still see **No deal yet**, and their numbers can differ from yours.

**Smaller things.** Today opens for every colleague you gave the workspace pages, where it could show an error. A reply shows its first words on the deal, contact and company. A letter that waits for your second yes says that it was not sent yet. The forms page names the way to unpublish. The CSV move can be told once which way round a file writes its dates.

## Upgrade and recovery

One migration, 0115. It cleans the search index and changes no record. It can take longer than usual on a large installation. There is no new binding, setting or permission to grant. Orbit keeps rer 0.2.282, Node 22.20.0 and pnpm 10.12.4. For an earlier version follow [the update table](MIGRATION-RECOVERY.md#from-the-version-you-have-to-the-newest).

1. Pause sending and other writes, settle waiting approvals and finish or undo any import in progress. Record the current commit and source lock. Back up the stopped installation and rehearse on a separate copy. For a deployed Orbit, [take a restore point and a lasting copy](MIGRATION-RECOVERY.md#back-up-the-deployed-database).
2. After updating, [check stops and erased people](MIGRATION-RECOVERY.md#check-stops-and-erased-people). Keep sending off until that is done.
3. If you come from 0.4.66 or older, also [check lasting permissions](MIGRATION-RECOVERY.md#check-lasting-permissions). **Keep every hold you still have from 0.4.66.** If you loaded send logs with 0.4.65 or earlier, keep sending off until you have [checked them](MIGRATION-RECOVERY.md#check-earlier-send-logs), and [carry stops in both directions](docs/AGENT-DOOR.md#carry-stops-from-a-send-log).
4. **A manifest for a Pipedrive move that still has an `after` line is refused.** Remove the line and plan again with a new receipt file. Orbit now compares the export with what an earlier move brought by itself.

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

### Stops, erasures and an old tool that still sends

- A list loaded before the update keeps its old reading. In it, **Blocked**, **Dropped** and the like stopped nobody.
- A stop that an undo already lifted in 0.4.67 or older does not come back by itself.
- An address somebody had before is known only if Orbit wrote to it, a file brought it, or it was changed in Orbit since this update. Somebody erased before the update is recognised by the address they had when they were erased, and not always by earlier ones.
- Orbit knows what the old tool sent only from the lists you load. An agent's first email to somebody in one is refused, unless you approve that very email. Your own letters and scheduled ones do not look at the list, unless **No first emails until it has stopped** is on. Tick it, or take the people out of the old tool's sequence first.
- While it is on, somebody written to only from a connected mailbox, who has not answered, waits too. An email you send in the same moment you tick it can still leave.
- A Pipedrive deal that lost its value there stays in Orbit as it is and is listed. A new note or activity on it comes without the deal, until you give it a value or set `dealsWithoutValue`. A Pipedrive lead that became a deal comes as a new deal: close the record of the lead, or the totals count both.
- Closing somebody you only approached as lost counts them as a lost deal from then on.

### Taking back a lasting yes

- A permission stored before 0.4.67 stays until the owner takes it back.
- A yes whose outcome is unknown stays unknown. Do not press again or resend. Check with the mail provider first.
- When the owner of the company changes, the former owner's lasting yes stops counting. The new owner is asked.
- **Ask first** and **Take back** do not stop an email that is already approved, unless its own yes gave the permission taken back. Discard its draft, or choose **Pause agents**.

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
- A deal whose stage is hidden from the reader, or a hidden contact’s email address, gives an error instead of an explanation. A workflow task for a removed colleague fails with a technical message.
- An import reads 0x10 and 1e6 as numbers. Write amounts in plain digits.
- The Calendly connection was not tried with a real Calendly account.
- **Without a mail relay for the company, a letter can still leave between two of the agent’s rounds.** A stop said to another tool reaches Orbit only when that tool tells it or an agent brings it. Check each tool and the relay for any stops still missing.
- A stop never holds back a sign-in code.
- With a relay, a yes the person gives in Orbit after a stop is not honoured by the relay. Orbit says so on the letter.
- Stops for people Orbit does not know are counted and not named, so they cannot be read back from Orbit. If the relay was away when such a person was erased, their stop reaches it only when it is taken again.
- **An earlier file brought again after a second import** overwrites nothing: what is different in Orbit by now is listed, and you decide. An import still stops with NATIVE_EDIT_CONFLICT when somebody changes one of its records between the review and Apply. Nothing is written twice or lost. Review the file again.
- **Undoing a CRM import** keeps deals that have since got a call, an offer or a payment, with their people. Every stop stays, also one that only this import brought. If the file was wrong about somebody, a person clears **Do not contact** by hand.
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
- Two addresses can count as two people. Check the links to the contact and merge confirmed duplicates first.
- After a No the draft stays saved with a working send button for people. Discard it if nobody should send it.

Known money faults: none is known. Orbit moves no money: `orbit.payments.record`, `orbit.refunds.record` and `orbit.costs.record` only write down what happened elsewhere. The same bill recorded twice counts twice, so check otherEntriesSameDay and correct it with `orbit.costs.correct`.

The moves were tried with invented companies and the documented export shapes, never with a real account. No live relay has carried Orbit mail.

## Undo

**To undo a lasting yes**, choose **Take back** under **Goes out without asking you**. Then check the approved emails that still wait.

**To undo a load of sent mail**, choose **Remove** beside it and confirm **Remove file**. Orbit forgets sends held only there. Recorded stops survive removal, undo of a separate CRM import, re-import and a later file saying Sent. Only a person can clear **Do not contact** after checking permission. Clearing it never restarts cancelled mail. Review any draft afresh.

**To undo an import**, use **Undo import** beside it. Every stop it brought stays.

**To undo the update**, first set **Sending outside the company** to **Ask first**, because 0.4.67 does not know **No first emails until it has stopped**. Look at every scheduled email and withdraw what should not go: one whose time has not come yet leaves at that time in 0.4.67. One that Orbit already held stays held until the old tool's last day has passed, and then leaves once, whether or not the old tool's list is loaded. Then stop sending, traffic and jobs, pause agents, settle pending work and make a fresh private copy. Return to signed 0.4.67 with its own source lock on the current store. Leave migration 0115 and the rest of the history in place. Follow [Going back](MIGRATION-RECOVERY.md#going-back). Replacing the store with a pre-update backup would lose later stops, erasures and mail history.

While on 0.4.67, stay on **Ask first** and do not undo an import: there it lifts the stops the import brought. Stops, erasures and the cleaned search index survive the way back. The way from 0.4.67 to this version, back and forward again was tried on one local store with invented people: a held first email left once, a stop from a newer import and one at a former address stood throughout, and an erased person did not come back. It was not tried on a hosted Orbit.

## Recovery

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Preserve the complete installation privately, including both mail stores and their route tables, send logs, costs, migration history through 0115, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place.

The one exception is the restore point noted just before this update, when the update itself fails before any mail, enquiry or stop has been recorded since. MIGRATION-RECOVERY.md says how. It loses everything recorded after it.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
