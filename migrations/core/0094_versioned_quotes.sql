CREATE TABLE quote_products (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL COLLATE NOCASE,
  unit_cents INTEGER NOT NULL CHECK (unit_cents >= 0),
  UNIQUE (company_id, name)
);

CREATE TABLE deal_quotes (
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  current_version INTEGER NOT NULL CHECK (current_version > 0),
  PRIMARY KEY (opportunity_id, company_id)
);
CREATE INDEX deal_quotes_company ON deal_quotes(company_id);

CREATE TABLE quote_versions (
  id TEXT PRIMARY KEY,
  opportunity_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  recipient_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  created_at TEXT NOT NULL,
  created_by TEXT REFERENCES operators(id) ON DELETE SET NULL,
  approved_at TEXT,
  approved_by TEXT REFERENCES operators(id) ON DELETE SET NULL,
  pdf_base64 TEXT,
  FOREIGN KEY (opportunity_id, company_id) REFERENCES deal_quotes(opportunity_id, company_id) ON DELETE CASCADE,
  UNIQUE (opportunity_id, company_id, version),
  CHECK ((approved_at IS NULL) = (pdf_base64 IS NULL))
);
CREATE INDEX quote_versions_recipient ON quote_versions(recipient_id);
