# Orbit 0.4.62

Date: 2026-12-23

Previous version: 0.4.61

A small firm that gets its customers through a web form can now work a whole month in Orbit, and a company that leaves Pipedrive, Zoho CRM or another sales tool can bring its people, deals and planned work over. An agent answers a customer from one read of the whole correspondence, hears which saved letters never went, records mail that came back undelivered and what happened to a meeting, and says on which day a customer decided. You are told when a published form is closed to visitors, and a request to publish a form reads as the page itself. You can compare what your own scripts sent last month with what Orbit would have sent. Imports keep sellers, closing days, other currencies at a rate you state and hours on your own clock, and an undo takes back what only Orbit’s timer moved. No migration, no new setting and no new permission. Existing grants for records:write, prospects:read, drafts:read and signals:read gain uses, so review them before updating. The moves were tested with invented companies, not a real account. No known fault loses a record or moves money.

## What an agent can now do

- **Read a whole correspondence once and answer it.** `orbit.drafts.read` with `thread: true` returns a saved draft with every letter to and from its reader, across deals and also after a deal is won, and the exact fields `orbit.prospects.continue` takes. A new letter or an edit makes that answer out of date, and the refusal names the newest letter. One letter the agent may not see withholds the whole thread.
- **Know what did not go.** `orbit.start.read` lists saved letters to people you already write with that were refused, failed or were never sent. A letter that waits for your yes is not among them until the request runs out.
- **Record returned mail.** `orbit.outreach.record_returned` marks an email that came back undelivered. The deal returns to NOW as a delivery problem. A permanent return also marks the person Do not contact. An uploaded returned email now does the same for every email Orbit sent, also an answer to a website enquiry.
- **Record a meeting from a booking tool.** `orbit.meetings.record` saves once on its deal that a meeting was booked, moved, cancelled, held or missed. A booking cancels that person’s scheduled follow-ups. It books and sends nothing.
- **Set a letter aside.** A handoff on the open deal that cites an enquiry or reply takes it off the waiting list, until its date or for good. An open handoff on a closed deal can be finished.
- **Close a deal on the day the customer decided**, with `closed_on`, so the weekly report counts it in the right week.
- **Look back.** `orbit.switch_on.replay` compares a past period of the company’s own sends with what Orbit would have sent. It names nobody and says what it could not compare.
- **Move a company in** from Pipedrive with [one command](tools/pipedrive-move.md), or from Zoho CRM and any other tool that exports CSV with [another](tools/csv-move.md). Each plans first, changes nothing until the owner agrees, lists every row that stays behind with its reason, and can be taken back with one command.
- **Take everything out again** as CSV files with [Take everything out of Orbit](tools/leave-orbit.md).

A refused letter now says what is wrong with it: an outdated draft, a newer letter, another person or another deal. After a refusal is recorded, the answer reminds the agent that other tools must be told too.

## What you see

- NOW says when a published form is closed to visitors, and the agent hears it first in its next steps. Until it is published again nobody can write in.
- A request to publish a form shows the page’s words, its questions, where each answer is saved, who gets the enquiries and when it closes.
- A company made from a form has the name the visitor typed.
- A deal that was stale leaves NOW once something happened on it, with the reason on its timeline. A deal that only changed hands stays.
- Imports ask which stages hold won or lost deals and what one unit of another currency is worth. Each converted deal keeps its original amount and the rate.
- When an import is undone, the notice that told a seller about their new records goes with it.

## Upgrade and recovery

No migration, no new binding and no new setting. Coming from a version before 0.4.61, read the notes of 0.4.61 in CHANGELOG.md first and apply its migrations.

1. Finish or undo an import that is still running, and back up the installation.
2. No grant gains a permission it did not have, and there is no new one to give. Review these grants with their issuer, because they gain uses without a new consent:
   - records:write adds `orbit.meetings.record` and `orbit.outreach.record_returned`, and lets a deal be closed on an earlier day.
   - prospects:read adds `orbit.switch_on.replay`.
   - drafts:read together with signals:read adds the whole correspondence in one read. Company policy counts each letter in it as sensitive, as when they are read one by one.
3. Clients should list the tools again after updating. Tools, arguments and answers have changed.

An unchanged file with sellers on its deals, imported again under the same name, shows those deals as changed for a new review, because they now get their seller.

If an update fails, follow [Recovery](#recovery) below.

## What the owner still does by hand

- Connect the customer-mail sender, and show the agent mail that came back when no provider reports deliveries to Orbit.
- Lift Do not contact once there is an address that works, and send the corrected letter from its page. An agent can do neither.
- Before a move: set the time zone and the currency, add the sellers in Settings › Team, give the rates, agree to the plan and to who may be emailed. Rehearse the move and its undo on a scratch installation.
- Publish a form again after a change closed it.
- Orbit does not email the owner about a new enquiry or a waiting request.

## Limits and known faults

No known fault loses a record or moves money. These can mislead you about money, hold work up or reach a person wrongly:

- **An import that is too large to take back.** The saved plan of one import between about 1.6 and 4 MB, a few hundred people with their history, goes in but its undo stops. Nothing is lost. Try the undo in the rehearsal, or split the files. The Pipedrive command already sends parts that can be taken back.
- **An earlier file brought again after a second import** can stop with NATIVE_EDIT_CONFLICT. Nothing is written twice or lost. Go on with the next file, or undo the later import first.
- **Values.** A deal without a price counts as 0. A deal in another currency counts at the rate you gave, never at the day’s rate, and from Pipedrive “as text” it counts as 0. Read totals with that in mind and invoice from the original amount. The forecast page works in US dollars only.
- **Sellers** are matched by the name or address you give in the plan. The notice a seller gets covers people and companies, not deals and tasks.
- **A person with an invalid email address** stays behind, listed, until it is corrected in the file. Each kind holds at most 1,000 rows and 2 MB in one import; the Pipedrive command splits larger exports itself.
- **A large move needs Cloudflare’s paid Workers plan**, because the free one limits how much is written in a day.
- Attachments, synced email, products, quotes and automations do not come. A visit without a time stands at 09:00 and says so.
- Mail returned before this release and already uploaded stays under Review. Mail nobody shows Orbit is not known to it.
- The replay counts what the loaded send logs and saved emails hold. Orbit’s 0 for people who had said no is its rule, not a count, and it says so.
- A stop in unusual words can be missed, and the agent can misread it. Have company policy ask for approval of letters and read the agent’s reading before you approve.
- Someone who asked a question, never agreed to marketing and wrote back can be sent an advertisement, because Orbit cannot tell one from an ordinary letter. Refuse such a letter when you approve.
- Someone the old tool wrote to can get a second first email if its email history was not imported. A Pipedrive export does not hold it, and a Zoho one only if you add a file of emails, so keep first emails to those people off.
- One person with two addresses counts as two people. Merge the two contacts first.
- After a No the draft stays saved with a working send button for people. Discard it if nobody should send it.

Known money faults: none is known. Orbit moves no money: `orbit.refunds.record` and `orbit.costs.record` only write down what another tool did. The same bill recorded twice counts twice, so check otherEntriesSameDay and correct it with `orbit.costs.correct`.

The moves were tried with invented companies and the documented export shapes, never with a real account. No live relay has carried Orbit mail.

## Undo

Return to signed 0.4.61 with its own source lock on the same store. There is no migration to reverse. Tried there and back once on one store with one record of each new kind.

Before going back:

1. Pause agents, and settle or reject waiting requests. A yes there to a tool 0.4.61 does not have runs nothing.
2. Undo any import you no longer want while still on 0.4.62. 0.4.61 can undo it too, but it keeps deals that only its timer moved to NOW, with their people and company, and leaves the seller’s notice.
3. Note which letters were set aside with a handoff.

What 0.4.61 then shows: returned emails read bounced, their deals stay in NOW as a delivery problem and Do not contact still holds. Meetings stay on the deal and its signals. Earlier closing days stay. Imported records keep their seller, value, closing day and stop. Letters set aside are back on the waiting list. It does not say that a form is closed, though the page stays closed, nor which saved letters never went. The new tools answer `tool_not_found`, and `thread` is ignored with a notice. The two move commands belong to 0.4.62 and are refused by 0.4.61.

After going forward again all of it is as before, a meeting sent again is still saved once, and an import made on 0.4.62 can still be undone.

## Recovery

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Preserve the complete installation privately, including both mail stores and their route tables, send logs, costs, migration history through 0113, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
