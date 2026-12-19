# Orbit 0.4.42

Date: 2026-12-20

Previous version: 0.4.41

Orbit now counts qualified conversations by lead source. A customer reply and a subsequent qualifying stage change must belong to the supplied deal. Full sellers can read the linked reply. Adding a batch keeps earlier evidence valid. Refusals explain the next step, and Business can retire an individual access token.

## Upgrade and recovery

Use the signed update from 0.4.41. Apply `0100_agent_access_revocations.sql` before serving requests. Keep the revocation table and migration history during recovery. For a put-back, release a signed forward fix that reverts the reporting change while retaining token retirement.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
