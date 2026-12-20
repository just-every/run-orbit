# Orbit 0.4.47

Date: 2026-12-20

Previous version: 0.4.46

Give a connected application access to the CRM records you choose for 30 days or until you revoke it. Keep selections across search pages, review the names and read more than 100 records in batches. Select related contacts, companies, meetings and handoffs individually. Older grants keep their existing access and deadlines. Reopen any unfinished consent form. Signed Business access, enquiry capture terms and the ten-minute single-use code are independent.

## Upgrade and recovery

No migration is required from 0.4.46. Before returning to the signed 0.4.46 code, pause traffic and jobs and take a private snapshot. Follow docs/DELEGATION-PROTOCOL.md to revoke every new grant of either duration and drain all outstanding codes before restarting. Keep 0101, the complete migration ledger, installation identity, prior deadlines and revocations, records, forms, receipts and history. Check retained and revoked keys on a disposable copy first. Never replay messages or intake.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
