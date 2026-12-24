# Orbit 0.4.67

Date: 2026-12-24

Previous version: 0.4.66

**Taking back a lasting yes now holds, also when an earlier yes finishes late.** From 0.4.61 to 0.4.66, a permission the owner took back could return that way, and the next first email went out without asking. The update does not remove a permission that already came back. Look at Agents before agents send again.

## What you see

The owner answers an agent's first email to a stranger with **Yes, to this and later ones** or **Yes to this one only**. Lasting permissions stand on **Agents** (`/agents`) under **Goes out without asking you**, each with **Take back**.

A take-back now answers every yes pressed before it. An earlier yes that finishes afterwards still sends its own email once and leaves no permission behind. A lasting yes given after the take-back counts as before.

**Company policy still decides what the next one does.** The page and the answers agents read now say so.

| Company policy after the take-back | The next first email |
| --- | --- |
| Only a general rule for all work allows it | Asks the owner, unless they have given a newer lasting yes |
| A rule for **Sending outside the company** says **Allow** | Goes out without asking |
| The rule that applies says **Ask first** | Asks whoever that rule names |
| The rule that applies says **Block** | Is refused, and nobody is asked |

**What a take-back does not cancel.** An email that has left cannot be recalled. An approved email that waits for sending hours or a sending limit ends only if its own yes gave the permission taken back. The others still leave. **Ask first** does not stop them either. Open the email and discard its draft, or choose **Pause agents**, which ends every approved agent email that still waits.

**What an agent can do.** It can read whether the next first email asks (`first_email` in `orbit.start.read`), read what became of an approved email, and discard a draft where its permission and company policy allow. It cannot take back a yes, answer its own request or change the policy.

## Upgrade and recovery

From 0.4.66 there is no migration, new binding, setting or permission to grant. Orbit keeps rer 0.2.282, Node 22.20.0 and pnpm 10.12.4. For an earlier version follow [the update table](MIGRATION-RECOVERY.md#from-the-version-you-have-to-the-newest), including the steps for 0.4.65 and 0.4.66.

1. Set **Sending outside the company** to **Ask first** under **Agent policy** on Agents, or with **Manage policy in Business**. Keep any stricter rule and check rules for a single agent. Let every yes already pressed show its outcome.
2. Pause sending and other writes, settle waiting approvals and finish or undo any import in progress. Record the current commit and source lock. Back up the stopped installation and rehearse on a separate copy. For a deployed Orbit, [take a restore point and a lasting copy](MIGRATION-RECOVERY.md#back-up-the-deployed-database).
3. After updating, [check lasting permissions](MIGRATION-RECOVERY.md#check-lasting-permissions). Take back what should ask again, look at each approved email that still waits, and read the policy once more. Only then choose the policy you want and let agents work again.
4. **Keep every hold you still have from 0.4.66.** If you loaded send logs with 0.4.65 or earlier, keep sending off until you have [checked them](MIGRATION-RECOVERY.md#check-earlier-send-logs). Those files keep their old reading. Load a corrected export before removing the old one, review waiting drafts and queued follow-ups, and [carry stops in both directions](docs/AGENT-DOOR.md#carry-stops-from-a-send-log). Review agents with `prospects:write`, because loading a send log can stop customer mail.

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

### Taking back a lasting yes

- A permission stored before the update stays until the owner takes it back.
- A yes whose outcome is unknown stays unknown. Do not press again or resend. Check with the mail provider first.
- When the owner of the company changes, the former owner's lasting yes stops counting. The new owner is asked.
- The crossed order was tested on this version of Orbit's approval code inside a test app, with invented data. The built Orbit ran its own test of the lasting yes, the take-back and each policy above. Neither covered hosting or live mail.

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

**To undo a lasting yes**, choose **Take back** under **Goes out without asking you**. Then check the approved emails that still wait.

**To undo a load of sent mail**, choose **Remove** beside it and confirm **Remove file**. Orbit forgets sends held only there. Recorded stops survive removal, undo of a separate CRM import, re-import and a later file saying Sent. Only a person can clear **Do not contact** after checking permission. Clearing it never restarts cancelled mail. Review any draft afresh.

**To undo the update**, first set **Sending outside the company** to **Ask first**, take back every lasting yes and wait until every yes shows its outcome. In 0.4.66 a yes that finishes late can bring a permission back. Then stop sending, traffic and jobs, pause agents, settle pending work and make a fresh private copy. Return to signed 0.4.66 with its own source lock on the current store. Leave migration 0114 and the rest of the history in place. Follow [Going back](MIGRATION-RECOVERY.md#going-back). Replacing the store with a pre-update backup would lose later stops, erasures and mail history.

While on 0.4.66, stay on **Ask first** and answer with **Yes to this one only**. Stops, holds and the review of waiting drafts survive the way back. This return was not rehearsed on its own. 0.4.67 changes no stored format.

## Recovery

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Preserve the complete installation privately, including both mail stores and their route tables, send logs, costs, migration history through 0114, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place.

The one exception is the restore point noted just before this update, when the update itself fails before any mail, enquiry or stop has been recorded since. MIGRATION-RECOVERY.md says how. It loses everything recorded after it.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
