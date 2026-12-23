import {payloadHash} from '../../platform/source-security';
import type {ProviderEvent} from './provider-events';

type Original={
 id:string;operator_id:string;opportunity_id:string|null;contact_id:string;state:string;
 provider_message_id:string|null;recipient_email:string;idempotency_key:string;record_mail:number;message_id:string;
};

const fields='id,operator_id,opportunity_id,contact_id,state,provider_message_id,recipient_email,idempotency_key,message_id';
const where='idempotency_key=?1 OR provider_message_id=?2 OR message_id=?3';
const candidates=`SELECT ${fields},0 AS record_mail FROM outbound_messages WHERE ${where}
 UNION ALL SELECT ${fields},1 AS record_mail FROM record_mail_outbound_messages WHERE ${where}`;

/** SendGrid answers a send with one ID and reports each recipient under that ID with a suffix, `ID.recvd-…` or `ID.filter…`,
 * and an SMTP ID of its own, `<ID@…>`. Both belong to the send only beside its exact delivery key.
 * A relay's RFC receipt, `<id@host>`, has no such variations. */
const sendId=(sent:string|null)=>sent!==null&&/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(sent);
const ownMessage=(sent:string|null,reported:string)=>sendId(sent)&&reported.startsWith(sent+'.');
const ownSmtp=(sent:string|null,reported:string)=>sendId(sent)&&reported.startsWith(`<${sent}@`);

/** Resolve the union before checking the address. A recipient never breaks an identity tie. */
export async function deliveryMatch(db:D1Database,event:ProviderEvent){
 const {rer_delivery_id:delivery,sg_message_id:provider,rer_product:product,messageKey,'smtp-id':smtp}=event;
 if(product!==undefined?product!=='orbit':!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(delivery??''))return 'unlinked';
 if([delivery,provider,messageKey,smtp].some(id=>id!==undefined&&(typeof id!=='string'||!id.trim()||id!==id.trim())))return 'conflict';
 if(!delivery&&!provider)return messageKey?'pending':'unlinked';
 const args=[delivery??null,provider??null,smtp??null];
 const rows=(await db.prepare(candidates+' LIMIT 2').bind(...args).all<Original>()).results;
 if(!rows.length)return provider&&!delivery?'pending':'unlinked';
 const original=rows[0]!;
 if(rows.length!==1||!original.contact_id||!event.email.trim()||
    original.recipient_email.trim().toLowerCase()!==event.email.trim().toLowerCase()||
    delivery&&original.idempotency_key!==delivery||
    smtp&&original.message_id!==smtp&&!(delivery&&ownSmtp(original.provider_message_id,smtp))||
    provider&&original.provider_message_id!==provider&&(!delivery||original.provider_message_id!==null&&!ownMessage(original.provider_message_id,provider))||
    messageKey&&messageKey!=='orbit:'+await payloadHash(original.idempotency_key))return 'conflict';
 // A direct event may carry the first provider ID alongside its exact local delivery key.
 // A later cross-store collision or replacement must abort the entire batch.
 // Concurrent erasure must still retain the stop proof for the original mailbox.
 const same=`id=?4 AND record_mail=?5 AND recipient_email=?6 AND idempotency_key=?7
    AND provider_message_id IS ?8 AND message_id=?9`;
 const identity=[...args,original.id,original.record_mail,original.recipient_email,original.idempotency_key,
   original.provider_message_id,original.message_id];
 const guard=db.prepare(`INSERT INTO runtime_controls(name,value)
  WITH matches AS (${candidates})
  SELECT 'delivery_identity_changed',NULL WHERE (SELECT count(*) FROM matches)<>1
   OR NOT EXISTS(SELECT 1 FROM matches WHERE ${same} AND contact_id=?10 AND operator_id=?11 AND opportunity_id IS ?12)`)
  .bind(...identity,original.contact_id,original.operator_id,original.opportunity_id);
 // Erasure and reviewed merges retire the contact. Preserve only the independent
 // stop on its original address, never a reason, timeline link or settlement.
 const retired=db.prepare(`INSERT INTO runtime_controls(name,value)
  SELECT 'stop_identity_changed',NULL WHERE EXISTS(SELECT 1 FROM contacts WHERE id=?10)
   OR EXISTS(SELECT 1 FROM (${candidates}) WHERE NOT (${same}) OR NOT EXISTS(
     SELECT 1 FROM record_merge_claims WHERE record_type='contact' AND retired_id=?10 AND survivor_id=contact_id))`)
  .bind(...identity,original.contact_id);
 return {original,guard,retired};
}
