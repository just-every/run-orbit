import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import test from 'node:test';
import {formsWorker} from '../support/forms-worker';

type Stop={email:string;at:string;said_to:string};
type Heard={stops:Stop[];mark:string;more:boolean;address_unknown:number};
type Taken=Heard&{taken:number;already:number;newer_yes:{email:string;yes_at:string}[];unreadable:{row:number;why:string}[]};
type Worker=Awaited<ReturnType<typeof formsWorker>>;
const parseKey=()=>generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({type:'spki',format:'der'}).toString('base64');
const today=()=>new Date().toISOString().slice(0,10),march='2026-03-31',link='Buoy, the stop link in a message';

/** The emitted Worker's own doors, as a person here and as an agent. */
async function company(worker:Worker){
 await worker.adopt();
 const api=async<T>(path:string,body?:unknown,status=200,method?:string)=>{const response=await worker.native('/api/v1/'+path,body,method),value=await response.json();assert.equal(response.status,status,path+' '+JSON.stringify(value));return value as T;};
 const agent=async<T>(name:string,args:object,scope:string)=>{const answer=await worker.call('orbit.'+name,{...args,idempotency_key:randomUUID()},scope);assert.ok(answer.data,name+' '+JSON.stringify(answer));return answer.data as T;};
 const take=(stops:unknown[],since?:string)=>agent<Taken>('stops.take',{stops,...(since===undefined?{}:{since})},'stops:write');
 const read=async(since?:string)=>{const answer=await worker.call('orbit.stops.read',since===undefined?{}:{since},'stops:read');assert.ok(answer.data,JSON.stringify(answer));return answer.data as Heard;};
 const [stage]=(await api<{stages:{id:string}[]}>('workbench')).stages;
 const customer=async(name:string,email=name+'@customer.example.test')=>{
  const {id}=await api<{id:string}>('workbench/opportunities',{title:name,companyName:name,contactName:name,email,stageId:stage!.id,valueCents:0},201);
  return {email,deal:id,contactId:(await api<{contacts:{id:string;email:string}[]}>('workbench')).contacts.find(contact=>contact.email===email)!.id};
 };
 type Person=Awaited<ReturnType<typeof customer>>;
 const draft=async(person:Person,status=201)=>(await api<{id:string}>(`workbench/opportunities/${person.deal}/drafts`,{contactId:person.contactId,subject:'Your enquiry',body:'The approved words.'},status)).id;
 const approve=async(id:string,extra:object={})=>{
  const {localTime}=await api<{localTime:string}>(`workbench/drafts/${id}/approval-preview`);
  const response=await worker.native(`/api/v1/workbench/drafts/${id}/approve`,{revision:1,quietHoursConfirmation:localTime,...extra});
  return {status:response.status,...await response.json() as {id:string;state?:string;error?:string}};
 };
 const messages=async(person:Person)=>(await api<{messages:{state:string;failure:string|null}[]}>(`workbench/opportunities/${person.deal}/messages`)).messages;
 const record=async(id:string)=>(await api<{record:{contactability:string;email:string;updated_at:string;contactability_revision:number}}>('records/contact/'+id)).record;
 const mark=(id:string)=>api('records/contact/'+id,{base:{contactability:'contactable'},changes:{contactability:'do_not_contact'}},200,'PATCH');
 const unsubscribe=(person:Person)=>api(`workbench/opportunities/${person.deal}/events`,{eventId:randomUUID(),type:'email.unsubscribed',subject:'Take me off',occurredAt:new Date().toISOString(),contactId:person.contactId},201);
 const lift=async(id:string)=>{const now=await record(id);await api(`records/contact/${id}/clear-do-not-contact`,{confirmed:true,email:now.email,updatedAt:now.updated_at,revision:now.contactability_revision});};
 return {api,agent,take,read,customer,draft,approve,messages,record,mark,unsubscribe,lift};
}

test('RECORD-012 OUT-033 a stop said to any tool of the company holds every letter here and is read back with its day and place, and the company relay hears each once with its own time',async()=>{
 await stopsByAgent();
 await stopsByRelay();
});

/** Another tool's stop, carried by an agent. */
async function stopsByAgent(){
 const sends:unknown[]=[],worker=await formsWorker({parseKey:parseKey(),sends});
 try{
  const orbit=await company(worker),{take,read,customer,draft,approve}=orbit;
  const none=await take([],'');
  assert.deepEqual(none,{taken:0,already:0,newer_yes:[],unreadable:[],stops:[],mark:none.mark,more:false,address_unknown:0});
  assert.deepEqual(await read(none.mark),{stops:[],mark:none.mark,more:false,address_unknown:0});

  // Orbit's own ways to stop, each with the day and where.
  const left=await customer('left'),marked=await customer('marked'),phoned=await customer('phoned');
  await orbit.unsubscribe(left);await orbit.mark(marked.contactId);
  await orbit.agent('contacts.record_refusal',{email:phoned.email,source:'Phone'},'records:write');
  const own=await read();
  assert.deepEqual(new Map(own.stops.map(stop=>[stop.email,stop.said_to])),new Map([[marked.email,'Orbit, marked Do not contact on their record'],[left.email,'Orbit, an unsubscribe on record'],[phoned.email,'Orbit, recorded by an agent: Phone']]));
  assert.ok(own.stops.every(stop=>stop.at.startsWith(today())));
  assert.deepEqual(await read(own.mark),{stops:[],mark:own.mark,more:false,address_unknown:0});

  // Do not contact after a bounce is no stop the person said. When they do say it, a person here records it, and nothing else changes.
  const returned=await customer('returned'),permission=async()=>(await orbit.api<{record:{contactability:string;asked_no_email_at:string|null}}>('records/contact/'+returned.contactId)).record;
  await orbit.api(`workbench/opportunities/${returned.deal}/events`,{eventId:randomUUID(),type:'email.bounced',permanentBounce:true,subject:'No such mailbox',occurredAt:new Date().toISOString(),contactId:returned.contactId},201);
  assert.deepEqual([(await permission()).asked_no_email_at,(await read(own.mark)).stops],[null,[]]);
  const {at}=await orbit.api<{at:string}>(`records/contact/${returned.contactId}/asked-no-email`,{confirmed:true});
  const recorded=await read(own.mark);
  assert.deepEqual(recorded.stops,[{email:returned.email,at,said_to:'Orbit, a person here says that they asked'}]);
  assert.deepEqual((({contactability,asked_no_email_at})=>[contactability,asked_no_email_at])(await permission()),['do_not_contact',at]);

  // One letter is only written, one approved for later, one written by an agent to somebody new.
  const written=await customer('written'),waiting=await customer('waiting'),unsent=await draft(written),later=await approve(await draft(waiting),{scheduledAt:new Date(Date.now()+3*86_400_000).toISOString()});
  assert.equal(later.state,'scheduled',JSON.stringify(later));
  const {results:[lead]}=await orbit.agent<{results:{contactId:string;opportunityId:string;firstEmailEvidenceId:string}[]}>('prospects.add',{source:{name:'List',asOf:new Date().toISOString()},leads:[{company:{name:'Synthetic lead',domain:'lead.example.test'},
   person:{name:'Reader',email:'reader@lead.example.test'},fit:{value:'fit',reason:'Synthetic project'},eligibility:{value:'supports',basis:'Test directory'}}]},'prospects:write');
  const {id}=await orbit.agent<{id:string}>('drafts.create',{kind:'opportunity',id:lead!.opportunityId,contact_id:lead!.contactId,subject:'Workshop',body:'Would a short look help?'},'drafts:write');
  const {draft:saved}=await orbit.agent<{draft:{revision:number}}>('drafts.read',{id},'drafts:read');
  const elsewhere={at:march,said_to:link};
  const round=await take([{email:' Written Person <WRITTEN@Customer.Example.Test> ',...elsewhere},{email:waiting.email,...elsewhere},{email:'reader@lead.example.test',...elsewhere},{email:'nobody',...elsewhere},{email:waiting.email,at:'soon',said_to:link}],recorded.mark);
  assert.deepEqual([round.taken,round.already,round.newer_yes,round.unreadable],[3,0,[],[{row:3,why:'address'},{row:4,why:'day'}]]);
  assert.deepEqual([round.stops,round.more],[[],false],'What this call gave is not given back');
  assert.deepEqual((await read(recorded.mark)).stops.map(stop=>stop.email).sort(),['reader@lead.example.test',waiting.email,written.email]);
  assert.deepEqual((await read(round.mark)).stops,[]);
  const refused=await approve(unsent);
  assert.equal(refused.status,409);
  assert.match(refused.error!,/They said stop on 2026-03-31 \(Buoy, the stop link in a message\)\. Nothing was sent\./);
  const [held]=await orbit.messages(waiting);
  assert.equal(held!.state,'cancelled');
  assert.match(held!.failure!,/2026-03-31 \(Buoy, the stop link in a message\)/);
  const first=await (await worker.sendCall('orbit.prospects.contact',{id,revision:saved.revision,evidence_id:lead!.firstEmailEvidenceId,idempotency_key:randomUUID()},'outreach:send')).json() as {result:{isError:boolean;content:{text:string}[]}};
  assert.ok(first.result.isError);
  assert.match(JSON.stringify(first.result),/2026-03-31 \(Buoy, the stop link in a message\)/);
  await worker.tick();
  assert.equal(sends.length,0);

  // The same stop again, also in another spelling and with other words, changes nothing.
  const again=await take([{email:'WAITING@customer.example.test',at:march,said_to:'Somewhere else'}]);
  assert.deepEqual([again.taken,again.already],[0,1]);
  assert.equal((await read()).stops.find(stop=>stop.email===waiting.email)!.at,'2026-03-31T23:59:59.999Z');
  assert.equal('stops' in again,false,'Without since there is no reading');

  // They said yes to another tool in April and stop again in May. The later day is kept, after every mark given out, or that tool would go on writing.
  const mark=(await read()).mark,later1={email:waiting.email,at:'2026-05-01T23:59:59.999Z',said_to:'Somewhere else'};
  assert.deepEqual((({taken,already})=>[taken,already])(await take([{...later1,at:'2026-05-01'}])),[1,0]);
  assert.deepEqual((await read(mark)).stops,[later1]);
  assert.equal((await orbit.record(waiting.contactId)).contactability,'do_not_contact');
  const older=await take([{email:waiting.email,...elsewhere}],mark);
  assert.deepEqual([older.taken,older.already,older.stops],[0,1,[later1]],'Whoever gives the first stop learns of the later one');
  await Promise.all([take([{...later1,at:'2026-06-03'}]),take([{...later1,at:'2026-06-01'}])]);
  assert.deepEqual((({taken,already})=>[taken,already])(await take([{...later1,at:'2026-06-02'}])),[0,1],'Of two at once the latest holds');
  // A day that is not over counts as now, and as one stop however often it is given.
  const day={email:waiting.email,at:today(),said_to:link},counts=[];
  for(let i=0;i<2;i++)counts.push((await take([day])).taken);
  assert.deepEqual(counts,[1,0]);
  // Said again in Orbit's own places.
  const own2=(await read()).mark;
  await orbit.unsubscribe(left);await orbit.agent('contacts.record_refusal',{email:phoned.email,source:'Phone'},'records:write');
  const said=(await read(own2)).stops;
  assert.deepEqual(said.map(stop=>stop.email).sort(),[left.email,phoned.email].sort());
  assert.ok(said.every(stop=>stop.at>own.stops.find(first=>first.email===stop.email)!.at));
  assert.deepEqual((await read((await read()).mark)).stops,[]);

  // An address with an apostrophe is an address too.
  const pat=await customer('pat',"pat.o'brien@customer.example.test"),toPat=await draft(pat);
  assert.deepEqual((({taken,unreadable})=>({taken,unreadable}))(await take([{email:"Pat.O'Brien@customer.example.test",...elsewhere}])),{taken:1,unreadable:[]});
  assert.match((await approve(toPat)).error!,/They said stop on 2026-03-31/);

  // Somebody Orbit has never seen is held back from the first moment, and only then has a name here.
  const stranger={email:'stranger@customer.example.test',at:march,said_to:link};
  assert.equal((await take([stranger])).taken,1);
  assert.ok(!JSON.stringify(await read()).includes(stranger.email));
  assert.equal((await read()).address_unknown,1);
  const met=await customer('stranger');
  assert.equal((await orbit.record(met.contactId)).contactability,'do_not_contact');
  await draft(met,409);
  assert.ok((await read()).stops.some(stop=>stop.email===stranger.email&&stop.said_to===link));

  // A yes that somebody here reviewed and gave after the stop stays; a stop after it holds.
  await orbit.lift(marked.contactId);
  const late=await take([{email:marked.email,at:march,said_to:link}]);
  assert.deepEqual([late.taken,late.newer_yes.map(yes=>yes.email)],[0,[marked.email]]);
  assert.ok(late.newer_yes[0]!.yes_at.startsWith(today()));
  assert.equal((await orbit.record(marked.contactId)).contactability,'contactable');
  assert.equal((await take([{email:marked.email,at:new Date().toISOString(),said_to:link}])).taken,1);
  assert.equal((await orbit.record(marked.contactId)).contactability,'do_not_contact');

  // A new address on the record keeps the stop, with the same day and place, and the old one is named no more.
  const moved={email:'written-now@customer.example.test',at:'2026-03-31T23:59:59.999Z',said_to:link};
  await orbit.api('records/contact/'+written.contactId,{base:{email:written.email},changes:{email:moved.email}},200,'PATCH');
  assert.deepEqual((await read()).stops.filter(stop=>stop.email.startsWith('written')),[moved]);

  // Erased: still stopped, never named, and their address is not written down again.
  await orbit.api('records/contact/'+waiting.contactId,{confirmed:true},200,'DELETE');
  assert.deepEqual([(await take([{email:waiting.email,at:march,said_to:'A list with '+waiting.email}])).already],[1]);
  const after=await read();
  assert.ok(!JSON.stringify(after).includes(waiting.email));
  assert.equal(after.address_unknown,2,'The erased person and the old address');
  const erased=await take([{email:waiting.email,at:new Date().toISOString(),said_to:link}],after.mark);
  assert.deepEqual([erased.taken,erased.already,erased.stops,erased.mark,erased.address_unknown],[0,1,[],after.mark,2],'A later stop of an erased person adds nothing about them');

  // A person's own sign-in email is no letter.
  assert.equal((await take([{email:'owner@orbit.example.test',at:march,said_to:link}])).taken,1);

  // An old list in one call, and a reading in parts that leaves nobody out though all share one moment.
  const many=Array.from({length:1200},(_,index)=>`old${index}@list.example.test`),before=(await read()).mark;
  await worker.restart(async db=>{
   assert.equal((await db.prepare("SELECT 1 FROM audit_entries WHERE action='contact.suppressed' AND json_extract(details_json,'$.said_to')='A list with …'").all()).results.length,0,'Only the one-way mark stays of them');
   for(const table of ['audit_entries','company_mail_stops','timeline_entries'])assert.ok(!JSON.stringify((await db.prepare(`SELECT * FROM ${table}`).all()).results).includes(waiting.email),table);
   await db.prepare(`INSERT INTO contacts(id,name,email,email_key,contactability,created_at,updated_at) SELECT printf('%026d',key),'Synthetic',value,value,'contactable',?1,?1 FROM json_each(?2)`).bind(new Date().toISOString(),JSON.stringify(many)).run();
  });
  const list=many.map(email=>({email,at:'2025-01-31',said_to:'An old list'})),started=Date.now();
  assert.equal((await take(list.slice(0,1000))).taken,1000);
  assert.ok(Date.now()-started<30_000);
  assert.equal((await take(list.slice(1000))).taken,200);
  const page=await read(before),rest=await read(page.mark);
  assert.deepEqual([page.stops.length,page.more,rest.stops.length,rest.more],[1000,true,200,false]);
  assert.deepEqual([...page.stops,...rest.stops].map(stop=>stop.email).sort(),[...many].sort());
 }finally{await worker.dispose();}
}

/** The relay hears every stop also after it was down, and what it knows is a stop here. */
async function stopsByRelay(){
 const url='https://relay.example.test/api/managed-mail/send',left=new Map<string,string>(),told:Stop[]=[],posts:{to:string;listUnsubscribe?:string}[]=[];
 let up=false;
 const relay={url,key:randomUUID(),answer:async(request:Request)=>{
  const path=new URL(request.url).pathname.replace('/api/managed-mail/',''),body=await request.json() as {to:string;emails?:string[];opt_outs?:Stop[];listUnsubscribe?:string};
  if(path==='send'){posts.push(body);return Response.json({accepted:true,queued:true,messageId:`<${randomUUID()}@company.example.test>`},{status:202});}
  if(!up)return new Response(null,{status:503});
  if(path==='outside/opt-outs'){for(const stop of body.opt_outs!){told.push(stop);if(!left.has(stop.email))left.set(stop.email,stop.at);}return Response.json({invalid:[]});}
  const known=(body.emails??[]).filter(email=>left.has(email));
  return Response.json({outside:'on',opted_out:known,opt_outs:known.map(email=>({email,at:left.get(email)})),sends:[]});
 }};
 const worker=await formsWorker({parseKey:parseKey(),sends:[],relay});
 try{
  const orbit=await company(worker),{take,read,customer,draft,approve}=orbit;
  const marked=await customer('marked'),leaver=await customer('leaver'),keeper=await customer('keeper'),unsubscribed=await customer('unsubscribed');
  await orbit.unsubscribe(unsubscribed);
  await orbit.agent('contacts.record_refusal',{email:'phoned@customer.example.test',source:'Phone'},'records:write');
  assert.equal((await take([{email:'stranger@customer.example.test',at:march,said_to:link}])).taken,1);
  await worker.tick();
  assert.equal(told.length,0,'The relay is down and nothing is lost');
  up=true;
  await worker.tick();
  const times=()=>new Map(told.map(stop=>[stop.email,stop.at]));
  assert.deepEqual([...times().keys()].sort(),['phoned@customer.example.test','stranger@customer.example.test',unsubscribed.email]);
  assert.equal(times().get('stranger@customer.example.test'),'2026-03-31T23:59:59.999Z');
  assert.equal(times().get(unsubscribed.email),(await read()).stops.find(stop=>stop.email===unsubscribed.email)!.at);
  await orbit.mark(marked.contactId);
  assert.equal((await take([{email:'stranger@customer.example.test',at:'2026-06-01',said_to:'Elsewhere'}])).taken,1);
  await worker.tick();await worker.tick();
  assert.equal(told.length,5,'Each is told once, and a later stop once more');
  assert.equal(times().get('stranger@customer.example.test'),'2026-06-01T23:59:59.999Z');
  assert.equal(times().get(marked.email),(await read()).stops.find(stop=>stop.email===marked.email)!.at);

  // The relay knows of a stop that another tool heard. Orbit asks before the letter, and keeps the relay's day.
  left.set(leaver.email,'2026-02-03T10:00:00.000Z');
  const refused=await approve(await draft(leaver));
  assert.match(refused.error!,/2026-02-03 \(The company’s mail relay\)/);
  assert.equal((await orbit.record(leaver.contactId)).contactability,'do_not_contact');
  assert.deepEqual((await read()).stops.find(stop=>stop.email===leaver.email),{email:leaver.email,at:'2026-02-03T10:00:00.000Z',said_to:'The company’s mail relay'});

  // Somebody lifted this one here after that day. The yes stays, and the relay still refuses the letter.
  await orbit.mark(keeper.contactId);await orbit.lift(keeper.contactId);
  await worker.tick();
  left.set(keeper.email,'2026-02-03T10:00:00.000Z');
  const kept=await approve(await draft(keeper));
  assert.match(kept.error!,/That yes stands here, but the mail relay still refuses every letter to them\. Nothing was sent\./);
  assert.equal((await orbit.record(keeper.contactId)).contactability,'contactable');
  assert.equal(posts.length,0);
  await worker.tick();
  assert.ok(!told.some(stop=>stop.email===leaver.email),'What the relay said is not told back');

  // Somebody erased here is told to the relay within the call, so that their address is never written down again.
  const gone=await customer('gone');
  await orbit.api('records/contact/'+gone.contactId,{confirmed:true},200,'DELETE');
  assert.equal((await take([{email:gone.email,at:march,said_to:link}])).taken,1);
  assert.equal(times().get(gone.email),'2026-03-31T23:59:59.999Z');
  assert.ok(!JSON.stringify(await read()).includes(gone.email));
  await worker.restart(async db=>{for(const table of ['audit_entries','company_mail_stops','contacts'])assert.ok(!JSON.stringify((await db.prepare(`SELECT * FROM ${table}`).all()).results).includes(gone.email),table);});

  // Somebody the relay had before they were erased: a later stop is told, the one it has is not.
  await orbit.api('records/contact/'+marked.contactId,{confirmed:true},200,'DELETE');
  const count=told.length,now=new Date().toISOString();
  assert.equal((await take([{email:marked.email,at:march,said_to:link}])).already,1);
  assert.equal(told.length,count);
  assert.equal((await take([{email:marked.email,at:now,said_to:link}])).already,1);
  assert.equal(times().get(marked.email),now);

  // A sign-in email is no letter and still goes.
  assert.equal((await take([{email:'owner@orbit.example.test',at:march,said_to:link}])).taken,1);
  assert.equal((await worker.request('/auth/magic-link',{email:'owner@orbit.example.test',returnTo:'/app'})).status,202);
  for(let i=0;i<100&&!posts.length;i++)await new Promise(resolve=>setTimeout(resolve,50));
  assert.deepEqual(posts.map(post=>[post.to,post.listUnsubscribe]),[['owner@orbit.example.test',undefined]]);
 }finally{await worker.dispose();}
}
