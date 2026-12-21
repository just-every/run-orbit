import {replySender} from './reply-sender';
import type {ReplyMessage} from './reply-matching';
import type {ProviderReply} from './provider-replies';

/** Only the signed Parse envelope reports routing. Visible addresses can veto, never supply it. */
export function routedDestination(form:FormData,sender:string,visible:string[]){
 const envelopes=form.getAll('envelope');
 if(envelopes.length!==1||typeof envelopes[0]!=='string')return null;
 try{
  const raw=envelopes[0],envelope=JSON.parse(raw);
  if(!Array.isArray(envelope.to)||envelope.to.length!==1||typeof envelope.to[0]!=='string'||
     typeof envelope.from!=='string'||envelope.from.trim().toLowerCase()!==sender)return null;
  // Accept just the two documented fields, once each. JSON.parse alone discards duplicates.
  if(Object.keys(envelope).length!==2||raw.match(/"(?:[^"\\]|\\.)*"\s*:/g)?.length!==2)return null;
  const destination=envelope.to[0].trim().toLowerCase();
  if(!destination||replySender(destination)!==destination)return null;
  const to=form.getAll('to');
  if(to.length>1||visible.length>1||[...to,...visible].some(value=>typeof value!=='string'||replySender(value)!==destination))return null;
  return destination as string;
 }catch{return null;}
}

type Parent=ReplyMessage&{mailbox_address:string|null;draft_id:string|null};
const fields=`m.id,m.opportunity_id,m.contact_id,m.operator_id,m.recipient_email,m.state,m.mailbox_submission_claimed,
 m.mailbox_address,m.draft_id,lower(trim(c.email)) AS email`;
const parents=`SELECT ${fields},0 AS record_mail,NULL AS history_opportunity_id FROM outbound_messages m
 LEFT JOIN contacts c ON c.id=m.contact_id WHERE m.message_id=?1
 UNION ALL SELECT ${fields},1 AS record_mail,x.history_opportunity_id FROM record_mail_outbound_messages m
 LEFT JOIN contacts c ON c.id=m.contact_id LEFT JOIN record_mail_context x ON x.draft_id=m.draft_id WHERE m.message_id=?1`;

/** Parse is a separate ingress from connected Capture. Never borrow Capture's mailbox authority. */
export async function parseReturn(db:D1Database,input:ProviderReply){
 const ids=new Set(input.references.trim().split(/\s+/));
 const [id]=ids;
 if(!/^<[^\s<>]+>$/.test(input.messageId))return 'unlinked';
 if(!id||ids.size!==1||!/^<[^\s<>]+>$/.test(id)||id===input.messageId)return 'unlinked';
 const rows=(await db.prepare(parents+' LIMIT 2').bind(id).all<Parent>()).results;
 if(!rows.length)return 'unlinked';
 const row=rows[0]!,sender=input.sender.trim().toLowerCase();
 if(rows.length!==1||row.email!==sender||row.recipient_email.trim().toLowerCase()!==sender)return 'conflict';
 if((!row.record_mail&&!row.opportunity_id)||!row.mailbox_address||!input.destination)return 'unlinked';
 if(row.mailbox_address.trim().toLowerCase()!==input.destination)return 'conflict';
 if(!['accepted','delivered','bounced'].includes(row.state))return 'pending';
 // Draft creation and approval may precede submission by days. Require one
 // native acceptance and retain earlier or undated evidence for review.
 const acceptance=`SELECT occurred_at FROM timeline_entries WHERE kind='message.accepted'
  AND source IN('workbench','outreach') AND json_extract(payload_json,'$.messageId')=?`;
 const times=(await db.prepare(acceptance+' LIMIT 2').bind(row.id).all<{occurred_at:string}>()).results;
 if(times.length!==1||!(Date.parse(input.occurredAt)>=Date.parse(times[0]!.occurred_at)))return 'pending';
 const guard=db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'parse_original_changed',NULL
  WHERE (SELECT count(*) FROM (${parents}))<>1 OR NOT EXISTS(SELECT 1 FROM (${parents})
   WHERE id=?2 AND record_mail=?3 AND contact_id=?4 AND email=?5 AND mailbox_address=?6 AND recipient_email=?7
    AND state IN('accepted','delivered','bounced') AND opportunity_id IS ?8 AND history_opportunity_id IS ?9)`)
  .bind(id,row.id,row.record_mail,row.contact_id,sender,row.mailbox_address,row.recipient_email,row.opportunity_id,row.history_opportunity_id);
 return {row,guard};
}
