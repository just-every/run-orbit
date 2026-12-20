# Orbit 0.4.51

Date: 2026-12-20

Previous version: 0.4.50

Pass the same inclusive UTC asOf to orbit.drafts.read and orbit.signals.read to check a form or supply comparison. Match the contact and deal on retained approvals, receipts and dated signal links. Late reports stay out. Visibility and suppression are current. Missing records or clocks leave gaps.

## Upgrade and recovery

No migration from 0.4.50. Keep the existing full operator, read scopes and sensitive policy. Before undo, suspend cutoff reads and reconcile held requests. Signed 0.4.50 silently ignores asOf on these two tools. Pause traffic and jobs, take a private backup and rehearse 0.4.50 on a disposable copy. Keep the installation, settings, bindings, schema and migration ledger through 0101, capture terms, key deadlines, ongoing grants, revocations, Stop, erasures, holds, approvals, history and receipts. Verify retained data and access before resuming ordinary reads. Never replay intake or mail.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
