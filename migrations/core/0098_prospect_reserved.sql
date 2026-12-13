-- The latest exact-person stop also closes earlier first-touch sources that had no queued work.
CREATE TABLE prospect_follow_up_stops (
  contact_id TEXT PRIMARY KEY REFERENCES contacts(id) ON DELETE CASCADE,
  stopped_at TEXT NOT NULL
);

-- Private material and attributed outcomes for an existing native handoff.
CREATE TABLE prospect_reserved_acts (
  handoff_id TEXT PRIMARY KEY REFERENCES handoff_tasks(id) ON DELETE CASCADE,
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  source_signal_id TEXT REFERENCES signals(id) ON DELETE SET NULL,
  source_revision TEXT NOT NULL,
  installation_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  assignee_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK(channel IN('email','phone')),
  destination TEXT NOT NULL,
  subject TEXT,
  body TEXT NOT NULL,
  limitation TEXT NOT NULL,
  revision TEXT NOT NULL,
  authority_revision TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  report_entry_id TEXT REFERENCES timeline_entries(id) ON DELETE SET NULL,
  report_revision TEXT,
  CHECK((channel='email' AND subject IS NOT NULL) OR (channel='phone' AND subject IS NULL))
);
CREATE INDEX prospect_reserved_contact ON prospect_reserved_acts(contact_id);
CREATE INDEX prospect_reserved_signal ON prospect_reserved_acts(source_signal_id);

-- A generic handoff edit may dismiss work. Completion requires its own
-- attributed report, and editing or restoring a cancelled task cannot revive it.
CREATE TRIGGER prospect_reserved_handoff_state BEFORE UPDATE ON handoff_tasks
WHEN EXISTS(
  SELECT 1 FROM prospect_reserved_acts a WHERE a.handoff_id=OLD.id AND (
    NEW.opportunity_id<>OLD.opportunity_id OR
    (OLD.status<>'open' AND NEW.status<>OLD.status) OR
    (NEW.status='completed' AND (a.report_entry_id IS NULL OR NEW.revision IS NOT a.report_revision))
  )
)
BEGIN
  SELECT RAISE(ABORT,'Reserved act requires its native report');
END;

CREATE TRIGGER prospect_reserved_contact_changed AFTER UPDATE OF contactability,email,phone ON contacts
WHEN NEW.contactability='do_not_contact' OR NEW.email IS NOT OLD.email OR NEW.phone IS NOT OLD.phone
BEGIN
  UPDATE handoff_tasks SET status='cancelled',revision=lower(hex(randomblob(16))),updated_at=NEW.updated_at
  WHERE status='open' AND id IN(
    SELECT handoff_id FROM prospect_reserved_acts WHERE contact_id=NEW.id
    AND (NEW.contactability='do_not_contact' OR (channel='email' AND NEW.email IS NOT OLD.email)
      OR (channel='phone' AND NEW.phone IS NOT OLD.phone))
  );
END;
