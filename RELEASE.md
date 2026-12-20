# Orbit 0.4.45

Date: 2026-12-20

Previous version: 0.4.44

Give each new lead a unique deliveryKey within its source. After a lost acknowledgement, a full operator with prospects:read can call orbit.prospects.read_delivery with sourceName and deliveryKey. Use the original opportunityId as supplyOpportunityId in orbit.prospects.list to check the linked reply and strictly later qualification separately from current lifecycle. Existing matches and suppressed leads create no delivery evidence. A match grants no contact permission and proves neither attribution nor payment.

## Upgrade and recovery

Use the signed update from 0.4.44. No migration is required. To undo, restore the 0.4.44 code in a signed forward release on the same installation. Keep 0100_agent_access_revocations.sql, the complete migration ledger, all data, delivery keys and token retirements. Never redeliver leads or replay messages.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
