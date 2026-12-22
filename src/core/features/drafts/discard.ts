import { z } from 'zod';
import { createId } from '../../shared/ids';
import { draftRecordLinks } from '../outreach/record-mail-links';
import { draftMailDatabase } from '../outreach/record-mail-storage';
import { WorkbenchError } from '../workbench/repository';

/** Why a draft was discarded, in one short optional field. */
export const discardReason = z.string().trim().max(500).optional().transform(value => value || undefined);

/** A discarded draft as its activity entry keeps it: when, by whom, and why if they said. */
export interface DiscardedDraft {
  at: string;
  revision: number;
  subject: string | null;
  reason: string | null;
  by: string | null;
  /** An agent withdrew it, so nobody refused the message. */
  byAgent: boolean;
  opportunityId: string | null;
}

export async function discardedDraft(db: D1Database, id: string): Promise<DiscardedDraft | null> {
  const row = await db.prepare(`SELECT t.occurred_at AS at, json_extract(t.payload_json,'$.revision') AS revision,
      json_extract(t.payload_json,'$.subject') AS subject, json_extract(t.payload_json,'$.reason') AS reason,
      CASE WHEN t.actor_type='agent' THEN json_extract(t.payload_json,'$.preparedBy.label') ELSE o.display_name END AS "by",
      t.actor_type='agent' AS byAgent,
      (SELECT record_id FROM timeline_entry_records WHERE timeline_entry_id=t.id AND record_type='opportunity' LIMIT 1) AS opportunityId
    FROM timeline_entries t LEFT JOIN operators o ON o.id=t.actor_id
    WHERE t.kind='draft.discarded' AND json_extract(t.payload_json,'$.draftId')=? LIMIT 1`)
    .bind(id).first<Omit<DiscardedDraft, 'byAgent'> & { byAgent: number }>();
  return row && { ...row, byAgent: Boolean(row.byAgent) };
}

/** Keep the activity and audit receipt while removing the sendable copy.
 * The reason is customer text, so it lives only on the activity entry, which erasure reaches. */
export async function discardDraft(database: D1Database, id: string, revision: number, actor: string, reason?: string) {
  const db = await draftMailDatabase(database, id);
  const at = new Date().toISOString(), entry = createId();
  const hasReceipt = 'EXISTS(SELECT 1 FROM timeline_entries WHERE id=?)';
  const [result] = await db.batch([
    db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
      SELECT ?,'draft.discarded',?,?,'operator',?,'outreach',json_patch(json_object('draftId',id,'revision',revision,'subject',subject),json_object('reason',?))
      FROM drafts d WHERE id=? AND revision=?
      AND NOT EXISTS(SELECT 1 FROM outbound_messages m WHERE m.draft_id=d.id AND m.state NOT IN('draft','cancelled'))
      AND NOT EXISTS(SELECT 1 FROM timeline_entries h WHERE h.kind='draft.sent-by-hand' AND json_extract(h.payload_json,'$.draftId')=d.id)`)
      .bind(entry, at, at, actor, reason ?? null, id, revision),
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
  ]);
  if (result!.meta.changes) return { id, revision, discarded: true, at };
  const prior = await discardedDraft(db, id);
  if (prior?.revision === revision) return { id, revision, discarded: true, at: prior.at };
  if (!prior && !await db.prepare('SELECT 1 FROM drafts WHERE id=?').bind(id).first()) {
    throw new WorkbenchError(404, 'Draft not found.');
  }
  throw new WorkbenchError(409, 'Only the current unsent draft can be discarded. Reload the draft to check its status.');
}
