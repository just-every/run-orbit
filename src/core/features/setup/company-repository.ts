import { createId } from '../../shared/ids';
import { workspaceDefaults } from '../identity/bootstrap';
import type { companyProfile } from './company-profile';

/** Finish agent-led setup once, without replacing fields the workspace already has. */
export async function applyCompanyProfile(db: D1Database, company: NonNullable<typeof companyProfile>) {
  const now = new Date().toISOString();
  const auditId = createId();
  // In the same transaction, record the installer only if we own this first run.
  // A manual Settings save counts even if the operator chose the original defaults.
  await db.batch([
    db.prepare(`INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at)
      SELECT ?,NULL,'workspace.initialized','workspace','workspace',?,?
      FROM workspace_settings w WHERE w.id='workspace'
        AND NOT EXISTS(SELECT 1 FROM first_run_setup WHERE id=w.id)
        AND NOT EXISTS(SELECT 1 FROM audit_entries WHERE entity_type='workspace'
          AND entity_id=w.id AND action='workspace.updated')`)
      .bind(auditId, JSON.stringify({ source: 'installer' }), now),
    db.prepare(`UPDATE workspace_settings SET
        name=CASE WHEN name=? THEN ? ELSE name END,
        timezone=CASE WHEN timezone=? THEN ? ELSE timezone END,
        currency=CASE WHEN currency=? THEN ? ELSE currency END,
        updated_at=?
      WHERE id='workspace' AND EXISTS(SELECT 1 FROM audit_entries WHERE id=?)`)
      .bind(workspaceDefaults.name, company.name, workspaceDefaults.timezone, company.timeZone,
        workspaceDefaults.currency, company.currency, now, auditId),
    db.prepare(`INSERT INTO first_run_setup(id,completed_at)
      SELECT 'workspace',? WHERE EXISTS(SELECT 1 FROM audit_entries WHERE id=?)`).bind(now, auditId),
  ]);
}
