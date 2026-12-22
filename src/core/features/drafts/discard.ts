import { createId } from '../../shared/ids';
import { draftRecordLinks } from '../outreach/record-mail-links';
import { draftMailDatabase } from '../outreach/record-mail-storage';
import { WorkbenchError } from '../workbench/repository';

export function discardedDraft(db: D1Database, id: string) {
  return db.prepare("SELECT occurred_at AS at, json_extract(payload_json,'$.revision') AS revision FROM timeline_entries WHERE kind='draft.discarded' AND json_extract(payload_json,'$.draftId')=? LIMIT 1")
    .bind(id).first<{ at: string; revision: number }>();
}

/** Keep the activity and audit receipt while removing the sendable copy. A caller may put another draft in its place in the same commit. */
export function discardStatements(db: D1Database, id: string, revision: number, actor: string, at: string, entry: string) {
  const hasReceipt = 'EXISTS(SELECT 1 FROM timeline_entries WHERE id=?)';
  return [
    db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
      SELECT ?,'draft.discarded',?,?,'operator',?,'outreach',json_object('draftId',id,'revision',revision,'subject',subject)
      FROM drafts d WHERE id=? AND revision=?
      AND NOT EXISTS(SELECT 1 FROM outbound_messages m WHERE m.draft_id=d.id AND m.state NOT IN('draft','cancelled'))
      AND NOT EXISTS(SELECT 1 FROM timeline_entries h WHERE h.kind='draft.sent-by-hand' AND json_extract(h.payload_json,'$.draftId')=d.id)`)
      .bind(entry, at, at, actor, id, revision),
    db.prepare(`INSERT OR IGNORE INTO timeline_entry_records SELECT ?,'opportunity',opportunity_id FROM drafts WHERE id=? AND opportunity_id IS NOT NULL AND ${hasReceipt}`)
      .bind(entry, id, entry),
    ...draftRecordLinks(db, id, entry),
    db.prepare(`INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at)
      SELECT ?,?,'draft.discarded','draft',?,?,? WHERE ${hasReceipt}`)
      .bind(createId(), actor, id, JSON.stringify({ revision }), at, entry),
    db.prepare(`UPDATE follow_up_obligations SET draft_id=NULL WHERE draft_id=? AND ${hasReceipt}`).bind(id, entry),
    db.prepare(`UPDATE outbound_messages SET draft_id=NULL, state='cancelled', next_attempt_at=NULL,
      failure=CASE WHEN state='draft' THEN 'Draft discarded' ELSE failure END,
      updated_at=CASE WHEN state='draft' THEN ? ELSE updated_at END WHERE draft_id=? AND ${hasReceipt}`).bind(at, id, entry),
    db.prepare(`DELETE FROM drafts WHERE id=? AND ${hasReceipt}`).bind(id, entry)
  ];
}

export async function discardDraft(database: D1Database, id: string, revision: number, actor: string) {
  const db = await draftMailDatabase(database, id);
  const at = new Date().toISOString(), entry = createId();
  const [result] = await db.batch(discardStatements(db, id, revision, actor, at, entry));
  if (result!.meta.changes) return { id, revision, discarded: true, at };
  const prior = await discardedDraft(db, id);
  if (prior?.revision === revision) return { id, revision, discarded: true, at: prior.at };
  if (!prior && !await db.prepare('SELECT 1 FROM drafts WHERE id=?').bind(id).first()) {
    throw new WorkbenchError(404, 'Draft not found.');
  }
  throw new WorkbenchError(409, 'Only the current unsent draft can be discarded. Reload the draft to check its status.');
}
