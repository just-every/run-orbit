import {nativeMailDatabase,recordMailDatabase,isRecordMailDatabase} from './record-mail-storage';
import {createId} from '../../shared/ids';
import {contactStopStatements} from '../records/suppression-effects';
import {settlementStatements} from './settlement';
import {deliveryMatch} from './delivery-match';
import {returnReceipt} from './return-receipt';
import {mailHistoryLinks} from './history-links';
export interface ProviderEvent {sg_event_id:string;event:string;timestamp:number;email:string;sg_message_id?:string;rer_delivery_id?:string;rer_product?:string;messageKey?:string;'smtp-id'?:string;reason?:string;type?:string}
export async function recordProviderEvent(db:D1Database,event:ProviderEvent,hash:string){
 db=nativeMailDatabase(db);
 const receipt=returnReceipt(db,event.sg_event_id,hash);
 const prior=await receipt.replay();
 if(prior)return prior;
 const match=await deliveryMatch(db,event);
 const at=new Date().toISOString();
 if(typeof match==='string')return receipt.commit([receipt.insert(at,match)],match);
 const {original:message,guard,retired}=match;
 const stops=['unsubscribe','group_unsubscribe','spamreport'].includes(event.event)||(event.event==='bounce'&&event.type==='bounce');
 const native=db;
 try{
  if(message.record_mail)db=recordMailDatabase(db);
  const statements=[guard,receipt.insert(at),
   db.prepare("INSERT OR IGNORE INTO signal_sources(id,name,type,enabled,created_at,updated_at) VALUES('sendgrid-events','SendGrid delivery events','mail_provider',1,?,?)").bind(at,at),
  ];
  if(['processed','delivered','bounce','dropped'].includes(event.event)&&['queued','reconciling','delivery-unknown','cancelled'].includes(message.state))statements.push(...await settlementStatements(db,message.id,message.operator_id,'accepted',event.sg_message_id??message.provider_message_id,null));
  const next=event.event==='delivered'?'delivered':event.event==='bounce'?'bounced':event.event==='dropped'?'failed':null;
  // Keep every occurrence, including a late failure. Only a newer report may
  // change delivery state or its queue effects. A recipient stop is independent.
  const occurred=new Date(event.timestamp*1000).toISOString();
  const current=`NOT EXISTS(SELECT 1 FROM timeline_entries t
   WHERE t.source='sendgrid' AND t.kind IN('provider.delivered','provider.bounce','provider.dropped')
   AND t.occurred_at>=? AND json_extract(t.payload_json,'$.messageId')=?)`;
  if(next)statements.push(db.prepare(`UPDATE outbound_messages SET state=?,failure=?,updated_at=?
   WHERE id=? AND state IN('accepted','delivered') AND ${current}`).bind(next,event.reason??null,at,message.id,occurred,message.id));
  if(['bounce','dropped'].includes(event.event)){
   if(isRecordMailDatabase(db))statements.push(db.prepare(`UPDATE record_mail_obligations SET closed_at=?,closed_reason='Delivery problem'
    WHERE message_id=? AND closed_at IS NULL AND ${current}`).bind(at,message.id,occurred,message.id));
   statements.push(db.prepare(`UPDATE opportunities SET queue_state='now',queue_reason='Delivery problem',next_due_at=NULL
    WHERE id=? AND lifecycle='open' AND ${current}`).bind(message.opportunity_id,occurred,message.id));
  }
  if(stops)statements.push(...await contactStopStatements(native,message.contact_id,[message.recipient_email],event.event==='bounce'?undefined:'asked',{at}));
  const reportedEngagement=['open','click'].includes(event.event),timelineId=createId();
  statements.push(db.prepare("INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) VALUES(?,?,?,?,'source','sendgrid-events','sendgrid',?)").bind(timelineId,`provider.${event.event}`,occurred,at,JSON.stringify({messageId:message.id,providerEventId:event.sg_event_id,reason:event.reason??null,...(reportedEngagement?{confidence:'inferred',classification:'unverified provider report',tracking:'not tracked',humanResponse:false}:{} )})),...(message.opportunity_id?[db.prepare("INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) VALUES(?,'opportunity',?)").bind(timelineId,message.opportunity_id)]:[]),...mailHistoryLinks(db,timelineId,message.opportunity_id,[message.contact_id]));
  return await receipt.commit(statements,'applied');
 }catch(error){
  if(!stops||!(/runtime_controls.value|Outbound approval is missing/.test(String(error))))throw error;
  return receipt.commit([retired,receipt.insert(at,'unlinked'),
   ...await contactStopStatements(native,message.contact_id,[message.recipient_email],event.event==='bounce'?undefined:'asked',{at})],'unlinked');
 }
}
