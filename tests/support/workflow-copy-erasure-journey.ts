import assert from 'node:assert/strict';
import {mock} from 'node:test';
import {createId} from '../../src/core/shared/ids';

/** A name-only source cannot survive through another account workflow or queued replay. */
export async function workflowCopyErasureJourney({db,operator,request}:any){
 const call=async(path:string,body?:unknown,method?:string)=>{const response=await request(path,body,method),data=await response.json();assert.ok(response.ok,`${path}: ${JSON.stringify(data)}`);return data;};
 const configure=async(name:string,definition:any)=>{const {workflow}=await call('/api/workflows',{name,definition}),preview=await call(`/api/workflows/${workflow.id}/preview`,{});await call(`/api/workflows/${workflow.id}/activate`,{previewId:preview.previewId});return workflow;};
 const personName='Marin Chained Source';
 for(const [kind,key]of [['company','chain_source'],['opportunity','chain_source'],['opportunity','queued_source']])await db.prepare('INSERT INTO record_custom_fields VALUES(?,?,?,?,0,0,?,0,1)').bind(kind,key,key,'text','[]').run();
 mock.timers.enable({apis:['Date'],now:Date.now()});
 try{
  const company=await call('/api/v1/records/company',{name:'Cedar renewal business'}),person=await call('/api/v1/records/contact',{name:personName,company_id:company.id}),sameName=await call('/api/v1/records/contact',{name:personName});
  const stage=await db.prepare('SELECT id FROM pipeline_stages ORDER BY position LIMIT 1').first('id');
  const deal=await call('/api/v1/records/opportunity',{title:'Business renewal',stage_id:stage,company_id:company.id,owner_id:operator,value_cents:0,contact_ids:[]});
  const base={trigger:{kind:'record_changed',recordType:'contact'},conditions:[{field:'id',operator:'equals',value:person.id}],actions:[{kind:'copy',target:'primary_company',field:'custom:chain_source',sourceField:'name'}],delayMinutes:0,order:0};
  await configure('Carry the contact label',base);
  const companyTrigger={kind:'record_changed',recordType:'company'},companyConditions=[{field:'id',operator:'equals',value:company.id}];
  const b=await configure('Carry the account label',{...base,trigger:companyTrigger,conditions:companyConditions,actions:[{kind:'copy',target:'associated_deals',field:'custom:chain_source',sourceField:'custom:chain_source'}]});
  const delayed=await configure('Carry a delayed account label',{...base,trigger:companyTrigger,conditions:companyConditions,delayMinutes:10,actions:[{kind:'copy',target:'associated_deals',field:'custom:queued_source',sourceField:'custom:chain_source'}]});
  await call(`/api/v1/records/contact/${person.id}`,{name:personName,company_id:company.id,job_title:'Customer buyer'},'PUT');
  await call('/api/workflows/process',{});await call('/api/workflows/process',{});await call('/api/workflows/process',{});
  const detail=()=>call(`/api/v1/records/opportunity/${deal.id}`);
  assert.equal(JSON.parse((await detail()).record.custom_fields_json).chain_source,personName);
  assert.ok((await detail()).timeline.some((entry:any)=>entry.payload_json.includes(personName)));
  const delayedRun=(await call('/api/workflows')).runs.find((run:any)=>run.workflowId===delayed.id&&run.status==='queued');assert.ok(delayedRun);
  mock.timers.tick(6*60000);
  await call(`/api/v1/records/contact/${person.id}`,{confirmed:true},'DELETE');
  mock.timers.tick(11*60000);
  await call('/api/workflows/process',{});await call('/api/workflows/process',{});
  const remaining=await detail(),values=JSON.parse(remaining.record.custom_fields_json);
  assert.equal(values.chain_source??null,null);assert.equal(values.queued_source??null,null);
  assert.ok(!JSON.stringify(remaining).includes(personName),'the surviving deal and its timeline contain no erased derivative');
  assert.ok(!JSON.stringify(await call(`/api/workflows/records/opportunity/${deal.id}/history`)).includes(personName));
  assert.ok(!JSON.stringify(await call('/api/workflows')).includes(personName),'saved plans and replay history contain no erased derivative');
  assert.equal((await call(`/api/v1/records/contact/${sameName.id}`)).record.name,personName,'another person with the same display name is preserved');
  assert.equal((await call(`/api/v1/records/company/${company.id}`)).record.name,'Cedar renewal business');
  for(const workflow of [b,delayed])await call(`/api/workflows/${workflow.id}/pause`,{});
  assert.equal((await request(`/api/workflows/runs/${delayedRun.id}/resume`,{})).status,404);
 }finally{mock.timers.reset();}
 await sharedDealHistory(db,operator,request,call,configure);
 await legacyHistory(db,operator,request,call,configure);
 await mergedCopies(db,operator,call,configure);
}

// A contact can disappear before the collector sees the event. Loss of a
// historical value is neither a match for "empty" nor a new primary.
async function sharedDealHistory(db:D1Database,operator:string,
 request:(path:string,body?:unknown,method?:string)=>Promise<Response>,
 call:(path:string,body?:unknown,method?:string)=>Promise<any>,
 configure:(name:string,definition:unknown)=>Promise<{id:string}>){
 const records='/api/v1/records',rules='/api/workflows';
 const stage=(await db.prepare('SELECT stage_id,pipeline_id FROM pipeline_stage_rules LIMIT 1').first<{stage_id:string;pipeline_id:string}>())!;
 const people:string[]=[];
 for(const key of ['old','next','final','peer'])people.push((await call(`${records}/contact`,{name:'Shared buyer',email:`history-${key}@example.test`})).id);
 const [first,middle,last,peer]=people;
 const deal={title:'Original deal',stage_id:stage.stage_id,value_cents:0,owner_id:operator,contact_ids:[first,peer],primary_contact_id:first};
 const source=await call(`${records}/opportunity`,deal);
 const trigger={kind:'record_changed',recordType:'opportunity'};
 const onDeal=(value:string)=>({field:'id',operator:'equals',value});
 const copy=await configure('Create related deal',{trigger,conditions:[onDeal(source.id)],actions:[{kind:'create_record',recordType:'opportunity',
  stage:stage.stage_id,pipelineId:stage.pipeline_id,values:{title:'Related sale',owner_id:operator}}]});
 await call(`${records}/opportunity/${source.id}`,{...deal,title:'Confirmed deal'},'PUT');
 await call(`${rules}/process`,{});
 const id=await db.prepare("SELECT id FROM opportunities WHERE title='Related sale'").first<string>('id');
 assert.ok(id);
 const task=(title:string,condition:object)=>({trigger,conditions:[onDeal(id),condition],actions:[{kind:'create_task',title}]});
 const empty=await configure('Missing buyer',task('Review missing buyer',{field:'primary_contact_id',operator:'empty'}));
 const live=await configure('Other buyer',task('Review other buyer',{field:'primary_contact_id',operator:'equals',value:peer}));
 const existing=await call('/api/v1/tasks',{recordType:'opportunity',recordId:id,title:'Private follow-up',ownerId:operator,dueAt:'2099-01-01T00:00:00Z',
  priority:'normal',type:'follow_up',notes:'',recurrence:'none',timezone:'UTC',reminderMinutes:null});
 // A pending creation has no task row. It must be counted separately.
 await db.prepare("INSERT INTO agent_door_approvals(id,state,saved) VALUES(?,'pending',?)")
  .bind(createId(),JSON.stringify({tool:'orbit.tasks.create',decision_id:createId(),args:{kind:'opportunity',id,title:'Private request'},classes:[]})).run();
 for(const [retiredId,survivorId] of [[first,middle],[middle,last]]){
  const matches=(await call(`${records}/contact/duplicates`)).groups.flat();
  const reviewed=(key:string)=>matches.find((row:any)=>row.id===key).mergeReviewToken;
  await call(`${records}/contact/merge`,{confirmed:true,survivorId,retiredId,choices:{email:'survivor'},reviewed:{survivor:reviewed(survivorId),retired:reviewed(retiredId)}});
 }
 // This task's own plan names only the deal. A remaining primary would
 // still pass the live check, but the triggering primary is about to go.
 const held=task('Review current buyer',{field:'primary_contact_id',operator:'not_empty'});
 held.conditions.push({field:'title',operator:'equals',value:'Collected'});
 const queued=await configure('Current buyer',held);
 await call(`${records}/opportunity/${id}`,{...deal,title:'Collected',primary_contact_id:last,contact_ids:[last,peer]},'PUT');
 const run=await db.prepare("SELECT id FROM workflow_runs WHERE workflow_id=? AND status='queued'").bind(queued.id).first<string>('id');
 assert.ok(run);
 // Write both changes through the real journal triggers without collecting
 // between writes. The second event has a different, still living primary.
 for(const [title,primary] of [['Before reassignment',last],['After reassignment',peer]])await db.batch([
  db.prepare('UPDATE opportunity_contacts SET is_primary=0 WHERE opportunity_id=?').bind(id),
  db.prepare('UPDATE opportunity_contacts SET is_primary=1 WHERE opportunity_id=? AND contact_id=?').bind(id,primary),
  db.prepare('UPDATE opportunities SET title=?,updated_at=? WHERE id=?').bind(title,new Date().toISOString(),id)
 ]);
 const receipt=await call(`${records}/contact/${last}`,{confirmed:true},'DELETE');
 assert.deepEqual(await db.prepare('SELECT status,reason FROM workflow_runs WHERE id=?').bind(run).first(),
  {status:'stopped',reason:'Trigger association erased. Review the remaining work.'});
 assert.deepEqual(receipt.removedDealTasks,[{opportunityId:id,count:1}]);
 assert.deepEqual(receipt.withdrawnTaskRequests,[{opportunityId:id,count:1}]);
 assert.equal((await request(`/api/v1/tasks/${existing.id}`)).status,404);
 const detail=await call(`${records}/opportunity/${id}`);
 for(const kind of ['tasks.erased','approval.withdrawn'])assert.equal(detail.timeline.filter((entry:any)=>entry.kind===kind).length,1);
 assert.ok(detail.timeline.some((entry:any)=>entry.kind==='workflow.record_changed'&&JSON.parse(entry.payload_json).current.contact_ids.includes(peer)));
 const stored=await db.prepare("SELECT payload_json FROM timeline_entries WHERE id IN(SELECT timeline_entry_id FROM timeline_entry_records WHERE record_type='opportunity' AND record_id=?)").bind(id).all();
 for(const value of [first,middle,last,'Private follow-up','Private request'])assert.ok(!JSON.stringify([detail,stored.results]).includes(value));
 const dryRun=async(key:string)=>call(`${rules}/${key}/preview`,{});
 assert.equal((await dryRun(empty.id)).counts.historical,0);
 assert.equal((await dryRun(live.id)).counts.records,1);
 await call(`${rules}/process`,{});
 assert.deepEqual((await db.prepare('SELECT title FROM sales_tasks WHERE opportunity_id=?').bind(id).all()).results,[{title:'Review other buyer'}]);

 // Simulate a draft saved by the old editor after erasure. A negative ID
 // predicate would otherwise select every namesake.
 const stale={name:'Old exclusion',definition:{trigger:{kind:'record_changed',recordType:'contact'},conditions:[
  {field:'id',operator:'not_equals',value:first},{field:'name',operator:'equals',value:'Shared buyer'}],actions:[{kind:'create_task',title:'Unreviewed task'}]}};
 assert.equal((await request(rules,stale)).status,409);
 const old=createId();
 await db.prepare("INSERT INTO workflow_versions(workflow_id,version,name,definition_json,created_by,created_at) VALUES(?,1,?,?,?,?)")
  .bind(old,stale.name,JSON.stringify(stale.definition),operator,new Date().toISOString()).run();
 const listing=await call(rules);
 assert.ok(!JSON.stringify(listing).includes(first));
 assert.equal(listing.workflows.find((rule:any)=>rule.id===old).status,'withdrawn');
 assert.equal((await request(`${rules}/${old}/preview`,{})).status,409);
 assert.equal(await db.prepare('SELECT status FROM workflow_versions WHERE workflow_id=?').bind(old).first('status'),'withdrawn');
 for(const workflow of [copy,empty,live,queued])await call(`${rules}/${workflow.id}/pause`,{});
}

type Call=(path:string,body?:unknown,method?:string)=>Promise<any>;
type Configure=(name:string,definition:unknown)=>Promise<{id:string}>;

// The old DELETE trigger removed the contact but left deal snapshots and
// approvals behind. No call to the new eraser precedes the first decision.
async function legacyHistory(db:D1Database,operator:string,request:Call,call:Call,configure:Configure){
 const rules='/api/workflows',records='/api/v1/records';
 const stage=await db.prepare('SELECT id FROM pipeline_stages ORDER BY position LIMIT 1').first('id');
 const contact=async(name:string)=>(await call(records+'/contact',{name})).id;
 const gone=await contact('Former primary'),peer=await contact('Live peer'),other=await contact('Unrelated buyer');
 const deal={title:'Pending decision',stage_id:stage,value_cents:0,owner_id:operator,contact_ids:[gone,peer],primary_contact_id:gone};
 const {id}=await call(records+'/opportunity',deal);
 const trigger={kind:'record_changed',recordType:'opportunity'},match={field:'id',operator:'equals',value:id};
 const negative={field:'primary_contact_id',operator:'not_equals',value:other};
 const budget=await configure('Guard the original primary',{trigger,conditions:[match,negative],actions:[{kind:'set',field:'value_cents',value:17500}]});
 const pipelineId=await db.prepare('SELECT pipeline_id FROM pipeline_stage_rules WHERE stage_id=?').bind(stage).first('pipeline_id');
 const create=await configure('One deal per edit',{trigger,conditions:[match],actions:[
  {kind:'create_record',stage,pipelineId,values:{title:'Related order',owner_id:operator}}
 ]});
 const held=[];
 for(const field of ['primary_contact_id','contact_ids']){
  held.push(await configure('Require '+field,{trigger,conditions:[match,{field,operator:'not_empty'}],delayMinutes:60,actions:[{kind:'create_task',title:field}]}));
 }
 await call(records+'/opportunity/'+id,{...deal,title:'Collected evidence'},'PUT');
 await call(rules+'/process',{});
 const approval=(await call(rules+'/approvals')).approvals.find((a:any)=>a.recordId===id);
 assert.ok(approval);
 const posted=(await db.prepare('SELECT event_id,record_id FROM workflow_record_writes WHERE workflow_id=?')
  .bind(create.id).first<{event_id:string;record_id:string}>())!;
 assert.ok(posted);
 const at=new Date().toISOString(),gap=createId(),queued=createId();
 await db.batch([
  db.prepare("UPDATE opportunities SET title='Uncollected evidence',updated_at=? WHERE id=?").bind(at,id),
  db.prepare('DELETE FROM contacts WHERE id=?').bind(gone),
  // The old door redacted the body but left a merged identity in both keys.
  db.prepare(`UPDATE agent_door_events SET uri='',event=json_object('id',id,'tombstone',json_object('at',?))
   WHERE uri=?`).bind(at,'orbit://records/contact/'+gone),
  // The old collector could also queue a negative match while the
  // remaining buyer had no primary designation. No missing ID survives.
  db.prepare("INSERT INTO workflow_events(id,kind,record_type,record_id,occurred_at,evidence) VALUES(?,'record_changed','opportunity',?,?,'Reassignment')").bind(gap,id,at),
  db.prepare(`INSERT INTO workflow_runs(id,workflow_id,version,event_id,record_type,record_id,owner_id,status,due_at,created_at,updated_at,plan_json)
   SELECT ?,workflow_id,version,?,record_type,record_id,owner_id,'queued',due_at,created_at,updated_at,plan_json
   FROM workflow_runs WHERE id=(SELECT run_id FROM workflow_approvals WHERE id=?)`).bind(queued,gap,approval.id),
  db.prepare('UPDATE opportunity_contacts SET is_primary=1 WHERE opportunity_id=? AND contact_id=?').bind(id,peer),
  db.prepare("INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at) VALUES(?,?,'record.deleted','contact','erased','{}',?)").bind(createId(),operator,at),
  db.prepare("UPDATE workflow_runs SET due_at=? WHERE record_id=?").bind(at,id)
 ]);
 assert.equal(await db.prepare('SELECT count(*) n FROM workflow_record_writes WHERE workflow_id=?').bind(create.id).first('n'),0);
 const events=()=>db.prepare("SELECT sequence,id,json_extract(event,'$.id') embedded FROM agent_door_events WHERE instr(id,':contact:') ORDER BY sequence").all<{sequence:number;id:string;embedded:string}>();
 const old=(await events()).results.find(row=>row.id.endsWith(':'+gone));
 assert.ok(old);
 assert.equal((await request(rules+'/approvals/'+approval.id+'/accept',{})).status,409);
 const kept=(await events()).results.find(row=>row.sequence===old.sequence);
 assert.ok(kept&&kept.id===kept.embedded&&!kept.id.includes(gone));
 assert.equal(await db.prepare('SELECT status FROM workflow_approvals WHERE id=?').bind(approval.id).first('status'),'expired');
 assert.equal(await db.prepare('SELECT status FROM workflow_runs WHERE id=?').bind(queued).first('status'),'stopped');
 await call(rules+'/process',{});
 await call(rules+'/process',{});
 // Recollection must see the earlier commit, even with both receipts gone.
 const created=await db.prepare(`SELECT record_id,json_extract(t.payload_json,'$.eventId') event_id
  FROM timeline_entries t JOIN timeline_entry_records l ON t.id=l.timeline_entry_id
  WHERE t.kind='workflow.record_changed' AND json_extract(t.payload_json,'$.workflowId')=?`)
  .bind(create.id).all<{event_id:string;record_id:string}>();
 assert.deepEqual(created.results.filter(row=>row.event_id===posted.event_id),[posted]);
 assert.ok(created.results.some(row=>row.event_id!==posted.event_id),'A separate unprocessed edit still creates a deal');
 assert.equal(await db.prepare('SELECT value_cents FROM opportunities WHERE id=?').bind(id).first('value_cents'),0);
 assert.equal(await db.prepare('SELECT count(*) AS n FROM sales_tasks WHERE opportunity_id=?').bind(id).first('n'),0);
 const history=await db.prepare('SELECT values_json FROM workflow_event_snapshots WHERE record_id=?').bind(id).all();
 assert.ok(!JSON.stringify(history.results).includes(gone));
 assert.ok(JSON.stringify(history.results).includes(peer));
 for(const rule of [budget,create,...held])await call(rules+'/'+rule.id+'/pause',{});

 // An old editor saved a stale creation action. The version was replaced
 // and its run stopped, but technical detail still included its exact plan.
 const stale=createId(),run=createId(),event=await db.prepare('SELECT id FROM workflow_events WHERE record_id=? LIMIT 1').bind(id).first('id');
 const action={kind:'create_record',recordType:'opportunity',values:{contact_ids:[gone],primary_contact_id:gone}};
 await db.batch([
  db.prepare("INSERT INTO workflow_versions(workflow_id,version,name,definition_json,status,created_by,created_at) VALUES(?,1,'Old action',?,'replaced',?,?)")
   .bind(stale,JSON.stringify({trigger,conditions:[],actions:[action]}),operator,at),
  db.prepare("INSERT INTO workflow_runs(id,workflow_id,version,event_id,record_type,record_id,owner_id,status,due_at,created_at,updated_at,plan_json) VALUES(?,?,1,?,'opportunity',?,?,'stopped',?,?,?,?)")
   .bind(run,stale,event,id,operator,at,at,at,JSON.stringify([{action,writes:[]}]))
 ]);
 const detail=await call(rules+'/runs/'+run);
 assert.equal(detail.run.status,'stopped');
 assert.ok(!JSON.stringify(detail).includes(gone));
 assert.equal(await db.prepare('SELECT plan_json FROM workflow_runs WHERE id=?').bind(run).first('plan_json'),'[]');
 assert.equal(await db.prepare('SELECT status FROM workflow_versions WHERE workflow_id=?').bind(stale).first('status'),'withdrawn');
}

async function mergedCopies(db:D1Database,operator:string,call:Call,configure:Configure){
 const records='/api/v1/records',rules='/api/workflows',role='Private role from contact';
 const {stage_id,pipeline_id}=(await db.prepare('SELECT stage_id,pipeline_id FROM pipeline_stage_rules LIMIT 1').first<{stage_id:string;pipeline_id:string}>())!;
 const name='Repeated buyer',person=async()=>(await call(records+'/contact',{name})).id;
 const first=await person(),middle=await person(),last=await person();
 const deal={stage_id,value_cents:0,owner_id:operator,contact_ids:[first],primary_contact_id:first};
 const peer=await call(records+'/contact',{name:'Another buyer'});
 const original=await call(records+'/opportunity',{...deal,contact_ids:[first,peer.id],title:'Original'});
 const edited=await call(records+'/opportunity',{...deal,title:'Other'});
 const independent=await call(records+'/opportunity',{...deal,title:'Owner choice'});
 const legacy=await call(records+'/opportunity',{...deal,title:'Earlier title'});
 const rule=await configure('Copy buyer role',{trigger:{kind:'record_changed',recordType:'contact'},
  conditions:[{field:'id',operator:'equals',value:first},{field:'job_title',operator:'not_empty'}],
  actions:[{kind:'copy',target:'associated_deals',field:'title',sourceField:'job_title'},
   {kind:'create_record',stage:stage_id,pipelineId:pipeline_id,values:{title:{sourceField:'job_title'},owner_id:operator}}]});
 await call(records+'/contact/'+first,{name,job_title:role},'PUT');
 await call(rules+'/process',{});
 const created=await db.prepare("SELECT record_id FROM workflow_record_writes WHERE workflow_id=? AND field='create_record'").bind(rule.id).first('record_id');
 assert.ok(created);
 // The old merge trigger discarded the receipt, leaving only the exact
 // write and its source on the timeline. Exercise that recovery separately.
 await db.prepare('DELETE FROM workflow_record_writes WHERE workflow_id=? AND record_id=?').bind(rule.id,legacy.id).run();
 await call(records+'/contact/'+peer.id,{name:'Independent buyer'},'PUT');
 const latest=(id:string)=>db.prepare("SELECT id FROM workflow_events WHERE record_id=? AND kind='record_changed' ORDER BY rowid DESC LIMIT 1").bind(id).first<string>('id');
 const peerEvent=await latest(peer.id);
 assert.ok(peerEvent);
 assert.ok(await db.prepare('SELECT 1 FROM workflow_event_snapshots WHERE event_id=? AND record_id=? AND instr(values_json,?)').bind(peerEvent,original.id,role).first());
 await call(records+'/opportunity/'+edited.id,{...deal,title:'Independent edit'},'PUT');
 await call(records+'/opportunity/'+independent.id,{...deal,title:'Other choice'},'PUT');
 await call(records+'/opportunity/'+independent.id,{...deal,title:role},'PUT');
 const choice=await latest(independent.id);
 assert.ok(choice);
 for(const [retiredId,survivorId] of [[first,middle],[middle,last]]){
  const matches=(await call(records+'/contact/duplicates')).groups.flat();
  const token=(id:string)=>matches.find((row:any)=>row.id===id).mergeReviewToken;
  await call(records+'/contact/merge',{confirmed:true,survivorId,retiredId,choices:{job_title:'survivor'},
   reviewed:{survivor:token(survivorId),retired:token(retiredId)}});
  assert.equal(await db.prepare('SELECT count(*) n FROM workflow_record_writes WHERE workflow_id=?').bind(rule.id).first('n'),4);
 }
 await call(records+'/contact/'+last,{confirmed:true},'DELETE');
 const title=async(id:string)=>db.prepare('SELECT title FROM opportunities WHERE id=?').bind(id).first('title');
 assert.equal(await title(original.id),'Original');
 assert.equal(await title(created),'Erased source');
 assert.equal(await title(edited.id),'Independent edit');
 assert.equal(await title(legacy.id),'Earlier title');
 assert.equal(await title(independent.id),role);
 assert.ok(await db.prepare('SELECT 1 FROM workflow_event_snapshots WHERE event_id=? AND record_id=?').bind(peerEvent,peer.id).first());
 assert.ok(await db.prepare('SELECT 1 FROM workflow_event_snapshots WHERE event_id=? AND record_id=? AND instr(values_json,?)').bind(choice,independent.id,role).first());
 assert.equal(await db.prepare('SELECT count(*) n FROM workflow_event_snapshots WHERE record_id<>? AND instr(values_json,?)').bind(independent.id,role).first('n'),0);
}
