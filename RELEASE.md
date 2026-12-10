# Orbit 0.4.31

Date: 2026-12-10

Previous version: 0.4.30

Orbit 0.4.31: a company's agent can read Orbit's whole event log. `orbit.events.list` failed once the log held many events the caller may not see, because checking each one used up the request's database allowance; a call can now return fewer events than `limit`, or none, while `cursor` moves on. Pass `cursor` as `after` and read on until a call returns no events and the same cursor. Events still come oldest first, each once, and only for records the caller may read. Orbit now builds with rer 0.2.231 (from 0.2.224), whose agent-door check follows that cursor.

No migration, no data change and no new setting. Update: move the checkout to v0.4.31, run `pnpm install --frozen-lockfile`, then the same `rer deploy` command the installation uses. Put-back to v0.4.30: nothing to undo; deploy v0.4.30 from its checkout. A cursor from 0.4.31 still reads on under 0.4.30.
