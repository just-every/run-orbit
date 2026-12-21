import {generateKeyPairSync,sign} from 'node:crypto';
import {createMailEventRoutes} from '../../src/core/features/outreach/provider-routes';

export function signedReplies(db:D1Database){
 const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),app=createMailEventRoutes(db,{parseKey:keys.publicKey.export({type:'spki',format:'der'}).toString('base64')});
 return async(form:FormData)=>{
  const request=new Request('https://orbit.test/reply',{method:'POST',body:form}),raw=Buffer.from(await request.arrayBuffer()),timestamp=String(Math.floor(Date.now()/1000));
  return app.request(request.url,{method:'POST',headers:{'Content-Type':request.headers.get('Content-Type')!,'X-Twilio-Email-Event-Webhook-Timestamp':timestamp,'X-Twilio-Email-Event-Webhook-Signature':sign('sha256',Buffer.concat([Buffer.from(timestamp),raw]),keys.privateKey).toString('base64')},body:raw});
 };
}
export function replyForm(from:string,id:string,references:string){
 const form=new FormData();form.set('from',from);form.set('subject','Actual customer reply');form.set('text','Customer reply body');
 form.set('headers',`Message-ID: ${id}\r\nDate: ${new Date(Date.now()+1000).toUTCString()}\r\nReferences: ${references}`);
 return form;
}
/** The provider's signed delivery HTTP edge, without a provider account. */
export function signedDeliveryEvents(db:D1Database){
 const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),app=createMailEventRoutes(db,{eventKey:keys.publicKey.export({type:'spki',format:'der'}).toString('base64')});
 return async(events:unknown[])=>{const body=JSON.stringify(events),timestamp=String(Math.floor(Date.now()/1000));return app.request('https://orbit.test/sendgrid',{method:'POST',headers:{'Content-Type':'application/json','X-Twilio-Email-Event-Webhook-Timestamp':timestamp,'X-Twilio-Email-Event-Webhook-Signature':sign('sha256',Buffer.from(timestamp+body),keys.privateKey).toString('base64')},body});};
}

/** Synthetic original with a retained return mailbox. Ordinary relay receipts lack this field. */
export async function bindReturnMailbox(db:D1Database,id:string,record=false){
 const table=record?'record_mail_outbound_messages':'outbound_messages';
 const result=await db.prepare(`UPDATE ${table} SET mailbox_address='returns@orbit.test',mailbox_source_id='retained',mailbox_connection_id='reviewed',mailbox_provider='google' WHERE id=?`).bind(id).run();
 if(result.meta.changes!==1)throw new Error('Missing synthetic original');
}
export function routeReply(form:FormData,email:string,destination='returns@orbit.test'){
 form.set('envelope',JSON.stringify({from:email,to:[destination]}));
 form.set('to',destination);
 return form;
}

/** For retained originals seeded directly, record the historical acceptance clock explicitly. */
export async function seedAcceptance(db:D1Database,id:string,actor:string,at:string,record=false){
 await db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
  SELECT ?,'message.accepted',?,?,'operator',?,?,json_object('messageId',id,'recipient',recipient_email,'subject',subject,'body',body)
  FROM ${record?'record_mail_outbound_messages':'outbound_messages'} WHERE id=?`)
  .bind(crypto.randomUUID(),at,at,actor,record?'outreach':'workbench',id).run();
}
