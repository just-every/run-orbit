CREATE TABLE deal_webhook_subscriptions (
  id TEXT PRIMARY KEY,
  installation_id TEXT NOT NULL,
  administrator_id TEXT NOT NULL REFERENCES operators(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  fields_json TEXT NOT NULL,
  secret_ciphertext TEXT,
  state TEXT NOT NULL CHECK(state IN ('unverified','active','disabled')),
  revision INTEGER NOT NULL DEFAULT 1,
  challenge_after TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX deal_webhooks_company ON deal_webhook_subscriptions(company_id,state);

CREATE TABLE deal_webhook_deliveries (
  subscription_id TEXT NOT NULL REFERENCES deal_webhook_subscriptions(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES timeline_entries(id) ON DELETE CASCADE,
  deal_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','delivered','failed')),
  due_at TEXT NOT NULL,
  lease_id TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  total_attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TEXT,
  failure TEXT,
  PRIMARY KEY (subscription_id,event_id)
);
CREATE INDEX deal_webhook_deliveries_due ON deal_webhook_deliveries(state,due_at);
CREATE INDEX deal_webhook_deliveries_deal ON deal_webhook_deliveries(deal_id);

-- Use the journal identity and commit the outbox row with the move, including workflow and API moves.
CREATE TRIGGER journal_deal_webhooks AFTER INSERT ON timeline_entry_records
WHEN NEW.record_type='opportunity'
 AND EXISTS(SELECT 1 FROM timeline_entries WHERE id=NEW.timeline_entry_id AND kind='stage.changed')
 AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))
BEGIN
  INSERT INTO deal_webhook_deliveries(subscription_id,event_id,deal_id,due_at)
  SELECT s.id,NEW.timeline_entry_id,NEW.record_id,strftime('%Y-%m-%dT%H:%M:%fZ','now')
  FROM opportunities d
  JOIN deal_webhook_subscriptions s ON s.company_id=d.company_id AND s.state='active'
  JOIN delegation_installation i ON i.id=s.installation_id
  JOIN operators o ON o.id=s.administrator_id AND o.status='active' AND o.setup_owner=1
  WHERE d.id=NEW.record_id AND NOT EXISTS(SELECT 1 FROM access_collaborators c WHERE c.operator_id=o.id);
END;
