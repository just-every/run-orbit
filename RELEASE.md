# Orbit 0.4.64

Date: 2026-12-24

Previous version: 0.4.63

**Update today.** This version only mends. It closes 30 faults and adds nothing to learn. They let people outside the company disturb connected tools, forms, mailboxes and pages, let a stop or an erasure not hold in some cases, showed some people more than they should see, counted some payments and offers wrongly, and left details out of the page that asks for a yes. There is no migration, no new permission, no new setting and nothing to grant.

## Look once, after the update

The update does not change what older versions already saved or lost. An owner or an agent looks at these:

- **Stops.** Compare the unsubscribe and spam lists in SendGrid with Orbit and mark those people Do not contact. Opt-out links in letters sent before a deal was removed or two contacts were merged may have reached nobody. The update cannot bring back those links or the stops that were lost.
- **Erased people.** Look for anybody you erased who is back because a connected tool sent an old enquiry again, and erase them again.
- **Captured replies.** Look again at replies that surprised you, and at letters cancelled because of one. Check who really sent them.
- **Collaborators.** Check each collaborator’s profile and save it once more. This ends older invitations, which otherwise run out within 30 days.
- **Forms.** Look in the spam list for real enquiries marked `rate_limit`. Website code that reads `reviewRequired` from a form’s answer has to change, because that field is gone.
- **Webhooks and Calendly.** Look at every workflow that sends a webhook, because they now really leave. Resume the runs that are held, and connect Calendly again if that failed.
- **Offers and approvals.** Have the offer tool send again any withdrawal Orbit refused. Requests that wait for a yes during the update probably have to be asked again. A No given before the update covers only that draft.
- **Imported amounts.** Check imports in which a dot stood for thousands, such as 1.500.

A connected mailbox that had stopped goes on by itself where it left off. Suggestions from forms that kept a contact, company or Review page from opening can be read and settled.

## What you will notice

- A payment counts once, however many events name it. A signed offer keeps the price that was signed, and a withdrawn offer is shown as withdrawn. A deposit counts as paid only when all of it is there. Deals already saved show this at once.
- An unsubscribe holds for the address the letter went to and for the person’s present one, also after a merge or after the deal was removed. An address whose person was erased starts on Do not contact on any record that gets it.
- A person’s own stop stays when an imported stop list that also named them is taken back.
- Email that a person refused is not sent to the same recipient from another draft with the same words. Changed words are a new email.
- The page that asks for a yes shows the amounts, people and values it is about.
- People who may read only some fields of a record no longer see its activity, suggestions and notices.
- A captured letter is filed under the one address it is from.
- A visitor who sends a form gets the same answer whether the company knows them or not.
- An import asks for a clear amount instead of guessing what 1.500 means, and refuses a closing day that is still to come.
- Changing the value of a won deal keeps both amounts in its history.
- Agents see an offer as withdrawn and read the same payment and deposit figures as you. Words from outside the company reach them in quotation marks and marked as such.

## Upgrade and recovery

No migration, no new binding, no new setting and no new permission. Coming from a version before 0.4.63, read the notes of the versions between in CHANGELOG.md first.

1. Finish or undo an import that is still running, and settle what waits for a yes. Note a restore point of the database and make a lasting copy, as [Back up the deployed database](MIGRATION-RECOVERY.md#back-up-the-deployed-database) says. The lasting copy needs the owner.
2. Look at the workflows that send a webhook, and switch off those that should not run.
3. Update, and go through [Look once, after the update](#look-once-after-the-update).

If an update fails, follow [Recovery](#recovery) below.

## Limits and known faults

No known fault loses a record or moves money. These can mislead you about money, hold work up or reach a person wrongly:

- **A removed colleague’s connected mailbox is still read.** Disconnect it by hand when you remove them.
- **Sign-in by email can be refused for a quarter of an hour** when too many links were asked for the same address. Wait and try again.
- **A stop noted only in a loaded list of earlier sent mail holds nobody back by itself.** The person can still get a follow-up, and with some words for the stop a first email too. Mark those people Do not contact, or have the agent bring their stops with `orbit.stops.take`.
- **A calendar invitation can cancel a letter** scheduled to the customer it names, as a booked meeting does. Look at cancelled letters, and save and schedule again those that should go.
- A form that has reached its contact limit still takes known people and refuses new ones. Raise the limit in time.
- Analysts and Sellers can read the text of email in the activity of the records they see. Guests cannot, unless notes are switched on for them. Choose the profile with that in mind.
- On the page that asks for a yes, a long value can stand above the record it is about. Read the whole page before you agree.
- An agent that works under a second consent needs new idempotency keys. With an old key and the same arguments it gets the earlier answer.
- A deal removed while its letter is at the provider answers 404 although the letter has left.
- A Guest with workspace pages can meet an error on Today. A deal whose stage is hidden from the reader, or a hidden contact’s email address, gives an error instead of an explanation. A workflow task for a removed colleague fails with a technical message.
- An import reads 0x10 and 1e6 as numbers. Write amounts in plain digits.
- The Calendly connection was mended without a real Calendly account to try it.
- **Without a mail relay for the company, a letter can still leave between two of the agent’s rounds.** A stop said to another tool reaches Orbit only when that tool tells it or an agent brings it. With a relay, or a tool that asks Orbit before each letter, there is no such gap.
- A stop never holds back a sign-in code.
- With a relay, a yes the person gives in Orbit after a stop is not honoured by the relay. Orbit says so on the letter.
- Stops for people Orbit does not know are counted and not named, so they cannot be read back from Orbit. If the relay was away when such a person was erased, their stop reaches it only when it is taken again.
- **Undoing a move** keeps deals that have since got a call, an offer or a payment, with their people. A stop that only the undone file brought goes with it, unless `orbit.stops.read` has already told another tool of it. Keep the old tool’s list of unsubscribed people, and load it again before you write to anybody.
- **An earlier file brought again after a second import** can stop with NATIVE_EDIT_CONFLICT. Nothing is written twice or lost. Go on with the next file, or undo the later import first.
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
- One person with two addresses counts as two people. Merge the two contacts first.
- After a No the draft stays saved with a working send button for people. Discard it if nobody should send it.

Known money faults: none is known. Orbit moves no money: `orbit.payments.record`, `orbit.refunds.record` and `orbit.costs.record` only write down what happened elsewhere. The same bill recorded twice counts twice, so check otherEntriesSameDay and correct it with `orbit.costs.correct`.

The moves were tried with invented companies and the documented export shapes, never with a real account. No live relay has carried Orbit mail. The mends were tried with invented data on a local Orbit, not with real providers.

## Undo

Return to signed 0.4.63 with its own source lock on the same store. There is no migration to reverse. Tried there and back once on one store with contacts, a deal, payments and stops.

Go back only for a fault that hurts more than the ones closed here, because all of them are open again in 0.4.63. Before going back, pause agents, settle or reject waiting requests, and pause workflows that send webhooks.

What 0.4.63 then shows: people, deals and stops are all there, also a stop recorded on 0.4.64. A payment that two events name counts twice again. Opt-out links of removed deals and merged contacts can stop working again, so do not remove a deal or merge contacts there.

After going forward again all of it is as before, and each payment counts once. Go through [Look once, after the update](#look-once-after-the-update) again for the time in between.

## Recovery

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Preserve the complete installation privately, including both mail stores and their route tables, send logs, costs, migration history through 0113, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place.

The one exception is the restore point noted just before this update, when the update itself fails before any mail, enquiry or stop has been recorded since. MIGRATION-RECOVERY.md says how. It loses everything recorded after it.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
