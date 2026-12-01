-- Installation-bound redirects outlive collection and recipient identity.
CREATE TABLE outreach_click_links (
    id TEXT PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    origin TEXT NOT NULL,
    destination TEXT NOT NULL,
    message_id TEXT,
    contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
    ordinal INTEGER NOT NULL,
    policy_version TEXT NOT NULL,
    accepted_at TEXT,
    contactability_revision INTEGER NOT NULL,
    UNIQUE (message_id, ordinal)
);
CREATE INDEX outreach_click_links_contact ON outreach_click_links(contact_id);
