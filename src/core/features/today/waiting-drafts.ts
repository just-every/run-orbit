import type {RawLine} from './signal-lines';
import type {RecordRef} from './types';
import {staleDraftReason} from '../outreach/stop-reason';
import {shownState} from '../outreach/approved-wait';

export interface WaitingDraft {id:string;subject:string;to:string;preparedBy:string|null;createdAt:string;staleReason:string|null;stale:boolean;opportunityId:string|null;contactId:string;companyId:string|null}

/** Drafts an agent made through the door that still wait for a person: not sent, scheduled or marked sent by hand,
 * to a contact who may still be emailed, on a deal that is still open or on no deal. Both draft stores count. */
export async function waitingDrafts(db:D1Database,limit:number):Promise<WaitingDraft[]>{
 const rows=await db.prepare(`SELECT d.id,d.subject,d.created_at AS createdAt,d.is_stale AS stale,d.stale_reason AS staleReason,d.opportunity_id AS opportunityId,c.id AS contactId,c.company_id AS companyId,COALESCE(NULLIF(c.name,''),c.email) AS "to",json_extract(t.payload_json,'$.preparedBy.label') AS preparedBy
  FROM (SELECT id,subject,created_at,is_stale,stale_reason,opportunity_id,recipient_contact_id FROM drafts UNION ALL SELECT id,subject,created_at,is_stale,stale_reason,opportunity_id,recipient_contact_id FROM record_mail_drafts) d
  JOIN timeline_entries t ON t.kind='draft.created' AND t.actor_type='agent' AND json_extract(t.payload_json,'$.draftId')=d.id
  JOIN contacts c ON c.id=d.recipient_contact_id AND c.contactability='contactable'
  WHERE (d.opportunity_id IS NULL OR EXISTS(SELECT 1 FROM opportunities o WHERE o.id=d.opportunity_id AND o.lifecycle='open'))
  AND NOT EXISTS(SELECT 1 FROM outbound_messages m WHERE m.draft_id=d.id AND ${shownState('m')} NOT IN('draft','cancelled'))
  AND NOT EXISTS(SELECT 1 FROM record_mail_outbound_messages m WHERE m.draft_id=d.id AND ${shownState('m')} NOT IN('draft','cancelled'))
  AND NOT EXISTS(SELECT 1 FROM timeline_entries h WHERE h.kind='draft.sent-by-hand' AND json_extract(h.payload_json,'$.draftId')=d.id)
  ORDER BY d.created_at DESC,d.id DESC LIMIT ?`).bind(limit).all<Omit<WaitingDraft,'stale'>&{stale:number}>();
 return rows.results.map(row=>({...row,stale:Boolean(row.stale),staleReason:staleDraftReason(row.staleReason)}));
}

export async function waitingDraftLines(db:D1Database,limit:number):Promise<RawLine[]>{
 return (await waitingDrafts(db,limit)).map(draft=>{
  const records:RecordRef[]=[...(draft.opportunityId?[{type:'opportunity' as const,id:draft.opportunityId}]:[]),{type:'contact',id:draft.contactId},...(draft.companyId?[{type:'company' as const,id:draft.companyId}]:[])];
  const detail=[`To ${draft.to}`,draft.preparedBy?`prepared by ${draft.preparedBy}`:null,'not sent',draft.stale?`review needed: ${draft.staleReason??'the record changed'}`:null].filter(Boolean).join(' · ');
  return {id:`draft-waiting:${draft.id}`,kind:'draft-waiting',group:'waiting',signalType:null,confidence:null,title:draft.subject,detail,occurredAt:draft.createdAt,dueAt:null,evidence:{type:'draft',id:draft.id},records,planHref:null,link:{fixed:`/app/drafts/${draft.id}`}};
 });
}
