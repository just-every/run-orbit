# Orbit 0.4.53

Date: 2026-12-21

Previous version: 0.4.52

Compare repeat enquiries and supplied prospects against both retained mail histories. Inspect reply links and coverage gaps without counting an ambiguous response as a conversion. Separately authorize a manager to answer an eligible verified question or send one follow-up after a single unanswered acceptance.

## Upgrade and recovery

No migration from 0.4.52. Start fresh comparisons and grant outreach:continue separately only if intended. Before rollback pause agents and schedules, reconcile every original approval and mail receipt, reject outstanding holds and retire continuation grants. Freeze writers and timers, back up privately and rehearse signed 0.4.52 on the retained installation. Preserve both mail stores, evidence, suppression, erasures, keys, revocations, jobs, receipts and all migrations through 0101. Keep comparisons and continuation suspended. Discard old cursors and snapshots for these comparisons. Verify data and access before resuming ordinary work. Never replay intake, resend mail or restore erased data.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
