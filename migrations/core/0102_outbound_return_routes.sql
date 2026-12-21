-- The exact Reply-To and Message-ID an installation transport put on one
-- direct submission. Written by the claim that crosses the send boundary,
-- never derived from inbound mail, settings or a connected mailbox, and never
-- backfilled: earlier sends stay unbound. Rows are installation-local, like
-- mailbox send authority, and are not archived.
CREATE TABLE outbound_return_routes(
 outbound_id TEXT NOT NULL REFERENCES outbound_messages(id) ON DELETE CASCADE,
 reply_to TEXT NOT NULL CHECK(length(reply_to) BETWEEN 3 AND 320),
 message_id TEXT NOT NULL CHECK(length(message_id) BETWEEN 3 AND 998),
 attempt INTEGER NOT NULL,
 claimed_at TEXT NOT NULL,
 recorded_at TEXT NOT NULL,
 PRIMARY KEY(outbound_id,attempt,claimed_at)
) WITHOUT ROWID;
CREATE TABLE record_mail_outbound_return_routes(
 outbound_id TEXT NOT NULL REFERENCES record_mail_outbound_messages(id) ON DELETE CASCADE,
 reply_to TEXT NOT NULL CHECK(length(reply_to) BETWEEN 3 AND 320),
 message_id TEXT NOT NULL CHECK(length(message_id) BETWEEN 3 AND 998),
 attempt INTEGER NOT NULL,
 claimed_at TEXT NOT NULL,
 recorded_at TEXT NOT NULL,
 PRIMARY KEY(outbound_id,attempt,claimed_at)
) WITHOUT ROWID;
CREATE TRIGGER outbound_return_routes_immutable BEFORE UPDATE ON outbound_return_routes
BEGIN SELECT RAISE(ABORT,'outbound return routes are immutable'); END;
CREATE TRIGGER record_mail_outbound_return_routes_immutable BEFORE UPDATE ON record_mail_outbound_return_routes
BEGIN SELECT RAISE(ABORT,'outbound return routes are immutable'); END;
