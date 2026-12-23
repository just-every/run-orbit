import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {formsWorker} from '../support/forms-worker';
import {weekClock} from '../agent-door/week-clock.mjs';

type Sent={to:string;text:string;messageKey:string;replyTo?:string;listUnsubscribe?:string};
type Answer={id:string;state:string;error?:string};

/** OUT-033 through the emitted Worker's own doors. Only the company's relay is synthetic, and it keeps its documented promises:
 * a switch, a list of people who left whom no call takes off it, and what became of each mail. */
export async function verifyCompanyRelay(){
 const url='https://relay.example.test/api/managed-mail/send',left=new Set<string>(),mail=new Map<string,Sent&{id:string;end:string;reason?:string}>(),posts:Sent[]=[],given:{email:string;at:string|null}[]=[];
 let on=false,ownReply=false,lost=0,missed=0,lostStop=0,unknown=false,next='handed_on';
 const ending=(item:{id:string;end:string;reason?:string})=>({messageId:item.id,outcome:item.end,...(item.reason?{reason:item.reason}:{})});
 const relay={url,key:crypto.randomUUID(),answer:async(request:Request)=>{
  assert.equal(request.headers.get('authorization'),'Bearer '+relay.key);
  const path=new URL(request.url).pathname.replace('/api/managed-mail/',''),body=await request.json() as Sent&{emails?:string[];opt_outs?:{email:string;at:string}[];messageIds?:string[];messageKeys?:{to:string;messageKey:string}[]};
  if(path==='outside/opt-outs'){const told=[...(body.opt_outs??[]),...(body.emails??[]).map(email=>({email,at:null}))];told.forEach(stop=>{left.add(stop.email);given.push(stop);});if(lostStop-->0)throw Error('The answer is lost');return Response.json({recorded:told.length,invalid:[]});}
  if(path==='outside/status')return Response.json({outside:on?'on':'off',opted_out:(body.emails??[]).filter(email=>left.has(email)),invalid:[],
   sends:[...mail.values()].filter(item=>body.messageIds?.includes(item.id)).map(ending),
   ...(body.messageKeys?{messageKeys:body.messageKeys.map(({to,messageKey})=>{const item=mail.get(messageKey);return {to,messageKey,...(item?.to===to?ending(item):{outcome:'not_found'})};})}:{})});
  assert.equal(path,'send');posts.push(body);
  if(missed-->0)throw Error('The request never arrives');
  if(!on)return Response.json({code:'business_mail_recipient_forbidden',reason:'outside_mail_off'},{status:403});
  if(left.has(body.to))return Response.json({code:'business_mail_recipient_opted_out'},{status:403});
  if(body.replyTo&&!ownReply)return Response.json({code:'business_mail_reply_address_forbidden'},{status:403});
  if(unknown)return Response.json({code:'a_rule_made_later'},{status:403});
  assert.ok(!mail.has(body.messageKey),'No message is given to the relay twice');
  mail.set(body.messageKey,{...body,id:`<${crypto.randomUUID()}@company.example.test>`,end:next});
  if(lost-->0)throw Error('The answer is lost');
  return Response.json({accepted:true,queued:true,messageId:mail.get(body.messageKey)!.id},{status:202});
 }};
 const parseKey=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({type:'spki',format:'der'}).toString('base64');
 // No two readings of this clock agree, so one act that reads it twice shows.
 const clock=await weekClock(new Date().toISOString(),1),worker=await formsWorker({parseKey,sends:[],relay,config:clock.config}).catch(async error=>{await clock.dispose();throw error;});
 try{
  const api=async<T>(path:string,body?:unknown,status=200,method?:string)=>{const response=await worker.native('/api/v1/'+path,body,method),value=await response.json();assert.equal(response.status,status,path+' '+JSON.stringify(value));return value as T;};
  const [stage]=(await api<{stages:{id:string}[]}>('workbench')).stages;
  const customer=async(name:string)=>{
   const email=name+'@customer.example.test',{id}=await api<{id:string}>('workbench/opportunities',{title:name,companyName:name,contactName:name,email,stageId:stage!.id,valueCents:0},201);
   const {contacts}=await api<{contacts:{id:string;email:string}[]}>('workbench');
   return {email,contactId:contacts.find(contact=>contact.email===email)!.id,deal:id};
  };
  const approve=async(person:{contactId:string;deal:string},status=200)=>{
   const {id}=await api<{id:string}>(`workbench/opportunities/${person.deal}/drafts`,{contactId:person.contactId,subject:'Your enquiry',body:'The approved words.'},201);
   const {localTime}=await api<{localTime:string}>(`workbench/drafts/${id}/approval-preview`);
   return {localTime,...await api<Answer>(`workbench/drafts/${id}/approve`,{revision:1,quietHoursConfirmation:localTime},status)};
  };
  const contactability=async(id:string)=>(await api<{record:{contactability:string}}>('records/contact/'+id)).record.contactability;
  const stop=(id:string)=>api('records/contact/'+id,{base:{contactability:'contactable'},changes:{contactability:'do_not_contact'}},200,'PATCH');

  const earlier=await customer('earlier'),marked=await customer('marked'),buyer=await customer('buyer');
  await api(`workbench/opportunities/${earlier.deal}/events`,{eventId:crypto.randomUUID(),type:'email.unsubscribed',subject:'Take me off',occurredAt:new Date().toISOString(),contactId:earlier.contactId},201);
  await stop(marked.contactId);
  const held=await approve(buyer,409);
  assert.equal(held.state,'draft');
  assert.deepEqual([...left],[earlier.email],'Whoever is known to have asked to stop is passed on before any send');
  type Listed={people:{email:string}[]};
  assert.deepEqual((await api<Listed>('workbench/company-mail/undecided')).people.map(person=>person.email),[marked.email],'The others are left for a person');
  assert.equal(mail.size,0);

  on=true;
  const refused=await api<Answer>(`workbench/messages/${held.id}/retry`,{quietHoursConfirmation:held.localTime});
  assert.equal(refused.state,'draft');
  assert.equal(await contactability(buyer.contactId),'contactable','A refused reply address marks nobody');
  assert.equal(mail.size,0);

  ownReply=true;unknown=true;
  assert.equal((await api<Answer>(`workbench/messages/${held.id}/retry`,{quietHoursConfirmation:held.localTime})).state,'draft','A refusal Orbit does not know keeps the message');
  assert.equal(await contactability(buyer.contactId),'contactable');
  unknown=false;
  const {state}=await api<Answer>(`workbench/messages/${held.id}/retry`,{quietHoursConfirmation:held.localTime});
  assert.equal(state,'accepted');
  assert.equal(new Set(posts.map(post=>post.messageKey)).size,1);
  assert.equal(posts.at(-1)!.text,'The approved words.');
  assert.ok(posts.at(-1)!.listUnsubscribe,'It is given as outreach, which the switch and the opt-outs govern');

  // The answer to a send is lost: the relay says what became of it, and Orbit does not send it again.
  const unsure=await customer('unsure');lost=1;
  let asked=posts.length;
  assert.equal((await approve(unsure)).state,'accepted');
  assert.equal(posts.length,asked+1);
  // The relay never had this one, so the same approval waits to go again. To another key "not found" says nothing, and a person settles it.
  const messageState=async(deal:string)=>(await api<{messages:{state:string}[]}>(`workbench/opportunities/${deal}/messages`)).messages[0]!.state;
  const minuteLater=()=>worker.restart(async db=>{await db.batch([db.prepare("UPDATE outbound_messages SET next_attempt_at='2020-01-01T00:00:00.000Z' WHERE state='delivery-unknown'"),
   db.prepare("UPDATE company_mail_sends SET checked_at=? WHERE outcome='submitted'").bind(new Date(Date.now()-120_000).toISOString())]);});
  const missing=await customer('missing');missed=1;
  assert.equal((await approve(missing,502)).state,'delivery-unknown');
  await minuteLater();await worker.tick();
  assert.equal(await messageState(missing.deal),'scheduled');
  const elsewhere=await customer('elsewhere');missed=1;
  assert.equal((await approve(elsewhere,502)).state,'delivery-unknown');
  asked=posts.length;relay.key=crypto.randomUUID();
  await minuteLater();await worker.tick();await worker.tick();
  assert.equal(await messageState(elsewhere.deal),'delivery-unknown');
  assert.equal(posts.length,asked);

  // Accepted is not sent: the relay can still refuse, and a person who left is stopped here for good.
  const leaver=await customer('leaver');next='accepted';
  const waiting=await approve(leaver);
  assert.equal(waiting.state,'reconciling');
  left.add(leaver.email);
  Object.assign([...mail.values()].at(-1)!,{end:'refused',reason:'business_mail_recipient_did_not_ask'});
  await worker.restart(async db=>{await db.prepare("UPDATE outbound_messages SET next_attempt_at='2020-01-01T00:00:00.000Z' WHERE state='reconciling'").run();});
  await worker.tick();
  assert.equal(await contactability(leaver.contactId),'do_not_contact');

  lostStop=1;
  await stop(buyer.contactId);
  for(let i=0;i<100&&!left.has(buyer.email);i++)await new Promise(resolve=>setTimeout(resolve,50));
  assert.ok(left.has(buyer.email),'A new stop reaches the relay at once');
  assert.equal(mail.size,3);
  // The relay had it, but its answer was lost. The repeat carries the same time, so there it is no new stop.
  await worker.tick();
  const [first,...repeats]=given.filter(row=>row.email===buyer.email);
  assert.ok(first!.at&&repeats.length&&repeats.every(row=>row.at===first!.at));

  // A bounce asks for nothing. When that person then tells an agent to leave them alone, the relay hears it.
  const bounced=await customer('bounced');
  await api(`workbench/opportunities/${bounced.deal}/events`,{eventId:crypto.randomUUID(),type:'email.bounced',permanentBounce:true,subject:'No such mailbox',occurredAt:new Date().toISOString(),contactId:bounced.contactId},201);
  assert.equal(await contactability(bounced.contactId),'do_not_contact');
  await worker.tick();
  assert.ok(!left.has(bounced.email));
  await worker.adopt();
  assert.equal((await worker.call('orbit.contacts.record_refusal',{email:bounced.email,source:'Phone',idempotency_key:crypto.randomUUID()},'records:write')).data?.refused,true);
  for(let i=0;i<100&&!left.has(bounced.email);i++)await new Promise(resolve=>setTimeout(resolve,50));
  assert.ok(left.has(bounced.email));

  // None of this is a new stop.
  await api('records/contact/'+buyer.contactId,{base:{name:'buyer'},changes:{name:'Buyer'}},200,'PATCH');
  await worker.restart(async db=>{await db.prepare("UPDATE company_mail_connection SET list_queued_at='2020-01-01T00:00:00.000Z'").run();});
  await worker.tick();
  relay.key=crypto.randomUUID();
  await worker.restart(async()=>{});
  await api('workbench/company-mail');
  assert.deepEqual([...new Set(given.map(row=>row.email+' '+row.at))].map(row=>row.split(' ')[0]),[earlier.email,buyer.email,bounced.email],'Each stop is one stop, and one the relay reported is not given back');
  await api('workbench/company-mail/undecided',{emails:[marked.email],asked:true});
  for(let i=0;i<100&&!left.has(marked.email);i++)await new Promise(resolve=>setTimeout(resolve,50));
  assert.ok(left.has(marked.email),'A person says that they did ask');
  assert.equal((await api<Listed>('workbench/company-mail/undecided')).people.length,0);
 }finally{await worker.dispose();await clock.dispose();}
}
