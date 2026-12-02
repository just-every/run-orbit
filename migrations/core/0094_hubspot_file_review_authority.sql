-- Owner-only custody survives erasure, which removes the plan and its file digest.
ALTER TABLE crm_import_reviews ADD COLUMN hubspot_file INTEGER NOT NULL DEFAULT 0;
UPDATE crm_import_reviews SET hubspot_file=1 WHERE json_type(plan_json,'$.fileDigest')='text';
