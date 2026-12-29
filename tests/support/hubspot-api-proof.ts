import {hubspotRestoreFlow} from './hubspot-restore-proof';
import {importCopies,publicArchive} from './crm-import-privacy';
import assert from 'node:assert/strict';
import {createApp} from './app';
import {createDependencies} from './dependencies';
import {createSourceSecurity} from '../../src/core/platform/source-security';
import {createId} from '../../src/core/shared/ids';
import {nativeId} from '../../src/core/features/imports/source';
import {readScopes} from '../../src/core/features/imports/hubspot/provider';
import {json,finish} from './crm-import-flow';
const mailbox=(name:string)=>`${name}${'@'}example.test`;
export function hubspotEdge(){
 const requests:string[]=[],objects:Record<string,any[]>={
  companies:[{id:'c1',properties:{name:'Synthetic API company',domain:'synthetic-orbit-api.test',hubspot_owner_id:'owner1',custom_size:'27',custom_blob:'unmapped'}},{id:'c2',properties:{name:'Second API company',domain:'synthetic-orbit-api-2.test'}}],
  contacts:[{id:'p1',properties:{firstname:'API',lastname:'Person',email:mailbox('synthetic-orbit-api'),hubspot_owner_id:'owner1',hs_email_optout:'true'}},{id:'p2',properties:{firstname:'Bounced',email:mailbox('synthetic-orbit-bounced'),hs_email_hard_bounce_reason:'BOUNCED'}}],
  deals:[{id:'d1',properties:{dealname:'API deal',pipeline:'pipeline1',dealstage:'stage1',amount:'450.25',hubspot_owner_id:'owner1'}},{id:'d2',properties:{dealname:'Second API deal',pipeline:'pipeline2',dealstage:'stage2',amount:'200'}}],
  notes:[{id:'n1',properties:{hs_note_body:'Synthetic connected note',hs_timestamp:'2026-09-01T12:00:00Z'}}],
  calls:[{id:'a1',properties:{hs_call_body:'Synthetic connected call',hs_call_duration:'120000',hs_timestamp:'2026-09-01T13:00:00Z'}}],
  meetings:[{id:'m1',properties:{hs_meeting_body:'Synthetic connected meeting',hs_meeting_start_time:'2026-09-01T14:00:00Z',hs_meeting_end_time:'2026-09-01T14:30:00Z',hs_timestamp:'2026-09-01T14:00:00Z'}}],
  tasks:[{id:'t1',properties:{hs_task_subject:'Synthetic connected task',hs_task_body:`Follow up internally with ${mailbox('synthetic-orbit-api')}`,hs_timestamp:'2026-09-02T12:00:00Z',hs_task_status:'NOT_STARTED',hs_task_priority:'HIGH',hs_task_type:'CALL',hubspot_owner_id:'owner1'}},{id:'t2',properties:{hs_task_subject:'Unchanged connected task',hs_task_body:'Imported task to undo',hs_timestamp:'2026-09-03T12:00:00Z',hs_task_status:'COMPLETED'}}]
 };let rateLimit=false,refuse:string|null=null,scopeMissing=false,revoked=false;
 const fetcher=async(input:any,init:any)=>{const url=new URL(String(input));assert.equal(url.origin,'https://api.hubapi.com');requests.push(url.pathname+url.search);assert.equal(init.redirect,'manual');const out=(data:unknown,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json',...headers}});
  if(url.pathname==='/oauth/v2/private-apps/get/access-token-info'){if(revoked)return out({message:init.headers.Authorization},401);assert.equal(init.method,'POST');return out({hubId:12345,scopes:scopeMissing?readScopes.slice(0,-1):readScopes});}
  assert.equal(init.method,'GET','Migration never writes to HubSpot');
  if(refuse&&url.pathname.includes(refuse))return out({requiredScopes:['crm.objects.contacts.read'],message:init.headers.Authorization},403);
  if(rateLimit){rateLimit=false;return out({},429,{'Retry-After':'1'});}
  if(url.pathname==='/crm/v3/owners/')return out({results:[{id:'owner1',firstName:'Synthetic',lastName:'HubSpot owner'}]});
  if(url.pathname==='/crm/v3/pipelines/deals')return out({results:[{id:'pipeline1',label:'First pipeline',stages:[{id:'stage1',label:'Qualified'}]},{id:'pipeline2',label:'Second pipeline',stages:[{id:'stage2',label:'Proposal'}]}]});
  const property=url.pathname.match(/^\/crm\/v3\/properties\/(\w+)$/);if(property){const names=[...new Set(objects[property[1]].flatMap(item=>Object.keys(item.properties)))];return out({results:names.map(name=>({name,hubspotDefined:!name.startsWith('custom_'),type:name==='custom_blob'?'object':'string'}))});}
  const object=url.pathname.match(/^\/crm\/v3\/objects\/(\w+)$/);if(object){const rows=objects[object[1]],index=Number(url.searchParams.get('after')??0);return out({results:rows.slice(index,index+1),...index+1<rows.length?{paging:{next:{after:String(index+1),link:'https://attacker.test/never-follow'}}}:{}});}
  const assoc=url.pathname.match(/^\/crm\/v4\/objects\/(\w+)\/([^/]+)\/associations\/(\w+)$/);if(assoc){const [,from,id,to]=assoc;const linked=to==='companies'?(from==='contacts'?[id==='p2'?'c2':'c1']:from==='deals'?[id==='d2'?'c2':'c1']:['c1']):to==='contacts'?(from==='companies'?[id==='c2'?'p2':'p1']:['p1']):to==='deals'?['d1']:[];return out({results:linked.filter(toObjectId=>objects[to].some(item=>item.id===toObjectId)).map(toObjectId=>({toObjectId,associationTypes:[{typeId:1,label:null}]}))});}
  throw new Error(`Unexpected HubSpot edge ${url.pathname}`);
 };
 return {fetcher,requests,objects,rateLimit:()=>{rateLimit=true;},refuse:(value:string|null)=>{refuse=value;},scopeMissing:(value:boolean)=>{scopeMissing=value;},revoked:(value:boolean)=>{revoked=value;}};
}
/** Only the remote HTTP edge is replaced: sessions, custody, Kit, native records and undo stay real. */
export async function hubspotApiFlow(f:any){
 const edge=hubspotEdge(),security=createSourceSecurity({ORBIT_ENCRYPTION_KEY:'31'.repeat(32)})!,deps=createDependencies(f.db),session=await deps.auth.createSession(f.actor),token='synthetic-orbit-174';
 let lastDb=f.db,app=createApp({database:f.db,sourceSecurity:security,captureFetch:edge.fetcher,assets:{fetch:async()=>new Response(null,{status:404})}});
 const request=(path:string,method='GET',body?:unknown,cookie=`__Host-orbit_session=${session.token}`)=>{if(lastDb!==f.db){lastDb=f.db;app=createApp({database:f.db,sourceSecurity:security,captureFetch:edge.fetcher,assets:{fetch:async()=>new Response(null,{status:404})}});}return app.request(`https://orbit.test/api/v1/${path}`,{method,headers:{cookie,Origin:'https://orbit.test','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});};
 assert.equal((await request('imports/hubspot/connection','POST',{token})).status,403);
 await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
 edge.scopeMissing(true);const insufficient=await request('imports/hubspot/connection','POST',{token});assert.equal(insufficient.status,400);assert.match((await insufficient.json() as any).error,/crm.objects.owners.read/);assert.equal((await json(await request('imports/hubspot/connection'))).state,'unresolved-setup');edge.scopeMissing(false);
 const beforeOperators=(await json(await request('settings'))).operators.length;
 const connected=await json(await request('imports/hubspot/connection','POST',{token}));assert.equal(connected.state,'connected');assert.ok(!JSON.stringify(connected).includes(token));const sealed=await f.db.prepare('SELECT secret_ciphertext FROM crm_import_hubspot_connection').first<any>();assert.notEqual(sealed.secret_ciphertext,token);assert.equal(await security.open(sealed.secret_ciphertext),token);
 const collect=async()=>{let pull=await json(await request('imports/hubspot/pulls','POST'));for(let i=0;i<100&&pull.state==='pulling';i++)pull=await json(await request(`imports/hubspot/pulls/${pull.id}/next`,'POST'));assert.equal(pull.state,'reviewable');return json(await request(`imports/hubspot/pulls/${pull.id}`));};
 let initial=await json(await request('imports/hubspot/pulls','POST'));await json(await request(`imports/hubspot/pulls/${initial.id}/next`,'POST'));await f.restart();assert.equal((await json(await request(`imports/hubspot/pulls/${initial.id}`))).checkpoint,1);
 edge.refuse('properties/notes');let refused=false;for(let i=0;i<20;i++){const result=await request(`imports/hubspot/pulls/${initial.id}/next`,'POST');if(!result.ok){const body=await result.text();assert.match(body,/crm.objects.contacts.read/);assert.match(body,/Export/);assert.ok(!body.includes(token));refused=true;break;}}assert.ok(refused);assert.equal((await json(await request('imports/hubspot/connection'))).state,'unresolved-setup');edge.refuse(null);await json(await request('imports/hubspot/connection','POST',{token}));
 const pull=await collect();assert.deepEqual(pull.source.totals,{companies:2,contacts:2,deals:2,notes:1,calls:1,meetings:1,tasks:2});assert.equal(pull.source.pipelines.length,2);assert.ok(pull.source.associations>10);assert.equal(pull.source.unsupported[0].property,'custom_blob');
 const chosen=[];for(const name of ['Contact owner','Company owner','Deal owner']){const id=createId();await createDependencies(f.db).auth.ensureOperator({id,email:mailbox(`synthetic-orbit-${id}`),displayName:name});chosen.push(id);}
 const secondStage=createId();await createDependencies(f.db).workspace.ensurePipelineStage({id:secondStage,name:'Imported proposal',position:1});
 const options={owners:{'contact:owner1':chosen[0],'company:owner1':chosen[1],'deal:owner1':chosen[2]},stages:{'pipeline1:stage1':f.stage,'pipeline2:stage2':secondStage},contactability:'confirmed_contactable'},dry=await json(await request(`imports/hubspot/pulls/${pull.id}/review`,'POST',options));
 assert.equal(dry.counts.input,11);assert.equal(dry.counts.rejected,0,JSON.stringify(dry.rows));assert.equal(dry.suppressed,2);assert.equal((await json(await request('records/contact?q=synthetic-orbit-api'))).records.length,0);
 const wrapper={request};edge.rateLimit();const limited=await request(`imports/${dry.id}/apply`,'POST',{fingerprint:dry.fingerprint,confirmed:true});assert.equal(limited.status,429);const held=await limited.json() as any;assert.ok(held.retryAt);assert.equal((await request(`imports/${dry.id}/apply`,'POST',{fingerprint:dry.fingerprint,confirmed:true})).status,429);await new Promise(resolve=>setTimeout(resolve,1100));
 await f.restart();await finish(wrapper,dry);
 const namespace='orbit:hubspot:HubSpot 12345',person=nativeId(namespace,'contact','p1'),company=nativeId(namespace,'company','c1'),deal=nativeId(namespace,'deal','d1'),task=nativeId(namespace,'task','t1');
 const personRead=await json(await request(`records/contact/${person}`)),companyRead=await json(await request(`records/company/${company}`)),dealRead=await json(await request(`records/opportunity/${deal}`));assert.equal(personRead.record.contactability,'do_not_contact');assert.equal(personRead.record.company_id,company);assert.equal(dealRead.record.value_cents,45025);assert.equal(dealRead.record.owner_id,chosen[2]);assert.equal(dealRead.record.stage_id,f.stage);assert.equal((await json(await request(`records/opportunity/${nativeId(namespace,'deal','d2')}`))).record.stage_id,secondStage);assert.equal(JSON.parse(companyRead.record.custom_fields_json)['HubSpot: custom_size'],27);
 assert.equal((await json(await request(`records/contact/${nativeId(namespace,'contact','p2')}`))).record.contactability,'do_not_contact');
 assert.equal(personRead.ownership.ownerId,chosen[0]);assert.equal(companyRead.ownership.ownerId,chosen[1]);
 for(const [kind,text] of [['import.note','Synthetic connected note'],['manual.call','Synthetic connected call'],['manual.meeting','Synthetic connected meeting']]){const entry=dealRead.timeline.find((e:any)=>e.kind===kind&&JSON.parse(e.payload_json).text===text);assert.ok(entry,kind);assert.ok(personRead.timeline.some((e:any)=>e.id===entry.id));if(kind!=='import.note')assert.equal(JSON.parse(entry.payload_json).durationMinutes,kind==='manual.call'?2:30);}
 const opened=(await json(await request(`opportunities/${deal}`))).opportunity;for(const kind of ['import.note','manual.call','manual.meeting','task.created'])assert.ok(opened.timeline.some((entry:any)=>entry.kind===kind&&entry.actorName==='HubSpot 12345 (HubSpot import)'),kind);
 const archive=JSON.stringify(await publicArchive({request} as any));assert.ok(!archive.includes(token));assert.ok(!archive.includes('crm_import_hubspot_connection'));
 const taskView=await json(await request(`tasks/${task}`)),nativeTask=taskView.task;assert.ok(taskView.history.some((entry:any)=>entry.actorName==='HubSpot 12345 (HubSpot import)'));assert.equal(nativeTask.title,'Synthetic connected task');assert.equal(nativeTask.recordId,deal);assert.equal(nativeTask.priority,'high');assert.equal(nativeTask.ownerId,null);assert.equal((await json(await request('tasks?view=all&owner=all'))).tasks.filter((t:any)=>t.id===task).length,1);
 const again=await collect(),replay=await json(await request(`imports/hubspot/pulls/${again.id}/review`,'POST',options));await finish(wrapper,replay);assert.equal((await json(await request(`records/opportunity/${deal}`))).timeline.length,dealRead.timeline.length);await finish(wrapper,replay,'undo');
 assert.equal((await json(await request('settings'))).operators.length,beforeOperators+3,'Import does not invite users');
 edge.revoked(true);const revokedReply=await request(`imports/${dry.id}/apply`,'POST',{fingerprint:dry.fingerprint,confirmed:true});assert.equal(revokedReply.status,409);assert.ok(!(await revokedReply.text()).includes(token));assert.equal((await json(await request('imports/hubspot/connection'))).state,'unresolved-setup');assert.equal((await json(await request(`records/opportunity/${deal}`))).timeline.length,dealRead.timeline.length);edge.revoked(false);await json(await request('imports/hubspot/connection','POST',{token}));
 await json(await request(`tasks/${task}`,'PUT',{title:'Native task edit kept',recordType:nativeTask.recordType,recordId:nativeTask.recordId,ownerId:nativeTask.ownerId,dueAt:nativeTask.dueAt,priority:nativeTask.priority,type:nativeTask.type,notes:'Native task notes',recurrence:'none',timezone:nativeTask.timezone,reminderMinutes:null,revision:nativeTask.revision,status:'open'}));
 await json(await request(`records/contact/${person}`,'PUT',{name:'Native edit kept',contactability:'do_not_contact'}));await finish(wrapper,dry,'undo');assert.equal((await json(await request(`records/contact/${person}`))).record.name,'Native edit kept');assert.equal((await json(await request(`records/contact/${person}`))).record.contactability,'do_not_contact');assert.equal((await json(await request(`tasks/${task}`))).task.title,'Native task edit kept');assert.equal((await request(`tasks/${nativeId(namespace,'task','t2')}`)).status,404);
 await json(await request(`records/contact/${person}`,'DELETE',{confirmed:true}));assert.equal((await f.db.prepare('SELECT count(*) n FROM crm_import_hubspot_pages').first<any>()).n,0);assert.ok(!(await importCopies(f.db)).includes(mailbox('synthetic-orbit-api')));const withdrawn=await json(await request(`imports/${dry.id}`));assert.equal(withdrawn.sourceWithdrawn,true);assert.equal(withdrawn.hubspot,null);assert.equal((await request(`imports/${dry.id}/apply`,'POST',{fingerprint:dry.fingerprint,confirmed:true})).status,409);
 await json(await request('imports/hubspot/disconnect','POST'));assert.equal((await json(await request('imports/hubspot/connection'))).state,'unresolved-setup');assert.equal((await f.db.prepare('SELECT count(*) n FROM crm_import_hubspot_pages').first<any>()).n,0);
 await hubspotRestoreFlow({security,fetcher:edge.fetcher});
 await f.db.prepare('UPDATE operators SET setup_owner=0 WHERE id=?').bind(f.actor).run();
}

/** Small connected imports exercise privacy before and after conflict-preserving undo. */
export async function hubspotRegressionFlow(f:any,sequence:'before-undo'|'edited-undo'|'textless-call'){
 const edge=hubspotEdge(),address=mailbox(`synthetic-orbit-${sequence}`),namespace='orbit:hubspot:HubSpot 12345';
 for(const kind of Object.keys(edge.objects))edge.objects[kind]=[];
 edge.objects.contacts=[{id:'p1',properties:{firstname:'Synthetic private person',email:address}}];
 if(sequence==='textless-call')edge.objects.calls=[{id:'a1',properties:{hs_timestamp:'2026-09-01T13:00:00Z',hs_call_duration:'120000',hs_call_direction:'INBOUND',hs_call_status:'COMPLETED'}}];
 else edge.objects.tasks=[{id:'t1',properties:{hs_task_subject:'Synthetic private task',hs_task_body:sequence==='before-undo'?'Follow up internally':`Follow up with ${address.toUpperCase()}.`,hs_timestamp:'2026-09-02T12:00:00Z',hs_task_status:'NOT_STARTED'}},...sequence==='before-undo'?[{id:'t2',properties:{hs_task_subject:'Mailbox-bearing private task',hs_task_body:`Follow up with ${address}.`,hs_timestamp:'2026-09-03T12:00:00Z',hs_task_status:'NOT_STARTED'}}]:[]];
 const security=createSourceSecurity({ORBIT_ENCRYPTION_KEY:'31'.repeat(32)})!,session=await createDependencies(f.db).auth.createSession(f.actor),app=createApp({database:f.db,sourceSecurity:security,captureFetch:edge.fetcher,assets:{fetch:async()=>new Response(null,{status:404})}});
 const request=(path:string,method='GET',body?:unknown)=>app.request(`https://orbit.test/api/v1/${path}`,{method,headers:{cookie:`__Host-orbit_session=${session.token}`,Origin:'https://orbit.test','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
 await json(await request('imports/hubspot/connection','POST',{token:'synthetic-orbit-fix1'}));
 let pull=await json(await request('imports/hubspot/pulls','POST'));
 for(let i=0;i<100&&pull.state==='pulling';i++)pull=await json(await request(`imports/hubspot/pulls/${pull.id}/next`,'POST'));
 assert.equal(pull.state,'reviewable');
 const dry=await json(await request(`imports/hubspot/pulls/${pull.id}/review`,'POST',{owners:{},stages:{},contactability:'confirmed_contactable'}));
 assert.equal(dry.counts.rejected,0,`${sequence}: ${JSON.stringify(dry.rows)}`);
 await finish({request},dry);
 const person=nativeId(namespace,'contact','p1'),task=nativeId(namespace,'task','t1');
 if(sequence==='textless-call'){
  const detail=await json(await request(`records/contact/${person}`)),entry=detail.timeline.find((entry:any)=>entry.kind==='manual.call');
  assert.ok(entry,'A call without descriptive text imports as a native call entry');
  const payload=JSON.parse(entry.payload_json);assert.equal(payload.durationMinutes,2);assert.match(payload.text,/call/i);assert.match(payload.text,/inbound/i);
  await finish({request},dry,'undo');assert.equal((await request(`records/contact/${person}`)).status,404);await f.db.prepare('UPDATE operators SET setup_owner=0 WHERE id=?').bind(f.actor).run();return;
 }
 const imported=await json(await request(`tasks/${task}`));if(sequence==='edited-undo')assert.ok(imported.task.notes.toLowerCase().includes(address));
 if(sequence==='edited-undo'){
  const value=imported.task;
  await json(await request(`tasks/${task}`,'PUT',{title:'Native task edit kept',recordType:value.recordType,recordId:value.recordId,ownerId:value.ownerId,dueAt:value.dueAt,priority:value.priority,type:value.type,notes:'Native task notes',recurrence:'none',timezone:value.timezone,reminderMinutes:null,revision:value.revision,status:'open'}));
  await json(await request(`records/contact/${person}`,'PUT',{name:'Native person edit kept',contactability:'do_not_contact'}));
  await finish({request},dry,'undo');
  const retained=await json(await request(`tasks/${task}`));assert.equal(retained.task.title,'Native task edit kept');assert.equal(retained.task.notes,'Native task notes');
 }
 await json(await request(`records/contact/${person}`,'DELETE',{confirmed:true}));
 assert.equal((await request(`records/contact/${person}`)).status,404);
 const tasks=await json(await request('tasks?view=all&owner=all'));assert.ok(!tasks.tasks.some((entry:any)=>entry.recordId===person));
 assert.ok(!(await importCopies(f.db)).toLowerCase().includes(address),`${sequence}: no decoded import copy retains the erased mailbox`);
 if(sequence==='before-undo'){
  // Page custody starts before a mapped review. Even a new ID on a fresh
  // pull cannot put this person's raw provider page back in D1.
  edge.objects.contacts=[{id:'changed-id',properties:{firstname:'Private',email:address.toUpperCase()}}];
  let next=await json(await request('imports/hubspot/pulls','POST')),refused=false;
  for(let i=0;i<100&&next.state==='pulling';i++){
   const response=await request(`imports/hubspot/pulls/${next.id}/next`,'POST');
   if(response.status===409){
    assert.match(await response.text(),/1 source row.*prior erasure/);
    refused=true;break;
   }
   next=await json(response);
  }
  assert.equal(refused,true);
 }
 const tables=(await f.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT GLOB '_cf_*'").all<{name:string}>()).results;
 for(const {name} of tables){assert.match(name,/^[a-zA-Z_][a-zA-Z0-9_]*$/);assert.ok(!JSON.stringify((await f.db.prepare(`SELECT * FROM "${name}"`).all()).results).toLowerCase().includes(address),`${sequence}: ${name} retains the erased mailbox`);}
 await finish({request},dry,'undo');assert.equal((await request(`records/contact/${person}`)).status,404,'Undo after erasure cannot resurrect the contact');
}
