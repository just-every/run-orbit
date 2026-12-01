import {draftDisplaySubject} from './render';
import {staleDraftReason} from '../outreach/stop-reason';
import {draftRecordLinks} from '../outreach/record-mail-links';
import {replyDraftMarker} from '../outreach/record-mail-reply';
import {draftMailDatabase,isRecordMailDatabase,recordMailDatabase} from '../outreach/record-mail-storage';
import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { drafts } from "../../platform/schema";
import { draftRecipients, encodeAdditionalRecipients, type RecipientLists } from './recipients';

function readRecipients<T extends {recipientEmail: string; additionalRecipientsJson: string | null}>(
  {additionalRecipientsJson, ...draft}: T
) {
  return {...draft, recipients: draftRecipients(draft.recipientEmail, additionalRecipientsJson)};
}

export class DraftsRepository {
  constructor(private readonly binding: D1Database) {}

  async ensureDraft(input: {
    id: string;
    opportunityId: string;
    recommendationId: string | null;
    authorId: string;
    recipientContactId: string | null;
    recipientEmail: string;
    subject: string;
    body: string;
    revision: number;
    isStale: boolean;
    staleReason: string | null;
    now: string;
  }): Promise<void> {
    await drizzle(this.binding)
      .insert(drafts)
      .values({ ...input, createdAt: input.now, updatedAt: input.now })
      .onConflictDoNothing();
  }

  async findDraft(id: string) {
    const binding=await draftMailDatabase(this.binding,id);
    const draft=(await drizzle(binding).select().from(drafts).where(eq(drafts.id, id)).limit(1))[0];
    if(!draft)return undefined;
    const attribution=await this.binding.prepare(`SELECT
      (SELECT json_extract(payload_json,'$.preparedBy.label') FROM timeline_entries WHERE json_extract(payload_json,'$.draftId')=? AND kind IN('draft.created','draft.updated') ORDER BY recorded_at DESC,id DESC LIMIT 1) AS preparer,
      (SELECT json_extract(payload_json,'$.preparedBy.label') FROM timeline_entries WHERE json_extract(payload_json,'$.draftId')=? AND kind='draft.created' ORDER BY recorded_at,id LIMIT 1) AS author,
      EXISTS(SELECT 1 FROM timeline_entries t WHERE ${replyDraftMarker('?')}) AS capturedReply`).bind(id,id,id).first<{preparer:string|null;author:string|null;capturedReply:number}>();
    return {...readRecipients(draft),staleReason:staleDraftReason(draft.staleReason),...(attribution?.preparer?{preparedByLabel:attribution.preparer}:{}),...(attribution?.author?{authorLabel:attribution.author}:{}),...(isRecordMailDatabase(binding)&&attribution?.capturedReply?{capturedReply:true as const}:{})};
  }

  async listOpportunityDrafts(opportunityId: string) {
    const rows=await Promise.all([this.binding,recordMailDatabase(this.binding)].map(binding=>drizzle(binding)
      .select().from(drafts).where(eq(drafts.opportunityId,opportunityId))
      .orderBy(desc(drafts.updatedAt),desc(drafts.id))));
    return Promise.all(rows.flat().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||b.id.localeCompare(a.id)).map(async draft=>({...readRecipients(draft),subject:await draftDisplaySubject(await draftMailDatabase(this.binding,draft.id),draft.id)})));
  }

  async hasOpportunity(opportunityId: string): Promise<boolean> {
    return Boolean(await this.binding.prepare('SELECT id FROM opportunities WHERE id=?').bind(opportunityId).first());
  }

  async updateWithRevision(input: {
    id: string;
    expectedRevision: number;
    recipientEmail: string;
    additionalRecipients?: RecipientLists;
    subject: string;
    body: string;
    actorId: string;
    updatedAt: string;
    timelineEntryId: string;
    auditEntryId: string;
  }): Promise<boolean> {
    const binding=await draftMailDatabase(this.binding,input.id);
    const replyFence=isRecordMailDatabase(binding)?` AND (lower(trim(recipient_email))=lower(trim(?)) OR NOT EXISTS(SELECT 1 FROM timeline_entries t WHERE ${replyDraftMarker('drafts.id')}))`:'';
    const statements = [
      binding
        .prepare(
          `UPDATE drafts SET recipient_email = ?, additional_recipients_json = CASE WHEN ? THEN ? ELSE additional_recipients_json END, subject = ?, body = ?, merge_review_json = NULL, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ? AND is_stale = 0 AND NOT EXISTS (SELECT 1 FROM outbound_messages WHERE draft_id = drafts.id AND revision = drafts.revision)${replyFence}`
        )
        .bind(input.recipientEmail, Boolean(input.additionalRecipients), encodeAdditionalRecipients(input.additionalRecipients), input.subject, input.body, input.updatedAt, input.id, input.expectedRevision, ...(replyFence?[input.recipientEmail]:[])),
      binding
        .prepare(
          "INSERT INTO timeline_entries (id, kind, occurred_at, recorded_at, actor_type, actor_id, source, payload_json) SELECT ?, 'draft.updated', ?, ?, 'operator', ?, 'drafts', ? WHERE EXISTS (SELECT 1 FROM drafts WHERE id = ? AND revision = ? AND updated_at = ?)"
        )
        .bind(
          input.timelineEntryId,
          input.updatedAt,
          input.updatedAt,
          input.actorId,
          JSON.stringify({ draftId: input.id, revision: input.expectedRevision + 1 }),
          input.id,
          input.expectedRevision + 1,
          input.updatedAt
        ),
      binding
        .prepare(
          "INSERT INTO timeline_entry_records (timeline_entry_id, record_type, record_id) SELECT ?, 'opportunity', opportunity_id FROM drafts WHERE id = ? AND revision = ? AND updated_at = ? AND opportunity_id IS NOT NULL"
        )
        .bind(input.timelineEntryId, input.id, input.expectedRevision + 1, input.updatedAt),
      binding
        .prepare(
          "INSERT INTO audit_entries (id, actor_id, action, entity_type, entity_id, details_json, occurred_at) SELECT ?, ?, 'draft.updated', 'draft', ?, ?, ? WHERE EXISTS (SELECT 1 FROM drafts WHERE id = ? AND revision = ? AND updated_at = ?)"
        )
        .bind(
          input.auditEntryId,
          input.actorId,
          input.id,
          JSON.stringify({ revision: input.expectedRevision + 1 }),
          input.updatedAt,
          input.id,
          input.expectedRevision + 1,
          input.updatedAt
        )
    ];

    statements.push(...draftRecordLinks(binding,input.id,input.timelineEntryId));
    const [result] = await binding.batch(statements);
    return result.meta.changes === 1;
  }
}
