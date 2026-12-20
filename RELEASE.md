# Orbit 0.4.48

Date: 2026-12-20

Previous version: 0.4.47

Follow a new form enquiry from its submission receipt to a private draft and a matched reply. The agent guide explains how to distinguish signed inbound text from an operator’s observation, decide whether to qualify the open opportunity and hand off its current Orbit reference for booking. No booking or payment is made.

## Upgrade and recovery

No migration or new permissions are required from 0.4.47. To undo, pause traffic and jobs, take a private snapshot and rehearse the signed 0.4.47 build on a disposable copy. Keep the same installation, bindings, schema through 0101, migration ledger, capture terms, deadlines, ongoing grants, revocations, Stop state, records, approvals and receipts. Verify the retained state before resuming. Never replay intake or resend mail.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
