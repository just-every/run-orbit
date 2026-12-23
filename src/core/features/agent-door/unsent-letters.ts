import {approvedWaits} from '../outreach/approved-wait';
import {conversationMail} from './conversation-history';
import {awaitedDrafts,declinedDrafts} from './first-drafts';

export interface UnsentLetter {draft_id:string;opportunity_id:string|null;contact_id:string;name:string|null;subject:string;saved_at:string}

const stores = [
  ['drafts','outbound_messages','d.opportunity_id',''],
  ['record_mail_drafts','record_mail_outbound_messages','coalesce(d.opportunity_id,x.history_opportunity_id)','LEFT JOIN record_mail_context x ON x.draft_id=d.id'],
] as const;

/** Somebody saved an email to this person at or after that time, and nobody declined to send it. */
export const answerSaved = (contact:string,at:string) => `EXISTS(SELECT 1 FROM (${stores.map(([drafts]) => `SELECT id,revision,recipient_contact_id,created_at FROM ${drafts}`).join(' UNION ALL ')}) saved
  WHERE saved.recipient_contact_id=${contact} AND saved.created_at>=${at} AND (saved.id,saved.revision) NOT IN(SELECT draft_id,revision FROM (${declinedDrafts})))`;

/** Letters this person saved to somebody already written to that neither went nor leave by themselves: the send was
 * refused, failed or was never tried. One that waits for a person's yes is on its way, until the request runs out or is
 * withdrawn. A later email to the same person takes the place of an earlier draft. */
export async function unsentLetters(db:D1Database,operatorId:string):Promise<{total:number;letters:UnsentLetter[]}> {
  const saved = stores.map(([drafts,mail,deal,context]) => `SELECT d.id AS draft_id,${deal} AS opportunity_id,c.id AS contact_id,c.name,d.subject,d.created_at AS saved_at
    FROM ${drafts} d JOIN contacts c ON c.id=d.recipient_contact_id AND c.contactability='contactable' ${context}
    WHERE d.author_id=?1 AND (d.id,d.revision) NOT IN(SELECT draft_id,revision FROM (${declinedDrafts}) UNION ALL SELECT draft_id,revision FROM (${awaitedDrafts()}))
      AND NOT EXISTS(SELECT 1 FROM ${mail} m WHERE m.draft_id=d.id AND (m.state NOT IN('draft','failed','cancelled') OR ${approvedWaits('m')}))`).join(' UNION ALL ');
  const {results} = await db.prepare(`WITH ${conversationMail}, saved AS (${saved})
    SELECT saved.*,count(*) OVER() AS total FROM saved
    WHERE EXISTS(SELECT 1 FROM mail m WHERE m.contact_id=saved.contact_id AND m.state IN('accepted','delivered') AND m.approved_at<saved.saved_at)
      AND NOT EXISTS(SELECT 1 FROM mail m WHERE m.contact_id=saved.contact_id AND m.approved_at>=saved.saved_at AND m.state NOT IN('draft','failed','cancelled'))
      AND NOT EXISTS(SELECT 1 FROM timeline_entries t WHERE t.kind='draft.sent-by-hand' AND json_extract(t.payload_json,'$.draftId')=saved.draft_id)
    ORDER BY saved_at DESC,draft_id LIMIT 20`).bind(operatorId).all<UnsentLetter&{total:number}>();
  return {total:results[0]?.total??0,letters:results.map(({total:_,...letter})=>letter)};
}
