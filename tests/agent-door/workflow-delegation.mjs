// After build:app, run with tsx. Only bulk nonmatches are inserted offline.
import assert from 'node:assert/strict';
import {workflowLab} from './workflow-lab.mjs';

const {worker,base,native,call,scopes,keyed,done,history,read,runs,active,draft,finish,activate,pause,contact}=await workflowLab();
try{
 await worker.adopt();
 const {id}=await contact('Operations');
 const saved=await draft('Operations');
 assert.equal((await call('drafts',{},'workflows:read workflows:write records:read')).status,403);
 assert.equal((await call('drafts',{},'workflows:preview')).code,'insufficient_scope');
 const inventory=await done('drafts',{});
 assert.deepEqual(inventory,{drafts:[{...saved,name:'Lab Operations'}],next_offset:null});
 const target={id:inventory.drafts[0].id,version:inventory.drafts[0].version},start=keyed(target);
 await worker.restart(async db=>{
  const at=new Date().toISOString();
  for(let i=0;i<3;i++)await db.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<900)
   INSERT INTO contacts(id,name,contactability,created_at,updated_at)
   SELECT printf('%026d',?+i),'Synthetic '||i,'do_not_contact',?,? FROM n`).bind(i*900,at,at).run();
  assert.equal(await db.prepare('SELECT count(*) n FROM contacts WHERE id<?').bind(id).first('n'),2700);
 });
 assert.equal((await call('preview',keyed({...target,expected_revision:1}))).code,'revision_conflict');
 const stale=await done('preview',keyed(target));
 assert.ok(stale.continuation);
 await native('/api/v1/records/contact/'+'1'.padStart(26,'0'),{name:'Synthetic revised nonmatch'},'PUT');
 assert.equal((await call('preview',keyed({...target,continuation:stale.continuation}))).code,'revision_conflict');
 const first=await done('preview',start);
 assert.ok(first.continuation);
 assert.deepEqual(await done('preview',start),first);
 assert.equal((await call('preview',start,'workflows:read workflows:write records:read')).status,403);
 assert.equal((await call('preview',start,'workflows:preview')).code,'insufficient_scope');
 assert.equal((await call('activate',keyed({...target,preview_id:first.continuation}))).code,'revision_conflict');
 assert.equal((await call('recheck',{...target,preview_id:first.continuation})).code,'revision_conflict');
 const resume=keyed({...target,continuation:first.continuation});
 assert.equal((await call('preview',resume,scopes.preview,{consent:'another-grant'})).code,'revision_conflict');
 assert.equal((await worker.native(base+'/'+target.id+'/preview',{continuation:first.continuation})).status,409);
 const review=await finish(target,first);
 assert.equal((await call('preview',resume)).code,'revision_conflict');
 assert.equal((await worker.native(base+'/'+target.id+'/activate',{previewId:review.previewId})).status,409);
 assert.equal(review.id,target.id);
 assert.deepEqual(review.definition.actions,[{kind:'set',field:'timezone',value:'UTC'}]);
 assert.deepEqual(review.counts,{records:1,historical:0,changes:1,approvals:0,effects:0});
 assert.deepEqual(review.records[0].changes,[{recordId:id,field:'timezone',before:'Europe/Paris',after:'UTC',needsApproval:false}]);
 const args=activate(target,review);
 // A bounded read cannot certify a partial rescan or disturb the original
 // paged preview. Its original activation must still work below.
 assert.equal((await call('recheck',{...target,preview_id:review.previewId})).code,'revision_conflict');
 assert.equal((await call('activate',args,'workflows:read workflows:write records:read records:write')).status,403);
 assert.equal((await call('activate',args,'workflows:activate records:read')).code,'insufficient_scope');
 for(const claims of [{consent:'another-grant'},{act:{sub:'other-agent',name:'Lab second manager'}},{client_id:'other-client'}]){
  assert.equal((await call('activate',args,scopes.activate,claims)).code,'revision_conflict');
 }
 assert.equal((await call('preview',start,scopes.preview,{consent:'another-grant'})).data,undefined);
 assert.equal((await call('activate',keyed({...args,expected_revision:1}))).code,'revision_conflict');
 const live=await call('activate',args);
 assert.equal(live.data?.activated,true,live.code);
 assert.deepEqual(live.meta['com.runeditrun/decision'].classes.map(({class:cls,facts})=>[cls,facts]),[['live',{service:'workflows',measure:1}]]);
 assert.deepEqual(await done('activate',args),live.data);
 assert.equal((await active(target.id)).version,2);
 assert.deepEqual((await done('drafts',{})).drafts,[]);
 assert.equal((await call('activate',keyed(args))).code,'revision_conflict');
 assert.equal((await call('preview',keyed(target))).code,'revision_conflict');
 assert.equal((await call('activate',args,scopes.activate,{consent:'different'})).data,undefined);
 assert.equal((await call('activate',{...args,version:1})).code,'idempotency_conflict');
 await worker.tick();
 assert.equal((await read(id)).timezone,'Europe/Paris');
 await worker.restart(async db=>{
  assert.equal(await db.prepare("SELECT count(*) n FROM workflow_events WHERE kind='schedule'").first('n'),0);
  const cursor=await db.prepare(`SELECT json_extract(preview_json,'$.scheduleAfter') AS cursor
   FROM workflow_versions WHERE workflow_id=? AND version=?`).bind(target.id,target.version).first('cursor');
  assert.ok(cursor && cursor<id,'Cron retained its position before the only match');
 });
 await worker.tick();
 assert.deepEqual(await history(id),[]);
 await worker.tick();
 assert.equal((await history(id)).length,1);
 // Scan the entire book again, including the same matching contact.
 for(let i=0;i<3;i++)await worker.tick();
 assert.equal((await read(id)).timezone,'UTC');
 assert.equal((await history(id)).length,1);
 assert.deepEqual((await runs(target.id)).map(r=>r.status),['completed']);
 const stop=pause(target,live.data);
 assert.equal((await call('pause',stop,scopes.activate)).status,403);
 assert.equal((await call('pause',stop,scopes.pause,{consent:'different'})).code,'revision_conflict');
 assert.equal((await call('pause',keyed({...stop,activation_id:'stale'}))).code,'revision_conflict');
 assert.equal((await active(target.id)).version,2);
 assert.equal((await done('pause',stop)).paused,true);
 assert.deepEqual(await done('pause',stop),{paused:true});
 assert.equal(await active(target.id),undefined);
 const undo=base+'/runs/'+(await runs(target.id))[0].id+'/undo';
 await worker.restart(async db=>{
  assert.equal(await db.prepare("SELECT count(*) n FROM workflow_events WHERE kind='schedule'").first('n'),1);
  assert.equal(await db.prepare('SELECT count(*) n FROM workflow_record_writes').first('n'),1);
 });
 assert.equal((await read(id)).timezone,'UTC');
 const undone=await native(undo,{});
 assert.equal(undone.results[0].undone,true);
 assert.deepEqual(await native(undo,{}),undone);
 await worker.tick();
 assert.equal((await read(id)).timezone,'Europe/Paris');
 await worker.restart(async db=>{
  assert.equal(await db.prepare("SELECT count(*) n FROM workflow_record_writes WHERE undone_at IS NOT NULL").first('n'),1);
  assert.equal(await db.prepare("SELECT count(*) n FROM workflow_record_writes WHERE id LIKE '%:undo'").first('n'),1);
  const audit=await db.prepare("SELECT details_json FROM audit_entries WHERE id=? AND action='workflow.activated'").bind(live.data.activation_id).first('details_json');
  assert.equal(JSON.parse(audit).preparedBy.agent.id,'forms-agent');
  const timeline=await db.prepare("SELECT actor_type,payload_json FROM timeline_entries WHERE kind='workflow.record_changed' AND json_extract(payload_json,'$.undoOf') IS NULL").first();
  assert.equal(timeline.actor_type,'agent');
  assert.deepEqual(JSON.parse(timeline.payload_json).preparedBy,JSON.parse(audit).preparedBy);
  for(const table of ['sales_tasks','notifications','outbound_messages','record_mail_outbound_messages','orbit_agent_write_context'])
   assert.equal(await db.prepare('SELECT count(*) n FROM '+table).first('n'),0,table);
 });
 assert.equal((await read(id)).timezone,'Europe/Paris');
 assert.deepEqual((await runs(target.id)).map(r=>r.status),['undone']);
 console.log('PASS signed manager preview, live activation, 2,700 earlier candidates, restart, replay, pause and retained-store undo');
}finally{await worker.dispose();}
