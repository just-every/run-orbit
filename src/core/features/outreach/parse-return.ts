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
  const destination=envelope.to[0];
  if(!destination||replySender(destination)!==destination.toLowerCase())return null;
  const to=form.getAll('to');
  if(to.length>1||visible.length>1||[...to,...visible].some(value=>typeof value!=='string'||replySender(value)!==destination.toLowerCase()))return null;
  return destination as string;
 }catch{return null;}
}

type Parent=ReplyMessage&{mailbox_address:string|null;return_binding:string|null;draft_id:string|null;identity:string};
// Only the current claim can supply a direct route. An earlier refusal cannot bind a later
// managed submission, and contradictory direct attempts or mixed sources stay held.
const fields=(routes:string)=>`m.id,m.opportunity_id,m.contact_id,m.operator_id,m.recipient_email,m.state,m.mailbox_submission_claimed,
 json_array(m.operator_id,m.draft_id,m.revision,m.mailbox_source_id,m.mailbox_connection_id,
  m.mailbox_provider,m.mailbox_submission_claimed,m.attempt_count,m.claimed_at,c.company_id) AS identity,
 m.mailbox_address,(SELECT CASE
  WHEN count(*)=0 AND m.mailbox_source_id<>'' AND m.mailbox_connection_id<>''
    AND m.mailbox_provider IN('google','microsoft') THEN m.mailbox_address
  WHEN m.mailbox_address IS NULL AND m.mailbox_source_id IS NULL AND m.mailbox_connection_id IS NULL
    AND m.mailbox_provider IS NULL AND m.mailbox_submission_claimed=1 AND count(DISTINCT r.reply_to)=1
    AND min(r.message_id=m.message_id)=1 AND max(r.attempt=m.attempt_count AND r.claimed_at=m.claimed_at)=1
  THEN max(r.reply_to) END FROM ${routes} r WHERE r.outbound_id=m.id) AS return_binding,
 m.draft_id,lower(trim(c.email)) AS email`;
const parents=`SELECT ${fields('outbound_return_routes')},0 AS record_mail,NULL AS history_opportunity_id FROM outbound_messages m
 LEFT JOIN contacts c ON c.id=m.contact_id WHERE m.message_id=?1
 UNION ALL SELECT ${fields('record_mail_outbound_return_routes')},1 AS record_mail,x.history_opportunity_id FROM record_mail_outbound_messages m
 LEFT JOIN contacts c ON c.id=m.contact_id LEFT JOIN record_mail_context x ON x.draft_id=m.draft_id WHERE m.message_id=?1`;

/** From the second round on, a mail program names the whole thread: every earlier letter, then
 * the one it answers. That one is the parent, as long as all the others are letters already
 * exchanged with the same person. A stranger's letter among them stays for a person to review. */
async function threadParent(db:D1Database,ids:Set<string>,parent:string){
 if(!ids.has(parent)||ids.size>100)return;
 const {results}=await db.prepare(`WITH mail AS (SELECT message_id,contact_id,state FROM outbound_messages
   UNION ALL SELECT message_id,contact_id,state FROM record_mail_outbound_messages),
  person AS (SELECT contact_id AS id FROM mail WHERE message_id=?1)
  SELECT value FROM json_each(?2) WHERE (SELECT count(*) FROM person)=1 AND (
   EXISTS(SELECT 1 FROM mail m JOIN person p ON p.id=m.contact_id WHERE m.message_id=value AND m.state IN('accepted','delivered','bounced'))
   OR EXISTS(SELECT 1 FROM signals s JOIN signal_links l ON l.signal_id=s.id AND l.record_type='contact' JOIN person p ON p.id=l.record_id
    WHERE s.source_id='sendgrid-replies' AND s.source_event_id=value AND s.type='email.replied'))`)
  .bind(parent,JSON.stringify([...ids])).all();
 return results.length===ids.size?parent:undefined;
}

/** Parse is a separate ingress from connected Capture. Never borrow Capture's mailbox authority. */
export async function parseReturn(db:D1Database,input:ProviderReply){
 const ids=new Set(input.references.trim().split(/\s+/));
 if(!/^<[^\s<>]+>$/.test(input.messageId)||ids.has(input.messageId))return 'unlinked';
 const id=ids.size===1?[...ids][0]:await threadParent(db,ids,input.parent??'');
 if(!id||!/^<[^\s<>]+>$/.test(id))return 'unlinked';
 const rows=(await db.prepare(parents+' LIMIT 2').bind(id).all<Parent>()).results;
 if(!rows.length)return 'unlinked';
 const row=rows[0]!,sender=input.sender.trim().toLowerCase();
 if(rows.length!==1||row.email!==sender||row.recipient_email.trim().toLowerCase()!==sender)return 'conflict';
 const binding=row.return_binding;
 if((!row.record_mail&&!row.opportunity_id)||!binding||!input.destination)return 'unlinked';
 if(binding!==input.destination)return 'conflict';
 if(!['accepted','delivered','bounced'].includes(row.state))return 'pending';
 // Draft creation and approval may precede submission by days. Require one
 // native acceptance and retain earlier or undated evidence for review.
 const table=row.record_mail?'record_mail_outbound_messages':'outbound_messages';
 const source=row.record_mail?'outreach':'workbench';
 // Count every native acceptance, including contradictory copies. Never let
 // filtering a second receipt by date, source store or content resolve a tie.
 const acceptance=(message:string)=>`SELECT t.id,t.occurred_at,t.recorded_at,
  t.source='${source}' AND json_extract(t.payload_json,'$.recipient')=m.recipient_email
   AND json_extract(t.payload_json,'$.subject')=m.subject AND json_extract(t.payload_json,'$.body')=m.body AS exact
  FROM timeline_entries t JOIN ${table} m ON m.id=${message}
  WHERE t.kind='message.accepted' AND t.source IN('workbench','outreach')
   AND CASE WHEN json_valid(t.payload_json) THEN json_extract(t.payload_json,'$.messageId') END=m.id`;
 const times=(await db.prepare(acceptance('?1')+' LIMIT 2').bind(row.id)
  .all<{id:string;occurred_at:string;recorded_at:string;exact:number}>()).results;
 const time=times[0],date=Date.parse(input.occurredAt);
 if(times.length!==1||!time?.exact||!(date>=Date.parse(time.occurred_at)&&date>=Date.parse(time.recorded_at)))return 'pending';
 // Recheck both identities and the same dated acceptance inside the write
 // batch. A disappeared or changed original must leave no receipt or effects.
 const guard=db.prepare(`INSERT INTO runtime_controls(name,value)
  WITH originals AS (${parents}), accepted AS (${acceptance('?2')})
  SELECT 'parse_original_changed',NULL WHERE (SELECT count(*) FROM originals)<>1
   OR NOT EXISTS(SELECT 1 FROM originals WHERE id=?2 AND record_mail=?3 AND contact_id=?4 AND email=?5
    AND mailbox_address IS ?6 AND recipient_email=?7 AND state IN('accepted','delivered','bounced')
    AND opportunity_id IS ?8 AND history_opportunity_id IS ?9 AND return_binding=?10 AND identity=?11)
   OR (SELECT count(*) FROM accepted)<>1
   OR NOT EXISTS(SELECT 1 FROM accepted WHERE id=?12 AND occurred_at=?13 AND recorded_at=?14 AND exact)`)
  .bind(id,row.id,row.record_mail,row.contact_id,sender,row.mailbox_address,row.recipient_email,row.opportunity_id,
   row.history_opportunity_id,row.return_binding,row.identity,time.id,time.occurred_at,time.recorded_at);
 return {row,guard,references:ids.size===1?input.references:id};
}
