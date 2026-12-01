import assert from 'node:assert/strict';
import {finish} from './crm-import-flow';

type Request=(path:string,body?:unknown,method?:string,cookie?:string)=>Promise<Response>;

export async function workflowOwnershipUndoJourney({operator,other,request,otherCookie}:{operator:string;other:string;request:Request;otherCookie:string}){
 const call=async(path:string,body?:unknown,method?:string,cookie?:string)=>{
  const response=await request(path,body,method,cookie),data=await response.json() as any;
  assert.ok(response.ok,`${path}: ${JSON.stringify(data)}`);
  return data;
 };
 const notify=()=>Promise.all([call('/api/v1/notifications'),call('/api/v1/notifications',undefined,'GET',otherCookie)]);
 for(const kind of ['contact','company'] as const){
  const base=`/api/v1/records/${kind}`,field=kind==='contact'?'job_title':'primary_domain';
  const create=(suffix:string,details={})=>call(base,{name:`Ownership undo ${kind} ${suffix}`,...details});
  const [untouched,changed,noOp,outside]=await Promise.all(['restore','preserve','no-op','unrelated'].map(suffix=>create(suffix)));
  const importedEmail='workflow-owner-import@example.test';
  const imported=kind==='contact'?await create('CSV reassignment',{email:importedEmail}):null;
  const assign=async(id:string,ownerId:string|null,cookie?:string)=>{
   const review=await call('/api/v1/records/ownership/review',{kind,ids:[id],ownerId},'POST',cookie);
   const applied=await call(`/api/v1/records/ownership/${review.id}/apply`,{},'POST',cookie);
   assert.equal(applied.items[0].applied,true);
  };
  const previous=kind==='contact'?null:operator;
  if(previous)await assign(untouched.id,previous);
  await assign(noOp.id,other);
  await assign(outside.id,operator);
  const {workflow}=await call('/api/workflows',{name:`Route ${kind} for ownership undo`,definition:{
   trigger:{kind:'record_changed',recordType:kind},conditions:[{field,operator:'not_empty'}],
   actions:[{kind:'assign_owner',mode:'fixed',operatorIds:[other]}],delayMinutes:0,order:0
  }});
  const preview=await call(`/api/workflows/${workflow.id}/preview`,{});
  await call(`/api/workflows/${workflow.id}/activate`,{previewId:preview.previewId});
  for(const [index,item] of [untouched,changed,noOp,...imported?[imported]:[]].entries()){
   await call(`${base}/${item.id}`,{changes:{[field]:`workflow-undo-${index}.example.test`}},'PATCH');
  }
  await call('/api/workflows/process',{});
  await call(`/api/workflows/${workflow.id}/pause`,{});
  const listing=await call('/api/workflows');
  const runFor=(id:string)=>{
   const run=listing.runs.find((row:any)=>row.workflowId===workflow.id&&row.recordId===id&&row.status==='completed');
   assert.ok(run,`Expected a completed ${kind} assignment run for ${id}`);
   return run;
  };
  const read=(id:string)=>call(`${base}/${id}`);
  const restoreRun=runFor(untouched.id),skipRun=runFor(changed.id),noOpRun=runFor(noOp.id);
  assert.equal((await read(untouched.id)).ownership.ownerId,other);
  assert.equal((await read(changed.id)).ownership.ownerId,other);

  // An ordinary edit leaves the assignment untouched. A later change away
  // and back still supersedes the workflow assignment.
  await call(`${base}/${untouched.id}`,{changes:{name:`Renamed ${kind}`}},'PATCH');
  await assign(changed.id,null,otherCookie);
  if(kind==='contact')await assign(changed.id,other,otherCookie);
  const later=await read(changed.id),latest=later.timeline.find((entry:any)=>entry.kind==='owner.changed'&&
   entry.actor_id===other&&JSON.parse(entry.payload_json).current===later.ownership.ownerId);
  assert.ok(latest);
  if(imported){
   const review=await call('/api/v1/imports/dry-run',{vendor:'csv',account:'Workflow reassignment',owners:{Administrator:operator},
    files:[{kind:'contact',name:'contacts.csv',csv:`email,name,owner\n${importedEmail},Ownership undo contact CSV reassignment,Administrator`,
     mapping:{email:'email',name:'name',owner:'owner'}}]});
   await finish({request:(path:string,method:string,body:unknown)=>request(`/api/v1/${path}`,body,method)},review);
   assert.equal((await read(imported.id)).ownership.ownerId,operator);
  }
  const notificationInventory=await notify();
  const undo=(id:string)=>call(`/api/workflows/runs/${id}/undo`,{});
  assert.equal((await request(`/api/workflows/runs/${restoreRun.id}/undo`,{},'POST',otherCookie)).status,403);
  let restored,skipped;
  if(kind==='company'){
   const start=Date.parse(restoreRun.dueAt);
   const versionUndo=await call(`/api/workflows/${workflow.id}/undo`,{
    version:1,from:new Date(start-86400000).toISOString(),to:new Date(start+86400000).toISOString()
   });
   restored=versionUndo.runs.find((run:any)=>run.runId===restoreRun.id);
   skipped=versionUndo.runs.find((run:any)=>run.runId===skipRun.id);
  }else{
   const [first,replayed]=await Promise.all([undo(restoreRun.id),undo(restoreRun.id)]);
   assert.deepEqual(replayed,first);
   restored=first;
   skipped=await undo(skipRun.id);
  }
  assert.equal(restored.results[0].undone,true);
  const updated=await read(untouched.id);
  assert.equal(updated.ownership.ownerId,previous);
  assert.equal(updated.record.name,`Renamed ${kind}`);
  const reversals=updated.timeline.filter((entry:any)=>entry.kind==='owner.changed'&&JSON.parse(entry.payload_json).action==='undone');
  assert.equal(reversals.length,1);
  assert.equal(reversals[0].actor_id,operator);
  assert.equal(skipped.results[0].skipped,true);
  assert.equal(skipped.results[0].changedBy,other);
  assert.equal(skipped.results[0].changedAt,latest.occurred_at);
  assert.deepEqual((await read(changed.id)).ownership,later.ownership);
  assert.deepEqual((await undo(noOpRun.id)).results,[]);
  assert.equal((await read(noOp.id)).ownership.ownerId,other);
  assert.equal((await read(outside.id)).ownership.ownerId,operator);

  const detail=(id:string)=>call(`/api/workflows/runs/${id}`);
  assert.equal((await detail(restoreRun.id)).presentation.undo[0].detail,kind==='contact'?'Unassigned':updated.ownership.ownerName);
  const item=(await detail(skipRun.id)).presentation.undo[0];
  assert.equal(item.text,'Skipped owner restoration');
  assert.equal(item.changedBy,'Morgan Sales');
  assert.equal(item.changedAt,latest.occurred_at);
  if(imported){
   const run=runFor(imported.id),before=await read(imported.id);
   const importedChange=before.timeline.find((entry:any)=>entry.kind==='owner.changed'&&entry.source==='import');
   assert.ok(importedChange);
   const result=await undo(run.id);
   assert.equal(result.results[0].skipped,true);
   assert.equal(result.results[0].changedBy,operator);
   assert.equal(result.results[0].changedAt,importedChange.occurred_at);
   const skip=(await detail(run.id)).presentation.undo[0];
   assert.equal(skip.changedBy,importedChange.actor_name);
   assert.equal(skip.changedAt,importedChange.occurred_at);
   assert.deepEqual(await undo(run.id),result);
   assert.deepEqual(await read(imported.id),before);
  }
  assert.deepEqual(await undo(restoreRun.id),restored);
  assert.deepEqual(await undo(skipRun.id),skipped);
  assert.deepEqual(await read(untouched.id),updated);
  assert.deepEqual(await read(changed.id),later);
  assert.deepEqual(await notify(),notificationInventory);
 }
}
