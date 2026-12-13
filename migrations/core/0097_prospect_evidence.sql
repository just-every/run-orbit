-- A shortlist entry is an overlay on the native company, never a CRM record.
CREATE TABLE prospect_candidates (
 company_id TEXT NOT NULL PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
 contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
 opportunity_id TEXT REFERENCES opportunities(id) ON DELETE SET NULL,
 revision INTEGER NOT NULL CHECK(revision > 0),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX prospect_candidates_contact ON prospect_candidates(contact_id);
CREATE INDEX prospect_candidates_opportunity ON prospect_candidates(opportunity_id);

-- Advance the selection revision when native erasure clears a foreign key.
CREATE TRIGGER prospect_selection_erased AFTER UPDATE OF contact_id, opportunity_id ON prospect_candidates
WHEN NEW.revision = OLD.revision
 AND (NEW.contact_id IS NOT OLD.contact_id OR NEW.opportunity_id IS NOT OLD.opportunity_id)
 AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name='restore')
BEGIN
 UPDATE prospect_candidates SET revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
 WHERE company_id=NEW.company_id;
END;

CREATE TABLE prospect_evidence_claims (
 id TEXT NOT NULL PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES prospect_candidates(company_id) ON DELETE CASCADE,
 contact_id TEXT REFERENCES contacts(id) ON DELETE CASCADE,
 opportunity_id TEXT REFERENCES opportunities(id) ON DELETE CASCADE,
 dimension TEXT NOT NULL CHECK(dimension IN ('fit','role','timing','email_eligibility')),
 value TEXT NOT NULL CHECK(length(value) BETWEEN 1 AND 200),
 comparison_key TEXT NOT NULL,
 note TEXT CHECK(note IS NULL OR length(note) BETWEEN 1 AND 500),
 basis TEXT NOT NULL CHECK(basis IN ('observed','inferred')),
 record_version TEXT NOT NULL,
 signal_id TEXT REFERENCES signals(id) ON DELETE CASCADE,
 signal_version TEXT,
 source_url TEXT CHECK(source_url IS NULL OR (source_url GLOB 'https://*' AND length(source_url)<=1000)),
 source_version TEXT CHECK(source_version IS NULL OR length(source_version) BETWEEN 1 AND 160),
 observed_at TEXT NOT NULL,
 expires_at TEXT NOT NULL CHECK(expires_at > observed_at),
 recorded_at TEXT NOT NULL,
 recorded_by TEXT REFERENCES operators(id) ON DELETE SET NULL,
 invalidated_at TEXT,
 invalidation TEXT CHECK(invalidation IN ('selection_changed','superseded','withdrawn')),
 CHECK(dimension='role'
    OR (dimension='fit' AND value IN ('fit','not_fit'))
    OR (dimension='timing' AND value IN ('now','later','no_current_signal'))
    OR (dimension='email_eligibility' AND value IN ('supports','raises_concern'))),
 CHECK(contact_id IS NULL OR opportunity_id IS NULL),
 CHECK(dimension NOT IN ('role','email_eligibility') OR contact_id IS NOT NULL),
 CHECK((signal_id IS NOT NULL AND signal_version IS NOT NULL AND source_url IS NULL AND source_version IS NULL)
    OR (signal_id IS NULL AND signal_version IS NULL AND source_url IS NOT NULL AND source_version IS NOT NULL)),
 CHECK((invalidated_at IS NULL) = (invalidation IS NULL))
);
CREATE INDEX prospect_claim_company ON prospect_evidence_claims(company_id,id);
CREATE INDEX prospect_claim_citation ON prospect_evidence_claims(company_id,source_url,observed_at);
CREATE INDEX prospect_claim_contact ON prospect_evidence_claims(contact_id);
CREATE INDEX prospect_claim_opportunity ON prospect_evidence_claims(opportunity_id);
CREATE INDEX prospect_claim_signal ON prospect_evidence_claims(signal_id);
CREATE INDEX prospect_claim_recorder ON prospect_evidence_claims(recorded_by);
