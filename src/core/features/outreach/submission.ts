import {openDraftFence} from '../obligations/repository';
import {recordMailRecipientScope} from './record-mail-storage';

// An archive retains the outcome but cannot retain provider reconciliation authority.
export const archiveSubmissionClaim = -2;

/** Check the exact approval against current records in the statement that starts submission. */
export function currentSubmission(db:D1Database,message:string,drafts="drafts"){
 return `EXISTS(SELECT 1 FROM ${drafts} d JOIN contacts c ON c.id=d.recipient_contact_id
 LEFT JOIN opportunities o ON o.id=d.opportunity_id LEFT JOIN opportunity_contacts oc ON oc.opportunity_id=o.id AND oc.contact_id=c.id
 JOIN operators a ON a.id=${message}.operator_id
 WHERE d.id=${message}.draft_id AND d.revision=${message}.revision AND d.is_stale=0 AND c.id=${message}.contact_id
 AND d.recipient_email=${message}.recipient_email AND d.subject=COALESCE(json_extract(${message}.render_snapshot_json,'$.sourceSubject'),${message}.subject)
 AND d.body=COALESCE(json_extract(${message}.render_snapshot_json,'$.sourceBody'),${message}.body)
 AND c.contactability='contactable' AND lower(trim(c.email))=lower(trim(${message}.recipient_email))
 AND a.status='active' AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=a.id)
 AND (d.opportunity_id IS NULL OR (o.lifecycle='open' AND oc.contact_id IS NOT NULL))
 AND (d.recommendation_id IS NULL OR EXISTS(SELECT 1 FROM recommendations WHERE id=d.recommendation_id AND is_current=1))
 ${recordMailRecipientScope(db)}${openDraftFence()})
 AND NOT EXISTS(SELECT 1 FROM crm_import_reviews WHERE safety_pending=1)
 AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))`;
}

/** The exact Reply-To and Message-ID one direct submission carries on the wire. */
export interface ReturnRoute{replyTo:string;messageId:string}
export type SubmissionAdmission=(db:D1Database,id:string,lease?:string,route?:ReturnRoute)=>Promise<boolean>;

/** Retain the exact return route of a direct submission in the transaction that lets it cross the send boundary.
 * Insert-only: a retry under different routing leaves two routes, so neither can attribute a reply. */
export function returnRouteStatement(db:D1Database,id:string,route:ReturnRoute,at:string){
 return db.prepare(`INSERT INTO outbound_return_routes(outbound_id,reply_to,message_id,attempt,claimed_at,recorded_at)
 SELECT id,CASE WHEN message_id=? AND mailbox_source_id IS NULL AND mailbox_address IS NULL
  AND mailbox_provider IS NULL AND mailbox_connection_id IS NULL THEN ? END,message_id,attempt_count,claimed_at,?
 FROM outbound_messages WHERE changes()=1 AND id=? AND state='queued' AND mailbox_submission_claimed=1`)
 .bind(route.messageId,route.replyTo,at,id);
}

export const claimProviderSubmission:SubmissionAdmission=async(db,id,lease,route)=>{
 // The existing claim column is shared by installation and connected-mailbox sends.
 // -1 reserves local preparation. 1 means the request can cross the send boundary.
 const claim=db.prepare(`UPDATE outbound_messages SET mailbox_submission_claimed=1
 WHERE id=? AND state='queued' AND mailbox_submission_claimed=-1 AND ${currentSubmission(db,'outbound_messages')}
 AND (mailbox_source_id IS NULL OR EXISTS(
  SELECT 1 FROM mailbox_send_authorizations a JOIN capture_sources s ON s.id=a.source_id AND s.connection_id=a.connection_id
  JOIN capture_locks l ON l.source_id=s.id
  WHERE a.source_id=outbound_messages.mailbox_source_id AND a.connection_id=outbound_messages.mailbox_connection_id
  AND a.operator_id=outbound_messages.operator_id AND a.mailbox_address=outbound_messages.mailbox_address
  AND a.provider=outbound_messages.mailbox_provider AND a.state='authorized' AND s.state IN('connected','syncing')
  AND l.lease=? AND l.expires_at>?
 ))`).bind(id,lease??null,Date.now());
 if(!route)return (await claim.run()).meta.changes===1;
 const [claimed]=await db.batch([claim,returnRouteStatement(db,id,route,new Date().toISOString())]);
 return claimed!.meta.changes===1;
};
