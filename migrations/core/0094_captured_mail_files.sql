CREATE TABLE captured_mail_files (
 id TEXT PRIMARY KEY,
 capture_item_id TEXT NOT NULL REFERENCES capture_items(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 media_type TEXT NOT NULL,
 size_bytes INTEGER,
 unavailable_reason TEXT
);
CREATE INDEX captured_mail_files_item ON captured_mail_files(capture_item_id,id);

-- Keep each value comfortably below D1's per-row limit.
CREATE TABLE captured_mail_file_chunks (
 file_id TEXT NOT NULL REFERENCES captured_mail_files(id) ON DELETE CASCADE,
 ordinal INTEGER NOT NULL,
 bytes BLOB NOT NULL,
 PRIMARY KEY(file_id,ordinal)
);
