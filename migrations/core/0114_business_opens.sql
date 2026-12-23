-- One-time grants with which a linked Business opens Orbit for its owner (0050 of Base's default seed). They live for a
-- minute, are used once and never travel with an archive. Base forgets them when the owner's row is deleted; here
-- oa_operators is a view, so the trigger stands on operators. Only adds and can run again.
CREATE TABLE IF NOT EXISTS oa_business_opens (
 id TEXT PRIMARY KEY NOT NULL, token_hash TEXT NOT NULL UNIQUE,
 operator_id TEXT NOT NULL, operator_version INTEGER NOT NULL,
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, consumed_at INTEGER,
 issuer_origin TEXT NOT NULL, tool_origin TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS oa_business_opens_operator ON oa_business_opens(operator_id);
CREATE TRIGGER IF NOT EXISTS oa_forget_business_opens AFTER DELETE ON operators
 BEGIN DELETE FROM oa_business_opens WHERE operator_id=OLD.id; END;
