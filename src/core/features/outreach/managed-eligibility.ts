import {digest} from '../../../base/modules/agent-door/execution.ts';
import {createOutboundMail,type OutreachEnvironment} from '../../platform/outbound-mail';
import {payloadHash} from '../../platform/source-security';
import {candidateSql,runningPolicy} from '../agent-door/prospect-contact';
import {nativePersonAdmission} from '../agent-door/people';
import {renderDraft,requireRendered} from '../drafts/render';
import {inquiryDisclosure} from '../prospecting/inquiry-authority';
import {privacyMatcher,suppressionPredicate} from '../records/suppression';
import type {OutboundMessage} from './approval-repository';
import {approvalFacts,managedMessageKey,managedReservation,senderFingerprint,type AgentSubmission} from './managed-approval';
import {optOutPath} from './opt-out-capability';
import {recordMailDatabase} from './record-mail-storage';
import {currentSubmission} from './submission';
import {permitted} from './time';

interface Attempt {
 from:string;
 domain:string;
 origin:string;
 messageKey:string;
 to:string;
 subject:string;
 text:string;
 references?:string;
 inReplyTo?:string;
 listUnsubscribe?:string;
 listUnsubscribePost?:true;
}

// Only an execution still admitted by the native door has live agent authority.
// A completed audit receipt cannot extend it. Research and continuation also
// require live evidence/history guards which are not durable authorizations.
async function inquiryGuard(root:D1Database,db:D1Database,m:OutboundMessage,a:AgentSubmission){
 if(a.tool!=='orbit.prospects.contact'||a.basis!=='inquiry')return null;
 const rows=await root.prepare(`SELECT json_extract(row,'$.consent') AS consent FROM agent_door_audit
  WHERE agent=? AND json_extract(row,'$.operation_id')=? AND json_extract(row,'$.outcome')='running' LIMIT 2`)
  .bind(a.agent,a.operation).all<{consent:string}>();
 const consent=rows.results[0]?.consent;
 if(rows.results.length!==1||!consent||await digest(consent)!==a.consentHash)return null;
 return root.prepare(`SELECT 1 WHERE EXISTS(SELECT 1 FROM (${candidateSql(db,'inquiry')}) WHERE snapshot=?7)
  AND ${runningPolicy}`).bind(m.draft_id,m.operator_id,m.revision,m.id,a.evidence,inquiryDisclosure,
   a.snapshot,a.operation,a.agent,consent,Date.now(),a.tool);
}

const lookup=`SELECT id,0 AS record FROM outbound_messages WHERE json_extract(render_snapshot_json,'$.managed.messageKey')=?1
 UNION ALL SELECT id,1 FROM record_mail_outbound_messages WHERE json_extract(render_snapshot_json,'$.managed.messageKey')=?1 LIMIT 2`;

/** Internal read only. The caller must independently authenticate the installation,
 * verify From and supply the entire attempted message. Never cache a positive. */
export async function currentManagedSubmission(env:OutreachEnvironment,attempt:Attempt):Promise<boolean>{
 try{
  const root=env.DB,mail=createOutboundMail(env);
  if(!root||!mail?.managedSender||!mail.messageIdDomain||!mail.optOutOrigin||!/^orbit:[a-f0-9]{64}$/.test(attempt.messageKey))return false;
  const {from,relay}=mail.managedSender,domain=mail.messageIdDomain,origin=mail.optOutOrigin;
  const found=(await root.prepare(lookup).bind(attempt.messageKey).all<{id:string;record:number}>()).results;
  if(found.length!==1)return false;
  const {id,record}=found[0]!,db=record?recordMailDatabase(root):root;
  const m=await db.prepare(`SELECT m.*,b.carries,p.token,COALESCE(c.timezone,w.timezone) zone
   FROM outbound_messages m JOIN outbound_message_opt_out b ON b.message_id=m.id
   JOIN contacts c ON c.id=m.contact_id JOIN workspace_settings w ON w.id='workspace'
   LEFT JOIN outbound_opt_out_capabilities p ON p.message_id=m.id
   WHERE m.id=? AND b.marking IS NOT 'transport' AND
   ((b.carries=0 AND p.token IS NULL) OR (b.carries=1 AND p.origin=? AND p.contact_id=m.contact_id))`)
   .bind(id,origin).first<OutboundMessage & {token:string|null;zone:string}>();
  if(!m?.render_snapshot_json||!m.first_attempt_at)return false;
  const {managed,conversation,reservation,...saved}=JSON.parse(m.render_snapshot_json);
  if(!managed||!reservation||reservation!==await managedReservation(mail,m)||conversation!==undefined||managed.messageKey!==await managedMessageKey(m.idempotency_key)
    ||managed.sender!==await senderFingerprint(from,domain,origin,relay)
    ||managed.capability!==(m.token?await payloadHash(m.token):null))return false;
  const {review}=await renderDraft(db,m.draft_id,m.operator_id);
  requireRendered(review);
  if(JSON.stringify(saved)!==JSON.stringify(review)||review.subject!==m.subject||review.body!==m.body
    ||review.recipientEmail!==m.recipient_email||review.revision!==m.revision)return false;
  const url=m.token?origin+optOutPath+m.token:null;
  if(m.body.includes(origin+optOutPath))return false;
  const expected:Attempt={from,domain,origin,messageKey:managed.messageKey,to:m.recipient_email,subject:m.subject,
   text:m.body+(url?'\n\nUnsubscribe: '+url:''),
   ...(url?{listUnsubscribe:'<'+url+'>',listUnsubscribePost:true as const}:{}),
   ...(m.reference_ids?{references:m.reference_ids,inReplyTo:m.reference_ids.split(' ').at(-1)!}:{})};
  if(Object.keys(expected).length!==Object.keys(attempt).length||
    Object.keys(expected).some(k=>!Object.hasOwn(attempt,k)||attempt[k as keyof Attempt]!==expected[k as keyof Attempt]))return false;

  const staged:D1PreparedStatement[]=[];
  const tokens=await (await privacyMatcher(root,staged))(m.recipient_email);
  // A pristine store has no context. Never install the staged one on a read.
  const suppression=staged.length?
   "EXISTS(SELECT 1 FROM privacy_matching_contexts) OR EXISTS(SELECT 1 FROM audit_entries WHERE action IN('contact.suppressed','capture.erased_mailbox'))":
   `${suppressionPredicate(tokens,true)} OR (SELECT count(*) FROM privacy_matching_contexts)<>${tokens.length}`;
  const agent=managed.authority!=='operator';
  const guard=agent?await inquiryGuard(root,db,m,managed.authority):null;
  if(agent&&!guard)return false;
  const current=db.prepare(`SELECT 1 FROM outbound_messages m
   JOIN operators o ON o.id=m.operator_id JOIN contacts c ON c.id=m.contact_id
   JOIN workspace_settings w ON w.id='workspace'
   LEFT JOIN outbound_opt_out_capabilities p ON p.message_id=m.id
   WHERE m.id=? AND m.render_snapshot_json=? AND m.subject=? AND m.body=? AND m.idempotency_key=?
   AND m.first_attempt_at=? AND COALESCE(c.timezone,w.timezone)=?
   AND p.token IS ? AND (p.token IS NULL OR (p.contact_id=c.id AND p.origin=?))
   AND m.mailbox_source_id IS NULL AND m.mailbox_connection_id IS NULL AND m.mailbox_provider IS NULL
   AND m.mailbox_address IS NULL AND m.mailbox_submission_claimed=1
   AND m.attempt_count BETWEEN 1 AND 5 AND m.claimed_at>=m.first_attempt_at
   AND (m.scheduled_at IS NULL OR m.scheduled_at<=m.first_attempt_at)
   AND (m.reference_ids='' OR EXISTS(
    SELECT 1 FROM outbound_messages prior JOIN timeline_entries t ON t.kind='provider.delivered'
     AND json_extract(t.payload_json,'$.messageId')=prior.id
    JOIN mail_provider_events e ON e.id=json_extract(t.payload_json,'$.providerEventId')
    WHERE prior.message_id=m.reference_ids AND prior.contact_id=m.contact_id
     AND prior.opportunity_id IS m.opportunity_id AND prior.state='delivered' AND e.created_at<=m.approved_at))
   AND ((m.state='queued' AND m.provider_message_id IS NULL AND m.message_id=?)
     OR (m.state='accepted' AND m.provider_message_id=m.message_id AND length(m.message_id)>0
      AND EXISTS(SELECT 1 FROM timeline_entries t WHERE t.kind='message.accepted' AND t.actor_id=m.operator_id
       AND t.recorded_at=m.updated_at AND t.source IN ('workbench','outreach')
       AND json_extract(t.payload_json,'$.recipient')=m.recipient_email
       AND json_extract(t.payload_json,'$.subject')=m.subject AND json_extract(t.payload_json,'$.body')=m.body
       AND json_extract(t.payload_json,'$.messageId')=m.id AND json_extract(t.payload_json,'$.providerId')=m.message_id)))
   AND json_extract(m.render_snapshot_json,'$.managed.facts')=${approvalFacts(db)}
   AND ${nativePersonAdmission} AND ${currentSubmission(db,'m','drafts','managed-check')}
   AND NOT (${suppression})
   AND NOT EXISTS(SELECT 1 FROM prospect_follow_up_stops WHERE contact_id=c.id AND stopped_at>=m.approved_at)
   AND NOT EXISTS(SELECT 1 FROM record_aliases WHERE record_type='contact' AND (survivor_id=c.id OR identity_key=c.email_key))
   AND NOT EXISTS(SELECT 1 FROM record_merge_claims WHERE record_type='contact' AND c.id IN(retired_id,survivor_id))
   AND NOT EXISTS(SELECT 1 FROM signal_links l JOIN signals s ON s.id=l.signal_id
    WHERE l.record_type='contact' AND l.record_id=c.id AND s.received_at>=m.approved_at
     AND s.type IN('email.replied','meeting.booked','email.bounced','email.unsubscribed'))`)
   .bind(id,m.render_snapshot_json,m.subject,m.body,m.idempotency_key,m.first_attempt_at,m.zone,m.token,origin,`<${id}@${domain}>`);
  const checks=await root.batch(guard?[guard,current]:[current]);
  const now=new Date(),first=Date.parse(m.first_attempt_at);
  return checks.length===(guard?2:1)&&checks.every(check=>check.success&&check.results.length===1)&&Date.parse(m.approved_at)<=first&&first<=now.getTime()
    &&now.getTime()-first<3600000&&permitted(now,m.zone);
 }catch{return false;}
}
