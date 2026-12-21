# Orbit 0.4.56

Date: 2026-12-21

Previous version: 0.4.55

An owner can stop one delegated workflow by its version and consumed preview, even after consent changes or a newer draft hides it. Other activations can still edit. A reviewer can find older buyer replies beyond the latest 50 signals and check both mail stores at one cutoff. Receipts now require independent evidence. Read grants can reveal additional historical metadata. Answer and dispatch permissions are unchanged.

## Upgrade and recovery

No migration from 0.4.55. Keep answers, unattended schedules and imports suspended. Review existing read grants with the issuer. Dated reads can show receipt metadata without both timeline links and withhold unsupported or disputed evidence. Require independent decisions on access and any answer authority. Reconcile each activation separately. After processing, retired versions disappear from the manager list even with pending approvals or queued edits. On 0.4.55 generic Pause can report success without closing the retired original or can stop an active repeat instead. In 0.4.56 match workflow, version and consumed preview in Agent activations. Check every other version, run, approval and write. Never unpause or repeat for diagnosis.

Isolate new calls, approval decisions, retries, queues and jobs outside the Worker, even under Stop. Pause agents, rules and schedules. Reconcile attempted effects against original receipts, including uncertain delivery, without resubmitting. Resolve native holds separately. Reject unexecuted requests by their original ID and revision. Only then retire affected grants. Withdraw shared links and verify denial. Drain in-flight work, freeze ingress, writers and timers and back up privately. Discard comparison cursors, evidence versions, snapshots, previews and draft reviews. Rehearse signed 0.4.55 in isolation on the same retained installation. Preserve both isolated mail stores, timers, queues, ledger, audit, grants, revocations, erasures, suppression, keys, bindings, evidence, receipts and all migrations through 0101. Verify access, data and the prior limits on discovery and pause. Keep newer calls isolated because the older door can ignore extra fields. Leave automation and imports suspended. Never replay, resend, reverse migrations, restore erased data or restore D1 in place.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
