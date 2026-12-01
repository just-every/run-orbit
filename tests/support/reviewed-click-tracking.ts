import assert from 'node:assert/strict';
import type {TestContext} from 'node:test';
import {createOutboundMail} from '../../src/core/platform/outbound-mail';
import {createId} from '../../src/core/shared/ids';
import {createApp} from './app';
import {createDependencies} from './dependencies';
import {isolatedDatabase} from './isolated-database';
import {nextWeeklyOccurrence} from './test-clock';

export async function proveReviewedClickTracking(context:TestContext){
 const platform=await isolatedDatabase();
 const start=nextWeeklyOccurrence('2030-01-07T10:00:00Z');
 context.mock.timers.enable({apis:['Date'],now:start});
 try{
  const db=platform.db,deps=createDependencies(db),owner=createId(),rep=createId(),stage=createId(),origin='https://orbit.test';
  for(const [id,name] of [[owner,'Owner'],[rep,'Rep']] as const)await deps.auth.ensureOperator({id,email:`${id}@test.invalid`,displayName:name});
  await db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(owner).run();
  await deps.workspace.ensureWorkspace({name:'Click tracking',timezone:'UTC',currency:'USD',workingHours:{},staleIntervalDays:14,awaitingResponseWorkingDays:5,freeMailDomains:[]});
  await deps.workspace.ensurePipelineStage({id:stage,name:'First',position:0});
  const ownerSession=await deps.auth.createSession(owner),repSession=await deps.auth.createSession(rep);
  const development=createOutboundMail({RER_DEMO:'1'})!,submitted:string[]=[];
  const outboundMail={...development,async send(message:Parameters<typeof development.send>[0]){
   const receipt=await development.send(message);
   submitted.push(message.body);
   return receipt;
  }};
  const app=createApp({database:db,captureOrigin:origin,assets:{fetch:async()=>new Response(null,{status:404})},outboundMail});
  const request=(path:string,method='GET',data?:unknown,ownerOnly=false)=>app.request(`${origin}/api/v1/${path}`,{method,headers:{Cookie:`__Host-orbit_session=${(ownerOnly?ownerSession:repSession).token}`,Origin:origin,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
  const read=async<T>(path:string)=>{const response=await request(path);assert.equal(response.status,200);return await response.json() as T;};
  const settings='settings/click-tracking',disclosure='We use Orbit to record visits to the links in this email.';
  const dealResponse=await request('workbench/opportunities','POST',{title:'Reviewed click proof',companyName:'Independent buyer',contactName:'Buyer',email:'buyer@customer.invalid',stageId:stage,valueCents:4500});
  assert.equal(dealResponse.status,201);
  const deal=await dealResponse.json() as {id:string};
  const {opportunity}=await read<{opportunity:{companyId:string;contacts:{id:string}[];score:number;queueReason:string}}>(`opportunities/${deal.id}`);
  const contactId=opportunity.contacts[0]!.id;
  const subject='A resource for your review',before='https://customer.invalid/old',approved='https://customer.invalid/Guide%2FPage?q=a%2Bb&x=1#section',secondary='https://customer.invalid/second;';
  const body=(url:string)=>`Review (${url}), and <${secondary}>.`;
  const newDraft=async(text:string,record=false)=>{
   const path=record?`workbench/records/contact/${contactId}/drafts`:`workbench/opportunities/${deal.id}/drafts`;
   const response=await request(path,'POST',{contactId,subject,body:text,...(record?{opportunityId:null}:{})});
   assert.equal(response.status,201);
   return (await response.json() as {id:string}).id;
  };
  const preview=async(id:string)=>(await read<{clickTracking:{available:boolean;disclosure:string;destinations:string[];reviewHash:string}}>(`workbench/drafts/${id}/approval-preview`)).clickTracking;
  const approve=(id:string,revision:number,reviewHash?:string)=>request(`workbench/drafts/${id}/approve`,'POST',{revision,...(reviewHash?{clickTracking:true,clickTrackingReviewHash:reviewHash}:{})});
  const draft=await newDraft(body(before));
  assert.equal((await read<{enabled:boolean}>(settings)).enabled,false);
  assert.equal((await preview(draft)).available,false);
  assert.equal((await request(settings,'PUT',{enabled:true,disclosure})).status,403);
  assert.equal((await request(settings,'PUT',{enabled:true,disclosure},true)).status,200);
  const original=await preview(draft);
  assert.deepEqual(original.destinations,[before,secondary]);
  assert.equal(original.disclosure,disclosure);
  assert.equal((await request(`drafts/${draft}`,'PUT',{revision:1,recipientEmail:'buyer@customer.invalid',subject,body:body(approved)})).status,200);
  assert.equal((await approve(draft,2,original.reviewHash)).status,409,'A new revision cannot use the old destination review');
  const reviewed=await preview(draft);
  assert.deepEqual(reviewed.destinations,[approved,secondary]);
  assert.equal((await request(settings,'PUT',{enabled:true,disclosure:disclosure+' Visits may be automated.'},true)).status,200);
  assert.equal((await approve(draft,2,reviewed.reviewHash)).status,409,'A disclosure change requires a new review');
  assert.equal(submitted.length,0);
  const final=await preview(draft),accepted=await approve(draft,2,final.reviewHash);
  assert.equal(accepted.status,200);
  const message=await accepted.json() as {id:string;state:string};
  assert.equal(message.state,'accepted');
  assert.ok(submitted[0]?.includes(final.disclosure));
  assert.ok(submitted[0]?.includes(`${origin}/mail/click-privacy`));
  assert.ok(!submitted[0]?.includes(approved));
  const links=(text:string)=>text.match(/https:\/\/orbit\.test\/mail\/click\/[a-f0-9]{64}/g)??[];
  const [first,second]=links(submitted[0]!);
  assert.ok(first&&second&&first!==second,'Each reviewed destination has its own opaque link');
  assert.match(await (await app.request(`${origin}/mail/click-privacy`)).text(),/90 days/);
  assert.equal((await app.request('https://other.test'+new URL(first).pathname)).status,404);
  assert.equal((await app.request(first,{method:'POST'})).status,405);
  const head=await app.request(first,{method:'HEAD'});
  assert.equal(head.status,302);
  assert.equal(head.headers.get('Location'),approved);
  const kinds=['contact/'+contactId,'company/'+opportunity.companyId,'opportunity/'+deal.id];
  const activity=async(path:string)=>{
   const {timeline}=await read<{timeline:{kind:string;source:string;payload_json:string;id:string}[]}>(`records/${path}`);
   return timeline.filter(entry=>entry.kind==='outreach.link_visit').map(entry=>({id:entry.id,source:entry.source,payload:JSON.parse(entry.payload_json)}));
  };
  assert.equal((await activity(kinds[0]!)).length,0,'HEAD does not count');
  const beforeClick=await read<{opportunity:{score:number;queueReason:string}}>(`opportunities/${deal.id}`);
  for(const [url,destination] of [[first+'?destination=https://other.test',approved],[first,approved],[second,secondary]]){
   const clicked=await app.request(url,{headers:destination===secondary?{'User-Agent':'Proofpoint URL check'}:{}});
   assert.equal(clicked.status,302);
   assert.equal(clicked.headers.get('Location'),destination);
   assert.equal(clicked.headers.get('Referrer-Policy'),'no-referrer');
   assert.equal(clicked.headers.has('Set-Cookie'),false);
   assert.equal(await clicked.text(),'');
  }
  for(const path of kinds){
   const events=await activity(path);
   assert.equal(events.length,2);
   const main=events.find(event=>event.payload.destination===approved)!;
   assert.equal(main.source,'outreach');
   assert.equal(main.payload.messageId,message.id);
   assert.equal(main.payload.inferred,true);
   assert.equal(main.payload.classification,'unknown');
   assert.equal(main.payload.count,2);
   assert.equal(events.find(event=>event.payload.destination===secondary)?.payload.classification,'automated');
  }
  const afterClick=await read<{opportunity:{score:number;queueReason:string}}>(`opportunities/${deal.id}`);
  assert.equal(afterClick.opportunity.score,beforeClick.opportunity.score);
  assert.equal(afterClick.opportunity.queueReason,beforeClick.opportunity.queueReason);
  assert.equal((await approve(await newDraft(body(approved),true),1)).status,200);
  assert.equal(submitted[1],body(approved),'The per-message default sends the original links and no disclosure');
  for(const enabled of [false,true]){
   assert.equal((await request(settings,'PUT',{enabled,disclosure},true)).status,200);
   const clicked=await app.request(first);
   assert.equal(clicked.status,302);
   assert.equal(clicked.headers.get('Location'),approved);
   assert.equal((await activity(kinds[0]!)).find(event=>event.payload.destination===approved)?.payload.count,2,'Disabling stops old links from collecting, including after a later opt-in');
  }
  const dealLess=await newDraft(`Details: <${secondary}>`,true);
  const recordSend=await approve(dealLess,1,(await preview(dealLess)).reviewHash);
  assert.equal(recordSend.status,200);
  const dealLessMessage=await recordSend.json() as {id:string};
  const [recordLink]=links(submitted[2]!);
  assert.ok(recordLink,'Deal-less mail has its own redirect');
  assert.equal((await app.request(recordLink)).headers.get('Location'),secondary);
  const contactVisits=await activity(kinds[0]!);
  assert.equal(contactVisits.find(event=>event.payload.messageId===dealLessMessage.id)?.payload.count,1);
  assert.ok(!(await activity(kinds[2]!)).some(event=>event.payload.messageId===dealLessMessage.id),'Deal-less engagement does not appear on an unrelated deal');
  const savedMail=await read<{messages:{id:string;clickDisclosure:string|null}[]}>(`workbench/records/contact/${contactId}/mail`);
  assert.equal(savedMail.messages.find(item=>item.id===dealLessMessage.id)?.clickDisclosure,disclosure);
  context.mock.timers.setTime(start+90*86400000);
  assert.equal((await app.request(recordLink)).headers.get('Location'),secondary,'The redirect still works when collection expires');
  const freshOwner=await deps.auth.createSession(owner);
  const currentContact=()=>app.request(`${origin}/api/v1/records/contact/${contactId}`,{headers:{Cookie:`__Host-orbit_session=${freshOwner.token}`}});
  const expiredTimeline=(await (await currentContact()).json() as {timeline:{kind:string;payload_json:string}[]}).timeline;
  assert.equal(expiredTimeline.filter(entry=>entry.kind==='outreach.link_visit').map(entry=>JSON.parse(entry.payload_json)).find(payload=>payload.messageId===dealLessMessage.id)?.count,1);
  const erased=await app.request(`${origin}/api/v1/records/contact/${contactId}`,{method:'DELETE',headers:{Cookie:`__Host-orbit_session=${freshOwner.token}`,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({confirmed:true})});
  assert.equal(erased.status,200);
  assert.equal((await app.request(recordLink)).headers.get('Location'),secondary,'Erasure keeps the reviewed redirect working');
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM outreach_click_links WHERE contact_id=? OR message_id IN (?,?)').bind(contactId,message.id,dealLessMessage.id).first<{n:number}>())?.n,0);
 }finally{
  context.mock.timers.reset();
  await platform.dispose();
 }
}
