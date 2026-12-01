CREATE TABLE deal_file_deletions (
  object_key TEXT PRIMARY KEY,
  operation_id TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX deal_file_deletions_operation ON deal_file_deletions(operation_id);
CREATE INDEX deal_file_deletions_pending
  ON deal_file_deletions(object_key) WHERE completed_at IS NULL;

CREATE TABLE deal_call_file_cleanup (
  call_id TEXT NOT NULL,
  deal_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  next_attempt_at TEXT NOT NULL,
  PRIMARY KEY (call_id, deal_id)
);

CREATE INDEX deal_call_file_cleanup_due ON deal_call_file_cleanup(next_attempt_at);
