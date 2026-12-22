# Orbit 0.4.61

Date: 2026-12-22

Previous version: 0.4.60

A request from your agent that waits for your yes now waits 30 days, or as long as your company’s own policy says. Until now it ended with the agent’s key, usually after about five minutes, so in practice there was no time to approve anything. The policy is checked again at your yes, so an act it now forbids does not run, and a second yes does not run it again. After No, Stop, Pause, unpairing or a withdrawn key, agent or consent it does not run. Requests already waiting when you update keep their short deadline. If you undo to 0.4.60, do not answer requests that were waiting. No migration and no new setting. Known money faults: none is known.

## Upgrade and recovery

A held call now waits 30 days, or the wait your company’s policy sets, and outlives the bearer that asked. A company policy or rule that sets a shorter wait still wins, so check it if requests still expire quickly. The policy is decided again at the yes: an act it now forbids does not run, and a yes already given is enough where it now asks for less. Keep the idempotency_key. The same call with the same key under any later bearer returns the same request and, after it ran, its one receipt. Do not call again with a new key while a request waits, and do not hold a conversation open for the answer.

The door now accepts day-long Business bearers and advertises bearer_max_lifetime_seconds 86400. A bearer of more than 15 minutes is refused once a newer policy is adopted, a Pause included. Ask Business for a new one on 401.

Requests already waiting during the update keep the short deadline they were given. Answered in time, they run. One that has expired stays expired and nothing revives it: ask again with a new idempotency_key, and it then has 30 days.

A yes for an email also needs the recipient’s sending hours, the sending limit, current evidence and consent at that moment. Otherwise the request closes without sending, and the agent asks again with a new idempotency_key. Revoking an agent inside Orbit may leave its waiting requests listed. A yes is then refused and nothing runs.

Known money faults: none is known. Orbit moves no money: orbit.refunds.record and orbit.costs.record only write down what another tool did. A saved refund cannot be changed. The same bill recorded twice counts twice, so check otherEntriesSameDay and correct it with orbit.costs.correct.

Back up the installation before updating. There is no migration and no new binding. After deploying, /.well-known/oauth-protected-resource/mcp shows bearer_max_lifetime_seconds 86400.

To undo, return to signed 0.4.60 with its own source lock on the same store. There is nothing to reverse in the database. Tell owners not to answer requests that were waiting. On 0.4.60 a request made on 0.4.61 stays listed, but a yes given after the asking bearer expired closes it as approval_authority_lost. Nothing runs, and it stays closed after going forward again: the agent must ask again. Requests nobody answered meanwhile can be answered again after going forward. 0.4.60 refuses a day-long bearer because it accepts 15 minutes at most, so Business reads the metadata again and issues short ones.

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Preserve the complete installation privately, including both mail stores and their route tables, send logs, costs, migration history through 0108, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
