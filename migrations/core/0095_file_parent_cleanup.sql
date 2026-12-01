CREATE TABLE deal_record_file_cleanup (
  deal_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  next_attempt_at TEXT NOT NULL,
  PRIMARY KEY (deal_id, workspace_id)
);

CREATE INDEX deal_record_file_cleanup_due ON deal_record_file_cleanup(next_attempt_at);

CREATE TRIGGER queue_deleted_deal_files BEFORE DELETE ON opportunities
WHEN NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN ('restore','archive_import'))
BEGIN
  INSERT OR IGNORE INTO deal_record_file_cleanup
  SELECT OLD.id, workspace_id, strftime('%Y-%m-%dT%H:%M:%fZ','now')
  FROM access_legacy_mapping WHERE singleton=1;
END;

-- A manual call deletion has already recorded the acting operator in the same batch.
-- During privacy erasure, leave the actor empty so cleanup does not recreate file names in history.
CREATE TRIGGER queue_erased_call_files BEFORE DELETE ON timeline_entries
WHEN OLD.kind='manual.call'
  AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN ('restore','archive_import'))
BEGIN
  INSERT OR IGNORE INTO deal_call_file_cleanup
  SELECT OLD.id, r.record_id, mapping.workspace_id, '',
    strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
  FROM timeline_entry_records r JOIN access_legacy_mapping mapping ON mapping.singleton=1
  WHERE r.timeline_entry_id=OLD.id AND r.record_type='opportunity';
END;
