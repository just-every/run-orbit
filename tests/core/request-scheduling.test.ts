import assert from 'node:assert/strict';
import {test} from 'node:test';
import {isolatedDatabase} from '../support/isolated-database';
import {createApp} from '../support/app';
import {createDependencies} from '../support/dependencies';
import {WorkbenchRepository} from '../../src/core/features/workbench/repository';
import {runHostedTimers,schedulerStatus} from '../../src/core/features/outreach/scheduler';
import {createId} from '../../src/core/shared/ids';

test('a fresh hosted schedule sends once through ordinary requests racing Cron, and due follow-ups return to NOW',async context=>{
 const platform=await isolatedDatabase(),db=platform.db;
 context.mock.timers.enable({apis:['Date'],now:Date.parse('2030-01-07T10:00:00Z')});
 const background:Promise<unknown>[]=[];
 let release!:()=>void;
 const submitted=new Promise<void>(resolve=>{release=resolve;});
 try{
  const deps=createDependencies(db),actor='request-timer-operator';
  await deps.auth.ensureOperator({id:actor,email:'owner@request-timer.test',displayName:'Avery Patel'});
  await deps.workspace.ensureWorkspace({name:'Northstar Studio',timezone:'UTC',currency:'USD',workingHours:{},staleIntervalDays:14,awaitingResponseWorkingDays:5,freeMailDomains:[]});
  await deps.workspace.ensurePipelineStage({id:'request-timer-stage',name:'Proposal',position:1});
  const opportunity=await new WorkbenchRepository(db).createOpportunity({title:'Northstar renewal',companyName:'Northstar Studio',contactName:'Maya Chen',email:'maya@northstar.example',stageId:'request-timer-stage',valueCents:240000},actor);
  const contact=await db.prepare('SELECT contact_id FROM opportunity_contacts WHERE opportunity_id=?').bind(opportunity.id).first<{contact_id:string}>();
  let calls=0,start!:()=>void;
  const started=new Promise<void>(resolve=>{start=resolve;});
  const mail={send:async()=>{calls++;start();await submitted;return{providerMessageId:'synthetic-provider-receipt'};}};
  const app=createApp({database:db,assets:{fetch:async()=>new Response(null,{status:404})},outboundMail:mail,hosted:true});
  const session=await deps.auth.createSession(actor);
  const api=(path:string,body?:unknown)=>app.request(`https://orbit.test/api/v1${path}`,{method:body?'POST':'GET',headers:{Cookie:`__Host-orbit_session=${session.token}`,Origin:'https://orbit.test','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined},undefined,{waitUntil(promise:Promise<unknown>){background.push(promise);void promise.catch(()=>{});},passThroughOnException(){}} as ExecutionContext);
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

  // OPP-007: a manual transition uses the same queue without replacing an existing NOW reason.
  const manual=await api('/records/opportunity',{title:'Harbor manual review',stage_id:closeStage,owner_id:null,value_cents:10000});
  assert.equal(manual.status,201,await manual.clone().text());
  const {id:manualId}=await manual.json() as {id:string};
  const dealPath=`/records/opportunity/${manualId}`,putInNow=dealPath+'/put-in-now';
  const readManual=async()=>(await api(dealPath)).json() as Promise<{record:Deal;timeline:Entry[]}>;
  const beforeManual=await readManual();
  assert.equal(beforeManual.record.queue_state,'none');
  assert.equal((await api(putInNow,{reason:'  '})).status,400);
  assert.equal((await api(`/records/opportunity/${createId()}/put-in-now`,{reason:'Unknown deal'})).status,404);
  const reason='Review the revised proposal before Friday';
  const racing=await Promise.all([api(putInNow,{reason}),api(putInNow,{reason})]);
  const changes=await Promise.all(racing.map(async response=>{
   assert.equal(response.status,200,await response.clone().text());
   return (await response.json() as {changed:boolean}).changed;
  }));
  assert.deepEqual(changes.sort(),[false,true]);
  const repeat=await api(putInNow,{reason:'Do not replace the original reason'});
  assert.equal(repeat.status,200);
  assert.deepEqual(await repeat.json(),{id:manualId,changed:false});
  const nativeRepeat=await app.request(`https://orbit.test/api/v1${putInNow}`,{
   method:'POST',headers:{Cookie:`__Host-orbit_session=${session.token}`,Origin:'https://orbit.test'},body:new URLSearchParams({reason}),
  });
  assert.equal(nativeRepeat.status,303);
  assert.equal(nativeRepeat.headers.get('Location'),`/app/opportunities/${manualId}`);
  const afterManual=await readManual(),manualEvents=afterManual.timeline.filter(entry=>entry.kind==='queue.now');
  assert.equal(afterManual.record.queue_state,'now');
  assert.equal((await readNow()).find(deal=>deal.id===manualId)?.queueReason,'Operator prioritized');
  for(const field of ['score','band','owner_id','stage_id','lifecycle'] as const)assert.equal(afterManual.record[field],beforeManual.record[field]);
  assert.equal(manualEvents.length,1);
  assert.deepEqual(JSON.parse(manualEvents[0].payload_json),{opportunityId:manualId,reason,previousState:'none'});
  assert.equal(manualEvents[0].actor_type,'operator');
  assert.equal(manualEvents[0].actor_id,actor);
  assert.equal(manualEvents[0].actor_name,'Avery Patel');
  assert.equal((await api(dealPath+'/lifecycle',{state:'won',reason:'Customer signed'})).status,200);
  assert.equal((await api(putInNow,{reason})).status,409);
  const closed=await readManual();
  assert.equal(closed.record.queue_state,'none');
  assert.deepEqual(closed.timeline.filter(entry=>entry.kind==='queue.now'),manualEvents);
  assert.equal((await readNow()).some(deal=>deal.id===manualId),false);

  const nextDeal=await new WorkbenchRepository(db).createOpportunity({title:'Manual review before scheduled send',companyName:'Harbor Labs',contactName:'Alex Kim',email:'alex@harbor.example',stageId:closeStage,valueCents:10000},actor);
  const nextContact=await db.prepare('SELECT contact_id FROM opportunity_contacts WHERE opportunity_id=?').bind(nextDeal.id).first<string>('contact_id');
  const draftResponse=await request(`opportunities/${nextDeal.id}/drafts`,{contactId:nextContact,subject:'Scheduled review',body:'Here is the reviewed follow-up.'});
  assert.equal(draftResponse.status,201,await draftResponse.clone().text());
  const nextDraft=await draftResponse.json() as {id:string};
  const scheduled=await request(`drafts/${nextDraft.id}/approve`,{revision:1,scheduledAt:'2030-01-07T12:00:00Z'});
  assert.equal(scheduled.status,200,await scheduled.clone().text());
  const nextMessage=await scheduled.json() as {id:string};
  const nextPath=`/records/opportunity/${nextDeal.id}`;
  assert.equal(((await (await api(nextPath)).json()) as {record:Deal}).record.queue_state,'next');
  const nativeMove=await app.request(`https://orbit.test/api/v1${nextPath}/put-in-now`,{
   method:'POST',headers:{Cookie:`__Host-orbit_session=${session.token}`,Origin:'https://orbit.test'},body:new URLSearchParams({reason}),
  });
  assert.equal(nativeMove.status,303);
  assert.equal(nativeMove.headers.get('Location'),`/app/opportunities/${nextDeal.id}`);
  const moved=await (await api(nextPath)).json() as {record:Deal;timeline:Entry[]};
  assert.equal(moved.record.queue_state,'now');
  assert.deepEqual(moved.timeline.filter(entry=>entry.kind==='queue.now').map(entry=>JSON.parse(entry.payload_json)),[{opportunityId:nextDeal.id,reason,previousState:'next'}]);
  assert.equal(await db.prepare('SELECT state FROM outbound_messages WHERE id=?').bind(nextMessage.id).first('state'),'scheduled');
  await Promise.all(background);
 }finally{release();await Promise.allSettled(background);context.mock.timers.reset();await platform.dispose();}
});
