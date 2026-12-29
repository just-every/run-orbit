import {inputMailboxes,intakePrivacy} from '../records/intake-privacy';
import {obligationReplyStatements} from '../obligations/effects';
import {recordMailReplyStatements} from './record-mail-replies';
import {createId} from '../../shared/ids';
import {payloadHash} from '../../platform/source-security';
import {IngestionRepository} from '../ingestion/repository';
import {parseReturn} from './parse-return';
import {returnReceipt} from './return-receipt';
import {stopLinkedContactFollowUps} from './contact-follow-up-stop';
import {providerConflictStatements} from './provider-conflicts';
import {mailHistoryLinks} from './history-links';
import {providerReplyEvent,unlinkedAutomaticReply} from './automatic-replies';
import {replyEventKey,replyNotificationStatements} from '../notifications/reply-events';
export interface ProviderReply {id:string;sender:string;subject:string;body:string;messageId:string;references:string;occurredAt:string;automatic?:boolean;destination?:string|null;parent?:string}
export async function recordProviderReply(db:D1Database,received:ProviderReply,hash:string){
 let input=received;
 // Do not retain an erased sender's raw Message-ID in the durable receipt ledger.
 const receiptId=`reply:${await payloadHash(input.id)}`;
 const receipt=returnReceipt(db,receiptId,hash,input.id);
 const previous=await receipt.replay();
 if(previous)return previous;
 // A new provider ID must not put the sender back in the review queue.
 // Retain only the usual anonymous unlinked receipt for exact replays.
 const privacy=await intakePrivacy(db);
 if(privacy.marked&&(await privacy.matches([input.sender,...inputMailboxes(input)])).size)
  return receipt.commit([receipt.insert(new Date().toISOString(),'unlinked')],'unlinked');
 const legacy=await db.prepare('SELECT * FROM unlinked_replies WHERE provider_event_id=?').bind(input.id).first<{sender:string;subject:string;body:string;message_id:string;reference_ids:string;occurred_at:string}>();
 if(legacy){
  const original={id:input.id,sender:legacy.sender,subject:legacy.subject,body:legacy.body,messageId:legacy.message_id,references:legacy.reference_ids,occurredAt:legacy.occurred_at};
  const changed=Object.keys(original).some(key=>original[key as keyof typeof original]!==input[key as keyof typeof original]);
  // Legacy rows only attest their stored fields. An equal replay may establish
  // the richer receipt; a changed replay must retain the original evidence hash.
  const acceptedHash=changed?await payloadHash(JSON.stringify(original)):hash;
  return receipt.commit([
   db.prepare('INSERT INTO mail_provider_events VALUES(?,?,?)').bind(receiptId,'unlinked:'+acceptedHash,new Date().toISOString()),
   ...(changed?providerConflictStatements(db,receiptId,acceptedHash,hash,'sendgrid-replies'):[])
  ],changed?'conflict':'unlinked');
 }
 const match=await parseReturn(db,input);
 // A matched letter keeps the one letter it answers. A held one keeps everything it named.
 if(typeof match!=='string')input={...received,references:match.references};
 const held=typeof match==='string'?match:undefined;
 const message=typeof match==='string'?undefined:match.row;
 const opportunityId=message?.opportunity_id??null,source='sendgrid-replies',at=new Date().toISOString();
 const statements=[
  privacy.fence,receipt.insert(at,held),
  ...(typeof match==='string'?[]:[match.guard]),
  db.prepare("INSERT OR IGNORE INTO signal_sources(id,name,type,enabled,created_at,updated_at) VALUES(?,'SendGrid authenticated replies','mail_provider',1,?,?)").bind(source,at,at)
 ];
 const event=providerReplyEvent(input,opportunityId);
 if(message?.record_mail){
  statements.push(...await recordMailReplyStatements(db,input,[message],hash,at));
 }else if(message&&opportunityId){
  const contacts=[message.contact_id];
  const plan=await new IngestionRepository(db).prepare(source,event,hash,JSON.stringify(event));
  statements.push(...plan.statements,...mailHistoryLinks(db,plan.id,opportunityId,contacts));
  if(!input.automatic)statements.push(...stopLinkedContactFollowUps(db,contacts,at,'Customer reply'));
  statements.push(db.prepare("INSERT INTO signal_links VALUES(?,'contact',?,'Verified native reply sender',?)").bind(plan.id,message.contact_id,at));
  const notificationEventKey=await replyEventKey(plan.id,event);
  if(notificationEventKey)statements.push(...replyNotificationStatements(db,plan.id,notificationEventKey,[opportunityId],at,contacts));
 }else if(input.automatic)statements.push(...unlinkedAutomaticReply(db,source,event,hash,at));
 // The old reply-review door always records human evidence. Automatic mail
 // uses typed signals instead, so later manual linking cannot stop follow-up.
 if(!input.automatic&&!message?.record_mail)statements.push(db.prepare(`INSERT INTO unlinked_replies(
  id,provider_event_id,sender,subject,body,message_id,reference_ids,occurred_at,opportunity_id) VALUES(?,?,?,?,?,?,?,?,?)`)
  .bind(createId(),input.id,input.sender,input.subject,input.body,input.messageId,input.references,input.occurredAt,opportunityId));
 if(!input.automatic&&message?.draft_id)statements.push(...obligationReplyStatements(db,[message.draft_id],input.id,input.occurredAt));
 return receipt.commit(statements,held??'applied');
}
