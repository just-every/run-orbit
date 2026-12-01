-- RECORD-020: each company opts in independently. A preview changes no records.
CREATE TABLE company_contact_owner_rules (
 company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
 mode TEXT NOT NULL CHECK(mode IN('off','fill','sync'))
);

-- This write-through view keeps rule selection and attribution in one place
-- for every native write that can change a primary contact's ownership.
CREATE VIEW company_contact_owner_changes AS
 SELECT r.company_id,c.id AS contact_id,r.mode,x.owner_id AS previous_owner_id,
  owner.id AS owner_id,'0'||substr(upper(hex(randomblob(13))),2) AS entry_id
 FROM company_contact_owner_rules r
 JOIN contacts c ON c.company_id=r.company_id
 LEFT JOIN record_ownership x ON x.record_type='contact' AND x.record_id=c.id
 LEFT JOIN record_ownership co ON co.record_type='company' AND co.record_id=r.company_id
 LEFT JOIN operators owner ON owner.id=co.owner_id AND owner.status='active'
 WHERE x.owner_id IS NOT owner.id AND (r.mode='sync' OR (r.mode='fill' AND x.owner_id IS NULL));

CREATE TRIGGER company_contact_owner_apply INSTEAD OF INSERT ON company_contact_owner_changes
BEGIN
 INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
 VALUES(NEW.entry_id,'owner.changed',strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),'rule',NULL,
  'company-contact-owner',json_object(
   'action',iif(NEW.owner_id IS NULL,'unassigned',iif(NEW.previous_owner_id IS NULL,'assigned','reassigned')),
   'previous',NEW.previous_owner_id,'current',NEW.owner_id,
   'previousOwnerName',(SELECT display_name FROM operators WHERE id=NEW.previous_owner_id),
   'currentOwnerName',(SELECT display_name FROM operators WHERE id=NEW.owner_id),
   'rule',iif(NEW.mode='fill','Fill unassigned contact owners','Always sync primary contact owners')
  ));
 INSERT INTO timeline_entry_records VALUES(NEW.entry_id,'contact',NEW.contact_id);
 INSERT INTO record_ownership_history
 SELECT NEW.entry_id,'contact',NEW.contact_id,NEW.previous_owner_id,NEW.owner_id,NULL,NULL,'assigned',COALESCE(
  (SELECT revision FROM record_ownership WHERE record_type='contact' AND record_id=NEW.contact_id),0)+1,strftime('%Y-%m-%dT%H:%M:%fZ','now');
 INSERT INTO record_ownership(record_type,record_id,owner_id,revision,updated_at)
 VALUES('contact',NEW.contact_id,NEW.owner_id,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 ON CONFLICT(record_type,record_id) DO UPDATE SET owner_id=excluded.owner_id,revision=record_ownership.revision+1,updated_at=excluded.updated_at;
END;

CREATE TRIGGER company_contact_rule_insert AFTER INSERT ON company_contact_owner_rules
WHEN NEW.mode<>'off' AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))
BEGIN
 INSERT INTO company_contact_owner_changes SELECT * FROM company_contact_owner_changes WHERE company_id=NEW.company_id;
END;

CREATE TRIGGER company_contact_rule_update AFTER UPDATE OF mode ON company_contact_owner_rules
WHEN OLD.mode IS NOT NEW.mode AND NEW.mode<>'off' AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))
BEGIN
 INSERT INTO company_contact_owner_changes SELECT * FROM company_contact_owner_changes WHERE company_id=NEW.company_id;
END;

CREATE TRIGGER company_contact_owner_insert AFTER INSERT ON record_ownership
WHEN NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import','company_contact_owner:'||NEW.record_id))
BEGIN
 INSERT INTO company_contact_owner_changes SELECT * FROM company_contact_owner_changes
 WHERE company_id=iif(NEW.record_type='company',NEW.record_id,(SELECT company_id FROM contacts WHERE id=NEW.record_id))
  AND (NEW.record_type='company' OR (mode='sync' AND contact_id=NEW.record_id));
END;

CREATE TRIGGER company_contact_owner_update AFTER UPDATE OF owner_id ON record_ownership
WHEN OLD.owner_id IS NOT NEW.owner_id AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import','company_contact_owner:'||NEW.record_id))
BEGIN
 INSERT INTO company_contact_owner_changes SELECT * FROM company_contact_owner_changes
 WHERE company_id=iif(NEW.record_type='company',NEW.record_id,(SELECT company_id FROM contacts WHERE id=NEW.record_id))
  AND (NEW.record_type='company' OR (mode='sync' AND contact_id=NEW.record_id));
END;

CREATE TRIGGER company_contact_primary_insert AFTER INSERT ON contacts
WHEN NEW.company_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import','company_contact_owner:'||NEW.id))
BEGIN
 INSERT INTO company_contact_owner_changes SELECT * FROM company_contact_owner_changes
 WHERE company_id=NEW.company_id AND contact_id=NEW.id;
END;

CREATE TRIGGER company_contact_primary_update AFTER UPDATE OF company_id ON contacts
WHEN OLD.company_id IS NOT NEW.company_id AND NEW.company_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import','company_contact_owner:'||NEW.id))
BEGIN
 INSERT INTO company_contact_owner_changes SELECT * FROM company_contact_owner_changes
 WHERE company_id=NEW.company_id AND contact_id=NEW.id;
END;
