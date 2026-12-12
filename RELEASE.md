# Orbit 0.4.33

Date: 2026-12-12

Previous version: 0.4.32

When a deal lacks fields required by its destination stage, Orbit now returns `invalid_arguments` with the reason `missing_stage_fields`. Managers can check `required_fields` in `orbit.pipelines.list` with `records:read`, supply the missing values and use a new idempotency key. A stale revision still returns `revision_conflict`. Company approvals are unchanged.

No migration or new setting. Update to v0.4.33 with the usual signed update process. For local rollback, restore v0.4.32 against the same database. Completed moves remain in history.
