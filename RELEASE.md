# Orbit 0.4.63

Date: 2026-12-23

Previous version: 0.4.62

A small firm can leave HubSpot, or a spreadsheet and a shared mail folder, for Orbit, find every enquiry of its first month in one list, and take everything out again as plain files. One set of rules decides who is the same person and the same deal, whose work it is, on which day it happened and what an undo takes back, whichever tool a company comes from. A calendar, offer tool or payment tool can put its calls, offers and payments on the right deal by itself. A stop said to one tool of the company can hold in all of them: a connected tool tells Orbit and asks before each letter, and an agent can carry stops to and from the others. The owner can switch on one email for each new enquiry. SendGrid’s news about a delivery, a bounce or an unsubscribe now reaches the email it belongs to. No migration. The new permissions stops:read and stops:write are in no existing grant. Existing grants for records:write and signals:read gain uses, so review them before updating. The moves were tested with invented companies, not a real account. No known fault loses a record or moves money.

## What an agent can now do

- **Bring a company in from HubSpot** with [one command](tools/hubspot-move.md). It takes two pipelines that share a stage name, a history of more than 1,000 emails in one review, and lists who filled in an old form in the last 30 days and got no answer.
- **Bring a company in from a sheet and a mail folder** with [this guide](tools/sheet-move.md) and the same command as every CSV export. Each plan shows the deals and the money for won, lost and open, and who is put in charge, to hold against the old numbers before anything changes.
- **Take everything out again** as [CSV files](tools/leave-orbit.md). `stops.csv` names every address that may not be written to, with when and where the person said it. `contacts.csv` says who agreed to or refused a newsletter. `counts.json` holds the totals to compare, and the same folder can be brought into an Orbit again.
- **See calls, offers and payments on their deals.** `orbit.sales.list` returns what connected tools said about each deal and what could not be placed. `orbit.sales.join` settles an open one once, and later news about the same call or offer follows by itself.
- **Record a payment.** `orbit.payments.record` keeps an amount, its bank reference, its day and its bill on the deal, once. If the payment tool reports the same payment, it counts once.
- **Carry stops between tools.** `orbit.stops.read` returns who asked for no more email, with the day and the place, and a mark to go on from. `orbit.stops.take` gives Orbit up to 1,000 stops said elsewhere, also for people it has never seen. What was written, approved or scheduled for them is held back at once.
- **Answer everybody.** The waiting list keeps a person while an answer to them is saved and not sent, also after their deal is won or lost. It also shows people whose last letter came with the history from an old CRM.

An agent that tries to lift Do not contact is told that only a person can.

## What you see

- Settings › Mail has **Email me new enquiries**. It is off until the installation’s owner switches it on. It sends one email per accepted enquiry, only to that owner, through the sender that carries sign-in email. It holds a link and none of the customer’s words. Without a sender nothing goes, and the page says so.
- Settings › Capture › Website and app events has **Calls, offers and payments from another tool**. Copy the connection once and paste it in the other tool.
- A deal shows its calls, its offers and what was paid, with the source and the day of each. An amount nobody stated is shown as unknown, never as zero.
- A letter saved on a deal can be confirmed and sent by a person after the deal is won or lost.
- NOW and an empty Tasks page name your overdue tasks. A deal leaves NOW once its passed close date is cleared or moved ahead.
- When you close a deal you can give the day the customer said yes or no. The reports count it there. Left empty, it is today.
- A deal’s value can be typed the European way: 9.900,00 is nine thousand nine hundred. It was read as 9.90 before. An amount that is not clear is refused.
- An existing client who asks for something new through your own form gets a new deal, as through a website form.

## Upgrade and recovery

No migration and no new binding. Coming from a version before 0.4.61, read the notes of 0.4.61 in CHANGELOG.md first and apply its migrations.

1. Finish or undo an import that is still running. Note a restore point of the database and make a lasting copy, as [Back up the deployed database](MIGRATION-RECOVERY.md#back-up-the-deployed-database) says. The lasting copy needs the owner.
2. Give `stops:read` and `stops:write` only to an agent that carries stops between tools. No existing grant has them.
3. Review these grants with their issuer, because they gain uses without a new consent:
   - records:write adds `orbit.payments.record` and `orbit.sales.join`.
   - signals:read adds `orbit.sales.list`.
4. Clients should list the tools again after updating. Tools, arguments and answers have changed.
5. Look once at deal values that were typed with a dot for thousands, and at deals brought in from files with dates such as 03/04/2024. This version reads both rightly or refuses them. It does not change what is already saved.

SendGrid news that an earlier version set aside as a conflict is not read again. Compare the unsubscribes and bounces in SendGrid with Orbit once, and mark those people Do not contact.

If an update fails, follow [Recovery](#recovery) below.

## What the owner still does by hand

- Before a move: set the time zone and the currency, add the sellers in Settings › Team, agree to the plan and to who may be emailed. In HubSpot, a person pauses sequences and scheduled mail and switches the old form off. Rehearse the move and its undo on a scratch installation.
- Connect each calendar, offer or payment tool once. Dial and Platter get the sending side in their next versions. In them it is Settings › **The tool that keeps your deals**.
- Join a call or payment nobody could place, or let the agent do it.
- Switch on the email for new enquiries. Orbit sends none for a request that waits for your yes, only for enquiries.
- Lift Do not contact, and approve letters where company policy asks for it.
- Make the lasting copy of the database.

## Limits and known faults

No known fault loses a record or moves money. These can mislead you about money, hold work up or reach a person wrongly:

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

The moves were tried with invented companies and the documented export shapes, never with a real account. No live relay has carried Orbit mail.

## Undo

Return to signed 0.4.62 with its own source lock on the same store. There is no migration to reverse. Tried there and back once on one store with one record of each new kind.

Before going back:

1. Pause agents, and settle or reject waiting requests. A yes there to a tool 0.4.62 does not have runs nothing.
2. Disable the sources that send calls, offers and payments, or pause that in the other tools. 0.4.62 refuses such an event with 400, and a tool that follows our guide does not send it again. It has no place to take or ask for stops, so another tool gets 404 there. Have the other tools wait with letters the company starts.
3. Have the agent bring stops from other tools once more, with `orbit.stops.take`.
4. Settle open calls, offers and payments in `orbit.sales.list`.

What 0.4.62 then shows: people, companies and deals are all there, whichever way they came. Everybody who was stopped is still Do not contact, also through a stop taken from another tool. Calls, offers and payments stay stored, but the deal shows no sums for them and the new tools answer `tool_not_found`. The owner gets no email about enquiries. It can undo an import made on 0.4.63, and keeps the deals that got a payment since.

After going forward again all of it is as before: every call, offer and payment is back on its deal, an event sent again still counts once, each stop has its first day and place, and the email about enquiries is on if it was on. It can then also report enquiries of the last 24 hours.

## Recovery

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Preserve the complete installation privately, including both mail stores and their route tables, send logs, costs, migration history through 0113, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place.

The one exception is the restore point noted just before this update, when the update itself fails before any mail, enquiry or stop has been recorded since. MIGRATION-RECOVERY.md says how. It loses everything recorded after it.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
