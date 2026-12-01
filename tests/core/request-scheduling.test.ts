import assert from 'node:assert/strict';
import {test} from 'node:test';
import {isolatedDatabase} from '../support/isolated-database';
import {createApp} from '../support/app';
import {createDependencies} from '../support/dependencies';
import {WorkbenchRepository} from '../../src/core/features/workbench/repository';
import {runHostedTimers,schedulerStatus} from '../../src/core/features/outreach/scheduler';
import {createId} from '../../src/core/shared/ids';
import type {NowOpportunity, OpportunityDetail} from '../../src/core/features/opportunities/contracts';

async function proveScoreDecay(
 request: (path: string, body?: unknown, method?: string) => Promise<Response>,
 tick: (days: number) => Promise<void>,
 stageId: string
) {
 const day = 86400000, start = Date.now();
 const date = (days: number) => new Date(start + days * day).toISOString();
 const json = async <T>(path: string, body?: unknown, status = 200, method?: string): Promise<T> => {
  const response = await request(path,body,method);
  assert.equal(response.status,status,await response.clone().text());
  return response.json() as Promise<T>;
 };
 const deal = async (title: string) => (await json<{id:string}>('/workbench/opportunities',{
  title,stageId,companyName:title,contactName:'Buyer',email:`${createId()}@decay.example`,valueCents:10000
 },201)).id;
 const event = async (id: string, type: string, age: number) => (await json<{id:string}>(`/workbench/opportunities/${id}/events`,{
  type,subject:`Customer evidence for ${type}`,occurredAt:date(-age),eventId:createId()
 },201)).id;
 const detail = async (id: string) => (await json<{opportunity:OpportunityDetail}>(`/opportunities/${id}`)).opportunity;
 const older = await deal('Older evidence'), newer = await deal('Newer evidence'), closed = await deal('Closed evidence');
 const reply = await event(older,'email.replied',2), meeting = await event(older,'meeting.booked',2);
 const newerMeeting = await event(newer,'meeting.booked',0);
 const originalEvaluation = (await detail(older)).evaluation?.id;
 await json(`/records/opportunity/${older}`,{changes:{value_cents:11000},base:{value_cents:10000}},200,'PATCH');
 await event(closed,'email.replied',2);
 await json(`/records/opportunity/${closed}/lifecycle`,{state:'won',reason:'Signed'});
 const closedBefore = await detail(closed);
 const rank = async () => (await json<{opportunities:NowOpportunity[]}>('/opportunities/now')).opportunities
  .filter(({id})=>[older,newer,closed].includes(id)).map(({id,score,band})=>({id,score,band}));
 const before = await detail(older);
 assert.equal(before.valueCents,11000);
 assert.ok(originalEvaluation);
 assert.notEqual(before.evaluation?.id,originalEvaluation,'Editing an open deal evaluates its weighted evidence');
 assert.deepEqual(await rank(),[{id:older,score:79,band:'high'},{id:newer,score:45,band:'medium'}]);
 assert.equal(before.evaluation?.policyVersion,'opportunity.scoring.v1');
 assert.deepEqual(before.evaluation.contributions.map(({signalId,contribution})=>[signalId,contribution]),[[meeting,42],[reply,37]]);

 await tick(15);
 const aged = await detail(older);
 assert.equal(aged.evaluation?.evaluatedAt,date(15));
 assert.deepEqual(aged.evaluation.contributions.map(({signalId,contribution})=>[signalId,contribution]),[[meeting,20],[reply,17]]);
 assert.deepEqual(await rank(),[{id:older,score:37,band:'low'},{id:newer,score:23,band:'low'}]);

 await tick(13);
 const expired = await detail(older), remaining = await detail(newer);
 assert.equal(expired.evaluation?.evaluatedAt,date(28));
 assert.deepEqual(expired.evaluation.contributions,[]);
 assert.equal(expired.lastContributingSignalAt,null);
 assert.deepEqual(expired.signals,before.signals,'Expired evidence stays in the record');
 assert.deepEqual(remaining.evaluation?.contributions.map(({signalId,contribution})=>[signalId,contribution]),[[newerMeeting,3]]);
 assert.deepEqual(await rank(),[{id:newer,score:3,band:'low'},{id:older,score:0,band:'low'}]);
 for (const field of ['lifecycle','stageId','ownerId','queueState','queueReason'] as const)
  assert.equal(expired[field],before[field],`Score decay preserves ${field}`);
 const closedAfter = await detail(closed);
 assert.equal(closedAfter.lifecycle,'won');
 assert.deepEqual(closedAfter.evaluation,closedBefore.evaluation,'Closed deals keep their last evaluation');

 await tick(0);
 assert.deepEqual((await detail(older)).evaluation,expired.evaluation);
 assert.deepEqual((await detail(newer)).evaluation,remaining.evaluation,'Repeated and racing Cron ticks are idempotent');
}

test('a fresh hosted schedule sends once through ordinary requests racing Cron, and due follow-ups return to NOW',async context=>{
 const platform=await isolatedDatabase(),db=platform.db;
 context.mock.timers.enable({apis:['Date'],now:Date.parse('2030-01-07T10:00:00Z')});
 const background:Promise<unknown>[]=[];
 let release!:()=>void;
 const submitted=new Promise<void>(resolve=>{release=resolve;});
 try{
  const deps=createDependencies(db),actor=createId();
  await deps.auth.ensureOperator({id:actor,email:'owner@request-timer.test',displayName:'Avery Patel'});
  await deps.workspace.ensureWorkspace({name:'Northstar Studio',timezone:'UTC',currency:'USD',workingHours:{},staleIntervalDays:14,awaitingResponseWorkingDays:5,freeMailDomains:[]});
  await deps.workspace.ensurePipelineStage({id:'request-timer-stage',name:'Proposal',position:1});
  const opportunity=await new WorkbenchRepository(db).createOpportunity({title:'Northstar renewal',companyName:'Northstar Studio',contactName:'Maya Chen',email:'maya@northstar.example',stageId:'request-timer-stage',valueCents:240000},actor);
  const contact=await db.prepare('SELECT contact_id FROM opportunity_contacts WHERE opportunity_id=?').bind(opportunity.id).first<{contact_id:string}>();
  let calls=0,start!:()=>void;
  const started=new Promise<void>(resolve=>{start=resolve;});
  const mail={send:async()=>{calls++;start();await submitted;return{providerMessageId:'synthetic-provider-receipt'};}};
  const app=createApp({database:db,assets:{fetch:async()=>new Response(null,{status:404})},outboundMail:mail,hosted:true});
  let session=await deps.auth.createSession(actor);
  const api=(path:string,body?:unknown,method=body?'POST':'GET')=>app.request(`https://orbit.test/api/v1${path}`,{method,headers:{Cookie:`__Host-orbit_session=${session.token}`,Origin:'https://orbit.test','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined},undefined,{waitUntil(promise:Promise<unknown>){background.push(promise);void promise.catch(()=>{});},passThroughOnException(){}} as ExecutionContext);
  const request=(path:string,body?:unknown)=>api(`/workbench/${path}`,body);
  const draft=await (await request(`opportunities/${opportunity.id}/drafts`,{contactId:contact!.contact_id,subject:'Renewal details',body:'Here is the exact reviewed renewal.'})).json() as {id:string};
  const approval=await request(`drafts/${draft.id}/approve`,{revision:1,scheduledAt:'2030-01-07T10:02:00Z'});
  assert.equal(approval.status,200);
  const message=await approval.json() as {id:string;state:string};assert.equal(message.state,'scheduled');
  await request(`opportunities/${opportunity.id}/messages`);await Promise.all(background.splice(0));
  assert.equal((await schedulerStatus(db)).lastRunAt,null);assert.equal(calls,0);
  // A distinct, unassigned deal crosses its close deadline without a sales-state edit.
  const closeStage=createId(),closeAt='2030-01-07T10:02:00.000Z';
  await deps.workspace.ensurePipelineStage({id:closeStage,name:'Close review',position:2});
  const created=await api('/records/opportunity',{title:'Harbor close review',stage_id:closeStage,owner_id:null,value_cents:150000,expected_close_at:closeAt});
  assert.equal(created.status,201,await created.clone().text());
  const closeDeal=await created.json() as {id:string};
  type Deal={id:string;score:number;band:string;owner_id:string|null;stage_id:string;lifecycle:string;queue_state:string;queue_reason:string|null;expected_close_at:string};
  type Entry={kind:string;actor_type:string;actor_id:string|null;actor_name:string|null;source:string;occurred_at:string;payload_json:string};
  const readClose=async()=>{
   const response=await api(`/records/opportunity/${closeDeal.id}`);
   assert.equal(response.status,200);
   return response.json() as Promise<{record:Deal;timeline:Entry[]}>;
  };
  const readNow=async()=>{
   const response=await api('/opportunities/now');
   assert.equal(response.status,200);
   return (await response.json() as {opportunities:Array<{id:string;queueReason:string;score:number;band:string;ownerId:string|null;stageId:string;lifecycle:string}>}).opportunities;
  };
  await readClose();await Promise.all(background.splice(0));
  const beforeClose=await readClose();
  assert.equal(beforeClose.record.expected_close_at,closeAt);
  assert.equal(beforeClose.record.queue_state,'none');
  assert.equal(beforeClose.record.owner_id,null);
  assert.equal(beforeClose.record.lifecycle,'open');
  assert.equal(beforeClose.timeline.filter(entry=>entry.kind==='queue.now').length,0);
  assert.equal((await readNow()).some(row=>row.id===closeDeal.id),false);
  await Promise.all(background.splice(0));
  // Another customer's awaiting-response deadline is processed by the same kick.
  const followup=await new WorkbenchRepository(db).createOpportunity({title:'Harbor follow-up',companyName:'Harbor Labs',contactName:'Sam Lee',email:'sam@harbor.example',stageId:'request-timer-stage',valueCents:90000},actor);
  await db.prepare("UPDATE opportunities SET queue_state='next',next_due_at='2030-01-07T10:02:00.000Z' WHERE id=?").bind(followup.id).run();
  context.mock.timers.tick(120001);
  await request(`opportunities/${opportunity.id}/messages`);await Promise.race([started,Promise.all(background).then(()=>{throw new Error('Due request completed without submitting the scheduled message');})]);
  assert.equal((await schedulerStatus(db)).lastRunAt,null,'Request work never claims a Cron tick');
  const cron=runHostedTimers(db,mail);
  await Promise.all([request(`opportunities/${opportunity.id}/messages`),request(`opportunities/${opportunity.id}/messages`)]);
  release();await Promise.all([...background,cron]);
  await runHostedTimers(db,mail);
  const history=await (await request(`opportunities/${opportunity.id}/messages`)).json() as {messages:Array<{id:string;state:string}>};
  assert.equal(history.messages.find(row=>row.id===message.id)?.state,'accepted');assert.equal(calls,1);
  assert.equal(await db.prepare('SELECT attempt_count FROM outbound_messages WHERE id=?').bind(message.id).first('attempt_count'),1);
  assert.equal(await db.prepare('SELECT queue_state FROM opportunities WHERE id=?').bind(followup.id).first('queue_state'),'now');
  assert.equal(await db.prepare("SELECT COUNT(*) FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id WHERE r.record_id=? AND t.kind='queue.now'").bind(followup.id).first('COUNT(*)'),1);
  await Promise.all(background.splice(0));
  const afterClose=await readClose(),nowClose=(await readNow()).filter(row=>row.id===closeDeal.id);
  assert.equal(afterClose.record.queue_state,'now');
  assert.equal(afterClose.record.queue_reason,'Expected close date passed');
  assert.equal(afterClose.record.expected_close_at,closeAt);
  for(const field of ['score','band','owner_id','stage_id','lifecycle'] as const)assert.equal(afterClose.record[field],beforeClose.record[field],`Close deadline preserves ${field}`);
  assert.equal(nowClose.length,1);
  assert.equal(nowClose[0].queueReason,'Expected close date passed');
  assert.equal(nowClose[0].score,beforeClose.record.score);assert.equal(nowClose[0].band,beforeClose.record.band);
  assert.equal(nowClose[0].ownerId,null);assert.equal(nowClose[0].stageId,closeStage);assert.equal(nowClose[0].lifecycle,'open');
  const transitions=afterClose.timeline.filter(entry=>entry.kind==='queue.now');
  assert.equal(transitions.length,1,'Racing and repeated timers record one close-deadline transition');
  assert.deepEqual(JSON.parse(transitions[0].payload_json),{opportunityId:closeDeal.id,reason:'Expected close date passed'});
  assert.equal(transitions[0].source,'timer');assert.equal(transitions[0].actor_type,'feature');
  assert.equal(transitions[0].actor_id,null);assert.equal(transitions[0].actor_name,null);
  assert.equal(transitions[0].occurred_at,new Date().toISOString());
  await Promise.all(background);
  await proveScoreDecay(api,async days=>{
   await Promise.all(background.splice(0));
   context.mock.timers.tick(days*86400000);
   if(days)session=await deps.auth.createSession(actor);
   await Promise.all([runHostedTimers(db,mail),runHostedTimers(db,mail)]);
  },closeStage);
 }finally{release();await Promise.allSettled(background);context.mock.timers.reset();await platform.dispose();}
});
