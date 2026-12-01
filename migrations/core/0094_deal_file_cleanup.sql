CREATE TABLE deal_file_cleanup (
  workspace_id TEXT NOT NULL,
  deal_id TEXT NOT NULL,
  call_id TEXT NOT NULL,
  cursor TEXT,
  PRIMARY KEY (workspace_id, deal_id, call_id)
);

CREATE TRIGGER deal_file_cleanup_deal BEFORE DELETE ON opportunities
WHEN NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN ('restore','archive_import'))
BEGIN
  INSERT OR IGNORE INTO deal_file_cleanup(workspace_id, deal_id, call_id)
    SELECT workspace_id, OLD.id, '' FROM access_legacy_mapping WHERE singleton=1;
END;

CREATE TRIGGER deal_file_cleanup_call BEFORE DELETE ON timeline_entries
WHEN OLD.kind='manual.call'
  AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN ('restore','archive_import'))
BEGIN
  INSERT OR IGNORE INTO deal_file_cleanup(workspace_id, deal_id, call_id)
    SELECT m.workspace_id, r.record_id, OLD.id
    FROM timeline_entry_records r CROSS JOIN access_legacy_mapping m
    WHERE r.timeline_entry_id=OLD.id AND r.record_type='opportunity' AND m.singleton=1;
END;

CREATE TRIGGER deal_file_cleanup_call_kind BEFORE UPDATE OF kind ON timeline_entries
WHEN OLD.kind='manual.call' AND NEW.kind<>'manual.call'
  AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN ('restore','archive_import'))
BEGIN
  INSERT OR IGNORE INTO deal_file_cleanup(workspace_id, deal_id, call_id)
    SELECT m.workspace_id, r.record_id, OLD.id
    FROM timeline_entry_records r CROSS JOIN access_legacy_mapping m
    WHERE r.timeline_entry_id=OLD.id AND r.record_type='opportunity' AND m.singleton=1;
END;
