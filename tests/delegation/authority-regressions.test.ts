import {proveApiCredentials} from '../support/api-credentials-proof';
import {createApp} from '../support/app';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {isolatedDatabase} from '../support/isolated-database';
import {authorityFixture} from './authority-fixture';
import {snapshot} from '../../src/core/features/delegation/evidence';
import {WorkbenchRepository} from '../../src/core/features/workbench/repository';
import {writeHandoff} from '../../src/core/features/delegation/effects';
import {bearer} from '../../src/core/features/delegation/authority';

const target='opportunities/opp/handoffs/task';
async function effect(db:D1Database,key:string){const s=await snapshot(db,target,true);return {operationKey:key,operation:'orbit.handoff.upsert' as const,target,expectedRevision:s.revision,expectedAudienceRevision:s.audience.audienceRevision,content:{title:'Follow up internally',description:'Arrange customer onboarding',assigneeId:'peer',dueAt:'2026-10-10T00:00:00.000Z',status:'open' as const}};}
test('API-002 native credential lifecycle and delegation D1 reject ambient cookies, scope escalation, expiration, disable and revocation on every read and write',async()=>{
 const fixture=await isolatedDatabase(),db=fixture.db;
 try{
  const f=await authorityFixture(db);await proveApiCredentials(db,'owner',f.cookie,'stage');const g=await f.grant(),read=await f.grant('crm.evidence.read');
  const readState=async()=>Object.fromEntries(await Promise.all(['opportunities','contacts','opportunity_contacts','handoff_tasks','handoff_contacts','timeline_entries','drafts','outbound_messages','delegation_receipts'].map(async table=>[table,(await db.prepare(`SELECT * FROM ${table}`).all()).results.map(row=>JSON.stringify(row)).sort()])));
  const beforeReads=await readState();
  assert.deepEqual(await db.prepare("SELECT id,name FROM contacts WHERE id='contact'").first(),{id:'contact',name:'Customer'},'The unselected contact exists');
  const selected=await g.request('/evidence?target=opportunities/opp');
  assert.equal(selected.status,200);
  const evidence=await selected.json();
  assert.equal(evidence.target,'opportunities/opp');assert.equal(evidence.title,'Onboarding');
  assert.equal(await db.prepare("SELECT contact_id FROM opportunity_contacts WHERE opportunity_id='opp'").first('contact_id'),'contact');
  assert.deepEqual(JSON.parse(evidence.text).contacts,[],'The linked contact was not selected');
  const unselected=await g.request('/evidence?target=contacts/contact');
  assert.equal(unselected.status,404,'Selecting an opportunity grants no independent read of its unselected contact');
  assert.equal((await unselected.json()).error.code,'NOT_FOUND');
  const records=await g.request('/records');assert.equal(records.status,200);
  const items=(await records.json()).items as {target:string;kind:string;name:string}[];
  assert.ok(items.some(item=>item.target==='opportunities/opp'&&item.name==='Onboarding'));
  assert.ok(!items.some(item=>item.target==='contacts/contact'),'The populated unselected contact is absent from delegated records');
  assert.deepEqual(await readState(),beforeReads,'Allowed and refused reads leave records, history and write effects unchanged');
  const publicApp=createApp({database:db,assets:{fetch:async()=>new Response(null,{status:404})}});
  assert.equal((await publicApp.request('https://orbit.test/delegation/clients',{method:'POST',headers:{Cookie:f.cookie,Origin:'https://orbit.test'},body:new URLSearchParams({id:'synthetic-orbit-1',redirect_uri:'https://orbit.test/delegation/callback'})})).status,303);
  const connect=(kind:string)=>publicApp.request('https://orbit.test/delegation/connect?'+new URLSearchParams({client:'synthetic-orbit-1',kind}),{headers:{Cookie:f.cookie}});
  for(const kind of ['opportunities','contacts','companies'])assert.equal((await connect(kind)).status,200,kind);
  const inherited=['constructor','toString','__proto__','hasOwnProperty','valueOf'],refusals=[];
  for(const kind of inherited){
   const response=await connect(kind),body=await response.text();
   assert.equal(response.headers.get('Cache-Control'),'no-store',kind);
   assert.doesNotMatch(body,/\bbinding\b|\bstack\b|D1_ERROR|SQLITE|\[native code\]|\b(?:Type|Reference|Syntax)Error\b|\bat\s+\S+\s+\(/i,kind);
   assert.equal(JSON.parse(body).error.code,'INVALID_REQUEST',kind);
   refusals.push(response.status);
  }
  assert.deepEqual(refusals,inherited.map(()=>400),'Inherited record kinds take the normal invalid request path');
  assert.equal((await publicApp.request('https://orbit.test/api/rest/v1/deals',{headers:{Authorization:'Bearer '+g.token,Cookie:f.cookie}})).status,401,'A real delegation grant and owner cookie cannot authenticate as an API credential');
  assert.equal((await publicApp.request('https://orbit.test/api/rest/v1/deals',{headers:{'X-Slack-User':'owner',Cookie:f.cookie}})).status,401,'A Slack identity mapping supplies no API credential');
  assert.equal((await f.api.request('https://orbit.test/identity',{headers:{Cookie:f.cookie}})).status,401);
  assert.equal((await read.request('/effects',await effect(db,'read-only'))).status,403);
  assert.equal((await g.request('/check?target='+target)).status,200);
  assert.equal((await g.request('/audience?operation=orbit.handoff.upsert&target='+target)).status,200);
  assert.equal((await g.request('/audience?operation=outreach.send&target='+target)).status,422);
  assert.equal((await f.form('/authorize',{account_id:'other'})).status,400);
  assert.equal((await g.request('/effects',await effect(db,'committed'))).status,200);
  for(const mode of ['expired','revoked','disabled']){
   const h=await f.grant();
   if(mode==='expired')await db.prepare("UPDATE delegation_grants SET expires_at='2000-01-01' WHERE id=?").bind(h.id).run();
   if(mode==='revoked')assert.equal((await f.form('/grants/'+h.id+'/revoke',{})).status,303);
   if(mode==='disabled')assert.equal((await f.form('/clients/slate/disable',{})).status,303);
   for(const path of ['/identity','/check?target='+target,'/evidence?target='+target,'/audience?target='+target,'/effects/committed'])assert.equal((await h.request(path)).status,401,mode+' '+path);
   assert.equal((await h.request('/effects',await effect(db,mode))).status,401);
  }
 }finally{await fixture.dispose();}
});
test('delegation D1 transaction rolls back task, timeline, provenance and receipt together; concurrent exact replay has one effect',async()=>{
 const fixture=await isolatedDatabase(),db=fixture.db;
 try{
  const f=await authorityFixture(db),g=await f.grant();
  const input=await effect(db,'atomic'),grant=await bearer(db,new Request('https://orbit.test/api/delegation/v1/identity',{headers:{Authorization:'Bearer '+g.token}}));
  await db.exec("CREATE TRIGGER fail_receipt BEFORE INSERT ON delegation_receipts BEGIN SELECT RAISE(ABORT,'receipt failure'); END;");
  await assert.rejects(writeHandoff(db,input,{grant,actor:'owner'}),/receipt failure/);
  for(const table of ['handoff_tasks','handoff_contacts','delegation_receipts','delegation_guards'])assert.equal((await db.prepare(`SELECT count(*) n FROM ${table}`).first<{n:number}>())!.n,0,table);
  assert.equal((await db.prepare("SELECT count(*) n FROM timeline_entries WHERE source='orbit-handoff'").first<{n:number}>())!.n,0);
  await db.exec('DROP TRIGGER fail_receipt');
  const responses=await Promise.all([g.request('/effects',input),g.request('/effects',input)]);
  assert.deepEqual(responses.map(r=>r.status),[200,200]);
  const replayRevision=(await responses[0].clone().json()).receipt.afterRevision;
  for(const table of ['handoff_tasks','handoff_contacts','delegation_receipts'])assert.equal((await db.prepare(`SELECT count(*) n FROM ${table}`).first<{n:number}>())!.n,1,table);
  assert.equal((await db.prepare("SELECT count(*) n FROM timeline_entries WHERE source='orbit-handoff'").first<{n:number}>())!.n,1);
  assert.equal((await g.request('/effects',{...input,content:{...input.content,title:'Changed'}})).status,409);
  for(const status of ['completed','cancelled','open']){
   const update={...await effect(db,'native-'+status),content:{...input.content,title:'Native '+status,assigneeId:status==='cancelled'?null:'owner',dueAt:status==='completed'?null:'2026-10-11T00:00:00.000Z',status}};
   const r=await f.native.request('https://orbit.test/handoffs',{method:'POST',headers:{Cookie:f.cookie,Origin:'https://orbit.test','Content-Type':'application/json'},body:JSON.stringify(update)});assert.equal(r.status,200,await r.text());
   const recovered=await(await g.request('/effects/atomic')).json();assert.equal(recovered.receipt.afterRevision,replayRevision);assert.deepEqual(recovered.observed.content,update.content);
  }
  await followUpQueue(fixture);
  assert.equal((await fixture.db.prepare('SELECT count(*) n FROM outbound_messages').first<{n:number}>())!.n,0);
 }finally{await fixture.dispose();}
});

// OPP-007: the seller dates the reviewed task, then returns to several identical follow-ups.
async function followUpQueue(fixture:Awaited<ReturnType<typeof isolatedDatabase>>) {
 const workbench=()=>new WorkbenchRepository(fixture.db);
 const reply=async(eventId:string)=>(await workbench().recordEvent('opp',{eventId,type:'email.replied',subject:'Can we renew?',occurredAt:new Date().toISOString()},'owner')).id;
 const queue=async()=>{
  const deal=(await workbench().inventory()).opportunities.find(row=>row.id==='opp')!;
  return [deal.queueState,deal.queueReason,deal.nextDueAt];
 };
 const due=new Date(Date.now()+2*86400000).toISOString(),later=new Date(Date.now()+4*86400000).toISOString();
 const waiting=['next','Waiting for: Check renewal',due];
 const save=async(id:string,dueAt:string|null,status:'open'|'completed'|'cancelled'='open',title='Check renewal',signal?:string)=>{
  const target='opportunities/opp/handoffs/'+id, current=await snapshot(fixture.db,target,true);
  return writeHandoff(fixture.db,{operation:'orbit.handoff.upsert',operationKey:crypto.randomUUID(),target,
   expectedRevision:current.revision,expectedAudienceRevision:current.audience.audienceRevision,
   content:{title,description:'',assigneeId:'owner',dueAt,status,...(signal?{evidence:[signal]}:{})}},{actor:'owner'});
 };
 const first=await reply('renewal');
 // Recreate the earlier timeline format. Only the dated write at the deal's
 // update time can establish ownership, even with another matching title.
 const legacy=await save('task',later,'open','Check renewal',first);
 await fixture.db.prepare("UPDATE timeline_entries SET payload_json=json_remove(payload_json,'$.queue') WHERE id=?").bind(legacy.receipt.id).run();
 await save('second',due,'open','Check renewal',first);
 await save('second',due,'completed');
 assert.deepEqual(await queue(),['next','Waiting for: Check renewal',later]);
 await save('task',due);
 assert.deepEqual(await queue(),waiting);
 await save('second',due,'open','Check renewal',first);
 await save('third',due,'open','Check renewal',first);
 await fixture.close();
 await fixture.reopen();
 assert.deepEqual(await queue(),waiting);
 await save('second',later);
 assert.deepEqual(await queue(),waiting);
 await save('second',later,'completed');
 assert.deepEqual(await queue(),waiting);
 await save('third',due,'cancelled');
 assert.deepEqual(await queue(),waiting);

 const transitions=()=>fixture.db.prepare("SELECT COUNT(*) FROM timeline_entries WHERE source='orbit-handoff' AND json_type(payload_json,'$.queue')='object'").first<number>('COUNT(*)');
 assert.equal(await transitions(),1);
 const before=await snapshot(fixture.db,target);
 await fixture.db.exec("CREATE TRIGGER fail_queue BEFORE UPDATE OF queue_state ON opportunities BEGIN SELECT RAISE(ABORT,'queue failure'); END;");
 await assert.rejects(save('task',later,'open','Review terms'),/queue failure/);
 await fixture.db.exec('DROP TRIGGER fail_queue');
 assert.equal((await snapshot(fixture.db,target)).revision,before.revision);
 assert.equal(await transitions(),1,'the failed reschedule left no queue transition');
 assert.deepEqual(await queue(),waiting);
 const moved=await save('task',later,'open','Review terms');
 assert.equal(moved.receipt.afterRevision,(await snapshot(fixture.db,target)).revision);
 assert.deepEqual(await queue(),['next','Waiting for: Review terms',later]);
 await save('task',later,'completed','Review terms');
 assert.deepEqual(await queue(),['now','Done: Review terms',null]);

 const renewed=await reply('renewed');
 await save('task',due,'open','Check renewal',renewed);
 assert.deepEqual(await queue(),waiting);
 const next=await reply('terms');
 assert.deepEqual(await queue(),['now','Customer reply',null]);
 await save('task',due,'open','Check renewal',renewed);
 assert.deepEqual(await queue(),['now','Customer reply',null]);
 await save('second',due,'open','Check renewal',next);
 await save('task',due,'cancelled');
 assert.deepEqual(await queue(),waiting,'the latest wait belongs to the second task');
 await save('second',due,'cancelled');
 assert.deepEqual(await queue(),['now','Dropped: Check renewal',null]);

 // Two old entries with the same timestamp and deadline cannot identify the owner.
 const last=await reply('return');
 const a=await save('task',due,'open','Check renewal',last);
 const b=await save('second',due,'open','Check renewal',last);
 await fixture.db.prepare("UPDATE timeline_entries SET payload_json=json_remove(payload_json,'$.queue') WHERE source='orbit-handoff'").run();
 await fixture.db.prepare('UPDATE timeline_entries SET recorded_at=? WHERE id=?').bind(a.receipt.committedAt,b.receipt.id).run();
 await save('second',later);
 assert.deepEqual(await queue(),waiting);
}

test('delegation D1 authority changing after snapshot refuses every durable effect',async()=>{
 const fixture=await isolatedDatabase(),db=fixture.db;
 try{
  const f=await authorityFixture(db),g=await f.grant(),grant=await bearer(db,new Request('https://orbit.test/api/delegation/v1/identity',{headers:{Authorization:'Bearer '+g.token}})),input=await effect(db,'revoked-in-dispatch');
  const wrapped={prepare:db.prepare.bind(db),async batch(statements:D1PreparedStatement[]){await db.prepare('UPDATE delegation_grants SET revoked_at=? WHERE id=?').bind(new Date().toISOString(),g.id).run();return db.batch(statements);}} as D1Database;
  await assert.rejects(writeHandoff(wrapped,input,{grant,actor:'owner'}),/REVISION_CONFLICT/);
  for(const table of ['handoff_tasks','handoff_contacts','delegation_receipts','delegation_guards'])assert.equal((await db.prepare(`SELECT count(*) n FROM ${table}`).first<{n:number}>())!.n,0,table);
  assert.equal((await g.request('/effects/revoked-in-dispatch')).status,401);
 }finally{await fixture.dispose();}
});
