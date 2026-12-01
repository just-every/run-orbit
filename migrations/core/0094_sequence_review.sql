CREATE TABLE sequence_versions (
 sequence_id TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>0),
 author_id TEXT REFERENCES operators(id) ON DELETE SET NULL,
 name TEXT NOT NULL,
 steps_json TEXT NOT NULL,
 PRIMARY KEY(sequence_id,version)
);
CREATE TABLE sequence_batch_approvals (
 id TEXT PRIMARY KEY,
 sequence_id TEXT NOT NULL,
 version INTEGER NOT NULL,
 approver_id TEXT REFERENCES operators(id) ON DELETE SET NULL,
 approved_at TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 FOREIGN KEY(sequence_id,version) REFERENCES sequence_versions(sequence_id,version)
);
CREATE INDEX sequence_batch_approvals_approver ON sequence_batch_approvals(approver_id,approved_at);
CREATE TABLE sequence_batch_recipients (
 approval_id TEXT NOT NULL REFERENCES sequence_batch_approvals(id) ON DELETE CASCADE,
 contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
 contact_name TEXT NOT NULL,
 messages_json TEXT NOT NULL,
 PRIMARY KEY(approval_id,contact_id)
);
CREATE INDEX sequence_batch_recipients_contact ON sequence_batch_recipients(contact_id);
-- The approval covers an entire immutable batch. Erasure withdraws that batch.
CREATE TRIGGER sequence_review_erase_contact BEFORE DELETE ON contacts
WHEN NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name='archive_import') BEGIN
 DELETE FROM sequence_batch_approvals
 WHERE id IN(SELECT approval_id FROM sequence_batch_recipients WHERE contact_id=OLD.id);
END;
