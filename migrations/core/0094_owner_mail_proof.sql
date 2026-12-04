-- rer-mail-proof/1 reserves each signed nonce once. A signature is valid for
-- at most one minute; retain both the current and previous reservation window.
CREATE TABLE oa_limits (key TEXT PRIMARY KEY NOT NULL, window INTEGER NOT NULL, count INTEGER NOT NULL);
CREATE TRIGGER expire_mail_proof_limits AFTER INSERT ON oa_limits
 BEGIN DELETE FROM oa_limits WHERE window < NEW.window - 1; END;

-- Base checks verified mailbox custody against this installation's live native
-- owner. Removing the native email proof (including on restore) removes custody.
CREATE VIEW oa_mail_proof_owner AS SELECT id,version,email FROM oa_operators;
CREATE TABLE oa_owner_mailboxes (
 operator_id TEXT PRIMARY KEY NOT NULL REFERENCES operators(id) ON DELETE CASCADE,
 operator_version INTEGER NOT NULL,
 email TEXT NOT NULL,
 proof_id TEXT NOT NULL REFERENCES identity_proofs(id) ON DELETE CASCADE
);
CREATE TRIGGER clear_revoked_owner_mailbox AFTER UPDATE OF revoked_at ON identity_proofs
 WHEN NEW.revoked_at IS NOT NULL
 BEGIN DELETE FROM oa_owner_mailboxes WHERE proof_id=NEW.id; END;
