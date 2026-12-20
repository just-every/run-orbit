# Orbit 0.4.52

Date: 2026-12-20

Previous version: 0.4.51

Review a narrow workflow across more than 1,000 records and retained events. The owner can activate a complete, current preview. Scheduled checks resume across passes and avoid repeat writes. Confirmed contact deletion now redacts large groups of event receipts in the same guarded transaction, preserving anonymous cursor positions.

## Upgrade and recovery

No migration from 0.4.51. Preview drafts again. Resolve held requests and pause affected workflows, traffic and timers before rollback. Back up privately and rehearse signed 0.4.51 on a disposable copy of the retained store. Keep the same installation, bindings, migration ledger through 0101, jobs, cursors, checkpoints, erasure markers, Stop, grants, revocations, approvals and receipts. Check access and data before resuming ordinary work. Keep busy erasures and affected schedules paused on 0.4.51. Never replay work or restore erased data.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
