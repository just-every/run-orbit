# Orbit 0.4.38

Date: 2026-12-14

Previous version: 0.4.37

Agents can now inspect older citations when a prospect’s timing evidence conflicts across pages. Read the same company URI with `;beforeClaim=<nextClaim>` until `nextClaim` is null. The summary covers all claims on every page. The original company URI and the `prospects:read` scope still work as before.

## Upgrade and recovery

Use the normal signed update from 0.4.37 on the existing installation. This release adds no migrations or settings.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
