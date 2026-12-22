-- The sources whose signed address may also bring client letters. Only the
-- owner adds one. No row means no, so a source connected for forms gains
-- nothing. It is a local permission: like signing secrets it is not archived,
-- and after a restore the owner turns it on again.
CREATE TABLE client_letter_sources(
 source_id TEXT PRIMARY KEY REFERENCES signal_sources(id) ON DELETE CASCADE,
 enabled_at TEXT NOT NULL
) WITHOUT ROWID;
