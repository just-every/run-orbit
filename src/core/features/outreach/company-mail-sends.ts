import type {CompanyRelay,RelayOutcome} from '../../platform/company-relay';
import {relayBatch} from '../../platform/company-relay';
import {relayMessageKey} from '../../platform/managed-outbound-mail';
import {contactStopStatements} from '../records/suppression-effects';
import {createId} from '../../shared/ids';
import type {OutboundMessage} from './approval-repository';
import {flushStops,hold,mailbox,noteAccepted,noteLimit,noteProblem,noteReplyRefused,openCompanyMail,stopWaiting,type CompanyGate,type Hold} from './company-mail';
import {nativeMailDatabase} from './record-mail-storage';
import {settlementStatements} from './settlement';
import {relaySaid} from './company-stop-list';
import {stopNotice} from './stop-reason';
import {heardStop,laterYes} from './stops';
import {archiveSubmissionClaim,currentSubmission} from './submission';

/** One message through the company's relay, and what the relay later says became of it. Orbit's approval, claim and settlement
 * stay in charge: a message counts as sent only when the relay says it was handed on. */
type SendOutcome='submitted'|'held'|RelayOutcome;
export const relayOptedOut='This person asked the company to stop, so nothing more is sent to them.';
const acceptedByRelay='Accepted by the mail relay, not sent yet.';
const unresolved='The mail relay never confirmed this email, so it may have been sent. Check with the recipient before writing again. Orbit does not send it again.';
const neverArrived='The mail relay never received this email. Nothing was sent, and it can go again.';
const asking='The mail relay’s answer to this email was lost. Orbit is asking the relay what became of it, and does not send it again before it knows.';
const minute=60_000;
const soon=(ms:number)=>new Date(Date.now()+ms).toISOString();
/** Refused after it was accepted, for something the company's side has to change first. */
const heldReasons:Record<string,'off'|'unsigned'>={outside_mail_off:'off',business_mail_domain_unsigned:'unsigned'};
/** A refusal Orbit has no rule for: nothing was sent, nobody is marked, and the approved message stays a draft for a person. */
const refusedFor=(code:string|null)=>code?{...hold('refused'),failure:`The mail relay refused this email (${code}). Nothing was sent, and it stays a draft.`}:hold('refused');
/** An error from a gateway on the way (502, 504) does not say that the mail was not taken, so it is not a refusal to go by. */
const gatewayError=(reason:string|null)=>/_50[24]$/.test(reason??'');

function outcomeStatement(db:D1Database,id:string,outcome:SendOutcome,reason:string|null=null,messageId:string|null=null,given:{fingerprint:string;attended:boolean}|null=null){
 return db.prepare(`INSERT INTO company_mail_sends(outbound_id,message_id,outcome,reason,fingerprint,attended,checked_at) SELECT id,?,?,?,?,COALESCE(?,0),? FROM outbound_messages WHERE id=?
  ON CONFLICT(outbound_id) DO UPDATE SET message_id=CASE WHEN excluded.outcome IN('submitted','held') THEN NULL ELSE COALESCE(excluded.message_id,message_id) END,outcome=excluded.outcome,reason=excluded.reason,fingerprint=COALESCE(excluded.fingerprint,fingerprint),attended=CASE WHEN excluded.fingerprint IS NULL THEN attended ELSE excluded.attended END,checked_at=excluded.checked_at`)
  .bind(messageId,outcome,reason,given?.fingerprint??null,given?Number(given.attended):null,new Date().toISOString(),id);
}

/** Nothing was sent, so keep the approved message for later under the same message key. Only a limit or an outage is retried by itself, and never for an agent:
 * its next attempt needs a fresh call and the policy of that moment. */
export async function holdMessage(db:D1Database,message:OutboundMessage,reason:Hold,attended=false){
 const at=new Date().toISOString(),waits=Boolean(reason.retryAt)&&!attended,eligible=currentSubmission(db,'outbound_messages');
 await db.batch([
  db.prepare(`UPDATE outbound_messages SET state=CASE WHEN ${eligible} THEN ? ELSE 'cancelled' END,mailbox_submission_claimed=0,
   claimed_at=NULL,first_attempt_at=NULL,attempt_count=0,next_attempt_at=CASE WHEN ${eligible} THEN ? END,
   failure=CASE WHEN ${eligible} THEN ? ELSE COALESCE((SELECT stale_reason FROM drafts WHERE id=outbound_messages.draft_id),'Recipient permission changed before retry') END,updated_at=?
   WHERE id=? AND state IN('scheduled','queued','reconciling','delivery-unknown')`).bind(waits?'scheduled':'draft',reason.retryAt??at,reason.failure,at,message.id),
  outcomeStatement(db,message.id,'held',reason.kind),
  db.prepare(`UPDATE opportunities SET queue_state=?,queue_reason=?,next_due_at=?,updated_at=? WHERE id=? AND lifecycle='open'
   AND EXISTS(SELECT 1 FROM outbound_messages WHERE id=? AND state IN('draft','scheduled'))`)
   .bind(waits?'next':'now',waits?'Email waits for the mail relay':'Email kept as a draft',waits?reason.retryAt:null,at,message.opportunity_id,message.id),
 ]);
}

const day=(at:string)=>at.slice(0,10);
/** The relay will never mail this person again for the company, so Orbit stops them too. It is not a new request: the relay has it. `saidAt` is when
 * they said it, by the relay. Only somebody who has told Orbit yes since then keeps that yes; the relay refuses the letter all the same. */
export async function relayStop(db:D1Database,contactId:string,email:string,saidAt:string|null){
 const native=nativeMailDatabase(db),at=new Date().toISOString(),entry='relay-opt-out:'+createId();
 const yes=saidAt&&await laterYes(native,email,saidAt);
 if(yes)return {statements:[],words:`They said stop on ${day(saidAt)} (${relaySaid}) and yes to Orbit on ${day(yes)}. That yes stands here, but the mail relay still refuses every letter to them. Nothing was sent.`};
 // Without a time from the relay, the stop Orbit already has is the one it speaks of.
 const heardAt=saidAt??(await heardStop(native,email))?.at??at;
 return {words:saidAt?`${relayOptedOut} ${stopNotice({at:saidAt,said_to:relaySaid})}`:relayOptedOut,statements:[
  ...await contactStopStatements(native,contactId,[email],'known',{at:heardAt,said_to:relaySaid}),
  native.prepare("INSERT OR IGNORE INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at) VALUES(?,NULL,'contact.opted_out','contact',?,'{\"source\":\"mail relay\"}',?)").bind(entry,contactId,at),
  native.prepare("INSERT OR IGNORE INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) VALUES(?,'contact.opted_out',?,?,'feature',NULL,'outreach','{\"source\":\"mail relay\"}')").bind(entry,at,at),
  native.prepare("INSERT OR IGNORE INTO timeline_entry_records(timeline_entry_id,record_type,record_id) VALUES(?,'contact',?)").bind(entry,contactId),
 ]};
}
export async function stopForGood(db:D1Database,message:OutboundMessage,saidAt:string|null=null){
 const {statements,words}=await relayStop(db,message.contact_id,message.recipient_email,saidAt);
 await db.batch([
  ...await settlementStatements(db,message.id,message.operator_id,'failed',null,words),
  outcomeStatement(db,message.id,'refused','opted_out'),
  ...statements,
 ]);
}
/** Among the people the relay named, with when they said it. */
const leftAt=(optedOut:CompanyGate['optedOut'],message:OutboundMessage)=>{const at=optedOut.get(mailbox(message.recipient_email));return at===undefined?null:{at};};

/** Mail from somebody's own mailbox does not pass the relay, but a stop given to the relay holds there too. False: this message does not go now,
 * because the person left, or because the relay cannot be asked and the message waits. What holds only the relay's own mail does not hold it. */
export async function admitMailboxMail(db:D1Database,relay:CompanyRelay,message:OutboundMessage,gate?:CompanyGate|null){
 if(gate===undefined||gate&&Date.now()-gate.at>20_000)gate=await openCompanyMail(db,relay,[message.recipient_email]);
 if(gate&&!gate.read){await holdMessage(db,message,gate.hold??hold('unreachable'));return false;}
 const left=gate&&leftAt(gate.optedOut,message);
 if(left){await stopForGood(db,message,left.at);return false;}
 await db.prepare("DELETE FROM company_mail_sends WHERE outbound_id=? AND outcome='held'").bind(message.id).run();
 return true;
}

/** The relay has it and will try. Its Message-ID identifies the email from here on, for replies too. `now`: this is its 202, which also shows
 * that mail may go at this moment; an answer about an earlier send does not. */
async function recordAccepted(db:D1Database,message:OutboundMessage,relay:CompanyRelay,messageId:string,now=true){
 const at=new Date().toISOString();
 await db.batch([
  db.prepare("UPDATE outbound_messages SET state='reconciling',message_id=?,failure=?,next_attempt_at=?,updated_at=? WHERE id=? AND state IN('queued','delivery-unknown','cancelled') AND mailbox_submission_claimed=1")
   .bind(messageId,acceptedByRelay,soon(15_000),at,message.id),
  ...(relay.replyTo?[db.prepare(`INSERT INTO outbound_return_routes(outbound_id,reply_to,message_id,attempt,claimed_at,recorded_at)
   SELECT id,?,message_id,attempt_count,claimed_at,? FROM outbound_messages WHERE id=? AND state='reconciling' AND message_id=? AND claimed_at IS NOT NULL`).bind(relay.replyTo,at,message.id,messageId)]:[]),
  outcomeStatement(db,message.id,'accepted',null,messageId),
  db.prepare("UPDATE opportunities SET queue_state='next',queue_reason='Email accepted by the mail relay',next_due_at=?,updated_at=? WHERE id=? AND lifecycle='open'").bind(soon(86_400_000),at,message.opportunity_id),
  ...(now?[noteAccepted(db)]:[]),
 ]);
}

/** A message goes to the relay once, until the relay says that it never had it or turned it down. Otherwise the first may have been sent, and
 * the relay may have freed its key, so even the same key could send a second. */
const given="outcome IN('submitted','accepted','handed_on','unconfirmed')";
/** Submit one approved message the service has reserved. `admit` is the service's claim: false means the approval no longer holds. */
export async function submitCompanyMail(db:D1Database,message:OutboundMessage,gate:CompanyGate,admit:()=>Promise<boolean>,attended=false):Promise<'done'|'withdrawn'>{
 if(gate.hold){await holdMessage(db,message,gate.hold,attended);return 'done';}
 const left=leftAt(gate.optedOut,message);
 if(left){await stopForGood(db,message,left.at);return 'done';}
 if(await stopWaiting(db,message.recipient_email)){
  await flushStops(db,gate.relay);
  if(await stopWaiting(db,message.recipient_email)){await holdMessage(db,message,hold('stops'),attended);return 'done';}
 }
 if(await db.prepare(`SELECT 1 FROM outbound_messages m JOIN company_mail_sends s ON s.outbound_id=m.id
  WHERE m.draft_id=? AND m.id<>? AND m.state IN('reconciling','delivery-unknown') AND s.outcome IN('submitted','accepted','unconfirmed')`).bind(message.draft_id,message.id).first()){
  await db.batch(await settlementStatements(db,message.id,message.operator_id,'failed',null,'An earlier version of this email may have reached this person. It must be settled first; nothing was sent.'));
  return 'done';
 }
 if(await db.prepare(`SELECT 1 FROM company_mail_sends WHERE outbound_id=? AND ${given}`).bind(message.id).first()){await leaveUnknown(db,message,'unconfirmed','given_before');return 'done';}
 await outcomeStatement(db,message.id,'submitted',null,null,{fingerprint:await gate.relay.fingerprint(),attended}).run();
 if(!await admit()){await db.prepare('DELETE FROM company_mail_sends WHERE outbound_id=?').bind(message.id).run();return 'withdrawn';}
 const answer=await gate.relay.send({to:message.recipient_email,subject:message.subject,text:message.body,references:message.reference_ids||undefined,messageKey:await relayMessageKey(message.idempotency_key)});
 switch(answer.kind){
  case 'accepted':await recordAccepted(db,message,gate.relay,answer.messageId);break;
  case 'opted_out':await stopForGood(db,message);break;
  case 'off':case 'unsigned':case 'key':gate.hold=hold(answer.kind);await noteProblem(db,answer.kind);await holdMessage(db,message,gate.hold,attended);break;
  // Nobody's fault but the setting's: the person is not marked, the attempt is not counted and the same approval can go again.
  case 'reply_address':gate.hold=hold(answer.kind);await noteReplyRefused(db,gate.relay.replyTo);await holdMessage(db,message,gate.hold,attended);break;
  case 'wait':if(!answer.person)gate.hold=await noteLimit(db,answer.seconds);await holdMessage(db,message,hold('wait',answer.seconds),attended);break;
  case 'rejected':if(answer.malformed)await db.batch([...await settlementStatements(db,message.id,message.operator_id,'failed',null,`The mail relay refused this message (${answer.code}). Nothing was sent.`),outcomeStatement(db,message.id,'refused',answer.code)]);
   else await holdMessage(db,message,refusedFor(answer.code),attended);
   break;
  case 'uncertain':gate.hold=hold('unreachable');await leaveUnknown(db,message,'submitted','no_answer',soon(minute));
 }
 return 'done';
}

const pending=(outcome:'accepted'|'submitted')=>`SELECT m.*,s.message_id AS relay_message_id,s.checked_at AS relay_checked_at,s.fingerprint AS relay_fingerprint,s.attended AS relay_attended FROM outbound_messages m JOIN company_mail_sends s ON s.outbound_id=m.id
 WHERE s.outcome='${outcome}' AND m.state IN('reconciling','delivery-unknown') AND m.mailbox_submission_claimed<>${archiveSubmissionClaim}`;
type Pending=OutboundMessage&{relay_message_id:string;relay_checked_at:string;relay_fingerprint:string|null;relay_attended:number};

/** It may have been sent. `askAt`: when Orbit asks the relay about it; without one only a person can settle it. */
const leaveUnknown=async(db:D1Database,message:OutboundMessage,outcome:'unconfirmed'|'submitted',reason:string,askAt:string|null=null)=>db.batch([
 ...await settlementStatements(db,message.id,message.operator_id,'delivery-unknown',null,askAt?asking:unresolved),
 db.prepare("UPDATE outbound_messages SET next_attempt_at=? WHERE id=? AND state='delivery-unknown'").bind(askAt,message.id),
 outcomeStatement(db,message.id,outcome,reason),
]);

/** Turned down, and no attempt that may have arrived. Who left is read from the relay's list of people, never from a mail's reason. */
async function settleRefused(db:D1Database,message:OutboundMessage,reason:string|null,left:ReturnType<typeof leftAt>){
 if(left)return stopForGood(db,message,left.at);
 if(gatewayError(reason))return leaveUnknown(db,message,'unconfirmed',reason!);
 if(reason&&Object.hasOwn(heldReasons,reason)){const kind=heldReasons[reason]!;await noteProblem(db,kind);return holdMessage(db,message,hold(kind));}
 return holdMessage(db,message,refusedFor(reason));
}
const settleHandedOn=async(db:D1Database,message:OutboundMessage,messageId:string)=>db.batch([...await settlementStatements(db,message.id,message.operator_id,'accepted',messageId,null,messageId),outcomeStatement(db,message.id,'handed_on')]);
/** The person left after this mail went, or while nobody knows whether it did: nothing more goes to them. */
async function noteLeft(db:D1Database,message:OutboundMessage,saidAt:string|null){
 if(!await db.prepare("SELECT 1 FROM contacts WHERE id=? AND contactability='contactable'").bind(message.contact_id).first())return;
 const {statements}=await relayStop(db,message.contact_id,message.recipient_email,saidAt);
 if(statements.length)await db.batch(statements);
}
const askAgain=(db:D1Database,rows:readonly Pending[],ms:number,failure:string|null=null)=>db.prepare("UPDATE outbound_messages SET next_attempt_at=?,failure=COALESCE(?,failure) WHERE id IN(SELECT value FROM json_each(?)) AND state IN('reconciling','delivery-unknown')").bind(soon(ms),failure,JSON.stringify(rows.map(row=>row.id))).run();
/** The relay forgets a send 30 days after it ended. Within that time "not found" says that it never had this one. */
const relayRemembers=29*86_400_000,forgotten=(row:Pending)=>Date.now()-Date.parse(row.relay_checked_at)>relayRemembers;
/** What is due for a question, or one message. False: the relay gave no answer, so a person who waits need not. */
async function readPending(db:D1Database,relay:CompanyRelay,outcome:'accepted'|'submitted',id:string|undefined){
 const rows=(await db.prepare(`${pending(outcome)} AND ${id?'m.id=?':`(m.next_attempt_at<=?${outcome==='accepted'?' OR m.next_attempt_at IS NULL':''})`} ORDER BY m.next_attempt_at LIMIT ${relayBatch.messages}`)
  .bind(id??new Date().toISOString()).all<Pending>()).results;
 if(!rows.length)return null;
 const emails=[...new Set(rows.map(row=>mailbox(row.recipient_email)))];
 const read=await relay.status(outcome==='accepted'?{emails,messageIds:rows.map(row=>row.relay_message_id)}
  :{emails,messageKeys:await Promise.all(rows.map(async row=>({to:row.recipient_email,messageKey:await relayMessageKey(row.idempotency_key)})))});
 if('problem' in read){
  if(read.problem==='key')await noteProblem(db,'key');
  const over=outcome==='submitted'?rows.filter(forgotten):[];for(const message of over)await leaveUnknown(db,message,'unconfirmed','no_record');
  // An installed app's own key may not ask by message key: a person settles that one, and Orbit asks now and then in case the key is replaced.
  const refused=outcome==='submitted'&&read.problem==='absent';
  await askAgain(db,rows.filter(row=>!over.includes(row)),refused?60*minute:(read.seconds??60)*1000,refused?unresolved:null);
  return false;
 }
 const left=new Map([...read.optedOut].map(([email,at])=>[mailbox(email),at]));
 return {rows,read,fingerprint:await relay.fingerprint(),left:(row:Pending)=>leftAt(left,row)};
}

/** Ask the relay what became of accepted mail and settle Orbit's records by its answer. */
export async function settleCompanyMail(db:D1Database,relay:CompanyRelay,id?:string){
 const due=await readPending(db,relay,'accepted',id);
 if(!due)return due!==false;
 // Another key does not see what an earlier one sent, unless both are the same tool's.
 const ends=new Map(due.read.sends.map(send=>[send.messageId,send]));
 for(const message of due.rows){
  const end=ends.get(message.relay_message_id),age=Date.now()-Date.parse(message.relay_checked_at),reason=end?.reason??null,left=due.left(message);
  if(end?.outcome==='refused'){await settleRefused(db,message,reason,left);continue;}
  if(end?.outcome==='handed_on')await settleHandedOn(db,message,message.relay_message_id);
  else if(end?.outcome==='unconfirmed')await leaveUnknown(db,message,'unconfirmed',reason??'unconfirmed');
  else if(!end&&(age>86_400_000||message.relay_fingerprint!==due.fingerprint))await leaveUnknown(db,message,'unconfirmed','no_record');
  else await askAgain(db,[message],age<30*minute?minute:60*minute);
  if(left)await noteLeft(db,message,left.at);
 }
 return true;
}

/** The answer to a send was lost: ask about the message by its address and key, and settle it by what the relay says. It goes again, under the
 * same key, only when the relay never had it, and by itself only if a person sent it. */
async function settleLostAnswers(db:D1Database,relay:CompanyRelay,id?:string){
 const due=await readPending(db,relay,'submitted',id);
 if(!due)return due!==false;
 for(const [index,message] of due.rows.entries()){
  const end=due.read.keys[index],age=Date.now()-Date.parse(message.relay_checked_at),left=due.left(message);
  if(end?.outcome==='refused'){await settleRefused(db,message,end.reason,left);continue;}
  if(end?.outcome==='not_found'&&age>=minute){
   // The first request had a minute to arrive; if it still does, the relay answers the repeat as the first.
   if(message.relay_fingerprint!==due.fingerprint||forgotten(message))await leaveUnknown(db,message,'unconfirmed','no_record');
   else if(left)await stopForGood(db,message,left.at);
   else await holdMessage(db,message,{...hold('unreachable'),failure:neverArrived},Boolean(message.relay_attended));
   continue;
  }
  if(end?.outcome==='unconfirmed')await leaveUnknown(db,message,'unconfirmed',end.reason??'unconfirmed');
  else if(end?.messageId){
   await recordAccepted(db,message,relay,end.messageId,false);
   if(end.outcome==='handed_on')await settleHandedOn(db,message,end.messageId);
  }
  else if(forgotten(message))await leaveUnknown(db,message,'unconfirmed','no_record');
  else await askAgain(db,[message],age<30*minute?minute:60*minute);
  if(left)await noteLeft(db,message,left.at);
 }
 return true;
}
/** A person is looking at this one, so ask twice before leaving it to the timer. */
export async function settleSoon(db:D1Database,relay:CompanyRelay,id:string){
 for(const wait of [1000,2500]){
  const outcome=await db.prepare("SELECT outcome FROM company_mail_sends WHERE outbound_id=?").bind(id).first<string>('outcome');
  if(outcome!=='accepted'&&outcome!=='submitted')return;
  await new Promise(done=>setTimeout(done,wait));
  if(!await(outcome==='accepted'?settleCompanyMail:settleLostAnswers)(db,relay,id))return;
 }
}

/** An approved message the company's relay sent back unsent: the same approval and message key can go again. */
export const heldMessage=(db:D1Database,draftId:string,revision:number)=>db.prepare(`SELECT m.id FROM outbound_messages m JOIN company_mail_sends s ON s.outbound_id=m.id AND s.outcome='held'
 WHERE m.draft_id=? AND m.revision=? AND m.state='draft'`).bind(draftId,revision).first<string>('id');
export const relayReceipt=(db:D1Database,id:string)=>db.prepare('SELECT outcome,reason,checked_at FROM company_mail_sends WHERE outbound_id=?').bind(id).first<{outcome:SendOutcome;reason:string|null;checked_at:string}>();

export async function reconcileCompanyMail(db:D1Database,relay:CompanyRelay|undefined,limit:number){
 if(relay){await settleLostAnswers(db,relay);await settleCompanyMail(db,relay);return;}
 // Without the relay nothing can say what it did with the ones it was given.
 for(const outcome of ['submitted','accepted'] as const)for(const message of (await db.prepare(`${pending(outcome)}${outcome==='submitted'?' AND m.next_attempt_at IS NOT NULL':''} LIMIT ?`).bind(limit).all<Pending>()).results)
  await leaveUnknown(db,message,outcome==='submitted'?'submitted':'unconfirmed',outcome==='submitted'?'no_answer':'relay_removed');
}
