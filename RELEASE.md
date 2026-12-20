# Orbit 0.4.46

Date: 2026-12-20

Previous version: 0.4.45

A full operator can delegate enquiry forms to a Business agent. Use separate scopes to prepare a page, inspect it, publish or withdraw it, and read submission receipts. Company policy determines whether publication needs approval. Choose a new-contact limit and expiry independently. A blank field leaves that term open. Renew exhausted capture with fresh authority. Existing grants keep their terms. Tool discovery follows the current grant. A submission does not override a contact stop.

## Upgrade and recovery

Back up privately and pause traffic and jobs. Apply 0101_form_capture_terms.sql before starting 0.4.46. To undo, ship a signed forward fix with 0.4.45 behavior and named columns for authority inserts. Keep 0101, the migration ledger, delegation evidence, grants, receipts, keys, submissions and token retirements. Revoke delegated and incompatible grants as described in OPERATIONS.md before serving. Never start the old Worker directly on this schema or replay intake or messages.

The instructions in the signed 0.4.35 files to return to 0.4.34 or restore a D1 bookmark in place are withdrawn. After the 0.4.35 schema changes (`0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`), recovery is forward-only on the same installation. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
