-- Mail to people outside the company, through the company's own mail relay.
-- These rows belong to one installation and its relay key, like mailbox send
-- authority, and are not archived. All of them stay empty without such a relay.
CREATE TABLE company_mail_connection(
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 -- A digest of the relay address and key. After a change Orbit asks the relay whom it already has.
 fingerprint TEXT NOT NULL,
 outside TEXT NOT NULL CHECK(outside IN('on','off')),
 checked_at TEXT NOT NULL,
 -- The do-not-contact list: when it was last compared with company_mail_told, and when the relay first had all of it.
 list_queued_at TEXT,
 list_passed_at TEXT,
 problem TEXT,
 paused_until TEXT,
 -- The reply address the relay last refused as not the company's own. Cleared by the next acceptance.
 reply_refused TEXT
);
-- People who told the company to stop and whom the relay has not been told about yet. The
-- address leaves this table as soon as the relay has it.
CREATE TABLE company_mail_stops(
 email_key TEXT PRIMARY KEY,
 -- When Orbit recorded it, which can be long after they said it: an imported list, or somebody sorting out older records.
 recorded_at TEXT NOT NULL,
 -- When Orbit heard them say stop, by its own clock. It goes to the relay with the stop and stays the same on every try, so a repeat after
 -- a lost answer is no new stop. NULL where only recorded_at is known: that time is given, and only if the relay does not have the person.
 said_at TEXT,
 -- Set while one request is handing it over, so that no other gives it a second time.
 claimed_until TEXT,
 attempts INTEGER NOT NULL DEFAULT 0,
 failure TEXT,
 unreadable INTEGER NOT NULL DEFAULT 0 CHECK(unreadable IN(0,1))
) WITHOUT ROWID;
-- Whose stop the relay has, as the keyed token Orbit's own suppression uses, never the address.
CREATE TABLE company_mail_told(
 person TEXT PRIMARY KEY,
 -- NULL after the key changed: still a stop, but this key's relay has to be asked whether it has it.
 told_at TEXT,
 -- When they said stop, as in company_mail_stops.
 said_at TEXT
) WITHOUT ROWID;
-- People Orbit does not write to and has no record of asking it to stop: no permission given, a bounce, or no reason kept.
-- The relay is not told, because an opt-out there cannot be taken back. A person says which of them did ask.
CREATE TABLE company_mail_undecided(
 email_key TEXT PRIMARY KEY,
 why TEXT NOT NULL,
 listed_at TEXT NOT NULL,
 -- Set when a person says they did not ask, so that Orbit does not list them again.
 kept_at TEXT
) WITHOUT ROWID;
-- What the relay last said about each message Orbit gave it.
CREATE TABLE company_mail_sends(
 outbound_id TEXT PRIMARY KEY REFERENCES outbound_messages(id) ON DELETE CASCADE,
 message_id TEXT,
 outcome TEXT NOT NULL CHECK(outcome IN('submitted','accepted','handed_on','held','refused','unconfirmed')),
 reason TEXT,
 -- The digest of the relay address and key it was given under. Another key cannot say that the relay never had it.
 fingerprint TEXT,
 -- 1 when an agent's call gave it: it goes again only with a fresh call.
 attended INTEGER NOT NULL DEFAULT 0 CHECK(attended IN(0,1)),
 checked_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE record_mail_company_mail_sends(
 outbound_id TEXT PRIMARY KEY REFERENCES record_mail_outbound_messages(id) ON DELETE CASCADE,
 message_id TEXT,
 outcome TEXT NOT NULL CHECK(outcome IN('submitted','accepted','handed_on','held','refused','unconfirmed')),
 reason TEXT,
 -- The digest of the relay address and key it was given under. Another key cannot say that the relay never had it.
 fingerprint TEXT,
 -- 1 when an agent's call gave it: it goes again only with a fresh call.
 attended INTEGER NOT NULL DEFAULT 0 CHECK(attended IN(0,1)),
 checked_at TEXT NOT NULL
) WITHOUT ROWID;
