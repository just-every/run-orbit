-- Archives keep the endpoint definition, independently of installation-local authority and delivery work.
CREATE TABLE deal_webhook_definitions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  fields_json TEXT NOT NULL CHECK(fields_json IN (
    '["previousStageId"]','["stageId"]','["previousStageId","stageId"]','["stageId","previousStageId"]'
  )),
  disabled INTEGER NOT NULL DEFAULT 0 CHECK(disabled IN (0,1)),
  created_at TEXT NOT NULL
);

INSERT INTO deal_webhook_definitions (id,company_id,endpoint,fields_json,disabled,created_at)
SELECT id,company_id,endpoint,fields_json,state='disabled',created_at FROM deal_webhook_subscriptions;
