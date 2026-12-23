import {ToolRefusal} from '../../../base/modules/agent-door/index.ts';

interface Saved {contact_id:string|null;author_id:string;deal:string|null;revision:number;is_stale:number;stale_reason:string|null;created_at:string;superseded:number}
const columns = (deal:string) => `d.recipient_contact_id AS contact_id,d.author_id,${deal} AS deal,d.revision,d.is_stale,d.stale_reason,d.created_at,
  EXISTS(SELECT 1 FROM recommendations r WHERE r.id=d.recommendation_id AND r.is_current=0) AS superseded`;

/** What is wrong with the saved draft itself, or null when something else stands in the way.
 * `since` is when the person's latest letter came, or when our own last email went. */
export async function draftRefusal(db:D1Database,args:Record<string,unknown>,actor:string,since:string|null):Promise<ToolRefusal|null> {
  const draft = await db.prepare(`SELECT ${columns('d.opportunity_id')} FROM drafts d WHERE d.id=?1
    UNION ALL SELECT ${columns('coalesce(d.opportunity_id,x.history_opportunity_id)')} FROM record_mail_drafts d LEFT JOIN record_mail_context x ON x.draft_id=d.id WHERE d.id=?1`)
    .bind(args.id).first<Saved>();
  const refusal = (field:string,message:string,next = 'Save the email again with orbit.drafts.create and send that one.',details:object = {}) =>
    new ToolRefusal('resource_unavailable',`${message} Nothing was sent.`,{field,reason:message,next,...details});
  if (!draft || draft.author_id!==actor) return refusal('id','You have no saved draft with this id.');
  if (draft.revision!==args.revision) return refusal('revision',`The draft is at revision ${draft.revision}.`,
    'Read it with orbit.drafts.read, then resend with that revision if it is still the email to send.',{current_revision:draft.revision});
  if (draft.contact_id!==args.contact_id) return refusal('contact_id','This draft is written to another person than contact_id.');
  if (draft.is_stale || draft.superseded) return refusal('id',`This draft is out of date: ${draft.is_stale && draft.stale_reason || 'the deal changed after it was saved'}.`);
  if (draft.deal!==args.opportunity_id) return refusal('opportunity_id','This draft was not saved on this deal.',
    'Save it again with orbit.drafts.create, kind opportunity and the deal as id. That also holds for a deal that is won or lost.');
  if (since && draft.created_at<=since) return refusal('id','This draft was saved before the latest letter or email.');
  return null;
}
