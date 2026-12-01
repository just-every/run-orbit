CREATE TABLE sales_sequence_versions (
 sequence_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK (revision > 0),
 owner_id TEXT NOT NULL REFERENCES operators(id),
 name TEXT NOT NULL,
 visibility TEXT NOT NULL CHECK (visibility IN ('private', 'workspace')),
 steps_json TEXT NOT NULL CHECK (json_valid(steps_json) AND json_type(steps_json) = 'array'),
 saved_at TEXT NOT NULL,
 PRIMARY KEY (sequence_id, revision)
);
