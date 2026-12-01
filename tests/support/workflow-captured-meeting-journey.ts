import assert from 'node:assert/strict';
import {mock} from 'node:test';
import {createId} from '../../src/core/shared/ids';
import {captureFixture} from './capture-fixture';

export function capturedMeetingFile(start:number,end:number,uid='orbit-workflow-rollout',subject='Acme rollout review'){
 const calendarTime=(at:number)=>new Date(at).toISOString().replace(/[-:]|\.\d{3}/g,'');
 return {name:'rollout.ics',text:[
  'BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT',`UID:${uid}@acme.example`,
  `DTSTAMP:${calendarTime(start)}`,`DTSTART:${calendarTime(start)}`,`DTEND:${calendarTime(end)}`,
  `SUMMARY:${subject}`,'ATTENDEE:mailto:ana@acme.example','END:VEVENT','END:VCALENDAR','',
 ].join('\r\n')};
}

export async function workflowCapturedMeetingJourney(){
 const f=await captureFixture();
 const startedAt=Math.floor(Date.now()/1000)*1000;
 const file=capturedMeetingFile(startedAt+60000,startedAt+120000);
 const json=async(path:string,body?:unknown,status=200)=>{
  const response=await f.request(path,body===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json() as any;
  assert.equal(response.status,status,`${path}: ${JSON.stringify(result)}`);
  return result;
 };
 const upload=async(calendar=file)=>{
  const response=await f.upload([calendar]);
  const result=await response.json() as any;
  assert.equal(response.status,201,JSON.stringify(result));
  return result.summary;
 };
 const detail=(id=f.opportunity)=>json(`/api/v1/records/opportunity/${id}`);
 const process=()=>json('/api/workflows/process',{});
 const proposals=async()=> (await json('/api/v1/capture/proposals')).proposals as {id:string;kind:string;signal_id:string;signal_type:string;meetingDeals?:{id:string;title:string}[]}[];
 const linkProposal=async(type:string)=>{
  const proposal=(await proposals()).find(item=>item.kind==='link_signal'&&item.signal_type===type);
  assert.ok(proposal,`Review is available for ${type}`);
  return proposal;
 };
 const accept=(proposal:{id:string},body:unknown={},status=200)=>json(`/api/v1/capture/proposals/${proposal.id}/accept`,body,status);
 try{
  await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.operator).run();
  const qualified=(await detail()).record.stage_id,held=createId();
  await f.deps.workspace.ensurePipelineStage({id:held,name:'Meeting held',position:20});
  const otherCompany=await json('/api/v1/records/company',{name:'Other Company',primary_domain:'other.example'},201);
  const otherDeal=await json('/api/v1/records/opportunity',{title:'Other qualified deal',stage_id:qualified,company_id:otherCompany.id,contact_ids:[],value_cents:0},201);
  const sibling=await json('/api/v1/records/opportunity',{title:'Acme renewal',stage_id:qualified,company_id:f.company,contact_ids:[f.ana],primary_contact_id:f.ana,value_cents:0},201);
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
  await accept(await linkProposal('meeting.booked'));
  await process();
  assert.equal((await detail()).record.stage_id,qualified,'a linked booking cannot advance the deal');
  assert.deepEqual((await json('/api/workflows')).runs,[]);

  mock.timers.tick(180000);
  assert.equal((await upload()).captured,1);
  await process();
  assert.equal((await detail()).record.stage_id,qualified,'a captured completion held for review cannot advance the deal');
  assert.deepEqual((await json('/api/workflows')).runs,[]);

  const completion=await linkProposal('meeting.completed');
  assert.deepEqual(completion.meetingDeals,[{id:sibling.id,title:'Acme renewal'},{id:f.opportunity,title:'Acme rollout'}]);
  await accept(completion,{opportunityId:otherDeal.id},409);
  await accept(completion,{opportunityId:f.opportunity});
  const signalId=completion.signal_id;
  await process();
  assert.equal((await upload()).replayed,1);
  await process();
  const moved=await detail();
  assert.equal(moved.record.stage_id,held);
  assert.deepEqual(moved.movementHistory.map((entry:any)=>[entry.previousStageName,entry.currentStageName]),[['Qualified','Meeting held']]);
  for(const id of [sibling.id,otherDeal.id]){
   const untouched=await detail(id);
   assert.equal(untouched.record.stage_id,qualified);
   assert.deepEqual(untouched.movementHistory,[]);
   assert.ok(!untouched.timeline.some((entry:{id:string})=>entry.id===signalId),'the completion only appears on the selected deal');
  }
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
  assert.equal((await upload(capturedMeetingFile(startedAt,startedAt+60000,'ambiguous-completion'))).captured,1);
  await accept(await linkProposal('meeting.completed'),{});
  await process();
  assert.equal((await json('/api/workflows')).runs.length,1,'an acceptance without a deal choice cannot advance either of several deals');

  await json(`/api/workflows/${workflow.id}/pause`,{});
  const {workflow:material}=await json('/api/workflows',{name:'Approve a meeting-driven amount change',definition:{
   trigger:{kind:'activity_logged',recordType:'opportunity',activityKind:'meeting'},
   conditions:[{field:'title',operator:'equals',value:'Acme renewal'}],
   actions:[{kind:'set',field:'value_cents',value:10000}],delayMinutes:0,
  }});
  const materialPreview=await json(`/api/workflows/${material.id}/preview`,{});
  await json(`/api/workflows/${material.id}/activate`,{previewId:materialPreview.previewId});
  mock.timers.tick(60000);
  assert.equal((await upload(capturedMeetingFile(startedAt+180000,startedAt+240000,'material-completion'))).captured,1);
  const materialCompletion=await linkProposal('meeting.completed');
  await accept(materialCompletion,{opportunityId:sibling.id});
  await process();
  const materialApprovals=(await json('/api/workflows')).approvals;
  assert.equal(materialApprovals.length,1);
  await f.db.prepare('DELETE FROM timeline_entry_records WHERE timeline_entry_id=? AND record_id=?').bind(materialCompletion.signal_id,sibling.id).run();
  await json(`/api/workflows/approvals/${materialApprovals[0].id}/accept`,{},409);
  assert.equal((await detail(sibling.id)).record.value_cents,0,'approval cannot write after the deal loses the timeline evidence');
 }finally{
  mock.timers.reset();
  await f.dispose();
 }
}
