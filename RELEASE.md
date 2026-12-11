# Orbit 0.4.32

Date: 2026-12-10

Previous version: 0.4.31

Owners can discard an unsent draft from its editor. Managers can use `orbit.drafts.discard` at the saved revision under company policy. The draft leaves NOW and Brief, and the discard appears in record activity.

Interrupted workflow runs move out of Running after 30 minutes without progress. The owner can inspect the saved actions and resume eligible runs. Orbit holds any webhook whose delivery is uncertain.

No migration or new setting. Discarded drafts remain removed. To update, take v0.4.32, run `pnpm install --frozen-lockfile` and follow the approved deployment procedure.

Before a hosted upgrade and before every hosted mutation, retry or restore, verify that a released `rer` launcher qualified for secret inheritance is first on the actual job’s PATH. Check `command -v rer` and `rer --version` there. The checkout pin alone is insufficient.

**Hosted recovery.** This supersedes all earlier Orbit advice on hosted rollback, including signed release notes and agent instructions. Do not redeploy v0.4.31 on the same D1. A previous Worker can bring back stale secrets. Never use a pre-fix receipt with opaque secrets, even if nothing seems to have changed. Installing a newer launcher cannot add missing proof.

Use only a supported return after a completed deployment. Match the environment’s receipt to the serving and previous Worker version IDs and their signed sources. Require upload acknowledgement that the new version inherited every secret from that exact predecessor without replacement. Recheck adjacent version history, unchanged settings and bindings, D1 identity and schema compatibility before any return or retry.

If anything changed or cannot be verified, stop, including during an interrupted return. Preserve the serving Worker, settings, data, receipt, journal and private backups. Refer privately to the deployment maintainer. Never switch versions manually, detach resources or redeploy an old checkout.

A failed migration calls for a Records archive restore into a separate clean environment. Local imports use an empty local destination. Neither authorizes a Worker return on the same D1.
