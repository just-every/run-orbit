import {nextMailDate,expectReturn} from './return-mailbox';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createId} from '../../src/core/shared/ids';
import {createSourceSecurity} from '../../src/core/platform/source-security';
import {signSource} from '../../src/core/features/ingestion/booking-webhooks';
import {mailboxTransportResolver} from '../../src/core/features/outreach/mailbox/transport';
import {runOrbitTimers} from '../../src/core/features/outreach/timing-repository';
import type {ProviderFetch} from '../../src/core/features/capture/providers/config';
import {sendScopes} from '../../src/core/features/capture/providers/config';
import {createApp} from './app';
import {createDependencies} from './dependencies';
import {mailTransportKeys} from './mail-transport-client';

const origin='https://orbit.test';
const gmail='https://gmail.googleapis.com/gmail/v1/users/me';

export function gmailEdge(){
 let barrier:{path:string;seen:()=>void;wait:Promise<void>}|undefined;
 let postResult:'accepted'|'uncertain'|'deferred'='accepted';
 const submissions:Array<{messageId:string;raw:string}>=[];
 const sent=new Map<string,string>();
 const fetcher:ProviderFetch=async(url,init)=>{
  const address=new URL(String(url)),token=new Headers(init?.headers).get('authorization');
  const mailbox=token?.replace(/^Bearer test-token:/,'');
  assert.ok(mailbox?.endsWith('@operator.test'));
  assert.equal(address.origin,'https://gmail.googleapis.com');
  const path=address.pathname.replace(new URL(gmail).pathname,'');
  if(path==='/messages/send'){
   assert.equal(init?.method,'POST');
   const raw=Buffer.from(JSON.parse(String(init?.body)).raw,'base64url').toString();
   const messageId=/^Message-ID: (.+)\r$/m.exec(raw)?.[1];
   assert.ok(messageId);
   submissions.push({messageId,raw});
  }
  if(barrier?.path===path){const held=barrier;barrier=undefined;held.seen();await held.wait;}
  if(path==='/profile')return Response.json({emailAddress:mailbox});
  if(path==='/messages/send'){
   if(postResult==='uncertain')return new Response(null,{status:408});
   if(postResult==='deferred')return new Response(null,{status:429,headers:{'Retry-After':'60'}});
   const id=createId();
   sent.set(id,submissions.at(-1)!.messageId);
   return Response.json({id,threadId:id});
  }
  if(path==='/messages')return Response.json({messages:[]});
  if(path.startsWith('/messages/')){
   const id=path.slice('/messages/'.length),messageId=sent.get(id);
   assert.ok(messageId);
   return Response.json({id,threadId:id,labelIds:['SENT'],payload:{headers:[{name:'Message-ID',value:messageId}]}});
  }
  throw new Error('Unexpected Gmail fixture request '+path);
 };
 return {fetcher,submissions,hold(path:string,result:typeof postResult='accepted'){
  postResult=result;
  const entered=Promise.withResolvers<void>(),release=Promise.withResolvers<void>();
  barrier={path,seen:entered.resolve,wait:release.promise};
  return {entered:entered.promise,release:release.resolve};
 }};
}

export async function syntheticMailbox(f:{db:D1Database;actor:string},security:NonNullable<ReturnType<typeof createSourceSecurity>>){
  const id=createId(),connection=createId(),address=`${id.toLowerCase()}@operator.test`,at=new Date().toISOString();
  const credential=await security.seal(JSON.stringify({accessToken:'test-token:'+address,expiresAt:Date.now()+3600000,scope:sendScopes.google,sendConsent:true}));
  await f.db.batch([
   f.db.prepare("INSERT INTO signal_sources(id,name,type,enabled,created_at,updated_at) VALUES(?,'Synthetic mailbox','capture_google',1,?,?)").bind(id,at,at),
   f.db.prepare("INSERT INTO capture_sources(id,adapter,name,scope_json,state,connection_id,created_at,updated_at) VALUES(?,'google','Synthetic mailbox','{}','connected',?,?,?)").bind(id,connection,at,at),
   f.db.prepare('INSERT INTO capture_credentials(source_id,ciphertext,updated_at) VALUES(?,?,?)').bind(id,credential,at),
   f.db.prepare("INSERT INTO mailbox_send_authorizations(source_id,connection_id,operator_id,provider,mailbox_address,state,created_at) VALUES(?,?,?,'google',?,'authorized',?)").bind(id,connection,f.actor,address,at)
  ]);
  return {id,address};
 }

/** PROSPECT-005 and PROSPECT-006 through the native application, real D1 and a Gmail HTTP-edge fixture. */
export async function contactFollowUpStopProof(f:{db:D1Database;actor:string;stage:string}){
 const deps=createDependencies(f.db),session=await deps.auth.createSession(f.actor);
 const headers={Cookie:'__Host-orbit_session='+session.token,Origin:origin,'Content-Type':'application/json'};
 const security=createSourceSecurity({ORBIT_ENCRYPTION_KEY:randomBytes(32).toString('hex')})!;
 const events=mailTransportKeys(),edge=gmailEdge();
 const app=createApp({database:f.db,assets:{fetch:async()=>new Response(null,{status:404})},hosted:false,
  sourceSecurity:security,captureOrigin:origin,captureFetch:edge.fetcher,mailEventKeys:{parseKey:events.bindings.SENDGRID_PARSE_PUBLIC_KEY}});
 const mail=mailboxTransportResolver(f.db,undefined,{security,origin,fetcher:edge.fetcher})!;
 const api=async<T>(path:string,status:number,body?:unknown,method=body===undefined?'GET':'POST')=>{
  const response=await app.request(origin+'/api/v1/'+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
  const text=await response.text();
  assert.equal(response.status,status,text);
  return JSON.parse(text) as T;
 };
 const openContact=(name:string,email:string)=>api<{id:string}>('records/contact',201,{name,email});
 const openDeal=(title:string,contactId:string,other?:string)=>api<{id:string}>('records/opportunity',201,{
  title,stage_id:f.stage,owner_id:f.actor,value_cents:0,contact_ids:other?[contactId,other]:[contactId],primary_contact_id:contactId
 });
 const draft=(deal:string,contact:string,label:string,recordMail=false,obligationId?:string)=>
  api<{id:string}>(`workbench/${recordMail?'records/opportunity':'opportunities'}/${deal}/drafts`,201,
   {contactId:contact,subject:label,body:'Exact reviewed follow-up.',...(obligationId?{obligationId}:{})});
 type Preview={available:boolean;mailboxReviewHash:string;localTime:string;scheduledAt?:string};
 type Approval={id:string;state:string;scheduledAt?:string};
 type Message={id:string;state:string;failure:string|null;acceptedAt:string|null;scheduledAt:string|null;providerMessageId:string|null};
 const approve=async(id:string,source:string,scheduledAt?:string,revision=1)=>{
  const query=new URLSearchParams({mailboxSourceId:source,...(scheduledAt?{scheduledAt}:{})});
  const preview=await api<Preview>(`workbench/drafts/${id}/approval-preview?${query}`,200);
  assert.equal(preview.available,true);
  return api<Approval>(`workbench/drafts/${id}/approve`,200,{revision,mailboxSourceId:source,mailboxReviewHash:preview.mailboxReviewHash,
   quietHoursConfirmation:preview.localTime,...(scheduledAt?{scheduledAt,scheduledAtConfirmation:preview.scheduledAt}:{})});
 };
 const dealMail=(deal:string)=>api<{messages:Message[];outcomes:{accepted:number;humanReplies:number;meetingsBooked:number}}>(`workbench/opportunities/${deal}/messages`,200);
 async function message(deal:string,id:string){
  const saved=(await dealMail(deal)).messages.find(row=>row.id===id);
  assert.ok(saved);
  return saved;
 }
 async function signedReply(email:string,reference:string,address:string,automatic=false){
  const form=new FormData();
  form.set('from',email.toUpperCase());
  form.set('envelope',JSON.stringify({from:email,to:[address]}));
  form.set('subject','Synthetic reply to the approved outreach');
  form.set('text','I would like to discuss next week.');
  const eventId=`<${createId()}@customer.test>`;
  form.set('headers',`Message-ID: ${eventId}\r\nFrom: ${email}\r\nDate: ${await nextMailDate()}\r\nIn-Reply-To: ${reference}${automatic?'\r\nAuto-Submitted: auto-replied':''}`);
  const request=new Request(origin+'/api/v1/mail/events/reply',{method:'POST',body:form});
  const body=new Uint8Array(await request.arrayBuffer());
  return {eventId,post:async()=>app.request(request.url,{method:'POST',body,headers:{
   'Content-Type':request.headers.get('Content-Type')!,...await events.headers('reply',body,'192.0.2.10')
  }})};
 }
 const goal=createId();
 await deps.workspace.ensurePipelineStage({id:goal,name:'Later goal',position:1});
 const source=createId();
 const {secret}=await api<{secret:string}>(`sources/${source}`,200,{name:'Synthetic external prospect source',enabled:true},'PUT');
 async function sourced(event:object){
  const raw=JSON.stringify(event),timestamp=String(Math.floor(Date.now()/1000));
  return app.request(origin+`/api/v1/signals/${source}`,{method:'POST',body:raw,headers:{'X-Orbit-Timestamp':timestamp,'X-Orbit-Signature':await signSource(secret,`${timestamp}.${raw}`)}});
 }
 const due=new Date(Date.now()+172800000).toISOString(),later=new Date(Date.now()+864000000).toISOString();
 for(const stop of ['reply','opt-out','do-not-contact','explicit','booking','source-reply'] as const){
  const email=`${stop}@customer.test`,contact=await openContact(stop,email);
  const neighbor=await openContact(stop+' neighbor',`${stop}-neighbor@customer.test`);
  const target=await openDeal(stop+' sourced opportunity',contact.id,neighbor.id);
  const competing=await openDeal(stop+' competing opportunity',contact.id);
  const sender=await syntheticMailbox(f,security);
  let first:Approval|undefined,firstWire:{messageId:string;raw:string}|undefined,taskId:string|undefined,obligationId:string|undefined;

  if(stop==='reply'||stop==='opt-out'){
   const event={eventId:createId(),type:'form.submitted',subject:'Observed prospect intake',occurredAt:new Date().toISOString(),record:{type:'opportunity',id:target.id}};
   const ingestion=await sourced(event);
   assert.equal(ingestion.status,201,await ingestion.text());
   const contactOpportunity=await api<{record:{owner_id:string}}>(`records/opportunity/${target.id}`,200);
   assert.equal(contactOpportunity.record.owner_id,f.actor);
   const firstDraft=await draft(target.id,contact.id,'First one-to-one',stop==='opt-out');
   if(stop==='reply'){
    const posts=edge.submissions.length;
    await api(`workbench/drafts/${firstDraft.id}/approve`,503,{revision:1});
    assert.equal((await dealMail(target.id)).messages.length,0);
    assert.equal(edge.submissions.length,posts);
   }
   let revision=1;
   if(stop==='opt-out'){
    await api(`workbench/drafts/${firstDraft.id}/opt-out?mailboxSourceId=${sender.id}`,200,{choice:'added'});
    const {draft:saved}=await api<{draft:{revision:number;updatedAt:string;recipientEmail:string;subject:string;body:string}}>(`drafts/${firstDraft.id}`,200);
    const reviewed=await api<{revision:number}>(`workbench/drafts/${firstDraft.id}/review`,200,{revision:saved.revision,reviewedUpdatedAt:saved.updatedAt,
     recipientContactId:contact.id,recipientEmail:saved.recipientEmail,subject:saved.subject,body:saved.body});
    revision=reviewed.revision;
   }
   first=await approve(firstDraft.id,sender.id,undefined,revision);
   assert.equal(first.state,'accepted');
   firstWire=edge.submissions.at(-1)!;
   assert.ok(firstWire.raw.includes('To: '+email+'\r\n'));
   assert.ok(firstWire.raw.includes('From: '+sender.address+'\r\n'));
   const wireBody=Buffer.from(firstWire.raw.split('\r\n\r\n')[1]!,'base64').toString();
   assert.equal(wireBody.split('\n\nUnsubscribe: ')[0],'Exact reviewed follow-up.');
   assert.ok((await message(target.id,first.id)).acceptedAt);
  }

  if(stop==='explicit'){
   const meeting=await api<{id:string}>(`workbench/opportunities/${target.id}/events`,201,{type:'meeting.completed',subject:'Completed synthetic meeting',eventId:createId(),contactId:contact.id,occurredAt:new Date().toISOString()});
   obligationId=(await api<{id:string}>('obligations',201,{meetingId:meeting.id,opportunityId:target.id,contactId:contact.id,
    ownerId:f.actor,dueAt:later,goalStageId:goal,title:'Review the proposal after the meeting',stopCondition:'Stop when the operator ends follow-up.'})).id;
   taskId=(await api<{id:string}>('tasks',201,{obligationId,title:'Check the reviewed proposal',recordType:'opportunity',recordId:target.id,
    ownerId:f.actor,dueAt:later,priority:'normal',type:'follow_up',notes:'Synthetic task',recurrence:'none',timezone:'UTC',reminderMinutes:null})).id;
  }

  const claimedDraft=await draft(target.id,contact.id,'Claimed follow-up',stop==='do-not-contact',obligationId);
  const claimed=await approve(claimedDraft.id,sender.id,due);
  const otherStore=await draft(competing.id,contact.id,'Competing follow-up',stop!=='do-not-contact');
  const queued=await approve(otherStore.id,sender.id,later);
  const neighborDraft=await draft(target.id,neighbor.id,'Different exact contact');
  const neighborMail=await approve(neighborDraft.id,sender.id,later);
  assert.equal(claimed.state,'scheduled');
  assert.equal(queued.state,'scheduled');

  if(stop==='reply'){
   const automated=await signedReply(email,firstWire!.messageId,sender.address,true);
   await expectReturn(await automated.post(),'applied');
   assert.equal((await message(competing.id,queued.id)).state,'scheduled');
  }

  const crossed=stop==='opt-out'||stop==='explicit'||stop==='booking';
  const beforePosts=edge.submissions.length,barrier=edge.hold(crossed?'/messages/send':'/profile',
   stop==='explicit'?'uncertain':stop==='booking'?'deferred':'accepted');
  const scheduler=runOrbitTimers(f.db,mail,new Date(claimed.scheduledAt!));
  try{
   await Promise.race([barrier.entered,scheduler.then(()=>assert.fail('Timer finished before reaching the provider edge.'))]);
   assert.equal((await message(target.id,claimed.id)).state,'queued');
   if(stop==='reply'){
    // RFC mail Date has second precision. Attribute the real reply after acceptance.
    await delay(1050);
    const human=await signedReply(email,firstWire!.messageId,sender.address);
    await expectReturn(await human.post(),'applied');
    await expectReturn(await human.post(),'duplicate-of-applied');
    assert.equal((await dealMail(target.id)).outcomes.humanReplies,1);
    assert.equal((await dealMail(competing.id)).outcomes.humanReplies,0);
    const links=(await f.db.prepare("SELECT l.record_type,l.record_id FROM signals s JOIN signal_links l ON l.signal_id=s.id WHERE s.source_id='sendgrid-replies' AND s.source_event_id=? ORDER BY l.record_type").bind(human.eventId).all()).results;
    assert.deepEqual(links,[{record_type:'contact',record_id:contact.id},{record_type:'opportunity',record_id:target.id}]);
   }else if(stop==='opt-out'){
    const url=firstWire!.raw.match(/^List-Unsubscribe: <([^>]+)>\r$/m)?.[1];
    assert.ok(url?.startsWith(origin+'/unsubscribe/'));
    const post=()=>app.request(url!,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'List-Unsubscribe=One-Click'});
    assert.equal((await post()).status,200);
    assert.equal((await post()).status,200);
   }else if(stop==='do-not-contact'){
    const stopped=await api<{record:{contactability:string}}>(`records/contact/${contact.id}`,200,{changes:{contactability:'do_not_contact'},base:{contactability:'contactable'}},'PATCH');
    assert.equal(stopped.record.contactability,'do_not_contact');
   }else if(stop==='explicit'){
    const result=await api(`obligations/${obligationId}/stop`,200,{reason:'Stop this contact follow-up.'});
    assert.deepEqual(await api(`obligations/${obligationId}/stop`,200,{reason:'A later replay reason.'}),result);
    const task=await api<{task:{status:string};history:Array<{kind:string}>}>(`tasks/${taskId}`,200);
    assert.equal(task.task.status,'cancelled');
    assert.equal(task.history.filter(item=>item.kind==='task.cancelled').length,1);
   }else if(stop==='source-reply'){
    const event={eventId:createId(),type:'email.replied',subject:'Reply reported by the configured source',occurredAt:new Date().toISOString(),email,record:{type:'opportunity',id:target.id}};
    const response=await sourced(event);
    assert.equal(response.status,201,await response.clone().text());
    const {id}=await response.json() as {id:string};
    const replay=await sourced(event);
    assert.equal(replay.status,201);
    assert.deepEqual(await replay.json(),{id,replayed:true});
    assert.deepEqual((await f.db.prepare('SELECT record_type,record_id FROM signal_links WHERE signal_id=? ORDER BY record_type').bind(id).all()).results,
     [{record_type:'contact',record_id:contact.id},{record_type:'opportunity',record_id:target.id}]);
   }else{
    const raw=JSON.stringify({triggerEvent:'BOOKING_CREATED',createdAt:new Date().toISOString(),payload:{uid:createId(),attendees:[{email}]}});
    const signature=await signSource(secret,raw);
    const post=()=>app.request(origin+`/api/v1/signals/${source}/calcom`,{method:'POST',body:raw,headers:{'X-Cal-Signature-256':signature}});
    const booked=await post();
    assert.equal(booked.status,201,await booked.text());
    assert.equal((await post()).status,409);
   }
   assert.equal((await message(target.id,claimed.id)).state,crossed?'delivery-unknown':'cancelled',stop);
   assert.equal((await message(competing.id,queued.id)).state,'cancelled',stop);
   assert.equal((await message(target.id,neighborMail.id)).state,'scheduled',stop);
   if(first)assert.equal((await message(target.id,first.id)).state,'accepted');
  }finally{
   barrier.release();
   await scheduler;
  }
  const result=await message(target.id,claimed.id);
  assert.equal(result.state,stop==='opt-out'?'accepted':stop==='explicit'?'delivery-unknown':'cancelled',stop);
  assert.equal(edge.submissions.length,beforePosts+Number(crossed),stop);
  if(stop==='opt-out')assert.ok(result.providerMessageId&&result.acceptedAt);
  if(stop==='explicit')assert.equal(result.acceptedAt,null);
  if(stop==='opt-out'||stop==='do-not-contact'){
   const current=await api<{record:{contactability:string;email:string;updated_at:string;contactability_revision:number}}>(`records/contact/${contact.id}`,200);
   assert.equal(current.record.contactability,'do_not_contact');
   await api(`records/contact/${contact.id}/clear-do-not-contact`,200,{confirmed:true,email:current.record.email,updatedAt:current.record.updated_at,revision:current.record.contactability_revision});
   assert.equal((await message(competing.id,queued.id)).state,'cancelled');
  }
  await runOrbitTimers(f.db,mail,new Date(Date.parse(claimed.scheduledAt!)+600000));
  assert.equal(edge.submissions.length,beforePosts+Number(crossed),'A later scheduler pass cannot revive stopped work.');
  assert.equal((await message(target.id,claimed.id)).state,result.state);
 }
}
