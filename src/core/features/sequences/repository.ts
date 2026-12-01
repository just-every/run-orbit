import {createId} from '../../shared/ids';
import {payloadHash} from '../../platform/source-security';
import {fullOperatorSql, isFullOperator} from '../access/identity-class';
import {validateFields} from '../drafts/library-repository';
import {WorkbenchError} from '../workbench/repository';
import {optOutSettingSql} from '../outreach/opt-out';
import {audit} from '../records/shared';
import {activeSuppressionTokens, privacyMatcher, suppressionContextFence, suppressionPredicate} from '../records/suppression';
import {renderContact, type ContactContext} from './review';
import type {Approval, ApprovalInput, ApprovalSummary, ApprovedEmail, Exclusion, Recipient, Review, ReviewInput, SequenceChoice, SequenceInput, SequenceVersion} from './contracts';

interface StoredVersion extends SequenceChoice {
  steps: string;
}

const latest = 'v.version=(SELECT max(version) FROM sequence_versions WHERE sequence_id=v.sequence_id)';
const sequenceOptOut = `(SELECT carries FROM (${optOutSettingSql('sequence')}))`;
// A single ordered read supplies both the rendered view and its approval-time fence.
const contactsSql = `SELECT json_group_array(json_object(
  'id', selected.value, 'available', c.id IS NOT NULL, 'name', c.name, 'email', c.email, 'jobTitle', c.job_title,
  'companyName', co.name, 'ownerId', ro.owner_id, 'ownerName', owner.display_name, 'ownerEmail', owner.email,
  'contactability', c.contactability, 'approved', EXISTS(
    SELECT 1 FROM sequence_batch_recipients r JOIN sequence_batch_approvals a ON a.id=r.approval_id
    WHERE r.contact_id=c.id AND a.sequence_id=?2 AND a.version=?3
  )
) ORDER BY selected.key) AS value
FROM json_each(?1) selected
LEFT JOIN contacts c ON c.id=selected.value
LEFT JOIN companies co ON co.id=c.company_id
LEFT JOIN record_ownership ro ON ro.record_type='contact' AND ro.record_id=c.id
LEFT JOIN operators owner ON owner.id=ro.owner_id`;

export class SequenceRepository {
  constructor(private readonly db: D1Database) {}

  private async requireOperator(actor: string) {
    if (!await isFullOperator(this.db, actor)) throw new WorkbenchError(403, 'Sequence review requires an active full operator.');
  }

  private permissionFence(actor: string) {
    return this.db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'sequence_permission_changed',NULL
      WHERE NOT EXISTS(${fullOperatorSql})`).bind(actor);
  }

  private recipientWrites(id: string, recipients: Recipient<ApprovedEmail>[]) {
    // Group writes below D1's per-value byte limit while committing the entire approval atomically.
    const sizeLimit = 1536 * 1024;
    const encoder = new TextEncoder();
    const groups: string[][] = [[]];
    let bytes = 2;
    for (const {contactId, name, messages} of recipients) {
      const recipient = JSON.stringify({contactId, name, messages});
      const size = encoder.encode(recipient).length + 1;
      if (bytes + size > sizeLimit) {
        groups.push([]);
        bytes = 2;
      }
      groups.at(-1)!.push(recipient);
      bytes += size;
    }
    return groups.map(group => this.db.prepare(`
      INSERT INTO sequence_batch_recipients(approval_id,contact_id,contact_name,messages_json)
      SELECT ?,json_extract(value,'$.contactId'),json_extract(value,'$.name'),json_extract(value,'$.messages')
      FROM json_each(?) ORDER BY key
    `).bind(id, '[' + group.join(',') + ']'));
  }

  async list(actor: string) {
    await this.requireOperator(actor);
    const sequences = (await this.db.prepare(`
      SELECT sequence_id AS id,version,name,steps_json AS steps FROM sequence_versions v
      WHERE author_id=? AND ${latest} ORDER BY name,id
    `).bind(actor).all<StoredVersion>()).results.map(({steps, ...sequence}) => ({
      ...sequence, steps: JSON.parse(steps) as SequenceVersion['steps'],
    }));
    const approvals = (await this.db.prepare(`
      SELECT a.id,a.sequence_id AS sequenceId,a.version,v.name,a.approved_at AS approvedAt
      FROM sequence_batch_approvals a JOIN sequence_versions v USING(sequence_id,version)
      WHERE a.approver_id=? ORDER BY a.approved_at DESC,a.id DESC LIMIT 100
    `).bind(actor).all<{id: string; sequenceId: string; version: number; name: string; approvedAt: string}>()).results
      .map(({id, sequenceId, version, name, approvedAt}) => ({id, sequence: {id: sequenceId, version, name}, approvedAt}));
    return {sequences, approvals};
  }

  async save(actor: string, input: SequenceInput, existing?: {id: string; version: number}): Promise<SequenceVersion> {
    await this.requireOperator(actor);
    for (const step of input.steps) validateFields(step.subject + '\n' + step.body);
    const id = existing?.id ?? createId();
    const version = (existing?.version ?? 0) + 1;
    const steps = JSON.stringify(input.steps);
    const write = existing
      ? this.db.prepare(`INSERT INTO sequence_versions(sequence_id,version,author_id,name,steps_json)
          SELECT sequence_id,version+1,author_id,?,? FROM sequence_versions v
          WHERE sequence_id=? AND version=? AND author_id=? AND ${latest}`)
          .bind(input.name, steps, id, existing.version, actor)
      : this.db.prepare('INSERT INTO sequence_versions VALUES(?,?,?,?,?)').bind(id, version, actor, input.name, steps);
    const [, result] = await this.db.batch([this.permissionFence(actor), write]);
    if (!result.meta.changes) throw new WorkbenchError(409, 'The sequence changed or is unavailable. Reload the builder.');
    return {id, version, ...input};
  }

  private async render(actor: string, input: ReviewInput, id: string) {
    const {sequenceId, version, contactIds} = input;
    const args = [JSON.stringify(contactIds), sequenceId, version] as const;
    const [stored, contacts, setting, blocked] = await Promise.all([
      this.db.prepare(`
        SELECT sequence_id AS id,version,name,steps_json AS steps FROM sequence_versions v
        WHERE sequence_id=? AND author_id=? AND ${latest}
      `).bind(sequenceId, actor).first<StoredVersion>(),
      this.db.prepare(contactsSql).bind(...args).first<string>('value'),
      this.db.prepare(`SELECT ${sequenceOptOut} AS carries`).first<number>('carries'),
      activeSuppressionTokens(this.db),
    ]);
    if (!stored || stored.version !== version) throw new WorkbenchError(409, 'The sequence version changed or is unavailable. Choose its current version.');
    const {steps, ...sequence} = stored;
    const definition: SequenceVersion = {...sequence, steps: JSON.parse(steps)};
    const context = JSON.parse(contacts!) as ContactContext[];
    const match = context.some(contact => contact.email) ? await privacyMatcher(this.db) : undefined;
    const tokens = await Promise.all(context.map(contact => match?.(contact.email) ?? []));
    const recipients: Recipient[] = [];
    const excluded: Exclusion[] = [];
    for (const [index, contact] of context.entries()) {
      const item = renderContact(contact, definition, actor, tokens[index]!.some(token => blocked.has(token)), Boolean(setting));
      if ('recipient' in item) recipients.push(item.recipient);
      else excluded.push(item.excluded);
    }
    const hash = await payloadHash(JSON.stringify({actor, id, definition, contacts, setting, recipients, excluded}));
    const review: Review = {id, hash, sequence, recipients, excluded};
    return {review, args, contacts, setting, steps, tokens};
  }

  async preview(actor: string, input: ReviewInput) {
    await this.requireOperator(actor);
    return (await this.render(actor, input, createId())).review;
  }

  async approval(actor: string, id: string): Promise<Approval> {
    await this.requireOperator(actor);
    const row = await this.db.prepare(`
      SELECT a.id,a.sequence_id AS sequenceId,a.version,v.name,a.approved_at AS approvedAt
      FROM sequence_batch_approvals a JOIN sequence_versions v USING(sequence_id,version)
      WHERE a.id=? AND a.approver_id=?
    `).bind(id, actor).first<{id: string; sequenceId: string; version: number; name: string; approvedAt: string}>();
    if (!row) throw new WorkbenchError(404, 'Sequence approval is unavailable.');
    const saved = (await this.db.prepare(`
      SELECT r.contact_id AS contactId,r.contact_name AS name,r.messages_json AS messages
      FROM sequence_batch_recipients r JOIN sequence_batch_approvals a ON a.id=r.approval_id
      WHERE a.id=? AND a.approver_id=? ORDER BY r.rowid
    `).bind(id, actor).all<{contactId: string; name: string; messages: string}>()).results;
    if (!saved.length) throw new WorkbenchError(404, 'Sequence approval is unavailable.');
    return {
      id, sequence: {id: row.sequenceId, version: row.version, name: row.name}, approvedAt: row.approvedAt,
      recipients: saved.map(({messages, ...recipient}) => ({...recipient, messages: JSON.parse(messages)})),
    };
  }

  async approve(actor: string, input: ApprovalInput, approvedAt: string): Promise<ApprovalSummary> {
    await this.requireOperator(actor);
    const {id, sequenceId, version} = input;
    const requestHash = await payloadHash(JSON.stringify(input));
    const retry = async () => {
      const saved = await this.db.prepare(`
        SELECT a.approved_at AS approvedAt,a.request_hash AS hash,v.name
        FROM sequence_batch_approvals a JOIN sequence_versions v USING(sequence_id,version)
        WHERE a.id=? AND a.approver_id=?
      `).bind(id, actor).first<{hash: string; approvedAt: string; name: string}>();
      if (saved && saved.hash !== requestHash) throw new WorkbenchError(409, 'This review already has an approval.');
      return saved ? {id, sequence: {id: sequenceId, version, name: saved.name}, approvedAt: saved.approvedAt} : null;
    };
    const existing = await retry();
    if (existing) return existing;

    const rendered = await this.render(actor, input, id);
    const {review} = rendered;
    if (review.hash !== input.reviewHash) throw new WorkbenchError(409, 'Contacts, permissions or sequence content changed. Review the batch again.');
    const removed = new Set(input.removed);
    const recipients = review.recipients.filter(item => !removed.has(item.contactId));
    if (review.recipients.length - recipients.length !== removed.size) throw new WorkbenchError(400, 'Remove only recipients in this review.');
    if (!recipients.length) throw new WorkbenchError(400, 'Keep at least one eligible recipient.');
    const edits = new Map(input.edits.map(edit => [`${edit.contactId}:${edit.step}`, edit]));
    const approved: Recipient<ApprovedEmail>[] = await Promise.all(recipients.map(async recipient => ({
      ...recipient,
      messages: await Promise.all(recipient.messages.map(async message => {
        const key = `${recipient.contactId}:${message.step}`;
        const edit = edits.get(key);
        edits.delete(key);
        const content = edit ? {...message, subject: edit.subject, body: edit.body} : message;
        const hash = await payloadHash(JSON.stringify({sequenceId, version, contactId: recipient.contactId, ...content}));
        return {...content, hash};
      })),
    })));
    if (edits.size) throw new WorkbenchError(400, 'Edit only emails in this review.');
    const included = new Set(recipients.map(item => item.contactId));
    const tokens = [...new Set(rendered.tokens.flatMap((values, index) => included.has(input.contactIds[index]!) ? values : []))];
    const result = {id, sequence: review.sequence, approvedAt};

    try {
      await this.db.batch([
        this.permissionFence(actor),
        ...suppressionContextFence(this.db, tokens),
        this.db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'sequence_review_changed',NULL
          WHERE (${contactsSql})<>?4 OR ${sequenceOptOut}<>?5 OR ${suppressionPredicate(tokens)}
          OR NOT EXISTS(SELECT 1 FROM sequence_versions v
            WHERE sequence_id=?2 AND version=?3 AND author_id=?6 AND name=?7 AND steps_json=?8 AND ${latest})`)
          .bind(...rendered.args, rendered.contacts, rendered.setting, actor, review.sequence.name, rendered.steps),
        this.db.prepare('INSERT INTO sequence_batch_approvals VALUES(?,?,?,?,?,?)').bind(id, sequenceId, version, actor, approvedAt, requestHash),
        ...this.recipientWrites(id, approved),
        audit(this.db, actor, 'sequence.batch_approved', 'sequence_batch', id, {sequenceId, version, recipients: approved.length}, approvedAt),
      ]);
    } catch (error) {
      const saved = await retry();
      if (saved) return saved;
      if (/runtime_controls\.value/.test(String(error))) throw new WorkbenchError(409, 'Contacts, permissions or sequence content changed. Review the batch again.');
      throw error;
    }
    return result;
  }
}
