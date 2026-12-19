# Orbit 0.4.40

Date: 2026-12-19

Previous version: 0.4.39

An agent can now send a first email to a CRM prospect who never enquired, backed by its own dated fit and eligibility claims; the reply lands on the same opportunity in NOW as Customer reply.

## Upgrade and recovery

Use the normal signed update from 0.4.39 on the existing installation. This release adds no migrations or settings. Research-based first emails follow the installation’s one-to-one opt-out setting; check it under Settings before outbound.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
