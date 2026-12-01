import type { AuthenticatedOperator } from '../identity';
import { decodeTime } from 'ulidx';
import { actorFence, clearGuards, guard, refused, version } from '../identity/store';
import { createId } from '../../shared/ids';
import { archiveImportActive } from '../../platform/archive-maintenance';
import { logUnexpected } from '../../platform/unexpected-error';
import { attachmentInput, storeAttachment } from './attachment-upload';
import { audit, RecordError, type RecordKind } from './shared';

const callQuery = `SELECT t.id, t.occurred_at AS occurredAt
  FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id
  WHERE r.record_type='opportunity' AND r.record_id=? AND t.kind='manual.call'`;
const editableCall = "t.source NOT IN ('twilio','calendar-writeback')";

export interface DealAttachment {
  id: string;
  name: string;
  type: string;
  size: number;
  uploadedAt: string;
  uploader: string;
  call: { id: string; occurredAt: string } | null;
}

interface AttachmentMetadata {
  name: string;
  actor: string;
  callId: string;
  uploadedAt: string;
}

interface CallCleanup {
  call_id: string;
  deal_id: string;
  workspace_id: string;
  actor_id: string;
  occurred_at: string;
}

const dealKeyPrefix = (workspaceId: string, dealId: string) => `workspaces/${workspaceId}/deals/${dealId}/`;

function metadata(object: R2Object): AttachmentMetadata {
  const { name, actor, callId, uploadedAt } = object.customMetadata ?? {};
  if (!name || !actor || callId === undefined) throw new Error('Incomplete deal attachment metadata.');
  // R2 assigns a new storage timestamp on restore. Older uploads carry their
  // original creation time in the file ID.
  return { name, actor, callId, uploadedAt: uploadedAt ?? new Date(decodeTime(object.key.split('/').at(-1)!)).toISOString() };
}

async function fullOperatorFence(db: D1Database, operator: AuthenticatedOperator) {
  const person = await db.prepare(`SELECT ${version('o')} AS version FROM operators o WHERE id=?`)
    .bind(operator.operatorId).first<{ version: number }>();
  if (!person) throw new RecordError(403, 'Operator access ended.');
  const fence = actorFence({ id: operator.sessionId, operator: { id: operator.operatorId, version: person.version } }, Date.now());
  return {
    sql: `singleton=1 AND ${fence.sql}
      AND EXISTS(SELECT 1 FROM access_memberships m WHERE m.workspace_id=mapping.workspace_id
        AND m.operator_id=? AND m.status='active' AND m.role='legacy_operator')
      AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=?)
      AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN ('restore','archive_import'))`,
    args: [...fence.args, operator.operatorId, operator.operatorId],
  };
}

export async function planCallFileCleanup(db: D1Database, kind: RecordKind, recordId: string, callId: string, operator: AuthenticatedOperator, at: string) {
  if (!await db.prepare("SELECT 1 FROM timeline_entry_records WHERE timeline_entry_id=? AND record_type='opportunity'")
      .bind(callId).first()) return;
  const fence = await fullOperatorFence(db, operator);
  const authority = `SELECT 1 FROM access_legacy_mapping mapping WHERE ${fence.sql}`;
  const check = async () => {
    if (!await db.prepare(authority).bind(...fence.args).first()) {
      throw new RecordError(403, 'Deleting a call with attachments requires current full operator access.');
    }
  };
  await check();
  return { check, statements: [
    guard(db, {
      sql: `EXISTS(${authority})
        AND EXISTS(SELECT 1 FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id
          WHERE t.id=? AND t.kind='manual.call' AND ${editableCall}
            AND r.record_type=? AND r.record_id=?)`,
      args: [...fence.args, callId, kind, recordId],
    }),
    db.prepare(`INSERT OR IGNORE INTO deal_call_file_cleanup
      SELECT r.timeline_entry_id,r.record_id,mapping.workspace_id,?,?,?
      FROM timeline_entry_records r JOIN access_legacy_mapping mapping ON mapping.singleton=1
      WHERE r.timeline_entry_id=? AND r.record_type='opportunity'`).bind(operator.operatorId, at, at, callId),
    clearGuards(db),
  ] };
}

export class DealAttachmentsRepository {
  constructor(private db: D1Database, private bucket: R2Bucket) {}

  /** Legacy Records owns the installation's original workspace. Recheck native authority after R2 reads. */
  private async dealPrefix(dealId: string, operator: AuthenticatedOperator, callId?: string, uploading = false) {
    const fence = await fullOperatorFence(this.db, operator);
    const workspace = await this.db.prepare(`SELECT mapping.workspace_id AS id,
        EXISTS(SELECT 1 FROM opportunities WHERE id=?) AS deal,
        EXISTS(${callQuery} AND t.id=? ${uploading ? `AND ${editableCall}` : ''}) AS call
      FROM access_legacy_mapping mapping WHERE ${fence.sql}`)
      .bind(dealId, dealId, callId || null, ...fence.args)
      .first<{ id: string; deal: number; call: number }>();
    if (!workspace) throw new RecordError(403, 'Files require current full operator access.');
    if (!workspace.deal) {
      throw new RecordError(404, 'Deal not found.');
    }
    if (callId && !workspace.call) {
      throw new RecordError(404, 'Logged call not found on this deal.');
    }
    return dealKeyPrefix(workspace.id, dealId);
  }

  async upload(
    dealId: string, operator: AuthenticatedOperator, callId: string | undefined,
    body: ReadableStream<Uint8Array>, input: ReturnType<typeof attachmentInput>,
  ) {
    const checkTarget = () => this.dealPrefix(dealId, operator, callId, true);
    const prefix = await checkTarget();
    const now = Date.now();
    const fileId = createId(now), key = prefix + fileId;
    const confirmTarget = async () => {
      if (await checkTarget() !== prefix) throw new RecordError(409, 'The workspace changed during the upload.');
    };
    let publishing = false;
    try {
      await storeAttachment(this.bucket, key, body, input, { name: input.name, actor: operator.operatorId, callId: callId ?? '', uploadedAt: new Date(now).toISOString() }, async () => {
        await confirmTarget();
        publishing = true;
      });
      await confirmTarget();
    } catch (error) {
      if (!publishing) throw error;
      await this.db.prepare('INSERT OR IGNORE INTO deal_file_deletions(object_key,operation_id) VALUES(?,?)').bind(key, fileId).run();
      try {
        await this.eraseKeys([key]);
      } catch (cleanupError) {
        logUnexpected('rejected-file-upload-cleanup', cleanupError);
      }
      throw error;
    }
    return fileId;
  }

  private async objects(prefix: string) {
    const objects: R2Object[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.bucket.list({ prefix, cursor, include: ['customMetadata', 'httpMetadata'] });
      objects.push(...page.objects);
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return objects;
  }

  async list(dealId: string, operator: AuthenticatedOperator): Promise<DealAttachment[]> {
    const prefix = await this.dealPrefix(dealId, operator);
    const objects = await this.objects(prefix);
    const [calls, people, deletions] = await Promise.all([
      this.db.prepare(callQuery).bind(dealId).all<NonNullable<DealAttachment['call']>>(),
      this.db.prepare("SELECT id, display_name FROM operators WHERE status='active'").all<{ id: string; display_name: string }>(),
      this.db.prepare('SELECT object_key FROM deal_file_deletions WHERE object_key>=? AND object_key<?')
        .bind(prefix, prefix + '\uffff').all<{ object_key: string }>(),
    ]);
    const callById = new Map(calls.results.map(call => [call.id, call]));
    const nameById = new Map(people.results.map(person => [person.id, person.display_name]));
    const deleted = new Set(deletions.results.map(row => row.object_key));
    await this.dealPrefix(dealId, operator);
    return objects.flatMap(object => {
      if (deleted.has(object.key)) return [];
      const { name, actor, callId, uploadedAt } = metadata(object);
      const call = callById.get(callId) ?? null;
      return callId && !call ? [] : [{
        id: object.key.slice(prefix.length), name, call,
        type: object.httpMetadata?.contentType ?? 'application/octet-stream',
        size: object.size, uploadedAt, uploader: nameById.get(actor) ?? 'Former operator',
      }];
    });
  }

  async download(dealId: string, fileId: string, operator: AuthenticatedOperator) {
    const prefix = await this.dealPrefix(dealId, operator);
    const object = await this.bucket.get(prefix + fileId);
    if (!object) throw new RecordError(404, 'File not found.');
    try {
      const { name, callId } = metadata(object);
      await this.dealPrefix(dealId, operator, callId);
      if (await this.db.prepare('SELECT 1 FROM deal_file_deletions WHERE object_key=?').bind(object.key).first()) {
        throw new RecordError(404, 'File not found.');
      }
      await audit(this.db, operator.operatorId, 'file.downloaded', 'opportunity', dealId, { fileId, callId: callId || null }).run();
      return { object, name };
    } catch (error) {
      await object.body.cancel().catch(() => {});
      throw error;
    }
  }

  async remove(dealId: string, fileId: string, operator: AuthenticatedOperator, scope: 'file' | 'version') {
    const prefix = await this.dealPrefix(dealId, operator);
    const object = await this.bucket.head(prefix + fileId);
    if (!object) throw new RecordError(404, 'File not found.');
    const { name, callId } = metadata(object);
    const keys = scope === 'version' ? [object.key] : (await this.objects(prefix))
      .filter(file => {
        const candidate = metadata(file);
        return candidate.name === name && candidate.callId === callId;
      }).map(file => file.key);
    const fence = await fullOperatorFence(this.db, operator);
    const plan = this.deletionPlan(dealId, operator.operatorId, name, callId, keys, scope, new Date().toISOString());
    try {
      await this.db.batch([
        guard(this.db, {
          sql: `EXISTS(SELECT 1 FROM access_legacy_mapping mapping WHERE ${fence.sql}
              AND ('workspaces/' || mapping.workspace_id || '/deals/' || ? || '/')=?)
            AND EXISTS(SELECT 1 FROM opportunities WHERE id=?)
            AND (?='' OR EXISTS(${callQuery} AND t.id=?))
            AND NOT EXISTS(SELECT 1 FROM deal_file_deletions WHERE object_key=?)`,
          args: [...fence.args, dealId, prefix, dealId, callId, dealId, callId, object.key],
        }),
        ...plan.statements, clearGuards(this.db),
      ]);
    } catch (error) {
      if (!refused(error)) throw error;
      await this.dealPrefix(dealId, operator, callId);
      if (await this.db.prepare('SELECT 1 FROM deal_file_deletions WHERE object_key=?').bind(object.key).first()) {
        throw new RecordError(404, 'File not found.');
      }
      throw error;
    }
    if (!await this.db.prepare('SELECT 1 FROM deal_file_deletions WHERE operation_id=?').bind(plan.id).first()) {
      throw new RecordError(404, 'File not found.');
    }
    try {
      await this.eraseKeys(keys);
      return { id: fileId, fileCleanupPending: false };
    } catch (error) {
      logUnexpected('deal-file-cleanup', error);
      return { id: fileId, fileCleanupPending: true };
    }
  }

  /** Claim each version once, with its timeline entry and audit in the same D1 batch. */
  private deletionPlan(
    dealId: string, actor: string, name: string, callId: string, keys: string[],
    scope: 'file' | 'version' | 'call', at: string,
  ) {
    const id = createId();
    const claimed = 'EXISTS(SELECT 1 FROM deal_file_deletions WHERE operation_id=?)';
    const payload = `json_object('name',?,'callId',?,'scope',?,'versions',
      (SELECT count(*) FROM deal_file_deletions WHERE operation_id=?))`;
    const claims: D1PreparedStatement[] = [];
    for (let i = 0; i < keys.length; i += 500) {
      claims.push(this.db.prepare('INSERT OR IGNORE INTO deal_file_deletions(object_key,operation_id) SELECT value,? FROM json_each(?)')
        .bind(id, JSON.stringify(keys.slice(i, i + 500))));
    }
    return { id, statements: [
      ...claims,
      this.db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
        SELECT ?,'file.deleted',?,?,'operator',?,'records',${payload}
        WHERE ${claimed} AND EXISTS(SELECT 1 FROM opportunities WHERE id=?)`)
        .bind(id, at, new Date().toISOString(), actor, name, callId || null, scope, id, id, dealId),
      this.db.prepare(`INSERT INTO timeline_entry_records SELECT ?,'opportunity',?
        WHERE EXISTS(SELECT 1 FROM timeline_entries WHERE id=?)`).bind(id, dealId, id),
      this.db.prepare(`INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at)
        SELECT ?,?,'file.deleted','opportunity',?,${payload},? WHERE ${claimed}`)
        .bind(id, actor, dealId, name, callId || null, scope, id, at, id),
    ] };
  }

  async finishCallCleanup(callId: string) {
    try {
      const { results } = await this.db.prepare('SELECT * FROM deal_call_file_cleanup WHERE call_id=?').bind(callId).all<CallCleanup>();
      for (const row of results) await this.cleanCall(row);
      return false;
    } catch (error) {
      logUnexpected('call-file-cleanup', error);
      return true;
    }
  }

  private async cleanCall(job: CallCleanup) {
    if (await this.db.prepare(`${callQuery} AND t.id=?`).bind(job.deal_id, job.call_id).first()) {
      // A restored call may now own new uploads.
      await this.db.prepare('DELETE FROM deal_call_file_cleanup WHERE call_id=? AND deal_id=?').bind(job.call_id, job.deal_id).run();
      return;
    }
    const groups = new Map<string, string[]>();
    for (const file of await this.objects(dealKeyPrefix(job.workspace_id, job.deal_id))) {
      const { name, callId } = metadata(file);
      if (callId !== job.call_id) continue;
      const keys = groups.get(name) ?? [];
      keys.push(file.key);
      groups.set(name, keys);
    }
    if (groups.size) {
      if (job.actor_id) {
        await this.db.batch([...groups].flatMap(([name, keys]) =>
          this.deletionPlan(job.deal_id, job.actor_id, name, job.call_id, keys, 'call', job.occurred_at).statements));
      }
      await this.eraseKeys([...groups.values()].flat());
    }
    // An upload which was already publishing also checks the call after its R2 write.
    // Rescan once more in case that request was interrupted before its final check.
    const rescan = Date.parse(job.occurred_at) + 3 * 60_000;
    if (rescan <= Date.now()) {
      await this.db.prepare('DELETE FROM deal_call_file_cleanup WHERE call_id=? AND deal_id=?').bind(job.call_id, job.deal_id).run();
    } else {
      await this.db.prepare('UPDATE deal_call_file_cleanup SET next_attempt_at=? WHERE call_id=? AND deal_id=?')
        .bind(new Date(rescan).toISOString(), job.call_id, job.deal_id).run();
    }
  }

  private async eraseKeys(keys: string[]) {
    for (let i = 0; i < keys.length; i += 1000) {
      const batch = keys.slice(i, i + 1000);
      await this.bucket.delete(batch);
      await this.db.prepare(`UPDATE deal_file_deletions SET completed_at=? WHERE completed_at IS NULL
        AND object_key IN (SELECT value FROM json_each(?))`).bind(new Date().toISOString(), JSON.stringify(batch)).run();
    }
  }

  async retryCleanup() {
    if (await archiveImportActive(this.db)) return;
    const calls = await this.db.prepare('SELECT * FROM deal_call_file_cleanup WHERE next_attempt_at<=? ORDER BY next_attempt_at LIMIT 50')
      .bind(new Date().toISOString()).all<CallCleanup>();
    for (const job of calls.results) {
      try {
        await this.cleanCall(job);
      } catch (error) {
        logUnexpected('call-file-cleanup', error);
      }
    }
    const deals = await this.db.prepare('SELECT * FROM deal_record_file_cleanup WHERE next_attempt_at<=? ORDER BY next_attempt_at LIMIT 50')
      .bind(new Date().toISOString()).all<{ deal_id: string; workspace_id: string }>();
    for (const job of deals.results) {
      try {
        const objects = await this.objects(dealKeyPrefix(job.workspace_id, job.deal_id));
        if (!await this.db.prepare('SELECT 1 FROM opportunities WHERE id=?').bind(job.deal_id).first()) {
          await this.eraseKeys(objects.map(object => object.key));
        }
        await this.db.prepare('DELETE FROM deal_record_file_cleanup WHERE deal_id=? AND workspace_id=?')
          .bind(job.deal_id, job.workspace_id).run();
      } catch (error) {
        logUnexpected('deal-record-file-cleanup', error);
      }
    }
    const pending = await this.db.prepare('SELECT object_key FROM deal_file_deletions WHERE completed_at IS NULL LIMIT 1000')
      .all<{ object_key: string }>();
    await this.eraseKeys(pending.results.map(row => row.object_key));
  }
}
