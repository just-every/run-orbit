# Orbit 0.4.35

Date: 2026-12-13

Previous version: 0.4.34

A company agent can prepare and send the exact first email for a current website enquiry that permits a one-to-one reply. Orbit uses the company’s configured sender, policy and Pause. A verified reply stops queued follow-ups for that person, including on other opportunities. Activity retains the reply and the sender’s acceptance receipt.

When the customer requested a phone callback, the agent can prepare the number and opener for the installation owner’s configured calling line. The owner takes the call and records the outcome. The agent can verify any matching signed call receipt.

The signed Orbit door can track a native shortlist and dated evidence for fit, role and timing. Archive transfer preserves evidence, holds unresolved sends for review and cancels queued work.

## Upgrade and recovery correction

The signed 0.4.35 release files still contain earlier recovery advice. The instructions to return to 0.4.34 or restore a D1 bookmark in place are withdrawn.

The signed update from 0.4.34 to 0.4.35 runs three D1 migrations in order, `0097_prospect_evidence.sql`, `0098_prospect_reserved.sql` and `0099_handoff_contact_erasure.sql`. The last replaces the contact erasure trigger to preserve unrelated handoffs on shared deals. Keep the existing installation, bindings and settings. Use 0.4.35 for portable archives with the new evidence tables.

After the schema changes, recovery is forward-only on the same installation. On both releases, rer 0.2.251 refuses `--put-back` before running Orbit’s custom deploy hook. Do not return to 0.4.34, switch Workers manually, restore D1 in place or replay messages.

If validation fails or the installed version is unknown, stop. Preserve the installation identity, serving Worker, settings, bindings, D1, complete migration history, deployment receipts, pending work and private backups for a signed forward fix. MIGRATION-RECOVERY.md describes separate recovery from a verified Records archive in a clean environment with a compatible edition.
