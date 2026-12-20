# Orbit 0.4.50

Date: 2026-12-20

Previous version: 0.4.49

Use supplyReach on orbit.prospects.list to compare supplied deals by source at a fixed cutoff. Count distinct deals with accepted email, reported delivery and matched human replies separately. Check coverage and follow the receipt IDs across both mail stores. The comparison returns no message text and grants no permission to send.

## Upgrade and recovery

No migration from 0.4.49. Check the current full operator sponsor, prospects:read, records:read, drafts:read, signals:read and sensitive correspondence policy together. Ordinary supply and enquiry reads keep their existing requirements. To undo, suspend comparisons and resolve or cancel pending requests. Pause traffic and jobs, take a private snapshot and rehearse signed 0.4.49 on a disposable copy. Keep the installation, bindings, schema through 0101, migration ledger, capture terms, key deadlines, ongoing grants, revocations, Stop, erasures, records, approvals and receipts. Omit supplyReach and verify access and retained data before resuming ordinary work. Never replay intake or resend mail.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
