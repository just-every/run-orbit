import type { AuthenticatedOperator } from '../identity';
import { decodeTime } from 'ulidx';
import { actorFence, version } from '../identity/store';
import { createId } from '../../shared/ids';
import { attachmentInput, storeAttachment } from './attachment-upload';
import { dealFilesPrefix } from './attachment-cleanup';
import { audit, RecordError } from './shared';

const callQuery = `SELECT t.id, t.occurred_at AS occurredAt
  FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id
  WHERE r.record_type='opportunity' AND r.record_id=? AND t.kind='manual.call'`;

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

function metadata(object: R2Object): AttachmentMetadata {
  const { name, actor, callId, uploadedAt } = object.customMetadata ?? {};
  if (!name || !actor || callId === undefined) throw new Error('Incomplete deal attachment metadata.');
  // Early uploads used the timestamp carried by the file's ULID.
  return { name, actor, callId, uploadedAt: uploadedAt ?? new Date(decodeTime(object.key.split('/').at(-1)!)).toISOString() };
}

export class DealAttachmentsRepository {
  constructor(private db: D1Database, private bucket: R2Bucket) {}

  /** Legacy Records owns the installation's original workspace. Recheck native authority after R2 reads. */
  private async dealPrefix(dealId: string, operator: AuthenticatedOperator, callId?: string) {
    const person = await this.db.prepare(`SELECT ${version('o')} AS version FROM operators o WHERE id=?`)
      .bind(operator.operatorId).first<{ version: number }>();
    if (!person) throw new RecordError(403, 'Operator access ended.');
    const fence = actorFence({ id: operator.sessionId, operator: { id: operator.operatorId, version: person.version } }, Date.now());
    const workspace = await this.db.prepare(`SELECT mapping.workspace_id AS id,
        EXISTS(SELECT 1 FROM opportunities WHERE id=?) AS deal,
        EXISTS(${callQuery} AND t.id=? AND NOT EXISTS(
          SELECT 1 FROM deal_file_cleanup f WHERE f.workspace_id=mapping.workspace_id AND f.deal_id=r.record_id AND f.call_id=t.id
        )) AS call
      FROM access_legacy_mapping mapping
      WHERE singleton=1 AND ${fence.sql}
      AND EXISTS(SELECT 1 FROM access_memberships m WHERE m.workspace_id=mapping.workspace_id
        AND m.operator_id=? AND m.status='active' AND m.role='legacy_operator')
      AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=?)
      AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN ('restore','archive_import'))`)
      .bind(dealId, dealId, callId || null, ...fence.args, operator.operatorId, operator.operatorId)
      .first<{ id: string; deal: number; call: number }>();
    if (!workspace) throw new RecordError(403, 'Files require current full operator access.');
    if (!workspace.deal) {
      throw new RecordError(404, 'Deal not found.');
    }
    if (callId && !workspace.call) {
      throw new RecordError(404, 'Logged call not found on this deal.');
    }
    return dealFilesPrefix(workspace.id, dealId);
  }

  async upload(
    dealId: string, operator: AuthenticatedOperator, callId: string | undefined,
    body: ReadableStream<Uint8Array>, input: ReturnType<typeof attachmentInput>,
  ) {
    const checkTarget = () => this.dealPrefix(dealId, operator, callId);
    const prefix = await checkTarget();
    const now = Date.now(), fileId = createId(now), key = prefix + fileId;
    await storeAttachment(this.bucket, key, body, input, {
      name: input.name, actor: operator.operatorId, callId: callId ?? '', uploadedAt: new Date(now).toISOString(),
    }, checkTarget);
    try {
      await checkTarget();
    } catch (error) {
      await this.bucket.delete(key);
      throw error;
    }
    return fileId;
  }

  async list(dealId: string, operator: AuthenticatedOperator): Promise<DealAttachment[]> {
    const prefix = await this.dealPrefix(dealId, operator);
    const objects: R2Object[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.bucket.list({ prefix, cursor, include: ['customMetadata', 'httpMetadata'] });
      objects.push(...page.objects);
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    const [calls, people] = await Promise.all([
      this.db.prepare(`${callQuery} AND NOT EXISTS(
        SELECT 1 FROM deal_file_cleanup f JOIN access_legacy_mapping m ON m.workspace_id=f.workspace_id
        WHERE m.singleton=1 AND f.deal_id=r.record_id AND f.call_id=t.id
      )`).bind(dealId).all<NonNullable<DealAttachment['call']>>(),
      this.db.prepare("SELECT id, display_name FROM operators WHERE status='active'").all<{ id: string; display_name: string }>(),
    ]);
    const callById = new Map(calls.results.map(call => [call.id, call]));
    const nameById = new Map(people.results.map(person => [person.id, person.display_name]));
    await this.dealPrefix(dealId, operator);
    return objects.flatMap(object => {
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
      await audit(this.db, operator.operatorId, 'file.downloaded', 'opportunity', dealId, { fileId, callId: callId || null }).run();
      await this.dealPrefix(dealId, operator, callId);
      return { object, name };
    } catch (error) {
      await object.body.cancel().catch(() => {});
      throw error;
    }
  }
}
