import { createId } from '../../shared/ids';
import { workspaceDefaults } from '../identity/bootstrap';
import type { companyProfile } from './company-profile';

/** Finish agent-led setup once, without replacing fields the workspace already has. */
export async function applyCompanyProfile(db: D1Database, company: NonNullable<typeof companyProfile>) {
  const now = new Date().toISOString();
  const auditId = createId();
  // In the same transaction, record the installer only if we own this first run.
  // A manual Settings save counts even if the operator chose the original defaults.
  // An unfinished workspace with sales data keeps its currency for owner review.
  await db.batch([
    db.prepare(`INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at)
      SELECT ?,NULL,'workspace.initialized','workspace','workspace',?,?
      FROM workspace_settings w WHERE w.id='workspace'
        AND NOT EXISTS(SELECT 1 FROM first_run_setup WHERE id=w.id)
        AND NOT EXISTS(SELECT 1 FROM audit_entries WHERE entity_type='workspace'
          AND entity_id=w.id AND action='workspace.updated')
        AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN ('archive_import','restore'))
        AND NOT EXISTS(SELECT 1 FROM opportunities)
        AND NOT EXISTS(SELECT 1 FROM forecast_revisions WHERE workspace_id=w.id)
        AND NOT EXISTS(SELECT 1 FROM forecast_snapshots WHERE workspace_id=w.id)
        AND NOT EXISTS(SELECT 1 FROM analytics_snapshots WHERE workspace_id=w.id)`)
      .bind(auditId, JSON.stringify({ source: 'installer' }), now),
    db.prepare(`UPDATE workspace_settings SET
        name=CASE WHEN name=? THEN ? ELSE name END,
        timezone=CASE WHEN timezone=? THEN ? ELSE timezone END,
        currency=CASE WHEN currency=? THEN ? ELSE currency END,
        updated_at=?
      WHERE id='workspace' AND EXISTS(SELECT 1 FROM audit_entries WHERE id=?)`)
      .bind(workspaceDefaults.name, company.name, workspaceDefaults.timezone, company.timeZone,
        workspaceDefaults.currency, company.currency, now, auditId),
    db.prepare(`UPDATE access_workspaces SET
        name=(SELECT name FROM workspace_settings WHERE id=access_workspaces.id)
      WHERE id='workspace' AND name=? AND EXISTS(SELECT 1 FROM audit_entries WHERE id=?)`)
      .bind(workspaceDefaults.name, auditId),
    db.prepare(`INSERT INTO first_run_setup(id,completed_at)
      SELECT 'workspace',? WHERE EXISTS(SELECT 1 FROM audit_entries WHERE id=?)`).bind(now, auditId),
  ]);
}
