# Orbit 0.4.30

Date: 2026-12-10

Previous version: 0.4.29

Before adding a first deal, a paired Orbit manager can call `orbit.pipelines.list` with `records:read` to find pipeline and stage IDs and required deal fields. A manager acting for the native installation owner can call `orbit.workflows.list` with `workflows:read` to see the active workflow versions, even when a newer draft exists.

No migrations. Update the checkout to v0.4.30, run `pnpm install --frozen-lockfile`, then use the installation’s existing `rer deploy` command and setup answers. To put back v0.4.29, redeploy its checkout with the same settings.
