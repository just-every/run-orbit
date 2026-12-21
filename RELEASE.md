# Orbit 0.4.57

Date: 2026-12-21

Previous version: 0.4.56

Sellers can trace a qualifying signed reply to the exact accepted email in either mail store. New direct sends retain their submitted Reply-To and Message-ID locally. Header-only replies, earlier unbound sends and managed returns stay in review. Signed callbacks now report a disposition for each item. This changes attribution and can expose newly linked evidence through existing reads. No new permission to answer, send or automate.

## Upgrade and recovery

Keep answering, automation and imports suspended. Review existing correspondence grants, sensitive reads and access to callback results with the issuer. A linked reply can stop follow-up. Check current visibility, suppression and Stop on every page. Keep the same contact, deal and UTC cutoff. Earlier evidence cannot establish a missing wire route. Preserve historical matches separately.

Pause agents, rules and schedules. Isolate calls, callbacks, decisions, queues, timers, submissions, imports, exports and retries outside the Worker even under Stop. Drain writers. Reconcile each attempt and uncertain delivery against the original receipts. Resolve native holds separately by original ID and revision before retiring grants. Withdraw shared links and verify denial. Back up the complete installation privately, including both mail stores, identity, keys, bindings, settings, migration history, approvals, audit, evidence, receipts, pending work, revocations, erasures and suppression. Discard old previews, draft reviews, snapshots and cursors.

Apply 0102_outbound_return_routes.sql once before starting 0.4.57. Both route tables start empty and stay installation-local. Stop if migration history differs. Keep 0102 and both route tables for recovery. Rehearse signed 0.4.56 with its own lock only for isolated health on a disposable copy of the populated installation. It can credit unbound returns and its archive catalog predates these tables. Keep all activity isolated. Return paused to matching code and lock, compare both stores and verify access and denials. Never replay, resend, reset a stop, reverse migrations, restore erased data or restore D1 in place.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
