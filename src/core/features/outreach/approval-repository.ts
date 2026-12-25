import {mailboxApprovalFence,type MailboxBinding} from './mailbox/binding';
import {draftRecordLinks} from './record-mail-links';
import {isRecordMailDatabase,nativeMailDatabase,recordMailRecipientScope} from './record-mail-storage';
import {renderDraft,requireRendered} from '../drafts/render';
import { createId } from '../../shared/ids';
import { WorkbenchError } from '../workbench/repository';
import { permitted, localTime, nextPermitted, recentLocalTime } from './time';
import { deferral, oneToOneLimitSql, sharedLimitSql, installationBudgetPredicate } from './sending-limits';
import { bindOptOut, draftOptOut, relayRefusalAudit } from './opt-out';
import { capabilityStatement } from './opt-out-capability';
import { currentSubmission } from './submission';
import { draftStopWords } from './stops';
import { approvedWaits, waitStatements, type ApprovedWait, type Later } from './approved-wait';
import { firstEmailHold } from '../switch-on/old-tool';
interface ImmediateReview {
 /** Server-verified prior message, possibly in the other mail store. */
 thread?:{reference:string;messageId:string;replySignalId:string|null};
 /** This answers the person's own enquiry or letter, so the sending hours do not hold it. */
 answers:boolean;
 renderHash:string;
 optOut:Awaited<ReturnType<typeof draftOptOut>>;
 guards:D1PreparedStatement[];
 /** A person said yes while the sending hours or a sending limit hold this email: keep it, unsent, until then. */
 wait?:{later:Later;approved:ApprovedWait};
}
export interface ApprovalInput {mailbox?:MailboxBinding;idempotencyKey?:string;scheduledAt?:string;scheduledAtConfirmation?:string;quietHoursConfirmation?:string;now?:Date;messageIdDomain?:string;optOutTransport?:boolean;optOutOrigin?:string;immediateReview?:ImmediateReview}
export class ApprovalRepository {
 constructor(readonly db:D1Database){}
 async preview(draftId:string,now=new Date(),scheduledAt?:string) {
  const row=await this.db.prepare("SELECT COALESCE(c.timezone,w.timezone) AS timezone FROM drafts d JOIN contacts c ON c.id=d.recipient_contact_id CROSS JOIN workspace_settings w WHERE d.id=? AND w.id='workspace'").bind(draftId).first<{timezone:string}>();
  if(!row)throw new WorkbenchError(404,'Draft or recipient not found.');
  const current={timezone:row.timezone,localTime:localTime(now,row.timezone).label,quietHours:!permitted(now,row.timezone),confirmationExpiresAt:new Date(Math.floor(now.getTime()/60000)*60000+10*60000).toISOString()};
  if(!scheduledAt)return current;
  const requested=new Date(scheduledAt);
  if(!Number.isFinite(requested.getTime())||requested.getTime()<=now.getTime())throw new WorkbenchError(400,'Schedule a future time.');
  const actual=nextPermitted(requested,row.timezone);
  const scheduleReason=!permitted(requested,row.timezone)?'The requested time is outside 08:00–18:00 Monday to Friday in the recipient’s timezone. Orbit moves scheduled sends to the next permitted minute.':actual.getTime()!==requested.getTime()?'Scheduled sends use whole minutes, so this time is rounded up to the next permitted minute.':null;
  return {...current,requestedAt:requested.toISOString(),scheduledAt:actual.toISOString(),scheduledLocalTime:localTime(actual,row.timezone).label,scheduleReason};
 }
 async approve(draftId:string,revision:number,actor:string,input:ApprovalInput={}) {
  const now=input.now??new Date(),at=now.toISOString(),preview=await this.preview(draftId,now);
  const immediate=input.immediateReview,wait=immediate?.wait;
  if(immediate&&(input.mailbox||input.scheduledAt||input.quietHoursConfirmation))throw new WorkbenchError(400,'This approval is for immediate submission using the installation sender.');
  // The agent door asks the same itself, so that an email a person approved waits instead.
  const hold=immediate?null:await firstEmailHold(this.db,draftId,now);
  if(hold&&!(input.scheduledAt&&Date.parse(input.scheduledAt)>=Date.parse(hold.until)))throw new WorkbenchError(409,`${hold.words} Nothing was sent and your draft is saved. Schedule it for a time after that day, or change the choice under Settings, Mail, Before you switch on.`);
  if(!input.scheduledAt&&preview.quietHours&&!immediate?.answers&&!wait&&!recentLocalTime(input.quietHoursConfirmation,now,preview.timezone))throw new WorkbenchError(409,`Outside recipient sending hours (${preview.localTime}, ${preview.timezone}). Review the recipient time again; confirmation stays valid for ten minutes.`);
  if(input.scheduledAt&&(!Number.isFinite(Date.parse(input.scheduledAt))||Date.parse(input.scheduledAt)<=now.getTime()))throw new WorkbenchError(400,'Schedule a future time.');
  const scheduled=input.scheduledAt?nextPermitted(new Date(input.scheduledAt),preview.timezone).toISOString():null;
  if(input.scheduledAtConfirmation&&input.scheduledAtConfirmation!==scheduled)throw new WorkbenchError(409,'The permitted schedule changed. Review the schedule again before approving.');
  const rendered=await renderDraft(this.db,draftId,actor);requireRendered(rendered.review);
  const id=createId(),key=input.idempotencyKey??`${draftId}:${revision}`,messageId=`<${id}@${input.messageIdDomain??'orbit.local'}>`;
  const optOut=await draftOptOut(this.db,draftId,input.optOutTransport??true);
  if(immediate&&(immediate.renderHash!==rendered.review.reviewHash||JSON.stringify(immediate.optOut)!==JSON.stringify(optOut)))throw new WorkbenchError(409,'The exact rendered message or opt-out state changed before approval.');
  if(optOut.refusal){await relayRefusalAudit(this.db,actor,'draft',draftId).run();throw new WorkbenchError(409,optOut.refusal);}
  const minute=new Date(now.getTime()-60000).toISOString(),day=new Date(now.getTime()-86400000).toISOString();
  const insertion=this.db.prepare(`INSERT INTO outbound_messages(id,draft_id,revision,opportunity_id,operator_id,contact_id,recipient_email,subject,body,state,created_at,updated_at,idempotency_key,message_id,reference_ids,scheduled_at,approved_at,claimed_at,first_attempt_at,attempt_count,render_snapshot_json,mailbox_source_id,mailbox_connection_id,mailbox_address,mailbox_provider)
   SELECT ?,d.id,d.revision,d.opportunity_id,?,c.id,d.recipient_email,?,?, ?,?,?, ?,?,COALESCE(?,(SELECT p.message_id FROM outbound_messages p WHERE p.opportunity_id IS d.opportunity_id AND p.contact_id=d.recipient_contact_id AND p.state IN('accepted','delivered') ${isRecordMailDatabase(this.db)?'AND (SELECT history_opportunity_id FROM record_mail_context WHERE draft_id=p.draft_id) IS (SELECT history_opportunity_id FROM record_mail_context WHERE draft_id=d.id)':''} ORDER BY p.created_at DESC LIMIT 1),''),?,?,?,?,?,?,?,?,?,?
   FROM drafts d LEFT JOIN opportunities o ON o.id=d.opportunity_id JOIN contacts c ON c.id=d.recipient_contact_id LEFT JOIN opportunity_contacts oc ON oc.opportunity_id=o.id AND oc.contact_id=c.id
   WHERE d.id=? AND d.revision=? AND d.is_stale=0 AND (d.opportunity_id IS NULL OR (o.lifecycle='open' AND oc.contact_id IS NOT NULL)) AND c.contactability='contactable' AND lower(trim(c.email))=lower(trim(d.recipient_email))
   ${recordMailRecipientScope(this.db)}
   AND EXISTS(SELECT 1 FROM operators WHERE id=? AND status='active')
   AND(d.recommendation_id IS NULL OR EXISTS(SELECT 1 FROM recommendations WHERE id=d.recommendation_id AND is_current=1))
   ${immediate&&!wait?`AND (SELECT COUNT(*) FROM outbound_delivery_budget WHERE ${installationBudgetPredicate} AND claimed_at>?)<${sharedLimitSql}
   AND (SELECT COUNT(*) FROM outbound_delivery_budget WHERE operator_id=? AND claimed_at>?)<${oneToOneLimitSql('?')}`:''}
   ON CONFLICT DO NOTHING`).bind(id,actor,rendered.review.subject,rendered.review.body,wait?'draft':scheduled?'scheduled':'queued',at,at,key,messageId,immediate?.thread?.reference??null,scheduled,at,wait||scheduled?null:at,wait||scheduled?null:at,wait||scheduled?0:1,JSON.stringify(immediate?.thread?{...rendered.review,conversation:immediate.thread}:rendered.review),input.mailbox?.sourceId??null,input.mailbox?.connectionId??null,input.mailbox?.address??null,input.mailbox?.provider??null,draftId,revision,actor,
    ...(immediate&&!wait?[minute,actor,day,actor]:[]));
  // An operator can approve another draft while an agent is waiting for
  // review. Once the agent has claimed this recipient, serialize the two
  // submissions even when the operator is using the other mail store.
  const drafts=isRecordMailDatabase(this.db)?'record_mail_drafts':'drafts';
  const inFlight=`state='queued' AND CASE WHEN json_valid(render_snapshot_json)
    THEN json_type(render_snapshot_json,'$.conversation')='object' ELSE 0 END`;
  const approvalGuards=immediate?.guards??[nativeMailDatabase(this.db).prepare(`
    INSERT INTO runtime_controls(name,value) SELECT 'conversation_in_flight',NULL WHERE EXISTS(
      SELECT 1 FROM ${drafts} d JOIN (
        SELECT contact_id FROM outbound_messages WHERE ${inFlight}
        UNION ALL SELECT contact_id FROM record_mail_outbound_messages WHERE ${inFlight}
      ) pending ON pending.contact_id=d.recipient_contact_id WHERE d.id=?)`).bind(draftId)];
  let result:D1Result[];try{result=(await this.db.batch([...approvalGuards,insertion,...(wait?waitStatements(this.db,id,wait.later,wait.approved):[
    this.db.prepare(`UPDATE outbound_messages SET state='draft',claimed_at=NULL,first_attempt_at=NULL,attempt_count=0,failure='Sending limit reached; review and retry after the displayed time',next_attempt_at=? WHERE id=? AND state='queued' AND ((mailbox_source_id IS NULL AND (SELECT COUNT(*) FROM outbound_delivery_budget WHERE ${installationBudgetPredicate} AND claimed_at>?)>${sharedLimitSql}) OR (SELECT COUNT(*) FROM outbound_delivery_budget WHERE operator_id=? AND claimed_at>?)>${oneToOneLimitSql('?')})`).bind(at,id,minute,actor,day,actor),
    this.db.prepare("UPDATE opportunities SET queue_state='next',queue_reason='Scheduled message',next_due_at=?,updated_at=? WHERE id=(SELECT opportunity_id FROM outbound_messages WHERE id=? AND state='scheduled') AND lifecycle='open'").bind(scheduled,at,id)]),
    ...rendered.guards,
    ...(input.mailbox?[mailboxApprovalFence(this.db,actor,input.mailbox)]:[]),
    ...bindOptOut(this.db,id,draftId,optOut),
    ...(input.optOutOrigin&&optOut.carries?[capabilityStatement(this.db,id,input.optOutOrigin)]:[])
  ])).slice(approvalGuards.length);}catch(error){if(/runtime_controls.value/.test(String(error)))throw new WorkbenchError(409,immediate?'Live authority, recipient policy or the exact message changed before the email was queued.':'Another submission is in progress or merge values, permissions or the opt-out state changed. Review the exact rendered message again before approving.');throw error;}
  if(result[0]!.meta.changes!==1)throw new WorkbenchError(409,'Revision already approved, changed, or is no longer permitted.'+await draftStopWords(this.db,draftId));
  if(!wait&&result[1]!.meta.changes>=1){const held=await deferral(this.db,actor,now,Boolean(input.mailbox));if(held)await this.db.prepare("UPDATE outbound_messages SET failure=?,next_attempt_at=? WHERE id=? AND state='draft'").bind(held.failure,held.retryAt,id).run();}
  return this.message(id);
 }
 /** Send a held message again after a fresh review: the same row, words and message key. */
 async resumeHeld(id:string,actor:string,review:ImmediateReview,now:Date){
  const held=await this.message(id),rendered=await renderDraft(this.db,held.draft_id,actor);requireRendered(rendered.review);
  const optOut=await draftOptOut(this.db,held.draft_id,true),at=now.toISOString();
  if(rendered.review.reviewHash!==review.renderHash||JSON.stringify(optOut)!==JSON.stringify(review.optOut)||rendered.review.subject!==held.subject||rendered.review.body!==held.body)throw new WorkbenchError(409,'The exact rendered message or opt-out state changed since it was held.');
  const resumed=this.db.prepare(`UPDATE outbound_messages SET state='queued',approved_at=?,claimed_at=?,first_attempt_at=?,attempt_count=1,next_attempt_at=NULL,failure=NULL,updated_at=?,reference_ids=COALESCE(?,reference_ids),render_snapshot_json=?
   WHERE id=? AND operator_id=? AND state='draft' AND mailbox_submission_claimed=0 AND ${currentSubmission(this.db,'outbound_messages')}
   AND (SELECT COUNT(*) FROM outbound_delivery_budget WHERE ${installationBudgetPredicate} AND claimed_at>?)<${sharedLimitSql}
   AND (SELECT COUNT(*) FROM outbound_delivery_budget WHERE operator_id=? AND claimed_at>?)<${oneToOneLimitSql('outbound_messages.operator_id')}`)
   .bind(at,at,at,at,review.thread?.reference??null,JSON.stringify(review.thread?{...rendered.review,conversation:review.thread}:rendered.review),id,actor,new Date(now.getTime()-60000).toISOString(),actor,new Date(now.getTime()-86400000).toISOString());
  let result:D1Result[];try{result=await this.db.batch([...review.guards,resumed,...rendered.guards]);}catch(error){if(/runtime_controls.value/.test(String(error)))throw new WorkbenchError(409,'Live authority, recipient policy or the exact message changed before the email was queued.');throw error;}
  if(result[review.guards.length]!.meta.changes<1)throw new WorkbenchError(409,'The held email changed or is no longer permitted.');
  return this.message(id);
 }
 /** Keep an email that was held or approved before under a new yes, until it may leave. */
 async waitHeld(id:string,review:ImmediateReview&{wait:NonNullable<ImmediateReview['wait']>}){
  try{
   const result=await this.db.batch([...review.guards,...waitStatements(this.db,id,review.wait.later,review.wait.approved)]);
   if(result[review.guards.length]!.meta.changes<1)throw new WorkbenchError(409,'The held email changed or is no longer permitted.');
  }catch(error){if(/runtime_controls.value/.test(String(error)))throw new WorkbenchError(409,'Live authority, recipient policy or the exact message changed before the email was kept.');throw error;}
  return this.message(id);
 }
 async message(id:string){const row=await this.db.prepare('SELECT * FROM outbound_messages WHERE id=?').bind(id).first<OutboundMessage>();if(!row)throw new WorkbenchError(404,'Outbound message not found.');return row;}
 async retryBlocked(id:string,actor:string,confirmation?:string){
  const message=await this.message(id),now=new Date(),at=now.toISOString(),preview=await this.preview(message.draft_id,now),hold=await firstEmailHold(this.db,message.draft_id,now);
  if(hold)throw new WorkbenchError(409,`${hold.words} Nothing was sent. Retry after that day.`);
  if(preview.quietHours&&!recentLocalTime(confirmation,now,preview.timezone))throw new WorkbenchError(409,`Review recipient local time ${preview.localTime} again before retrying; confirmation stays valid for ten minutes.`);
  const result=await this.db.prepare(`UPDATE outbound_messages SET state='queued',operator_id=?,claimed_at=?,first_attempt_at=COALESCE(first_attempt_at,?),attempt_count=1,failure=NULL,updated_at=?,render_snapshot_json=json_remove(render_snapshot_json,'$.approvedEnded') WHERE id=? AND state='draft' AND NOT ${approvedWaits('outbound_messages')} AND next_attempt_at<=? AND EXISTS(SELECT 1 FROM drafts d JOIN contacts c ON c.id=d.recipient_contact_id LEFT JOIN opportunities o ON o.id=d.opportunity_id LEFT JOIN opportunity_contacts oc ON oc.opportunity_id=o.id AND oc.contact_id=c.id WHERE d.id=outbound_messages.draft_id AND d.revision=outbound_messages.revision AND d.is_stale=0 AND c.contactability='contactable' AND (d.opportunity_id IS NULL OR (o.lifecycle='open' AND oc.contact_id IS NOT NULL)) AND d.body=COALESCE(json_extract(outbound_messages.render_snapshot_json,'$.sourceBody'),outbound_messages.body) AND d.subject=COALESCE(json_extract(outbound_messages.render_snapshot_json,'$.sourceSubject'),outbound_messages.subject) AND lower(trim(c.email))=lower(trim(outbound_messages.recipient_email)) AND (d.recommendation_id IS NULL OR EXISTS(SELECT 1 FROM recommendations WHERE id=d.recommendation_id AND is_current=1))${recordMailRecipientScope(this.db)}) AND (mailbox_source_id IS NOT NULL OR (SELECT COUNT(*) FROM outbound_delivery_budget WHERE ${installationBudgetPredicate} AND claimed_at>?)<${sharedLimitSql}) AND (SELECT COUNT(*) FROM outbound_delivery_budget WHERE operator_id=? AND claimed_at>?)<${oneToOneLimitSql('?')}`).bind(actor,at,at,at,id,at,new Date(now.getTime()-60000).toISOString(),actor,new Date(now.getTime()-86400000).toISOString(),actor).run();
  if(result.meta.changes!==1){const held=await deferral(this.db,actor,now,Boolean(message.mailbox_source_id));throw new WorkbenchError(409,held?held.failure:'Message changed or is no longer permitted.'+await draftStopWords(this.db,message.draft_id));}return this.message(id);
 }
 async cancel(id:string,actor:string){
  const at=new Date().toISOString(),entry=createId(),message=await this.message(id);
  const result=await this.db.batch([
   this.db.prepare("UPDATE outbound_messages SET state='cancelled',failure='Cancelled by operator',updated_at=?,settlement_id=? WHERE id=? AND (state='scheduled' OR "+approvedWaits('outbound_messages')+")").bind(at,entry,id),
   this.db.prepare("INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) SELECT ?,'message.cancelled',?,?,'operator',?,'outreach',? WHERE EXISTS(SELECT 1 FROM outbound_messages WHERE settlement_id=?)").bind(entry,at,at,actor,JSON.stringify({messageId:id}),entry),
   this.db.prepare("INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) SELECT ?,'opportunity',opportunity_id FROM outbound_messages WHERE settlement_id=? AND opportunity_id IS NOT NULL").bind(entry,entry),
   ...draftRecordLinks(this.db,message.draft_id,entry),
   this.db.prepare("INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at) SELECT ?,?,'message.cancelled','outbound_message',?,'{}',? WHERE EXISTS(SELECT 1 FROM outbound_messages WHERE settlement_id=?)").bind(createId(),actor,id,at,entry),
   this.db.prepare("UPDATE opportunities SET queue_state='now',queue_reason='Scheduled message cancelled by operator',next_due_at=NULL,updated_at=? WHERE id=(SELECT opportunity_id FROM outbound_messages WHERE settlement_id=?) AND lifecycle='open'").bind(at,entry)
  ]);
  // Hosted D1 includes the schedule-stop trigger writes in its change count.
  if(result[0]!.meta.changes<1)throw new WorkbenchError(409,'Message already dispatched or cancelled.');
 }

}
export interface OutboundMessage {mailbox_source_id:string|null;mailbox_connection_id:string|null;mailbox_address:string|null;mailbox_provider:string|null;provider_thread_id:string|null;mailbox_submission_claimed:number;id:string;draft_id:string;revision:number;opportunity_id:string|null;operator_id:string;contact_id:string;recipient_email:string;subject:string;body:string;state:string;provider_message_id:string|null;message_id:string;reference_ids:string;idempotency_key:string;scheduled_at:string|null;next_attempt_at:string|null;attempt_count:number;approved_at:string;claimed_at:string|null;first_attempt_at:string|null;created_at:string;failure:string|null;render_snapshot_json:string|null}
