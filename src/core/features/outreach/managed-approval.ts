import type {OutboundMail} from '../../platform/outbound-mail';
import type {OutboundMessage} from './approval-repository';
import {payloadHash} from '../../platform/source-security';
import {isRecordMailDatabase} from './record-mail-storage';

export interface AgentSubmission {
 tool:string;
 operation:string;
 agent:string;
 consentHash:string;
 basis:'inquiry'|'research';
 evidence:string;
 snapshot:string;
}

export async function managedMessageKey(deliveryId:string){
 return 'orbit:'+await payloadHash(deliveryId);
}

export function senderFingerprint(from:string,domain:string,origin:string,relay:string){
 return payloadHash(JSON.stringify([from,domain,origin,relay]));
}

export async function managedReviewHash(sender:{from:string;relay:string},domain:string,origin:string,
 draft:string,actor:string,renderHash:string,optOut:unknown){
 return payloadHash(JSON.stringify([await senderFingerprint(sender.from,domain,origin,sender.relay),draft,actor,renderHash,optOut]));
}

// Capture related rows inside the approval transaction, including the exact thread
// selected by INSERT. Re-evaluate the same projection at the attempt boundary.
export function approvalFacts(db:D1Database){
 const record=isRecordMailDatabase(db);
 return `(SELECT json_array('${record?'record':'opportunity'}',m.id,m.draft_id,m.revision,m.approved_at,m.scheduled_at,
   m.operator_id,m.contact_id,m.opportunity_id,m.reference_ids,b.carries,b.marking,c.contactability_revision,
   d.updated_at,d.recommendation_id,o.stage_id,o.owner_id,COALESCE(c.timezone,w.timezone),
   a.setup_owner,member.role,workspace.policy_epoch,bs.owner_id,bs.rev,
   ${record?'x.origin_type,x.origin_id,x.history_opportunity_id':'NULL'})
  FROM drafts d JOIN contacts c ON c.id=d.recipient_contact_id
  JOIN outbound_message_opt_out b ON b.message_id=m.id
  JOIN workspace_settings w ON w.id='workspace'
  JOIN operators a ON a.id=m.operator_id
  JOIN access_memberships member ON member.operator_id=a.id AND member.status='active'
  JOIN access_workspaces workspace ON workspace.id=member.workspace_id
  JOIN bs_settings bs ON bs.singleton=1 AND bs.stopped=0 AND length(bs.owner_id)>0
  LEFT JOIN opportunities o ON o.id=d.opportunity_id
  ${record?'JOIN record_mail_context x ON x.draft_id=d.id':''}
  WHERE d.id=m.draft_id AND d.opportunity_id IS m.opportunity_id)`;
}

export async function managedApproval(db:D1Database,id:string,key:string,sender:{from:string;relay:string},
 domain:string,origin:string,token:string|undefined,authority:AgentSubmission|'operator'){
 const binding={
  messageKey:await managedMessageKey(key),
  sender:await senderFingerprint(sender.from,domain,origin,sender.relay),
  capability:token?await payloadHash(token):null,
  authority
 };
 // Never copy the bearer URL into the snapshot.
 return db.prepare(`UPDATE outbound_messages AS m SET render_snapshot_json=json_insert(render_snapshot_json,
   '$.managed',json(?),'$.managed.facts',${approvalFacts(db)})
   WHERE id=? AND idempotency_key=? AND mailbox_submission_claimed=0`).bind(JSON.stringify(binding),id,key);
}

// The provider claim column is shared with other transports. Bind the managed
// reservation separately, without introducing another write or authority.
export async function managedReservation(mail:OutboundMail,m:OutboundMessage){
 if(!mail.managedSender||!mail.messageIdDomain||!mail.optOutOrigin||m.mailbox_source_id||!m.render_snapshot_json)return null;
 const {reservation:_,...approval}=JSON.parse(m.render_snapshot_json);
 if(!approval.managed)return null;
 const {from,relay}=mail.managedSender;
 return payloadHash(JSON.stringify([approval,from,relay,mail.messageIdDomain,mail.optOutOrigin,
  m.id,m.idempotency_key,m.recipient_email,m.subject,m.body,m.reference_ids,m.first_attempt_at,m.claimed_at,m.attempt_count]));
}
