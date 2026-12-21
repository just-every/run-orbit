import {openDraftFence} from '../obligations/repository';
import {recordMailRecipientScope} from './record-mail-storage';

// An archive retains the outcome but cannot retain provider reconciliation authority.
export const archiveSubmissionClaim = -2;

/** Check the exact approval against current records in the statement that starts submission. */
export function currentSubmission(db:D1Database,message:string,drafts="drafts",phase:'claim'|'managed-check'='claim'){
 // Acceptance retires the linked recommendation in the same settlement.
 // Only that exact retirement can explain a non-current recommendation.
 const settled=phase==='managed-check'?` OR (${message}.state='accepted' AND is_current=0
   AND superseded_at=${message}.updated_at AND updated_at=superseded_at
   AND opportunity_id=${message}.opportunity_id
   AND NOT EXISTS(SELECT 1 FROM recommendations newer WHERE newer.opportunity_id=${message}.opportunity_id AND newer.is_current=1))`:'';
 return `EXISTS(SELECT 1 FROM ${drafts} d JOIN contacts c ON c.id=d.recipient_contact_id
 LEFT JOIN opportunities o ON o.id=d.opportunity_id LEFT JOIN opportunity_contacts oc ON oc.opportunity_id=o.id AND oc.contact_id=c.id
 JOIN operators a ON a.id=${message}.operator_id
 WHERE d.id=${message}.draft_id AND d.revision=${message}.revision AND d.is_stale=0 AND c.id=${message}.contact_id
 AND d.recipient_email=${message}.recipient_email AND d.subject=COALESCE(json_extract(${message}.render_snapshot_json,'$.sourceSubject'),${message}.subject)
 AND d.body=COALESCE(json_extract(${message}.render_snapshot_json,'$.sourceBody'),${message}.body)
 AND c.contactability='contactable' AND lower(trim(c.email))=lower(trim(${message}.recipient_email))
 AND a.status='active' AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=a.id)
 AND (d.opportunity_id IS NULL OR (o.lifecycle='open' AND oc.contact_id IS NOT NULL))
 AND (d.recommendation_id IS NULL OR EXISTS(SELECT 1 FROM recommendations WHERE id=d.recommendation_id AND (is_current=1${settled})))
 ${recordMailRecipientScope(db)}${openDraftFence()})
 AND NOT EXISTS(SELECT 1 FROM crm_import_reviews WHERE safety_pending=1)
 AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))`;
}

export async function claimProviderSubmission(db:D1Database,id:string,lease?:string){
 // The existing claim column is shared by installation and connected-mailbox sends.
 // -1 reserves local preparation. 1 means the request can cross the send boundary.
 const claim=await db.prepare(`UPDATE outbound_messages SET mailbox_submission_claimed=1
 WHERE id=? AND state='queued' AND mailbox_submission_claimed=-1 AND ${currentSubmission(db,'outbound_messages')}
 AND (mailbox_source_id IS NULL OR EXISTS(
  SELECT 1 FROM mailbox_send_authorizations a JOIN capture_sources s ON s.id=a.source_id AND s.connection_id=a.connection_id
  JOIN capture_locks l ON l.source_id=s.id
  WHERE a.source_id=outbound_messages.mailbox_source_id AND a.connection_id=outbound_messages.mailbox_connection_id
  AND a.operator_id=outbound_messages.operator_id AND a.mailbox_address=outbound_messages.mailbox_address
  AND a.provider=outbound_messages.mailbox_provider AND a.state='authorized' AND s.state IN('connected','syncing')
  AND l.lease=? AND l.expires_at>?
 ))`).bind(id,lease??null,Date.now()).run();
 return claim.meta.changes===1;
}
