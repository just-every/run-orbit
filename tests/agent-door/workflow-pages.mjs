// AUTO-001/003/004/005. Run with tsx after build:app. Only volume, ties
// and unavailable evidence are arranged offline in the disposable D1.
import assert from 'node:assert/strict';
import {autonomousPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {formsWorker} from '../support/forms-worker.ts';

// The single-contact diagnostic concentrates all activity receipts on
// the contact erased at the end, exercising the separate native erasure ceiling.
const concentrate=process.argv.includes('--single-contact');
const worker=await formsWorker();
const base='/api/workflows',contacts='/api/v1/records/contact';
async function native(path,body,method){
 const response=await worker.native(path,body,method);
 const result=await response.json();
 assert.equal(response.status,path===contacts&&body?201:200,path+' '+result.error);
 return result;
}
const read=id=>native(contacts+'/'+id).then(data=>data.record);
const processRuns=()=>native(base+'/process',{});
const history=id=>native(base+'/records/contact/'+id+'/history').then(data=>data.history);
const list=()=>worker.call('orbit.workflows.list',{},'workflows:read');
const save=args=>worker.call('orbit.workflows.save_draft',args,'workflows:write');
const preview=(id,body={})=>native(base+'/'+id+'/preview',body);
const activate=(id,previewId)=>native(base+'/'+id+'/activate',{previewId});
const pause=id=>native(base+'/'+id+'/pause',{});
const change={kind:'set',field:'phone',value:'Private result'};
function rule(kind,value,extras={}){
 return {trigger:{kind,recordType:'contact',...(kind==='schedule'?{staleDays:0}:{})},
  conditions:[{field:'job_title',operator:'equals',value}],actions:[change],writeLimitPerHour:1,...extras};
}
async function draft(name,definition){
 const {workflow}=await native(base,{name,definition});
 const args={id:workflow.id,expected_revision:1,source_version:1,idempotency_key:crypto.randomUUID(),name,definition};
 const saved=await save(args);
 assert.equal(saved.data?.workflow.version,2,saved.code);
 assert.equal(saved.data.workflow.status,'draft');
 assert.deepEqual((await save(args)).data,saved.data);
 assert.equal((await save({...args,idempotency_key:crypto.randomUUID()})).code,'revision_conflict');
 assert.equal((await worker.call('orbit.workflows.save_draft',args,'records:read')).status,403);
 assert.equal((await list()).data.workflows.some(w=>w.id===workflow.id),false);
 return args;
}
async function complete(id,result=undefined){
 result??=await preview(id);
 for(let page=0;result.continuation;page++){
  assert.ok(page<30,'scan must make progress');
  assert.equal(result.previewId,undefined);
  assert.equal(result.complete,false);
  result=await preview(id,{continuation:result.continuation});
 }
 assert.ok(result.previewId);
 assert.equal(result.version,2);
 assert.equal(result.complete,true);
 return result;
}

try{
 await worker.adopt();
 const {id:target}=await native(contacts,{name:'Synthetic last',job_title:'Past',phone:'Original'});
 const {id:filler}=await native(contacts,{name:'Synthetic filler'});
 await native(contacts+'/'+target,{name:'Synthetic last',job_title:'Only',phone:'Current'},'PUT');
 const past=await draft('Synthetic history',rule('record_created','Past',{
  actions:[change,{kind:'copy',sourceField:'job_title',field:'name'}]
 }));
 const scheduled=await draft('Synthetic review',rule('schedule','Only'));
 const at=new Date().toISOString();
 const series='WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<1120)';
 await worker.restart(async db=>{
  // More than a thousand *newer* events on one other contact, all tied.
  await db.prepare(series+` INSERT INTO workflow_events
   SELECT 'tie-'||i,'record_created','contact',?,?,'Synthetic insert','[]' FROM n`).bind(filler,at).run();
 });
 const dry=await complete(past.id);
 assert.equal(dry.records.length,0);
 assert.equal(dry.historical.length,1);
 assert.equal(dry.historical[0].recordId,target);
 assert.deepEqual(dry.historical[0].changes,[
  {recordId:target,field:'phone',before:'Original',after:'Private result',needsApproval:false},
  {recordId:target,field:'name',before:'Synthetic last',after:'Past',needsApproval:false}
 ]);
 assert.equal(dry.historyCoverage.complete,false);
 assert.equal(dry.historyCoverage.through,dry.asOf);
 assert.equal(Date.parse(dry.asOf)-Date.parse(dry.historyCoverage.from),30*86400000);
 await activate(past.id,dry.previewId);
 // Arrange a clock tie on either side of activation. The old event must
 // not even queue a run. A newly inserted contact at that time still qualifies.
 const boundary=(await list()).data.workflows.find(w=>w.id===past.id).activatedAt;
 const later='10000000000000000000005001';
 await worker.restart(async db=>{
  await db.prepare('UPDATE workflow_journal_metadata SET recorded_from=? WHERE id=1')
   .bind(new Date(Date.now()-31*86400000).toISOString()).run();
  const adjusted=await db.prepare('UPDATE workflow_events SET occurred_at=? WHERE id=?')
   .bind(boundary,dry.historical[0].eventId).run();
  assert.equal(adjusted.meta.changes,1);
  await db.prepare(`INSERT INTO contacts(id,name,job_title,contactability,created_at,updated_at)
   VALUES(?,'Synthetic clock tie','Past','do_not_contact',?,?)`).bind(later,boundary,boundary).run();
 });
 await processRuns();
 assert.deepEqual(await history(target),[]);
 assert.deepEqual((await native(base)).runs.filter(r=>r.workflowId===past.id).map(r=>r.recordId),[later]);
 assert.equal((await read(later)).phone,'Private result');
 await pause(past.id);
 console.log('PASS one historical snapshot after 1,120 newer events, no history replay');

 const retained=await complete(past.id);
 assert.equal(retained.historyCoverage.complete,true);
 assert.deepEqual(retained.historical.map(row=>row.recordId).sort(),[later,target].sort());
 await worker.restart(async db=>{
  // A retained event with no snapshot. The live record appears later, so
  // it cannot reconstruct what the journal would have seen at event time.
  await db.prepare(`INSERT INTO workflow_events VALUES
   ('no-snapshot','record_created','contact',printf('%026d',7),?,'Unavailable snapshot','[]')`).bind(at).run();
  await db.prepare(series+` INSERT INTO contacts(id,name,contactability,created_at,updated_at)
   SELECT printf('%026d',i),'Synthetic '||i,'do_not_contact',?,? FROM n`).bind(at,at).run();
  assert.equal(await db.prepare('SELECT count(*) n FROM contacts WHERE id<? AND job_title IS NULL').bind(target).first('n'),1120);
 });
 const gap=await complete(past.id);
 assert.equal(gap.historyCoverage.recordedFrom,retained.historyCoverage.recordedFrom);
 assert.equal(gap.historyCoverage.complete,false);
 assert.deepEqual(gap.historical,retained.historical);
 console.log('PASS complete journal distinguished from missing snapshot with the same retained matches');

 const first=await complete(scheduled.id);
 assert.deepEqual(first.counts,{records:1,historical:0,changes:1,approvals:0,effects:0});
 assert.deepEqual(first.records.map(r=>r.recordId),[target]);
 assert.equal(first.records[0].changes[0].before,'Current');
 await native(contacts+'/'+target,{name:'Synthetic last',job_title:'Only',phone:'Edited'},'PUT');
 const activation=base+'/'+scheduled.id+'/activate';
 assert.equal((await worker.native(activation,{previewId:first.previewId})).status,409);
 const next=await complete(scheduled.id);
 assert.equal(next.records[0].changes[0].before,'Edited');
 assert.equal((await worker.request(activation,{previewId:next.previewId})).status,401);
 await activate(scheduled.id,next.previewId);
 assert.deepEqual((await list()).data.workflows.map(w=>[w.id,w.version]),[[scheduled.id,2]]);
 await processRuns();
 await processRuns();
 assert.equal((await read(target)).phone,'Private result');
 const writes=await history(target);
 assert.equal(writes.length,1);
 assert.equal(writes[0].before,'Edited');
 assert.equal(writes[0].after,'Private result');
 assert.equal(writes[0].workflowId,scheduled.id);
 assert.equal(writes[0].version,2);
 assert.deepEqual(await history(filler),[]);
 const runs=async id=>(await native(base)).runs.filter(r=>r.workflowId===id);
 assert.deepEqual((await runs(scheduled.id)).map(r=>[r.recordId,r.status]),[[target,'completed']]);
 await pause(scheduled.id);
 console.log('PASS only match past 1,120 nonmatches, changed preview refused, repeated schedule wrote once');

 // Add another 2,240 earlier IDs. Crossing both scan budgets now requires
 // real continuations, including when no early row qualifies.
 const note=async occurredAt=>native(contacts+'/'+target+'/entries',{kind:'note',occurredAt,text:'Synthetic internal note'});
 const tied=new Date(Date.now()-86400000).toISOString();
 const one=await note(tied);
 await note(new Date(Date.now()-31*86400000).toISOString());
 const deleted=await note(tied);
 const removed=await worker.native(contacts+'/'+target+'/entries/'+deleted.id,{},'DELETE');
 assert.ok(removed.ok);
 await worker.restart(async db=>{
  for(const offset of [1120,2240])await db.prepare(series+` INSERT INTO contacts(id,name,job_title,contactability,created_at,updated_at)
   SELECT printf('%026d',?+i),'Synthetic '||i,?,'do_not_contact',?,? FROM n`)
   .bind(offset,offset===1120?'Only':null,tied,tied).run();
  // One private third-party note and a page of tied notes of the wrong kind.
  // Native journal triggers take their normal snapshots.
  const other='00000000000000000000005000';
  await db.prepare(`INSERT INTO operators(id,email,display_name,status,created_at,updated_at)
   VALUES(?,'synthetic-other@orbit.example.test','Synthetic other','active',?,?)`).bind(other,at,at).run();
  await db.prepare(series+` INSERT INTO timeline_entries
   SELECT printf('%026d',i),CASE i WHEN 1 THEN 'manual.note' ELSE 'manual.call' END,?,?,'operator',?,'manual','{}' FROM n`)
   .bind(tied,at,other).run();
  await db.prepare("INSERT INTO entry_privacy VALUES('entry',?,?)").bind('1'.padStart(26,'0'),other).run();
  await db.prepare(series+` INSERT INTO timeline_entry_records SELECT printf('%026d',i),'contact',
   CASE WHEN i<=2 OR ? THEN ? ELSE printf('%026d',1120+i) END FROM n`).bind(Number(concentrate),target).run();
  await db.prepare(`UPDATE contacts SET job_title=NULL,updated_at=?
   WHERE id BETWEEN printf('%026d',1121) AND printf('%026d',2240)`).bind(at).run();
  // Every tied activity passes the condition on its snapshot. Only source
  // visibility and activity kind can exclude the private note and calls.
  assert.equal(await db.prepare(`SELECT count(*) n FROM workflow_events e JOIN workflow_event_snapshots s
   ON s.event_id=e.id AND s.record_id=e.record_id WHERE e.kind='activity_logged' AND e.occurred_at=?
   AND json_extract(s.values_json,'$.job_title')='Only' AND substr(e.id,1,26) BETWEEN printf('%026d',1) AND printf('%026d',1120)`)
   .bind(tied).first('n'),1120);
 });
 const two=await note(tied);
 const activities=await draft('Synthetic notes',rule('activity_logged','Only',{
  trigger:{kind:'activity_logged',recordType:'contact',activityKind:'note'}
 }));
 const partial=await preview(activities.id);
 assert.equal(partial.complete,false);
 assert.ok(partial.continuation);
 assert.equal(partial.previewId,undefined);
 assert.equal((await worker.native(base+'/'+activities.id+'/activate',{previewId:partial.continuation})).status,409);
 assert.equal((await list()).data.workflows.length,0);
 // Changing even a nonmatch already scanned invalidates this attempt.
 await native(contacts+'/'+'1'.padStart(26,'0'),{name:'Synthetic revised'},'PUT');
 assert.equal((await worker.native(base+'/'+activities.id+'/preview',{continuation:partial.continuation})).status,409);
 const resumed=await preview(activities.id);
 const notes=await complete(activities.id,resumed);
 assert.equal(notes.asOf,resumed.asOf);
 assert.equal((await worker.native(base+'/'+activities.id+'/preview',{continuation:resumed.continuation})).status,409);
 assert.deepEqual(notes.historical.map(row=>row.eventId),[one.id+':'+target,two.id+':'+target].sort());
 assert.equal(notes.counts.historical,2);
 assert.equal(notes.counts.records,1);
 assert.ok((await worker.native(contacts+'/'+target+'/entries/'+two.id,{},'DELETE')).ok);
 assert.equal((await worker.native(base+'/'+activities.id+'/activate',{previewId:notes.previewId})).status,409);
 const remaining=await complete(activities.id);
 assert.deepEqual(remaining.historical.map(row=>row.eventId),[one.id+':'+target]);
 await activate(activities.id,remaining.previewId);
 await processRuns();
 assert.deepEqual(await runs(activities.id),[]);
 await pause(activities.id);
 console.log('PASS retained ties, activity filters, privacy, deleted evidence, stale and incomplete continuations');

 // Planning can also yield mid-page. The first two records have a valid
 // copy source. Clearing the last one's only name must block activation.
 const copies=[17,1137,2257].map(i=>String(i).padStart(26,'0'));
 for(const id of copies.slice(0,2))await native(contacts+'/'+id,{name:'Synthetic 17',phone:'Synthetic copy'},'PUT');
 const invalid=await draft('Synthetic last error',rule('schedule','unused',{
  conditions:[{field:'name',operator:'equals',value:'Synthetic 17'}],
  actions:[{kind:'copy',field:'name',sourceField:'phone'},...Array.from({length:5},(_,i)=>({
   kind:'set',field:'job_title',value:'Step '+i
  }))]
 }));
 const firstPlans=await preview(invalid.id);
 assert.equal(firstPlans.complete,false);
 const checked=await complete(invalid.id,firstPlans);
 assert.deepEqual(checked.records.map(row=>row.recordId),copies);
 assert.deepEqual(checked.records.slice(0,2).map(row=>row.errors),[[],[]]);
 assert.match(checked.records[2].errors.join(' '),/name or email/);
 assert.equal((await worker.native(base+'/'+invalid.id+'/activate',{previewId:checked.previewId})).status,409);
 assert.equal((await read(copies[0])).name,'Synthetic 17');
 console.log('PASS one complete review across planning requests, last-match error blocks activation');

 // A second rule on the same trigger must not consume the first rule's
 // event. Both scan past the first page, with a restart between passes.
 const forReview=await draft('Synthetic decision',rule('schedule','Only',{actions:[{...change,value:'Wait for approval'}]}));
 const paced=await draft('Synthetic pacing',rule('schedule','Only',{actions:[
  {kind:'set',field:'timezone',value:'UTC'},{kind:'set',field:'name',value:'Should wait for next hour'}
 ]}));
 const prior=await complete(forReview.id);
 await native(base+'/field-policies',{recordType:'contact',field:'phone',needsApproval:true});
 assert.equal((await worker.native(base+'/'+forReview.id+'/activate',{previewId:prior.previewId})).status,409);
 const review=await complete(forReview.id);
 assert.equal(review.counts.approvals,1);
 assert.equal(review.records[0].changes[0].needsApproval,true);
 await activate(forReview.id,review.previewId);
 await activate(paced.id,(await complete(paced.id)).previewId);
 await processRuns();
 await worker.restart(async db=>{
  assert.equal(await db.prepare("SELECT count(*) n FROM workflow_events WHERE kind='schedule'").first('n'),1);
 });
 await processRuns();
 await processRuns();
 await processRuns();
 const decisions=await runs(forReview.id);
 assert.deepEqual(decisions.map(r=>r.status),['needs_approval']);
 const pending=(await native(base+'/approvals?recordType=contact&recordId='+target)).approvals;
 assert.equal(pending.length,1);
 assert.equal(pending[0].before,'Private result');
 assert.equal(pending[0].after,'Wait for approval');
 assert.equal((await read(target)).phone,'Private result');
 const deferred=await runs(paced.id);
 assert.equal(deferred.length,1);
 assert.equal(deferred[0].status,'queued');
 assert.match(deferred[0].reason,/Hourly record write limit 1/);
 assert.equal((await read(target)).name,'Synthetic last');
 assert.equal((await read(target)).timezone,'UTC');
 await pause(paced.id);
 await native(contacts+'/'+target,{name:'Synthetic last',job_title:'Only',phone:'New edit',timezone:'UTC'},'PUT');
 const accept=base+'/approvals/'+pending[0].id+'/accept';
 assert.equal((await worker.native(accept,{})).status,409);
 assert.equal((await read(target)).phone,'New edit');
 await pause(forReview.id);
 assert.equal((await worker.native(accept,{})).status,409);
 assert.equal((await history(target)).length,2);
 console.log('PASS durable progress, isolated daily events, exact-value approval, pause and elected hourly limit');

 const blocked=autonomousPolicy();
 blocked.rules=[{id:'synthetic-block',class:'standard',do:'blocked'}];
 await worker.adopt(blocked);
 assert.equal((await save(scheduled)).code,'policy_blocked');
 await worker.adopt(autonomousPolicy(),{revoked:{agents:[],consents:['forms-consent']}});
 assert.equal((await save(scheduled)).status,401);
 await worker.adopt();
 assert.equal((await list()).data.workflows.length,0);
 const erasing=await draft('Synthetic erasure',rule('schedule','Only'));
 const toErase=await complete(erasing.id);
 assert.equal(toErase.records.length,1);
 const erase=await worker.native(contacts+'/'+target,{confirmed:true},'DELETE');
 assert.ok(erase.ok,'native erasure HTTP '+erase.status);
 assert.equal((await worker.native(base+'/'+erasing.id+'/activate',{previewId:toErase.previewId})).status,409);
 assert.equal((await worker.native(base+'/records/contact/'+target+'/history')).status,404);
 assert.equal((await complete(erasing.id)).records.length,0);
 await worker.stop();
 assert.equal((await save(scheduled)).status,401);
 assert.equal((await list()).status,401);
 await processRuns();
 assert.equal((await worker.native(contacts+'/'+target)).status,404);
 assert.equal((await native(base)).workflows.find(w=>w.id===scheduled.id).version,2);
 console.log('PASS erasure, signed policy, replay, scope, revocation and Business Stop');
}finally{await worker.dispose();}
