# Orbit 0.4.32

Date: 2026-12-10

Previous version: 0.4.31

Owners can discard an unsent draft from its editor. Managers can use `orbit.drafts.discard` at the saved revision under company policy. The draft leaves NOW and Brief, and the discard appears in record activity.

Interrupted workflow runs move out of Running after 30 minutes without progress. The owner can inspect the saved actions and resume eligible runs. Orbit holds any webhook whose delivery is uncertain.

No migration or new setting. Update to v0.4.32, run `pnpm install --frozen-lockfile`, and redeploy as usual. To put back, redeploy v0.4.31 on the same database. Discarded drafts remain removed.
