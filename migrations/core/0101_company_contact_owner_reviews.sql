-- A review covers the entire company even when the preview only shows a sample.
-- The clock is local review state. An installation archive carries the rules
-- and ownership history, but does not carry outstanding Settings previews.
CREATE TABLE company_contact_owner_review_clocks (
 company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
 revision TEXT NOT NULL
);

CREATE TRIGGER company_contact_owner_review_contact_insert AFTER INSERT ON contacts
WHEN NEW.company_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))
BEGIN
 INSERT INTO company_contact_owner_review_clocks VALUES(NEW.company_id,hex(randomblob(16)))
 ON CONFLICT(company_id) DO UPDATE SET revision=excluded.revision;
END;

CREATE TRIGGER company_contact_owner_review_contact_update AFTER UPDATE OF company_id,name,email ON contacts
WHEN (OLD.company_id IS NOT NEW.company_id OR OLD.name IS NOT NEW.name OR OLD.email IS NOT NEW.email)
 AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))
BEGIN
 INSERT INTO company_contact_owner_review_clocks
 SELECT id,hex(randomblob(16)) FROM companies WHERE id IN(OLD.company_id,NEW.company_id)
 ON CONFLICT(company_id) DO UPDATE SET revision=excluded.revision;
END;

CREATE TRIGGER company_contact_owner_review_contact_delete BEFORE DELETE ON contacts
WHEN OLD.company_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))
BEGIN
 INSERT INTO company_contact_owner_review_clocks VALUES(OLD.company_id,hex(randomblob(16)))
 ON CONFLICT(company_id) DO UPDATE SET revision=excluded.revision;
END;

CREATE TRIGGER company_contact_owner_review_owner_insert AFTER INSERT ON record_ownership
WHEN NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))
BEGIN
 INSERT INTO company_contact_owner_review_clocks
 SELECT id,hex(randomblob(16)) FROM companies
 WHERE id=iif(NEW.record_type='company',NEW.record_id,(SELECT company_id FROM contacts WHERE id=NEW.record_id))
 ON CONFLICT(company_id) DO UPDATE SET revision=excluded.revision;
END;

CREATE TRIGGER company_contact_owner_review_owner_update AFTER UPDATE OF owner_id,revision ON record_ownership
WHEN (OLD.owner_id IS NOT NEW.owner_id OR OLD.revision IS NOT NEW.revision)
 AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))
BEGIN
 INSERT INTO company_contact_owner_review_clocks
 SELECT id,hex(randomblob(16)) FROM companies
 WHERE id=iif(NEW.record_type='company',NEW.record_id,(SELECT company_id FROM contacts WHERE id=NEW.record_id))
 ON CONFLICT(company_id) DO UPDATE SET revision=excluded.revision;
END;

CREATE TRIGGER company_contact_owner_review_owner_delete AFTER DELETE ON record_ownership
WHEN NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))
BEGIN
 INSERT INTO company_contact_owner_review_clocks
 SELECT id,hex(randomblob(16)) FROM companies
 WHERE id=iif(OLD.record_type='company',OLD.record_id,(SELECT company_id FROM contacts WHERE id=OLD.record_id))
 ON CONFLICT(company_id) DO UPDATE SET revision=excluded.revision;
END;
