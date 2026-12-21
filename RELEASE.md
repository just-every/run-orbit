# Orbit 0.4.55

Date: 2026-12-21

Previous version: 0.4.54

A manager can answer a clear current request in the buyer’s language after reviewing the complete verified thread and exact draft, even after eleven acknowledgments. Answers now require separate outreach:answer consent alongside outreach:continue, signals:read and drafts:read. A standing continuation grant still permits one eligible unanswered follow-up. Old answer approvals cannot run. The review digest binds evidence and copy. Only the manager judges intent.

## Upgrade and recovery

No migration from 0.4.54. Review standing continuation grants and external policy with the owner before enabling answers. Obtain fresh answer consent and a new signed review for each draft. First contact and internal workflows stay separate. Keep imports paused. Isolate new calls, approval decisions, retries, queues and jobs outside the Worker, even under Stop. Pause agents, rules and schedules. Reconcile attempted effects against original receipts, including uncertain delivery, without resubmitting. Resolve native holds separately. Reject unexecuted requests by their original ID and revision. Only then retire affected grants. Withdraw shared links and verify denial. Drain in-flight work, freeze ingress, writers and timers and back up privately. Discard comparison cursors, evidence versions, snapshots, previews and draft reviews. Rehearse signed 0.4.54 in isolation on the same retained installation. Preserve both mail stores, timers, queues, ledger, audit, grants, revocations, erasures, suppression, keys, bindings, evidence, receipts and all migrations through 0101. Verify access, data and the prior English question and ten-reply restrictions. Keep newer calls isolated because the older door can ignore extra fields. Leave automation and imports suspended. Never replay, resend, reverse migrations, restore erased data or restore D1 in place.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
