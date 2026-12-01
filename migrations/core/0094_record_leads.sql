CREATE TABLE record_leads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email_key TEXT NOT NULL UNIQUE,
  company_name TEXT NOT NULL,
  company_domain TEXT,
  source TEXT NOT NULL,
  consent TEXT NOT NULL CHECK (consent IN ('not_recorded', 'contactable', 'do_not_contact')),
  status TEXT NOT NULL CHECK (status IN ('new', 'qualified', 'converted')),
  created_at TEXT NOT NULL,
  qualified_at TEXT,
  converted_at TEXT,
  contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  opportunity_id TEXT UNIQUE REFERENCES opportunities(id) ON DELETE SET NULL
);
CREATE INDEX record_leads_inbox ON record_leads(status, id DESC);
CREATE INDEX record_leads_contact ON record_leads(contact_id);
CREATE INDEX record_leads_company ON record_leads(company_id);

CREATE TABLE record_lead_entries (
  lead_id TEXT NOT NULL REFERENCES record_leads(id) ON DELETE CASCADE,
  entry_id TEXT NOT NULL REFERENCES timeline_entries(id) ON DELETE CASCADE,
  PRIMARY KEY (lead_id, entry_id)
);
CREATE INDEX record_lead_entries_entry ON record_lead_entries(entry_id);
