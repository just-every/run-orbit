-- NULL is an explicit open term on a new authority. Preserve every old grant,
-- including used capacity, closed windows and revocations, without republishing.
CREATE TABLE next_form_authorities(
 id TEXT PRIMARY KEY, form_id TEXT NOT NULL, form_revision INTEGER NOT NULL,
 custodian_id TEXT NOT NULL REFERENCES operators(id), artifact_hash TEXT NOT NULL,
 max_records INTEGER CHECK(max_records IS NULL OR (typeof(max_records)='integer' AND max_records>0)),
 captured_records INTEGER NOT NULL DEFAULT 0, expires_at TEXT, revoked_at TEXT,
 delegation_json TEXT CHECK(delegation_json IS NULL OR json_valid(delegation_json))
);
INSERT INTO next_form_authorities SELECT *,NULL FROM access_form_authorities;
DROP TABLE access_form_authorities;
ALTER TABLE next_form_authorities RENAME TO access_form_authorities;
