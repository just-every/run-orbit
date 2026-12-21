import {seedAcceptance} from '../support/signed-reply';
import {createId} from '../../src/core/shared/ids';

type Customer={email:string;contactId:string|null;dealId:string};

/** Retained synthetic originals, independent of the live request path under test.
 * Insert guards forbid duplicate local IDs. Provider settlement can still assign
 * the same receipt to both stores after insertion. */
export async function returnFixtures(db:D1Database,actor:string,ordinary:Customer,record:Customer){
 const at=new Date(Date.now()-60000).toISOString();
 async function original(person:Customer,isRecord:boolean,state='accepted'){
  const table=isRecord?'record_mail_outbound_messages':'outbound_messages';
  const id=createId(),thread='<'+id+'@sender.test>';
  await db.prepare(`INSERT INTO ${table}(id,revision,opportunity_id,operator_id,contact_id,recipient_email,
   subject,body,state,created_at,updated_at,idempotency_key,message_id,approved_at,mailbox_address,mailbox_source_id,mailbox_connection_id,mailbox_provider,provider_message_id)
   VALUES(?,1,?,?,?,?,'Historical question','Reviewed',?,?,?,?,?,?,'returns@orbit.test','retained','reviewed','google',?)`)
   .bind(id,isRecord?null:person.dealId,actor,person.contactId,person.email,state,at,at,id,thread,at,state==='accepted'?thread:null).run();
  if(state==='accepted')await seedAcceptance(db,id,actor,at,isRecord);
  return {id,thread};
 }
 const deal=await original(ordinary,false),mail=await original(record,true);
 const dealDuplicate=await original(ordinary,false),recordDuplicate=await original(record,true);
 await db.prepare('UPDATE record_mail_outbound_messages SET message_id=?,provider_message_id=? WHERE id=?')
  .bind(dealDuplicate.thread,dealDuplicate.thread,recordDuplicate.id).run();
 const waiting=await original(record,true,'scheduled');
 await db.prepare('UPDATE record_mail_outbound_messages SET scheduled_at=? WHERE id=?')
  .bind(new Date(Date.now()+86400000).toISOString(),waiting.id).run();
 return {deal,mail,duplicate:dealDuplicate,waiting};
}
