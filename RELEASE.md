# Orbit 0.4.59

Date: 2026-12-22

Previous version: 0.4.58

Agents can now close deals. orbit.opp.lifecycle records an open deal as won or lost with a required reason. Every existing records:write grant held by a full operator’s agent includes it, so review those grants before updating. Company policy, approval, Pause and Stop apply. Only a person reopens a deal. An agent can also see what a new installation needs next (records:read), create a pipeline or change its stages (new pipelines:write scope, in no existing grant), save what another tool says about a proposal on its deal (records:write), and list, preview and save sales reports by calendar month. Sales report previews previously stopped with an error. A proposal record is what the agent reported, not proof of delivery, signature or payment, and it never closes a deal. No migration.

## Upgrade and recovery

Before updating, review every records:write grant with its issuer. It now includes closing a deal and recording a proposal. Withdraw the grant, or have company policy ask for approval, if an agent should not do either. records:read now includes orbit.start.read, and reports:read includes orbit.reports.list. pipelines:write is a new scope that no existing grant holds. Collaborators’ agents and delegated record access can use none of these. Closing cancels the deal’s scheduled email and reopening does not bring it back. Recording a proposal puts the buyer’s unsent drafts out of date, so a scheduled one is not sent. Earlier holds on answering, imports, automation and schedules still apply. A won deal establishes neither payment nor causation.

To undo, return to signed 0.4.58 with its own source lock on the same store. There is no migration to reverse. Deals already closed stay closed until a person reopens them, saved pipelines and stages stay, and email that closing cancelled stays cancelled. Proposal records stay on the deal’s Activity. 0.4.58 does not reserve their source, orbit-proposals, so do not connect a source under that ID. On 0.4.58 an agent can no longer close a deal, and sales report previews stop with an error again.

For recovery, freeze writers and isolate traffic, calls, callbacks, decisions, approvals, queues, timers, schedules, submissions, imports, exports and retries outside the Worker even under Stop. Drain work and reconcile original effects, pending reviews and uncertainty by ID and revision. Settle or reject held closing, pipeline and proposal requests before returning. Preserve the complete installation privately, including both mail stores and their route tables, migration history through 0102, source locks, identity, settings, bindings, grants, revocations, receipts, audit, pending work, suppression and erasures. Never replay, resend, clear a stop, reverse migrations, restore erased data or restore D1 in place.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
