import assert from 'node:assert/strict';
import {mock} from 'node:test';
import {createId} from '../../src/core/shared/ids';
import {captureFixture} from './capture-fixture';

export async function workflowCapturedMeetingJourney(){
 const f=await captureFixture();
 const startedAt=Math.floor(Date.now()/1000)*1000;
 const calendarTime=(at:number)=>new Date(at).toISOString().replace(/[-:]|\.\d{3}/g,'');
 const file={name:'rollout.ics',text:[
  'BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:orbit-workflow-rollout@acme.example',
  `DTSTAMP:${calendarTime(startedAt)}`,`DTSTART:${calendarTime(startedAt+60000)}`,`DTEND:${calendarTime(startedAt+120000)}`,
  'SUMMARY:Acme rollout review','ATTENDEE:mailto:ana@acme.example','END:VEVENT','END:VCALENDAR','',
 ].join('\r\n')};
 const json=async(path:string,body?:unknown,status=200)=>{
  const response=await f.request(path,body===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json() as any;
  assert.equal(response.status,status,`${path}: ${JSON.stringify(result)}`);
  return result;
 };
 const upload=async()=>{
  const response=await f.upload([file]);
  const result=await response.json() as any;
  assert.equal(response.status,201,JSON.stringify(result));
  return result.summary;
 };
 const detail=()=>json(`/api/v1/records/opportunity/${f.opportunity}`);
 const process=()=>json('/api/workflows/process',{});
 const proposals=async()=> (await json('/api/v1/capture/proposals')).proposals as {id:string;kind:string;signal_id:string;signal_type:string}[];
 const link=async(type:string)=>{
  const proposal=(await proposals()).find(item=>item.kind==='link_signal'&&item.signal_type===type);
  assert.ok(proposal,`Review is available for ${type}`);
  await json(`/api/v1/capture/proposals/${proposal.id}/accept`,{});
  return proposal.signal_id;
 };
 try{
  await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.operator).run();
  const qualified=(await detail()).record.stage_id,held=createId();
  await f.deps.workspace.ensurePipelineStage({id:held,name:'Meeting held',position:20});
  const otherCompany=await json('/api/v1/records/company',{name:'Other Company',primary_domain:'other.example'},201);
  const otherDeal=await json('/api/v1/records/opportunity',{title:'Other qualified deal',stage_id:qualified,company_id:otherCompany.id,contact_ids:[],value_cents:0},201);
  const name='Advance after a captured meeting';
  mock.timers.enable({apis:['Date'],now:startedAt});
  const {workflow}=await json('/api/workflows',{name,definition:{
   trigger:{kind:'activity_logged',recordType:'opportunity',activityKind:'meeting'},
   conditions:[{field:'stage_id',operator:'equals',value:qualified}],
   actions:[{kind:'move_stage',stage:held}],delayMinutes:0,order:0,
  }});
  const preview=await json(`/api/workflows/${workflow.id}/preview`,{});
  await json(`/api/workflows/${workflow.id}/activate`,{previewId:preview.previewId});

  assert.equal((await upload()).captured,1);
  await link('meeting.booked');
  await process();
  assert.equal((await detail()).record.stage_id,qualified,'a linked booking cannot advance the deal');
  assert.deepEqual((await json('/api/workflows')).runs,[]);

  mock.timers.tick(180000);
  assert.equal((await upload()).captured,1);
  await process();
  assert.equal((await detail()).record.stage_id,qualified,'a captured completion held for review cannot advance the deal');
  assert.deepEqual((await json('/api/workflows')).runs,[]);

  const signalId=await link('meeting.completed');
  await process();
  assert.equal((await upload()).replayed,1);
  await process();
  const moved=await detail();
  assert.equal(moved.record.stage_id,held);
  assert.deepEqual(moved.movementHistory.map((entry:any)=>[entry.previousStageName,entry.currentStageName]),[['Qualified','Meeting held']]);
  const unrelated=await json(`/api/v1/records/opportunity/${otherDeal.id}`);
  assert.equal(unrelated.record.stage_id,qualified);
  assert.deepEqual(unrelated.movementHistory,[]);
  const {runs,approvals}=await json('/api/workflows');
  assert.equal(runs.length,1);
  assert.equal(runs[0].status,'completed');
  assert.deepEqual(approvals,[]);
  const run=await json(`/api/workflows/runs/${runs[0].id}`);
  assert.deepEqual(run.presentation.trigger,{
   label:'Captured meeting completed',text:'Acme rollout review',at:new Date(startedAt+120000).toISOString(),
   href:`/app/opportunities/${f.opportunity}#entry-${signalId}`,
  });
  const {history}=await json(`/api/workflows/records/opportunity/${f.opportunity}/history`);
  assert.deepEqual(history.map((entry:any)=>[entry.source,entry.workflowName,entry.version,entry.eventId,entry.field,entry.before,entry.after]),[
   ['workflow',name,1,`${signalId}:${f.opportunity}`,'stage_id',qualified,held],
  ]);
  const attributed=moved.timeline.filter((entry:any)=>entry.kind==='workflow.record_changed').map((entry:any)=>JSON.parse(entry.payload_json));
  assert.deepEqual(attributed.map((entry:any)=>[entry.workflowId,entry.version,entry.eventId,entry.evidence]),[
   [workflow.id,1,`${signalId}:${f.opportunity}`,'Captured meeting completed'],
  ]);
 }finally{
  mock.timers.reset();
  await f.dispose();
 }
}
