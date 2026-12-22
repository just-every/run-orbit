# Orbit 0.4.62

Date: 2026-12-22

Previous version: 0.4.61

An agent can now carry on an ordinary correspondence with people who have written back and with clients, and can move a company from a HubSpot export into Orbit and work its next week there. Plain requests to stop in English, German or Spanish are obeyed in code, for answers and new letters. One set of rules decides who may be written to and with what: nobody who refused, unsubscribed or bounced gets anything, someone who only asked a question gets the answer and no marketing, someone who withdrew an agreement to marketing gets answers only, and someone the old CRM already wrote to gets no first email. An agent can read a record’s notes and history, and list, create and finish tasks. An existing outreach:answer grant now also covers new letters to people who have written back, so review it before updating. The HubSpot move was tested with one invented company, not a real account. No new permission and no migration.

## Upgrade and recovery

Before updating, review these grants with their issuer. They gain uses without a new consent. outreach:answer, held with outreach:continue and both correspondence read scopes, no longer covers answers only. It now also covers new letters to people who have written back and to clients on a won deal. After three letters without an answer the agent may write once every 30 days. records:read adds orbit.records.history, which shows notes, calls, meetings and earlier email, and orbit.tasks.list. records:write adds orbit.tasks.create and orbit.tasks.update. Company policy treats earlier email as sensitive. Withdraw a grant, or have company policy ask for approval, if an agent should not have these uses.

Clients should list the tools again after updating. Tools and answers have changed.

The stop patterns can miss a wording. When a letter could be a refusal, or is in another language, the agent is asked how it read the letter. It then records the refusal or answers with its reading, which the approver sees and which stays on the contact and the deal. An unsubscribe, a recorded refusal, a bounce, a complaint and a plain stop cannot be overridden by an agent. Only a person lifts them. A letter that starts its own thread waits under Review until a person links it, and the agent writes nothing to that person before then.

Before relying on the HubSpot move, rehearse it on a scratch installation. It was tested with one invented company and never with a real account. Whether paused people still show as “Currently in sequence” must be checked on a real account before you follow the order of the switch. Orbit does not continue a sequence by itself: people halfway through one arrive in a list, and their next steps become tasks. Attachments do not come across. A future meeting arrives as a task, without a calendar entry. The protection against a second first email knows only the email files in the export. The owner approves who gets access and approves the reviewed plan. Each file holds at most 1,000 rows or 2 MB.

Known faults that can reach a person wrongly, and what the owner should do. No known fault can cost money.

- A stop in unusual words can be missed, and the agent can misread it. Have company policy ask for approval of letters and read the agent’s reading before you approve.
- Someone who asked a question, never agreed to marketing and wrote back can be sent an advertisement, because Orbit cannot tell one from an ordinary letter. Refuse such a letter when you approve.
- Someone the old CRM wrote to can get a second first email if the email files were not in the export. Export them before the move, or keep first emails off.
- One person with two addresses counts as two people, so a stop or an earlier email on one does not hold the other. Merge the two contacts first.
- An address that changed before a send log was loaded is matched only if Orbit already holds the old one. Add old addresses before you load the log.

Development tools: vite 8.2.6, semver 6.3.2 and seroval 1.6.11 take in security fixes. The vite fault concerned the development server only.

To undo, return to signed 0.4.61 with its own source lock on the same store. There is no migration to reverse. First pause agents, settle or reject waiting approvals, and finish or undo any import that is still running, because 0.4.61 cannot read email rows. Record a refusal on every person who asked to stop in a letter: 0.4.61 misses plain stops in German and Spanish and does not look for them in imported email. On 0.4.61 an agent is no longer stopped by email brought from another CRM, so keep first emails off. Replies that name a whole thread arrive unlinked again. Records already imported, tasks and sent letters stay. An import undo removes imported records nobody has changed, and keeps edits and contact stops.

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Preserve the complete installation privately, including both mail stores and their route tables, send logs, costs, migration history through 0108, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
