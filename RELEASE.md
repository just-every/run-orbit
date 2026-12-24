# Orbit 0.4.65

Date: 2026-12-24

Previous version: 0.4.64

It holds every mend of 0.4.64. If you come from a version before that, update today and go through [Look once](#look-once-if-you-come-from-a-version-before-0464).

A company’s own agent can connect with a key the owner makes, bring the records in by itself, take them back out, and get a yes that stands while other work goes on. Where Orbit is linked to a Business, the owner can turn imports off and on at any time, and only a session that shows the person is there answers requests. An approved call says what it did. Somebody who said “do not write” still gets no letter by any of these ways, and an agent’s own key sends no email at all. One new table, migration 0114. The new permissions imports:read and imports:write are in no existing grant, and no existing grant gains a use. Orbit now runs on rer 0.2.282. The moves were tested with invented companies, not a real account. No known fault loses a record or moves money.

## What an agent can now do

- **Get in without a Business.** The owner makes [a key for their own agent](docs/AGENT-DOOR.md#let-your-own-agent-in) under **Settings › Team › Your own agent**: a name, look only or look and work, and up to 90 days. The key is shown once, follows the company’s policy, and is stopped with one press. A letter it saves waits for a person to read and send.
- **Move a company in by itself.** Every command for [Pipedrive](tools/pipedrive-move.md), [HubSpot](tools/hubspot-move.md), [any CSV export](tools/csv-move.md) and [a sheet with a mail folder](tools/sheet-move.md) now works with [such a key](tools/agent-key.md) in place of the owner’s signed-in browser, and so does its undo. Over the door the same work is `orbit.imports.setup`, `orbit.imports.plan`, `orbit.imports.apply`, `orbit.imports.read` and `orbit.imports.undo`.
- **Bring more from Pipedrive.** Planned visits, the price of each deal and who the seller is come along, also for sellers who have left, and a company can keep Pipedrive in use beside Orbit. The guide says what each then does, and how to go back.
- **Say what a yes did.** After an approved call has run, the owner reads one sentence on the request, such as “Handed to the mail provider.” or “Closed the deal as lost.”, and the agent gets the same sentence.
- **Keep a yes.** A request that waits for the owner ends only when a record it is about changes. Other work no longer ends it. If something did change, the page names what.
- **Ask for one kind of event.** `orbit.events.list` takes `type`.

## What you see

- **Agents** has **Records coming in** in an Orbit linked to a Business. Turn it off and every import is refused in plain words, mail and calendar files included, also in the middle of a move. What is in stays in, and the undo still works.
- **Settings › Team › Your own agent** lists the keys, what each did last, and Stop.
- A person who is already on Do not contact can be recorded as having asked for no email.
- Somebody who says stop a second time is kept with the later day too, so the company’s other tools learn of it. An older version kept only the first day.
- The lasting copy of a deployed Orbit no longer needs an emailed link: [`rer export --target remote`](MIGRATION-RECOVERY.md#back-up-the-deployed-database) saves it as one file, from this version on.
- Erasing a person or a colleague also takes their old name and address out of every copy an import keeps.
- A deal’s page shows a price as you typed it.
- The request for a yes to an import says what its deals are worth and how many new people may not be emailed.
- On the forecast page, **Save forecast** waits until the page shows the current figures.
- A Records backup made with 0.4.64 or an older version can be restored into this one.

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

## Upgrade and recovery

One migration, `0114_business_opens.sql`. It adds one empty table and changes no existing row. Coming from a version before 0.4.61, read the notes of 0.4.61 in CHANGELOG.md first; its migrations are applied in the same step.

1. Let the owner answer the requests that wait, and finish or undo an import that is still running. Note a restore point of the database and make a lasting copy, as [Back up the deployed database](MIGRATION-RECOVERY.md#back-up-the-deployed-database) says.
2. Give `imports:read` and `imports:write` only to an agent that brings records in. No existing grant has them, and no existing grant gains another use with this version.
3. Clients should list the tools again after updating. Tools, arguments and answers have changed. An answer that holds words from outside, such as a customer’s letter, now carries `_notice`, which says so.
4. In an Orbit linked to a Business, a person signed in through the installation’s claim, `rer signin` or the owner key can still read, and signs in once more by a mailed link, the company’s sign-in or **Open** in the Business before answering a request or making a key. An Orbit linked to no Business sees no change.

If an update fails, follow [Recovery](#recovery) below.

## What the owner still does by hand

- Make the agent’s key, copy it into the agent’s private file, and stop it when the work is done.
- Before a move: set the time zone and the currency, add the sellers in Settings › Team, agree to the plan and to who may be emailed. A HubSpot move that adds colleagues still needs the owner’s own sign-in for that one step.
- Say yes where the company’s policy asks. If it asks for a yes on standard work, an import asks once for every part of about 100 rows, so let standard work run while a large move is on.
- Read and send every letter that an agent with its own key wrote.
- Lift Do not contact.
- Connect a HubSpot or Pipedrive account in Settings, if the company prefers that to files.
- Make the lasting copy of the database.

## Limits and known faults

No known fault loses a record or moves money. These can mislead you, hold work up or reach a person wrongly:

- **The import switch** is there only in an Orbit linked to a Business. It does not cover connected mailboxes and calendars, forms, events from other tools, one record saved by a person or an agent, and restoring Orbit’s own archive. A paused or ended link to the Business also closes imports.
- **A session from the claim or `rer signin`** can still approve a draft in Orbit, make a deals key and, shortly after signing in, a delegation. That was so before.
- **Take a backup back alone.** An older backup together with a later one is now refused when the later one shows that somebody was erased or stopped since. A stop that was lifted again is refused too. Restore the latest backup alone.
- **The lasting copy** starts with about 600 database queries in one request, which Cloudflare’s free plan may refuse. Then nothing is saved: take the Records archive instead. The copy goes back only into an empty local Orbit.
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
- The Calendly connection was not tried with a real Calendly account.
- **Without a mail relay for the company, a letter can still leave between two of the agent’s rounds.** A stop said to another tool reaches Orbit only when that tool tells it or an agent brings it. With a relay, or a tool that asks Orbit before each letter, there is no such gap.
- A stop never holds back a sign-in code.
- With a relay, a yes the person gives in Orbit after a stop is not honoured by the relay. Orbit says so on the letter.
- Stops for people Orbit does not know are counted and not named, so they cannot be read back from Orbit. If the relay was away when such a person was erased, their stop reaches it only when it is taken again.
- **An earlier file brought again after a second import** can stop with NATIVE_EDIT_CONFLICT. Nothing is written twice or lost. Go on with the next file, or undo the later import first.
- **Undoing a move** keeps deals that have since got a call, an offer or a payment, with their people. A refusal the person gave themselves stays. A stop that only the undone file brought goes with it, unless `orbit.stops.read` has already told another tool of it. Keep the old tool’s list of unsubscribed people, and load it again before you write to anybody.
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

The moves were tried with invented companies and the documented export shapes, never with a real account. No live relay has carried Orbit mail.

## Undo

Return to signed 0.4.64 with its own source lock on the same store. Migration 0114 stays: its table is empty for the older version and is not read there. Tried there and back on one store with an agent’s own key, imports turned off, waiting requests and a finished import. No table lost a row, no letter left, and a request answered there did not run a second time after going forward.

Before going back:

1. Pause agents, and settle or reject waiting requests. A request made here can still be answered there and then runs once, but a yes to an import that an agent’s own key asked for closes it with `sponsor_unavailable` and brings nothing in.
2. Let an import or an undo that an agent runs end. There only a person can bring records in or take them back, in the browser or with the owner’s session.
3. If you turned imports off, know that 0.4.64 has no such switch: imports are open again there.
4. Save the lasting copy of a deployed Orbit first. 0.4.64 does not have the command for it. Do not restore a backup from 0.4.65 there: it is refused with `migration_ledger` and nothing changes.

What 0.4.64 then shows: every person, company and deal is there, whichever way it came. Everybody who was stopped is still Do not contact. An import made here can be read there and undone by the owner. An agent’s own key answers 401 there and stays stored. Its records and requests stay. An approved call still answers with its result, without the sentence that says what it did. **Open** in the Business does not work there, and the session that answered requests before the update does so again.

After going forward again all of it is as before: the own keys work, imports are off if they were off, waiting requests can be answered, and an agent goes on with its review or takes its import back. Load the stops that were said in the meantime once more with `orbit.stops.take`.

## Recovery

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Preserve the complete installation privately, including both mail stores and their route tables, send logs, costs, migration history through 0114, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place.

The one exception is the restore point noted just before this update, when the update itself fails before any mail, enquiry or stop has been recorded since. MIGRATION-RECOVERY.md says how. It loses everything recorded after it.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
