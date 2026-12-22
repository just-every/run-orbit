-- What was spent on a lead source, and what a won job cost to deliver. A person
-- or an agent with the right grant records each entry. Nothing is imported from
-- an ad account. Every correction appends a revision, so the figure someone
-- acted on stays readable. The highest revision is current.
CREATE TABLE cost_entries(
 id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision>0),
 kind TEXT NOT NULL CHECK(kind IN('spend','job')),
 source TEXT CHECK(source IS NULL OR length(source) BETWEEN 1 AND 160),
 source_key TEXT,
 opportunity_id TEXT REFERENCES opportunities(id) ON DELETE CASCADE,
 incurred_on TEXT NOT NULL CHECK(incurred_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
 amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents>=0),
 currency TEXT NOT NULL CHECK(currency GLOB '[A-Z][A-Z][A-Z]'),
 note TEXT CHECK(note IS NULL OR length(note) BETWEEN 1 AND 500),
 removed INTEGER NOT NULL DEFAULT 0 CHECK(removed IN(0,1)),
 reason TEXT CHECK(reason IS NULL OR length(reason) BETWEEN 1 AND 500),
 actor_id TEXT REFERENCES operators(id) ON DELETE SET NULL,
 recorded_at TEXT NOT NULL,
 PRIMARY KEY(id,revision),
 CHECK((revision=1)=(reason IS NULL)),
 CHECK((kind='spend' AND source IS NOT NULL AND source_key IS NOT NULL AND opportunity_id IS NULL)
  OR (kind='job' AND source IS NULL AND source_key IS NULL AND opportunity_id IS NOT NULL))
);
CREATE INDEX cost_entries_source ON cost_entries(kind,source_key,incurred_on);
CREATE INDEX cost_entries_opportunity ON cost_entries(opportunity_id) WHERE opportunity_id IS NOT NULL;
