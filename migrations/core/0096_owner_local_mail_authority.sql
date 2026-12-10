-- Base (rer 0.2.193+) trusts a verified owner mailbox only with installation-local proof of it, written by the same
-- confirmed email link. Never backfilled: an upgraded owner proves the mailbox by signing in with a link once more.
CREATE TABLE oa_local_mail_authority (
 operator_id TEXT PRIMARY KEY NOT NULL REFERENCES oa_owner_mailboxes(operator_id) ON DELETE CASCADE,
 operator_version INTEGER NOT NULL
);
