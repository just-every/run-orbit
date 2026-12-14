# Orbit 0.4.37

Date: 2026-12-14

Previous version: 0.4.35

In Reports → Sales forecast → Deals and reps, each deal now shows the amount multiplied by probability separately from its contribution to the weighted total. Won deals add zero to that total. Their bookings follow the actual close date, shown alongside the expected date. Forecast calculations and saved reports are unchanged.

Version 0.4.36 was never published. The release check now reviews the refreshed next action after linking a reply and requires a new decision.

## Upgrade and recovery

Use the normal signed update from 0.4.35 on the existing installation. This release adds no migrations or settings.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
