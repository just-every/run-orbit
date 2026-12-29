-- Installation-private companions to the two prospect mail requests. A No is
-- the approval's state, never a copy of a preview, a name or someone's reason.
-- Drafts can be edited or discarded. A different draft can repeat the words.
CREATE TABLE orbit_draft_requests (
  approval_id TEXT PRIMARY KEY REFERENCES agent_door_approvals(id) ON DELETE CASCADE,
  draft_id TEXT,
  revision INTEGER,
  contact_id TEXT,
  words TEXT CHECK(words IS NULL OR (length(words)=64 AND words NOT GLOB '*[^0-9a-f]*'))
);
CREATE INDEX orbit_draft_version ON orbit_draft_requests(draft_id,revision);
CREATE INDEX orbit_draft_words ON orbit_draft_requests(words);
CREATE INDEX orbit_draft_recipient ON orbit_draft_requests(contact_id);

-- Read old labels only here, including requests that are still waiting at
-- upgrade. Earlier releases could keep the revision without the words, or
-- lose both. Never infer the old words or revision from today's draft.
WITH previous AS (
  SELECT a.id,a.saved,
    coalesce(json_extract(a.saved,'$.args.id'),json_extract(a.saved,'$.summary.target.id')) AS draft,
    coalesce(json_extract(a.saved,'$.args.contact_id'),
      CASE WHEN json_extract(a.saved,'$.summary.nativeTarget.kind')='contact'
        THEN json_extract(a.saved,'$.summary.nativeTarget.id') END,
      CASE WHEN json_extract(admission.row,'$.resource.kind')='contact'
        THEN json_extract(admission.row,'$.resource.id') END) AS contact
  FROM agent_door_approvals a LEFT JOIN agent_door_audit admission ON admission.id=json_extract(a.saved,'$.decision_id')
  WHERE (a.state='rejected' OR (a.state IN ('pending','executing') AND json_type(a.saved,'$.args')='object'))
    AND json_extract(a.saved,'$.tool') IN ('orbit.prospects.contact','orbit.prospects.continue')
    AND json_type(a.saved,'$.tombstone') IS NULL AND json_extract(a.result,'$.code') IS NOT 'subject_erased'
    AND json_extract(a.saved,'$.withdrawn') IS NOT 'subject_erased'
    AND json_extract(a.saved,'$.summary.withheld[0]') IS NOT 'erased'
), known AS (
  SELECT id,
    CASE WHEN typeof(draft)='text' AND length(draft) BETWEEN 1 AND 128 AND draft NOT GLOB '*[^A-Za-z0-9_-]*' THEN draft END AS draft,
    CASE WHEN typeof(contact)='text' AND length(contact) BETWEEN 1 AND 128 AND contact NOT GLOB '*[^A-Za-z0-9_-]*' THEN contact END AS contact,
    coalesce(json_extract(saved,'$.args.revision'),
      (SELECT CASE WHEN count(*)=1 AND value='Draft revision: '||cast(substr(value,17) AS INTEGER)
        THEN cast(substr(value,17) AS INTEGER) END FROM json_each(saved,'$.summary.items')
        WHERE type='text' AND value GLOB 'Draft revision: *')) AS revision,
    (SELECT CASE WHEN count(*)=1 THEN substr(value,8) END FROM json_each(saved,'$.summary.items')
      WHERE type='text' AND value GLOB 'Words: *') AS words
  FROM previous
)
INSERT INTO orbit_draft_requests(approval_id,draft_id,revision,contact_id,words)
SELECT id,draft,CASE WHEN typeof(revision)='integer' AND revision>0 THEN revision END,
  -- Reviewing an edit can change the recipient. Only the very same version
  -- can narrow the hold if neither the decision nor its audit named one.
  coalesce(contact,(SELECT recipient_contact_id FROM record_mail_drafts d WHERE d.id=known.draft AND d.revision=known.revision),
    (SELECT recipient_contact_id FROM drafts d WHERE d.id=known.draft AND d.revision=known.revision)),
  CASE WHEN length(words)=64 AND words NOT GLOB '*[^0-9a-f]*' THEN words END
FROM known;

-- The typed arguments and the door's digest of the rendered email are
-- bound at opening. A change of state to rejected keeps these facts in
-- the same transaction even when the door drops the entire preview.
CREATE TRIGGER orbit_draft_request AFTER INSERT ON agent_door_approvals
WHEN NEW.state='pending' AND json_extract(NEW.saved,'$.tool') IN ('orbit.prospects.contact','orbit.prospects.continue')
BEGIN
  INSERT INTO orbit_draft_requests(approval_id,draft_id,revision,contact_id,words)
    VALUES(NEW.id,json_extract(NEW.saved,'$.args.id'),json_extract(NEW.saved,'$.args.revision'),
      coalesce(json_extract(NEW.saved,'$.args.contact_id'),(SELECT json_extract(row,'$.resource.id') FROM agent_door_audit
        WHERE id=json_extract(NEW.saved,'$.decision_id') AND json_extract(row,'$.resource.kind')='contact')),
      json_extract(NEW.saved,'$.reads."the addressed email"'));
END;

-- A targeted erasure can leave a rejected state with an erased result.
-- A general removal of labels on other decisions leaves their Nos alone.
CREATE TRIGGER orbit_draft_request_closed AFTER UPDATE OF state,saved,result ON agent_door_approvals
WHEN NEW.state NOT IN ('pending','executing','rejected')
  OR (NEW.state<>'rejected' AND json_type(NEW.saved,'$.args') IS NULL)
  OR json_type(NEW.saved,'$.tombstone') IS NOT NULL OR json_extract(NEW.result,'$.code')='subject_erased'
  OR json_extract(NEW.saved,'$.withdrawn')='subject_erased'
BEGIN
  DELETE FROM orbit_draft_requests WHERE approval_id=NEW.id;
END;
