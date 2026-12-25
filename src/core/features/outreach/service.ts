import {MailboxSendError} from './mailbox/errors';
import {archiveSubmissionClaim,claimProviderSubmission,currentSubmission,type SubmissionAdmission} from './submission';
import type { OutboundMail } from '../../platform/outbound-mail';
import { submissionOutcome, transientSubmission } from '../../platform/outbound-mail';
import { OutreachRepository } from '../workbench/outreach-repository';
import { ApprovalRepository, type OutboundMessage } from './approval-repository';
import { nextPermitted, permitted } from './time';
import { firstEmailHold, firstEmailOvertaken } from '../switch-on/old-tool';
import { boundOptOut, relayRefusal, relayRefusalAudit, relayRefusedAtDispatch } from './opt-out';
import { deferral, oneToOneLimitSql, sharedLimitSql, installationBudgetPredicate } from './sending-limits';
import { messageOptOutUrl } from './opt-out-capability';
import { mailbox, openCompanyMail, type CompanyGate } from './company-mail';
import { admitMailboxMail, holdMessage, reconcileCompanyMail, settleSoon, stopForGood, submitCompanyMail } from './company-mail-sends';

export class OutreachService {
 constructor(readonly db:D1Database,readonly mail:OutboundMail){}
 /** `company.gate` is a relay reading the caller already has; `attended` is an agent's call, which is never retried without it. */
 async submit(message:OutboundMessage,admitSubmission:SubmissionAdmission=claimProviderSubmission,company:{gate?:CompanyGate|null;attended?:boolean;batch?:boolean}={}){
  const approval=new ApprovalRepository(this.db),id=message.id;
  const current=async()=>({id,state:(await approval.message(id)).state});
  if(message.state!=='queued')return current();
  const reserved=await this.db.prepare("UPDATE outbound_messages SET mailbox_submission_claimed=-1 WHERE id=? AND state='queued' AND mailbox_submission_claimed=0").bind(id).run();
  if(reserved.meta.changes!==1)return current();
  const eligible=await this.db.prepare(`SELECT id FROM outbound_messages WHERE id=? AND state='queued' AND ${currentSubmission(this.db,'outbound_messages')}`).bind(id).first();
  if(!eligible)return this.cancelUnsubmitted(id);
  let mail:OutboundMail;try{mail=this.mail.resolve?await this.mail.resolve(message):message.mailbox_source_id?(()=>{throw new MailboxSendError('The bound mailbox transport is unavailable; no alternate sender was used.','failed');})():this.mail;}catch(error){await new OutreachRepository(this.db).settle(message.id,message.operator_id,'failed',null,error instanceof Error?error.message:'Mailbox unavailable');return current();}
  if(!message.mailbox_source_id&&mail.company){
   const gate=company.gate!==undefined?company.gate:await openCompanyMail(this.db,mail.company,[message.recipient_email]);
   if(gate){
    if(await submitCompanyMail(this.db,message,gate,()=>admitSubmission(this.db,id),company.attended)==='withdrawn')return this.cancelUnsubmitted(id);
    if(!company.batch)await settleSoon(this.db,mail.company,id);
    return current();
   }
  }
  if(message.mailbox_source_id&&this.mail.company&&!await admitMailboxMail(this.db,this.mail.company,message,company.gate))return current();
  if(mail.provider==='rer'&&await relayRefusedAtDispatch(this.db,message.id,Boolean(mail.optOutOrigin))){
   const at=new Date().toISOString();
   await this.db.batch([this.db.prepare("UPDATE outbound_messages SET state='failed',failure=?,updated_at=? WHERE id=? AND state='queued'").bind(relayRefusal,at,message.id),this.db.prepare("UPDATE opportunities SET queue_state='now',queue_reason=?,next_due_at=NULL,updated_at=? WHERE id=? AND lifecycle='open'").bind(relayRefusal,at,message.opportunity_id),relayRefusalAudit(this.db,message.operator_id,'outbound_message',message.id)]);
   return current();
  }
  const repository=new OutreachRepository(this.db);let receipt;
  const optOut=await boundOptOut(this.db,message.id);
  try{
   const url=(mail.provider==='rer'||mail.provider==='gmail'||mail.provider==='microsoft')&&mail.optOutOrigin&&optOut!==false?await messageOptOutUrl(this.db,message.id,mail.optOutOrigin):undefined;
   const input={...message,...(optOut===undefined?{}:{opt_out:optOut}),...(url?{opt_out_url:url}:{})};
   // Only a transport that reports its own serialized Reply-To supplies a return route. Connected mailboxes and the managed relay never do.
   const route=!message.mailbox_source_id&&!message.mailbox_address&&mail.returnRoute?await mail.returnRoute(input):undefined;
   if(!message.mailbox_source_id&&!await admitSubmission(this.db,id,undefined,route))return this.cancelUnsubmitted(id);
   receipt=await mail.send(route?{...input,return_route:route}:input);
  }catch(error){
   if(error instanceof MailboxSendError&&error.outcome==='cancelled')return this.cancelUnsubmitted(id);
   const now=new Date();
   if(error instanceof MailboxSendError&&error.outcome==='deferred'){
    return this.defer(id,error.retryAt??new Date(now.getTime()+60000).toISOString(),error.message,now);
   }
   if(transientSubmission(error)&&message.attempt_count<5&&now.getTime()-Date.parse(message.first_attempt_at??message.approved_at)<3600000){
    return this.defer(id,new Date(now.getTime()+message.attempt_count*60000).toISOString(),error instanceof Error?error.message:'Provider rate limit',now);
   }
   const outcome=error instanceof MailboxSendError?error.outcome==='failed'?'failed':'delivery-unknown':submissionOutcome(error);
   const state=outcome==='delivery-unknown'&&(await approval.message(id)).mailbox_submission_claimed===-1?'failed':outcome;
   await repository.settle(id,message.operator_id,state,null,error instanceof Error?error.message:'Provider receipt unavailable');
   if(state==='delivery-unknown')await this.db.prepare("UPDATE outbound_messages SET next_attempt_at=? WHERE id=? AND state='delivery-unknown'").bind(new Date(now.getTime()+300000).toISOString(),id).run();
   return current();
  }
  try{await repository.settle(id,message.operator_id,'accepted',receipt.providerMessageId,null,receipt.messageId);}catch{
   await this.db.prepare("UPDATE outbound_messages SET state='reconciling',provider_message_id=?,message_id=COALESCE(?,message_id),failure='Provider accepted; local settlement needs reconciliation',next_attempt_at=?,updated_at=? WHERE id=? AND state IN('queued','delivery-unknown')").bind(receipt.providerMessageId,receipt.messageId??null,new Date(Date.now()+300000).toISOString(),new Date().toISOString(),id).run();
  }
  return current();
 }
 private async cancelUnsubmitted(id:string){
  await this.db.prepare("UPDATE outbound_messages SET state='cancelled',failure='Recipient permission changed before submission',updated_at=? WHERE id=? AND state='queued' AND mailbox_submission_claimed=-1").bind(new Date().toISOString(),id).run();
  return {id,state:(await new ApprovalRepository(this.db).message(id)).state};
 }
 /** A definitive deferral may retry only while the original approval is still current. */
 private async defer(id:string,retryAt:string,failure:string,now:Date){
  const eligible=currentSubmission(this.db,'outbound_messages');
  await this.db.prepare(`UPDATE outbound_messages SET
   state=CASE WHEN ${eligible} THEN 'scheduled' ELSE 'cancelled' END,
   mailbox_submission_claimed=0,next_attempt_at=CASE WHEN ${eligible} THEN ? END,
   failure=CASE WHEN ${eligible} THEN ? ELSE COALESCE((SELECT stale_reason FROM drafts WHERE id=outbound_messages.draft_id),'Recipient permission changed before retry') END,
   updated_at=?
   WHERE id=? AND (state='queued' OR (state='delivery-unknown' AND mailbox_submission_claimed=1 AND NOT (${eligible})))`).bind(retryAt,failure,now.toISOString(),id).run();
  return {id,state:(await new ApprovalRepository(this.db).message(id)).state};
 }
 async dispatchDue(now=new Date(),limit=50){
  const rows=await this.db.prepare("SELECT id,recipient_email FROM outbound_messages WHERE state='scheduled' AND COALESCE(next_attempt_at,scheduled_at)<=? ORDER BY COALESCE(next_attempt_at,scheduled_at) LIMIT ?").bind(now.toISOString(),limit).all<{id:string;recipient_email:string}>();
  // One reading of the company's relay for the batch, taken when its first message is ready to go.
  let gate:CompanyGate|null|undefined;
  const approval=new ApprovalRepository(this.db);
  for(const row of rows.results){const message=await approval.message(row.id);
   if(!message.mailbox_source_id&&message.first_attempt_at&&(message.attempt_count>=5||now.getTime()-Date.parse(message.first_attempt_at)>=3600000)){
    await this.db.batch([this.db.prepare("UPDATE outbound_messages SET state='failed',failure='Provider retry window expired; operator review is required',updated_at=? WHERE id=? AND state='scheduled'").bind(now.toISOString(),message.id),this.db.prepare("UPDATE opportunities SET queue_state='now',queue_reason='Provider retry window expired',next_due_at=NULL,updated_at=? WHERE id=? AND lifecycle='open'").bind(now.toISOString(),message.opportunity_id)]);continue;
   }
   const preview=await approval.preview(message.draft_id,now),hold=await firstEmailHold(this.db,message.draft_id,now);
   // Tries the provider turned down before the choice was made do not use up the ones that come after it.
   if(hold){await this.db.prepare("UPDATE outbound_messages SET next_attempt_at=?,failure=?,first_attempt_at=NULL,attempt_count=0 WHERE id=? AND state='scheduled'").bind(nextPermitted(new Date(hold.until),preview.timezone).toISOString(),hold.words,row.id).run();continue;}
   const overtaken=await firstEmailOvertaken(this.db,message,now);
   if(overtaken?.review){await this.db.batch([this.db.prepare("UPDATE outbound_messages SET state='draft',failure=?,next_attempt_at=?,updated_at=? WHERE id=? AND state='scheduled'").bind(overtaken.words,now.toISOString(),now.toISOString(),message.id),this.db.prepare("UPDATE opportunities SET queue_state='now',queue_reason=?,next_due_at=NULL,updated_at=? WHERE id=? AND lifecycle='open'").bind(overtaken.words,now.toISOString(),message.opportunity_id)]);continue;}
   if(overtaken){await this.db.prepare("UPDATE outbound_messages SET next_attempt_at=?,failure=? WHERE id=? AND state='scheduled'").bind(nextPermitted(new Date(now.getTime()+3600000),preview.timezone).toISOString(),overtaken.words,row.id).run();continue;}
   if(!permitted(now,preview.timezone)){await this.db.prepare("UPDATE outbound_messages SET next_attempt_at=? WHERE id=? AND state='scheduled'").bind(nextPermitted(now,preview.timezone).toISOString(),row.id).run();continue;}
   const valid=await this.db.prepare(`SELECT id FROM outbound_messages WHERE id=? AND ${currentSubmission(this.db,'outbound_messages')}`).bind(message.id).first();
   if(!valid){await this.db.batch([this.db.prepare("UPDATE outbound_messages SET state='failed',failure='Approved message changed, became stale, or is no longer permitted',updated_at=? WHERE id=? AND state='scheduled'").bind(now.toISOString(),message.id),this.db.prepare("UPDATE opportunities SET queue_state='now',queue_reason='Scheduled message cannot be sent',next_due_at=NULL WHERE id=? AND lifecycle='open'").bind(message.opportunity_id)]);continue;}
   if(this.mail.company){
    if(gate===undefined)gate=await openCompanyMail(this.db,this.mail.company,rows.results.map(item=>item.recipient_email));
    if(gate?.hold&&(!message.mailbox_source_id||!gate.read)){await holdMessage(this.db,message,gate.hold);continue;}
    const left=gate?.optedOut.get(mailbox(message.recipient_email));
    if(left!==undefined){await stopForGood(this.db,message,left);continue;}
   }
   const minute=new Date(now.getTime()-60000).toISOString(),day=new Date(now.getTime()-86400000).toISOString();
   const claim=await this.db.prepare(`UPDATE outbound_messages SET state='queued',claimed_at=?,first_attempt_at=COALESCE(first_attempt_at,?),attempt_count=attempt_count+1,updated_at=? WHERE id=? AND state='scheduled' AND COALESCE(next_attempt_at,scheduled_at)<=? AND (mailbox_source_id IS NOT NULL OR (SELECT COUNT(*) FROM outbound_delivery_budget WHERE ${installationBudgetPredicate} AND claimed_at>?)<${sharedLimitSql}) AND (SELECT COUNT(*) FROM outbound_delivery_budget WHERE operator_id=? AND claimed_at>?)<${oneToOneLimitSql('outbound_messages.operator_id')} AND ${currentSubmission(this.db,'outbound_messages')}`).bind(now.toISOString(),now.toISOString(),now.toISOString(),message.id,now.toISOString(),minute,message.operator_id,day).run();
   if(claim.meta.changes!==1){const held=await deferral(this.db,message.operator_id,now,Boolean(message.mailbox_source_id));if(held)await this.db.prepare("UPDATE outbound_messages SET state='draft',failure=?,next_attempt_at=?,updated_at=? WHERE id=? AND state='scheduled' AND COALESCE(next_attempt_at,scheduled_at)<=?").bind(held.failure,held.retryAt,now.toISOString(),message.id,now.toISOString()).run();continue;}
   await this.submit(await approval.message(message.id),undefined,{gate,batch:true});
  }
 }
 async reconcile(now=new Date(),limit=50){
  const at=now.toISOString(),cutoff=new Date(now.getTime()-120000).toISOString();
  await this.db.batch([
   this.db.prepare("UPDATE outbound_messages SET state='failed',failure='Submission was interrupted before reaching the provider',updated_at=? WHERE state='queued' AND claimed_at<? AND mailbox_submission_claimed=-1").bind(at,cutoff),
   this.db.prepare("UPDATE outbound_messages SET state='delivery-unknown',failure='Submission was interrupted without a receipt',next_attempt_at=?,updated_at=? WHERE state='queued' AND claimed_at<?").bind(at,at,cutoff)
  ]);
  await reconcileCompanyMail(this.db,this.mail.company,limit);
  const messages=await this.db.prepare("SELECT * FROM outbound_messages WHERE state IN('reconciling','delivery-unknown') AND mailbox_submission_claimed<>? AND (next_attempt_at IS NULL OR next_attempt_at<=?) AND NOT EXISTS(SELECT 1 FROM company_mail_sends s WHERE s.outbound_id=outbound_messages.id AND s.outcome<>'held') ORDER BY created_at LIMIT ?").bind(archiveSubmissionClaim,now.toISOString(),limit).all<OutboundMessage>();
  for(const message of messages.results){
   // A saved receipt proves acceptance even when the original settlement transaction failed.
   if(message.provider_message_id){await new OutreachRepository(this.db).settle(message.id,message.operator_id,'accepted',message.provider_message_id,null);continue;}
   let mail:OutboundMail;try{mail=this.mail.resolve?await this.mail.resolve(message):message.mailbox_source_id?(()=>{throw new MailboxSendError('The bound mailbox transport is unavailable; no alternate sender was used.','failed');})():this.mail;}catch(error){await this.db.prepare('UPDATE outbound_messages SET failure=? WHERE id=?').bind(error instanceof Error?error.message:'Mailbox unavailable',message.id).run();continue;}
   if(mail.provider==='rer'&&!mail.lookup){
    await this.db.prepare("UPDATE outbound_messages SET failure='Managed mail acceptance is unresolved. Reconcile with the recipient or hosting provider before resending; automatic resend is disabled.',next_attempt_at=?,updated_at=? WHERE id=?").bind(new Date(now.getTime()+300000).toISOString(),now.toISOString(),message.id).run();
    continue;
   }
   if(!message.mailbox_source_id&&now.getTime()-Date.parse(message.first_attempt_at??message.approved_at)>=86400000){await new OutreachRepository(this.db).settle(message.id,message.operator_id,'failed',message.provider_message_id,'Provider acceptance remained unresolved for 24 hours.');continue;}
   await this.db.prepare('UPDATE outbound_messages SET next_attempt_at=? WHERE id=?').bind(new Date(now.getTime()+300000).toISOString(),message.id).run();
   try{if(!mail.lookup)throw new Error('Mail adapter must support lookup by durable delivery ID.');const receipt=await mail.lookup(message.idempotency_key);if(receipt)await new OutreachRepository(this.db).settle(message.id,message.operator_id,'accepted',receipt.providerMessageId,null);}
   catch(error){await this.db.prepare('UPDATE outbound_messages SET failure=?,updated_at=? WHERE id=?').bind(error instanceof Error?error.message:'Provider lookup failed',now.toISOString(),message.id).run();}
  }
 }
}
