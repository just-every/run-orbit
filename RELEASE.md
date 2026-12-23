# Orbit 0.4.61

Date: 2026-12-22

Previous version: 0.4.60

Somebody who writes to your company can be answered at any hour, you have 30 days to say yes to a request from your agent, and approved outreach can go out from your company’s own domain. An agent’s answer to a person’s own enquiry or latest letter goes at any time, also the second time and at the weekend; first emails, follow-ups, new letters and sequences keep to weekday sending hours. A request that waits for your yes waits 30 days, or as long as your company’s own policy says, instead of ending with the agent’s key after about five minutes. The first email an agent starts to a stranger now waits for your yes, even where one rule lets everything run. You say yes to that email or to later ones too, at any hour, and can take it back. An email you approve outside sending hours leaves by itself once when they open. Company mail needs a Business whose relay supports it. An agent can also carry on an ordinary correspondence with people who have written back and with clients, and can move a company from a HubSpot export into Orbit and work its next week there. Plain requests to stop in English, German or Spanish are obeyed in code. An existing outreach:answer grant now also covers new letters to people who have written back, so review it before updating. Two migrations that only add tables, and no new permission. The HubSpot move was tested with one invented company, not a real account, and no live relay has carried Orbit mail. Known money faults: none is known.

## Who may be written to

Nobody who refused, unsubscribed or bounced gets anything. Someone who only asked a question gets the answer and no marketing. Someone who withdrew an agreement to marketing gets answers only, and someone the old CRM already wrote to gets no first email. A second enquiry from the same person permits its own answer: only email with them since that enquiry arrived closes it. The new orbit.waiting.list shows enquiries and replies nobody has answered, oldest first. An agent can read a record’s notes and history, and list, create and finish tasks.

## Company mail

Company mail needs a Business whose relay supports it. A company’s own mail relay can carry Orbit’s outreach to customers and prospects from the company’s domain. Orbit uses it when `MAIL_PROVIDER=rer` and the path of `MAIL_RELAY_URL` is exactly `/api/managed-mail/send`, once that relay answers `outside/status` for `MAIL_API_KEY`. Until it does, and with any other address, the managed route is unchanged. See [the mail guide](docs/managed-mail-relay.md#mail-to-people-outside-the-company).

**A company without it sees no change.** Approved mail goes by the route it used before, with the same sender, footer and opt-out setting. Settings → Mail says nothing about company mail, and nothing new has to be turned on.

**A company with it:**

- After the update approved mail to customers and prospects is kept as a draft until the company’s owner turns on “Mail to customers and prospects” in Settings > Domain.
- The relay adds the sender name, the footer and the one-click unsubscribe link. Orbit adds nothing.
- Set `MAIL_REPLY_TO` to the address whose replies reach Orbit. Without it replies go to the company’s support email or owner, and Orbit does not see them, not even a request to stop.
- Orbit gives the relay everyone who told the company to stop. A stop there ends every newsletter and list the company sends that person, so `orbit.contacts.record_refusal` now also ends their newsletters. Settings → Mail lists the people for whom Orbit cannot tell whether they asked.
- A lost answer is settled by asking the relay. Mail that may have arrived is never sent again; it stays `delivery-unknown` for a person.
- The relay’s limits are 3 a day to one person, 200 an hour and 1,000 a day for the company.

## Upgrade and recovery

Before updating, review these grants with their issuer. They gain uses without a new consent.

- outreach:send and outreach:answer now also send answers at night and at the weekend.
- signals:read adds orbit.waiting.list, which names the people waiting.
- outreach:answer, held with outreach:continue and both correspondence read scopes, no longer covers answers only. It also covers new letters to people who have written back and to clients on a won deal. After three letters without an answer the agent may write once every 30 days.
- records:read adds orbit.records.history, which shows notes, calls, meetings and earlier email, and orbit.tasks.list.
- records:write adds orbit.tasks.create and orbit.tasks.update.

Company policy treats earlier email as sensitive. Withdraw a grant, or have company policy ask for approval, if an agent should not have these uses. Clients should list the tools again after updating. Tools and answers have changed.

Back up the installation before updating and apply migrations 0107 and 0113, in that order. The numbers 0109 to 0112 do not exist in this release. There is no new binding. After deploying, `/.well-known/oauth-protected-resource/mcp` shows `bearer_max_lifetime_seconds` 86400.

## Requests that wait for a person

A held call waits 30 days, or the wait your company’s policy sets, and outlives the bearer that asked. A company policy or rule that sets a shorter wait still wins, so check it if requests still expire quickly. The policy is decided again at the yes: an act it now forbids does not run, and a yes already given is enough where it now asks for less. Keep the idempotency_key. The same call with the same key under any later bearer returns the same request and, after it ran, its one receipt. Do not call again with a new key while a request waits, and do not hold a conversation open for the answer.

The door accepts day-long Business bearers. A bearer of more than 15 minutes is refused once a newer policy is adopted, a Pause included. Ask Business for a new one on 401.

Requests already waiting during the update keep the short deadline they were given. Answered in time, they run. One that has expired stays expired: ask again with a new idempotency_key, and it then has 30 days.

A yes for an email also needs current evidence and consent at that moment. Otherwise the request closes without sending, and the agent asks again with a new idempotency_key. Revoking an agent inside Orbit may leave its waiting requests listed. A yes is then refused and nothing runs. Orbit does not yet email the owner about a new enquiry or a waiting request.

## The owner’s yes before a first email

The first email the company starts to somebody who has not written to it waits for the owner’s yes. A rule for `*` alone is not that yes, also when it has a limit or a review. The owner says yes to this email only, or to this and later ones, and takes a lasting yes back on the Agents page. Answers to an enquiry and letters to people who have written back do not wait for it.

**Read your policy before updating.** A rule that names the class `external` and says `autonomous` counts as the owner’s yes from this release on, also one that already stands in the policy. Stricter rules decide as before.

A lasting yes ends when the email it was given for is refused at that moment. If a later version words the kind of send differently, a waiting request closes and the agent asks again. A No holds for that exact draft, also under a lasting yes.

An agent can ask at any hour, and the owner can say yes at any hour. Outside the recipient’s sending hours, or while the sending limit is used up, the approved email is kept, its page says when it goes, and it leaves by itself once. Discarding the draft, a reply, a refusal, a closed deal, a yes taken back, Pause, Stop or a changed policy ends it unsent, and the deal says why.

A paired Business that reads requests shows the exact email on the owner’s Today. This is so for every held call that only the owner can answer, not only for emails. A Business older than this contract refuses the request, and the call then waits on Orbit’s own Agents page. A request already waiting at the update never reaches Today; answer it on the Agents page.

## Website forms withdrawn for abuse

People who asked through a page before it was withdrawn still get their one answer. `orbit.forms.withdraw` takes `stopAnswers: true` for a page that was wrong or abused. Pages withdrawn for abuse before this release carry no such stop: withdraw each again with `stopAnswers: true`.

## Limits and known faults

The stop patterns can miss a wording. When a letter could be a refusal, or is in another language, the agent is asked how it read the letter. It then records the refusal or answers with its reading, which the approver sees and which stays on the contact and the deal. An unsubscribe, a recorded refusal, a bounce, a complaint and a plain stop cannot be overridden by an agent. Only a person lifts them. A letter that starts its own thread waits under Review until a person links it, and the agent writes nothing to that person before then.

Before relying on the HubSpot move, rehearse it on a scratch installation. It was tested with one invented company and never with a real account. Whether paused people still show as “Currently in sequence” must be checked on a real account before you follow the order of the switch. Orbit does not continue a sequence by itself: people halfway through one arrive in a list, and their next steps become tasks. Attachments do not come across. A future meeting arrives as a task, without a calendar entry. The owner approves who gets access and approves the reviewed plan. Each file holds at most 1,000 rows or 2 MB.

Known faults that can reach a person wrongly, and what the owner should do:

- A stop in unusual words can be missed, and the agent can misread it. Have company policy ask for approval of letters and read the agent’s reading before you approve.
- Someone who asked a question, never agreed to marketing and wrote back can be sent an advertisement, because Orbit cannot tell one from an ordinary letter. Refuse such a letter when you approve.
- Someone the old CRM wrote to can get a second first email if the email files were not in the export. Export them before the move, or keep first emails off.
- One person with two addresses counts as two people, so a stop or an earlier email on one does not hold the other. Merge the two contacts first.
- An address that changed before a send log was loaded is matched only if Orbit already holds the old one. Add old addresses before you load the log.
- After a No the draft stays saved with a working send button for people. Discard it if nobody should send it.

While mail to customers is switched off, a first email is refused before the owner is asked.

Known money faults: none is known. Orbit moves no money: orbit.refunds.record and orbit.costs.record only write down what another tool did. A saved refund cannot be changed. The same bill recorded twice counts twice, so check otherEntriesSameDay and correct it with orbit.costs.correct.

Development tools: vite 8.2.6, semver 6.3.2 and seroval 1.6.11 take in security fixes. The vite fault concerned the development server only.

## Undo

Return to signed 0.4.60 with its own source lock on the same store, leaving the 0107 and 0113 tables in place. Do not reverse the migrations.

**0.4.60 does not know the owner’s yes.** Under a rule that lets everything run it sends first emails to strangers without asking. Have company policy ask for approval of external sends, or keep agents paused, before going back.

Before going back:

1. Pause agents, settle or reject waiting requests, and finish or undo any import that is still running, because 0.4.60 cannot read email rows.
2. Settings → Mail must show no email that is not confirmed as sent and nobody waiting to be passed on to the relay.
3. Ask the owner to turn the company mail switch off. Read each kept email and do not retry it on 0.4.60: a retry there hands the words to the relay as ordinary mail, with no reply address, and with an unsubscribe link only if Orbit’s own opt-out setting is on.

What 0.4.60 then shows, tried there and back once on one store with a synthetic relay: a waiting request is listed as still waiting, with its 30-day date; an email the relay sent reads as accepted, in the contact’s history and to the agent, and repeating the call sends nothing; there is no company mail section; and nothing goes to the relay until somebody sends or retries. An approved email still waiting for its hours does not leave there. A lasting yes stays saved, cannot be taken back there, and counts again after going forward.

A copy or restore of the whole database brings back the yeses it held, so take back those that no longer hold. A Records archive does not carry them.

**Tell owners not to answer old requests after going back.** On 0.4.60 a request made on 0.4.61 stays listed, but a yes given after the asking bearer expired closes it as `approval_authority_lost`. Nothing runs, and it stays closed after going forward again: the agent must ask again. Requests nobody answered meanwhile can be answered again after going forward. 0.4.60 refuses a day-long bearer because it accepts 15 minutes at most, so Business reads the metadata again and issues short ones.

0.4.60 does not tell the relay who asked to stop. After going forward again, an unsubscribe recorded meanwhile reaches the relay within a day, with the next daily comparison, and a person who was only marked Do not contact is listed in Settings → Mail for somebody to say whether they asked. Make no archive with it on this store: it does not know that the 0107 and 0113 tables stay behind. Record a refusal on every person who asked to stop in a letter: 0.4.60 misses plain stops in German and Spanish. Replies that name a whole thread arrive unlinked again, and records already imported, tasks and sent letters stay.

## Recovery

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Preserve the complete installation privately, including both mail stores and their route tables, send logs, costs, migration history through 0113, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
