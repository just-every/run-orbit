-- What a company's own scripts already sent, and what its manager would send.
-- Nothing here is a contact, an enrolment, a signal or an outbound message: no
-- send, reply or deal count reads these rows, and no trigger acts on them.
-- They stay with the installation and are not archived.
CREATE TABLE outside_send_logs(
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 content_hash TEXT NOT NULL UNIQUE,
 loaded_by TEXT,
 loaded_at TEXT NOT NULL,
 covered_from TEXT,
 covered_to TEXT,
 reading_json TEXT NOT NULL CHECK(json_valid(reading_json))
);
CREATE TABLE outside_sends(
 id TEXT PRIMARY KEY,
 log_id TEXT NOT NULL REFERENCES outside_send_logs(id) ON DELETE CASCADE,
 row_number INTEGER NOT NULL,
 email_key TEXT NOT NULL,
 name TEXT,
 sent_at TEXT,
 day_only INTEGER NOT NULL DEFAULT 0 CHECK(day_only IN(0,1)),
 subject TEXT,
 body TEXT,
 step TEXT,
 campaign TEXT,
 status TEXT,
 fingerprint TEXT NOT NULL,
 -- Set when a contact Orbit holds moves to another address, so the send stays with the person.
 contact_id TEXT,
 UNIQUE(log_id,fingerprint)
);
CREATE INDEX outside_sends_person ON outside_sends(email_key,sent_at);
CREATE INDEX outside_sends_contact ON outside_sends(contact_id) WHERE contact_id IS NOT NULL;
CREATE INDEX outside_sends_fingerprint ON outside_sends(fingerprint);
CREATE TABLE send_proposals(
 id TEXT PRIMARY KEY,
 email_key TEXT NOT NULL,
 name TEXT,
 step TEXT NOT NULL,
 send_at TEXT,
 subject TEXT NOT NULL,
 body TEXT NOT NULL,
 reason TEXT,
 proposed_by TEXT,
 proposed_at TEXT NOT NULL,
 UNIQUE(email_key,step)
);
CREATE TABLE send_proposal_notes(
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 summary TEXT,
 needs_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(needs_json)),
 noted_by TEXT,
 noted_at TEXT NOT NULL
);
