# Orbit 0.4.29

Date: 2026-12-10

Previous version: 0.4.28

Orbit 0.4.29: a company's agent can read where its deal moved. After `orbit.records.update` moves a deal to another stage, `orbit.records.read` of that deal (with `stage_id` in the read) now returns `movementHistory`: each move's previous and destination pipeline and stage, when it happened and who made it, from Orbit's own deal history. It returned only the new stage. Full operators get the history; collaborators and selected delegation credentials keep their existing scope.

No migration, no data change and no new setting. Update: move the checkout to v0.4.29, run `pnpm install --frozen-lockfile`, then the same `rer deploy` command the installation uses. Put-back to v0.4.28: nothing to undo; deploy v0.4.28 from its checkout.
