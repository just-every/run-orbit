import assert from 'node:assert/strict';
import type {TestContext} from 'node:test';
import {createId} from '../../src/core/shared/ids';
import {evidenceTools} from '../../src/core/features/agent-door/evidence';
import {handoffTools} from '../../src/core/features/agent-door/handoffs';
import {meetingTools} from '../../src/core/features/agent-door/meetings';
import {orbitPeople} from '../../src/core/features/agent-door/people';
import {recordHistoryTools} from '../../src/core/features/agent-door/record-history';
import {salesTools} from '../../src/core/features/agent-door/sales';
import type {NowOpportunity, OpportunityDetail} from '../../src/core/features/opportunities/contracts';
import type {BriefDeal} from '../../src/core/features/today/deal-order';
import {createDependencies} from './dependencies';
import {isolatedDatabase} from './isolated-database';
import {todayApp, type TodayApp} from './today-workspace';

async function sellerTools(db:D1Database, operator:string) {
  const unexpected=():never=>{throw new Error('No network needed to work the queue');};
  const bindings={DB:db,ASSETS:{fetch:unexpected,connect:unexpected}};
  const person=await orbitPeople(bindings).person(operator),agent={id:'sales',name:'Sales assistant'};
  assert.ok(person);
  const tools=[...evidenceTools(bindings),...meetingTools(bindings),...recordHistoryTools(bindings),...handoffTools(bindings),...salesTools(bindings)];
  return async <T>(name:string,args:Record<string,unknown>={})=>{
    const tool=tools.find(item=>item.name===name)!;
    const {result}=await tool.run(args,{
      db,person,agent,actor:{agent,for:{id:operator,name:person.name},label:agent.name},approvers:[],scopes:[tool.scope],
      operationId:createId(),idempotencyKey:tool.readOnly?null:createId(),origin:'https://orbit.test',seed:'orbit',door:'embedded',now:Date.now,emit:()=>{},
    });
    return result as T;
  };
}

const finish=(seller:TodayApp,id:string,outcome:'completed'|'skipped',note:string)=>
  seller.call('/api/v1/workbench/recommendations/'+id+'/complete',{body:{outcome,note}}).then(response=>response.status);

/** OPP-006/007/008. Reopen the same store as the next seller, with fresh HTTP and agent reads. */
export async function exerciseNextWork(context:TestContext) {
  const store=await isolatedDatabase();
  try {
    const day=createId(),night=createId(),deps=createDependencies(store.db);
    await deps.auth.ensureOperator({id:day,email:'robin@shift.test',displayName:'Robin'});
    await deps.auth.ensureOperator({id:night,email:'kit@shift.test',displayName:'Kit'});
    let seller=await todayApp(store.db,{operatorId:day});
    const detail=async(id:string)=>(await seller.json<{opportunity:OpportunityDetail}>('/api/v1/opportunities/'+id,{},200)).opportunity;
    const now=async(filters='')=>(await seller.json<{opportunities:NowOpportunity[]}>('/api/v1/opportunities/now'+filters,{},200)).opportunities;
    const deal=(name:string)=>seller.opportunity(name,'Studio '+name,'Buyer '+name,name+'@example.test',1000);
    const edit=async(id:string,field:'owner_id'|'value_cents',from:string|number|null,to:string|number)=>{
      const body={base:{[field]:from},changes:{[field]:to}};
      const saved=await seller.json<{changed:boolean}>('/api/v1/records/opportunity/'+id,{method:'PATCH',body},200);
      assert.equal(saved.changed,true);
    };
    const occurredAt=new Date(Date.now()-60_000).toISOString();
    const reply=async(id:string)=>(await seller.json<{id:string}>('/api/v1/workbench/opportunities/'+id+'/events',
      {body:{type:'email.replied',eventId:createId(),occurredAt,subject:'Can we start?'}},201)).id;
    const pilot=await deal('Pilot'),first=await reply(pilot);
    const before=await detail(pilot),original=before.recommendation!;
    assert.deepEqual(original.evidenceSignalIds,[first]);
    const note='Reviewed at the end of my shift';
    assert.equal(await finish(seller,original.id,'completed',note),200);
    const finished=await detail(pilot);
    assert.equal(finished.recommendation,null);
    assert.notEqual(finished.evaluation?.id,before.evaluation?.id);
    assert.ok(!(await now()).some(row=>row.id===pilot));
    await edit(pilot,'owner_id',before.ownerId,night);

    const renewal=await deal('Renewal');
    const chat=await seller.event(renewal,'chat.started','Can we talk?',5),answered=await reply(renewal);
    const handled=(await detail(renewal)).recommendation!;
    assert.deepEqual(handled.evidenceSignalIds,[chat,answered].sort());
    assert.equal(await finish(seller,handled.id,'completed','Answered the question'),200);

    const idle=await deal('Idle');
    const conversation=await seller.event(idle,'chat.started','Earlier conversation',2);
    const response=await reply(idle),closed=(await detail(idle)).recommendation!;
    assert.deepEqual(closed.evidenceSignalIds,[conversation,response].sort());
    assert.equal(await finish(seller,closed.id,'completed','Already answered'),200);

    const visit=await deal('Visit');
    await seller.event(visit,'meeting.booked','Walkthrough booked',0);
    const cancelled=await seller.event(visit,'meeting.cancelled','Walkthrough cancelled',0);
    // Deliberately put the higher value second by ID, independently of the clock.
    const [small,large]=[await deal('Oak'),await deal('Birch')].sort();
    assert.ok(small&&large);
    await edit(large,'value_cents',1000,900000);
    await reply(small);
    await reply(large);

    await store.close();
    await store.reopen();
    seller=await todayApp(store.db,{operatorId:night});
    let tool=await sellerTools(store.db,night);
    const brief=async()=>(await tool<{deals:BriefDeal[]}>('orbit.briefs.read')).deals;
    const history=async(id:string)=>(await tool<{entries:{kind:string;by:string;note:string;outcome:string}[]}>('orbit.records.history',{kind:'opportunity',id})).entries.filter(row=>row.kind==='action.completed');
    const handed=await detail(pilot);
    assert.equal(handed.ownerId,night);
    assert.notEqual(handed.evaluation?.id,finished.evaluation?.id);
    assert.deepEqual(handed.evaluation?.contributions,finished.evaluation?.contributions);
    assert.equal(handed.recommendation,null,'An owner edit must not issue the finished action again');
    assert.equal(handed.nextActionSignalId,null);
    assert.equal(handed.queueState,'none');
    assert.equal((await brief()).find(row=>row.id===pilot)?.queue_state,'none','The brief still includes new history');
    assert.equal(await finish(seller,original.id,'completed','Duplicate'),409);
    const done=finished.timeline.filter(row=>row.kind==='action.completed');
    assert.deepEqual(done.map(row=>[row.actorName,row.payload]),[['Robin',{recommendationId:original.id,outcome:'completed',note}]]);
    assert.deepEqual(handed.timeline.filter(row=>row.kind==='action.completed'),done);
    assert.deepEqual((await history(pilot)).map(row=>[row.by,row.outcome,row.note]),[['Robin','completed',note]]);
    const stageId=createId();
    await createDependencies(store.db).workspace.ensurePipelineStage({id:stageId,name:'Review',position:2});
    await seller.json('/api/v1/records/opportunity/'+pilot+'/move',{body:{stageId,reviewedStageId:handed.stageId}},200);
    const moved=await detail(pilot);
    assert.deepEqual([moved.stageId,moved.score,moved.queueState,moved.recommendation],[stageId,handed.score,'none',null]);

    const tied=(rows:{id:string}[])=>rows.map(row=>row.id).filter(id=>id===small||id===large);
    assert.deepEqual(tied(await now('?ownerId='+day+'&band=medium')),[small,large]);
    assert.deepEqual(tied(await brief()),[small,large],'NOW ties use deal ID even when the larger amount is second');
    for(const id of [small,large]){
      const action=(await detail(id)).recommendation!;
      assert.equal(await finish(seller,action.id,'skipped','Deferred'),200);
      await seller.event(id,'email.opened','Open report',0);
      assert.equal((await detail(id)).recommendation,null,'Inferred points do not give a skipped action new evidence');
      assert.deepEqual((await history(id)).map(row=>[row.by,row.outcome]),[['Kit','skipped']]);
    }
    assert.deepEqual(tied(await brief()),[large,small],'The rest of the brief still puts larger values first');

    await seller.json('/api/v1/workbench/opportunities/'+small+'/recommendation',{body:{}},200);
    const requested=(await detail(small)).recommendation!;
    assert.ok(requested,'An explicit request can reconsider the same evidence');
    await edit(small,'owner_id',day,night);
    const pending=(await detail(small)).recommendation;
    assert.ok(pending);
    assert.deepEqual(pending.evidenceSignalIds,requested.evidenceSignalIds,'An unfinished explicit follow-up survives reassignment');
    assert.equal(await finish(seller,requested.id,'completed','Before reassignment'),409);
    const other=await todayApp(store.db,{operatorId:day});
    const results=await Promise.all([seller,other].map(worker=>finish(worker,pending.id,'completed','Reviewed again')));
    assert.deepEqual(results.sort(),[200,409]);
    await edit(small,'value_cents',1000,1500);
    assert.equal((await detail(small)).recommendation,null);
    assert.deepEqual((await history(small)).map(row=>row.outcome),['completed','skipped'],'The skip and one explicit completion survive');

    const second=await reply(pilot),fresh=await detail(pilot);
    assert.deepEqual([fresh.queueState,fresh.queueReason,fresh.nextActionSignalId],['now','Customer reply',second]);
    assert.notEqual(fresh.recommendation?.id,original.id);
    assert.deepEqual(fresh.recommendation?.evidenceSignalIds,[first,second].sort(),'A different reply counts even with identical time and subject');
    assert.deepEqual(fresh.timeline.filter(row=>row.kind==='action.completed'),done);

    const checkMeeting=async(id:string,signal:string,reason='Meeting cancelled')=>{
      const record=await detail(id);
      assert.equal((await now()).find(row=>row.id===id)?.queueReason,reason);
      assert.equal((await brief()).find(row=>row.id===id)?.queue_reason,reason);
      assert.deepEqual([record.queueState,record.queueReason,record.nextActionSignalId],['now',reason,signal]);
      assert.deepEqual(record.evaluation?.contributions.map(row=>row.signalType),['meeting.booked']);
      return record;
    };
    await checkMeeting(visit,cancelled);
    // An explicit, dated next step can answer a cancellation. A change of value leaves it waiting.
    const dueAt=new Date(Date.now()+86_400_000).toISOString();
    const plan=async(id:string,signal:string,expected='next')=>{
      const saved=await tool<{target:string;revision:string;audienceRevision:string}>('orbit.handoffs.read',{opportunity_id:id,id:createId()});
      const {queue}=await tool<{queue:{state:string}}>('orbit.handoffs.upsert',{
        target:saved.target,source_revision:saved.revision,audience_revision:saved.audienceRevision,idempotency_key:createId(),
        content:{title:'Review new dates',description:'',assigneeId:null,dueAt,status:'open',evidence:[signal]},
      });
      assert.equal(queue.state,expected,'The dated handoff must cite the current change on the action card');
    };
    await plan(visit,cancelled);
    await edit(visit,'value_cents',1000,1500);
    const waiting=(await brief()).find(row=>row.id===visit)!;
    assert.deepEqual([waiting.queue_state,waiting.queue_reason,waiting.next_due_at],['next','Waiting for: Review new dates',dueAt]);
    // Two different cancellations can have the same occurred time. Cite the one that brought it back.
    const again=await seller.json<{id:string}>('/api/v1/workbench/opportunities/'+visit+'/events',{body:{
      type:'meeting.cancelled',eventId:createId(),occurredAt:(await detail(visit)).signals.find(row=>row.id===cancelled)!.occurredAt,subject:'Second visit cancelled'}},201);
    await checkMeeting(visit,again.id);
    assert.equal((await brief()).find(row=>row.id===visit)?.next_due_at,null);
    const bounce=await seller.event(visit,'email.bounced','Delivery failure',1);
    await seller.event(visit,'meeting.cancelled','Another cancellation',0);
    const urgent=await detail(visit);
    assert.deepEqual([urgent.queueReason,urgent.nextActionSignalId],['Delivery problem',bounce]);

    const demo=await deal('Demo');
    const start=new Date(Date.parse(occurredAt)+3600000).toISOString();
    const diary=(opportunity_id:string,title:string)=>(status:string,event_id=status,secondsEarlier=0,booking_id='demo',starts_at=start,source='Trial diary')=>tool<{signal_id:string;recorded:boolean}>('orbit.meetings.record',{
      opportunity_id,source,booking_id,event_id,status,occurred_at:new Date(Date.parse(occurredAt)-secondsEarlier*1000).toISOString(),
      starts_at,invitee_email:title+'@example.test',title,
    });
    const meeting=diary(demo,'Demo');
    await meeting('booked','booked',300);
    await meeting('rescheduled','moved',100);
    const rescheduled=await detail(demo);
    const late=await meeting('cancelled','old',200);
    const unchanged=await detail(demo);
    assert.ok(unchanged.signals.some(row=>row.id===late.signal_id));
    assert.equal(unchanged.queueReason,rescheduled.queueReason,'A report older than the reschedule cannot move this booking');
    const cancelledDemo=await meeting('cancelled','cancel-first',90);
    const newStart=new Date(Date.parse(start)+86_400_000).toISOString();
    // Move the two bookings in the opposite order to their cancellations.
    const cancelledOther=await meeting('cancelled','cancel-other',85,'other');
    await checkMeeting(demo,cancelledOther.signal_id);
    await meeting('rescheduled','different-booking',80,'other',newStart);
    await meeting('rescheduled','different-calendar',75,'demo',newStart,'Second diary');
    await meeting('rescheduled','older-move',95,'demo',newStart);
    await checkMeeting(demo,cancelledDemo.signal_id);
    // Both writers may have seen the cancellation. Commit order must not decide the new time.
    const [movedDemo,racing]=await Promise.all([
      meeting('rescheduled','new-time',70,'demo',newStart),
      meeting('cancelled','racing-cancellation',80),
    ]);
    assert.equal((await meeting('rescheduled','new-time',70,'demo',newStart)).recorded,false);
    await meeting('cancelled','delayed',85);
    await meeting('rescheduled','delayed-move',82);
    const current=await checkMeeting(demo,movedDemo.signal_id,'Meeting rescheduled');
    assert.equal(current.nextActionMeetingStart,newStart);
    assert.deepEqual(current.evaluation,rescheduled.evaluation);
    assert.equal(current.recommendation,null);
    assert.ok(current.signals.some(row=>row.id===cancelledDemo.signal_id&&row.type==='meeting.cancelled'));
    assert.ok(current.signals.some(row=>row.id===racing.signal_id&&row.type==='meeting.cancelled'));
    assert.equal(current.signals.filter(row=>row.id===movedDemo.signal_id).length,1);
    const sales=await tool<{deals:{calls:{signal_id:string;starts_at:string}[]}[]}>('orbit.sales.list',{opportunity_id:demo});
    assert.equal(sales.deals[0]!.calls.find(call=>call.signal_id===movedDemo.signal_id)?.starts_at,newStart);
    await plan(demo,cancelledDemo.signal_id,'now');
    await plan(demo,movedDemo.signal_id);
    await meeting('rescheduled','revised-time',65);
    assert.equal((await brief()).find(row=>row.id===demo)?.next_due_at,dueAt);
    const change=await meeting('cancelled');
    await checkMeeting(demo,change.signal_id);
    await meeting('cancelled','another-old',150);
    assert.equal((await detail(demo)).nextActionSignalId,change.signal_id);
    assert.equal((await detail(demo)).recommendation,null,'A reported meeting remains inferred');
    await plan(demo,change.signal_id);
    // A backdated change on a different booking can still be new work.
    const another=await meeting('cancelled','other-change',60,'other-booking');
    await checkMeeting(demo,another.signal_id);
    await plan(demo,another.signal_id);
    // Planned cancellations stay answered when the last outstanding one moves.
    await meeting('cancelled','third-cancel',55,'third');
    const third=await meeting('rescheduled','third-move',50,'third',newStart);
    await meeting('booked','third-original',120,'third');
    const lastMove=await detail(demo);
    assert.deepEqual([lastMove.queueReason,lastMove.nextActionSignalId],['Meeting rescheduled',third.signal_id]);
    await plan(demo,third.signal_id);
    const missed=await tool<{signal_id:string}>('orbit.meetings.record',{
      opportunity_id:demo,source:'Trial diary',booking_id:'earlier',event_id:'missed',status:'no_show',occurred_at:occurredAt,
      starts_at:new Date(Date.parse(occurredAt)-3600000).toISOString(),invitee_email:'demo@example.test',title:'Earlier demo',
    });
    const noShow=await detail(demo);
    assert.deepEqual([noShow.queueReason,noShow.nextActionSignalId],['Meeting no-show',missed.signal_id]);
    const priorityReply=await reply(demo);
    assert.equal((await meeting('cancelled')).recorded,false);
    const laterCancellation=await seller.event(demo,'meeting.cancelled','Second cancellation',0);
    assert.equal((await detail(demo)).queueReason,'Customer reply');
    assert.equal((await detail(demo)).nextActionSignalId,priorityReply);
    await plan(demo,laterCancellation,'now');
    await plan(demo,priorityReply);
    await seller.json('/api/v1/records/opportunity/'+demo+'/lifecycle',{body:{state:'lost',reason:'No further meetings'}},200);
    await seller.event(demo,'meeting.cancelled','After closing',0);
    assert.equal((await detail(demo)).queueState,'none');
    assert.ok(!(await brief()).some(row=>row.id===demo));

    // The original booking may arrive last and raise the band. It is still history.
    const delayed=await deal('Delayed'),report=diary(delayed,'Delayed');
    await report('cancelled','cancelled',90,'delayed');
    const latest=await report('rescheduled','rescheduled',60,'delayed',newStart);
    await report('booked','booked',120,'delayed');
    const raised=await checkMeeting(delayed,latest.signal_id,'Meeting rescheduled');
    assert.deepEqual([raised.score,raised.band],[45,'medium']);
    await plan(delayed,latest.signal_id);

    // A dated plan can already be in place when that original booking turns up.
    const planned=await deal('Planned'),schedule=diary(planned,'Planned');
    await schedule('cancelled','cancelled',90,'planned');
    const move=await schedule('rescheduled','rescheduled',60,'planned',newStart);
    await plan(planned,move.signal_id);
    await schedule('booked','booked',120,'planned');
    const kept=(await brief()).find(row=>row.id===planned)!;
    assert.deepEqual([kept.queue_state,kept.next_due_at,(await detail(planned)).score],['next',dueAt,45]);
    const answer=await reply(planned);
    await schedule('rescheduled','another-move',30,'planned');
    const back=await detail(planned);
    assert.deepEqual([back.queueState,back.queueReason,back.nextActionSignalId],['now','Customer reply',answer]);

    // Four weeks later the chat has aged out, but the same reply still scores.
    const clock=context.mock.timers;
    clock.enable({apis:['Date'],now:Date.now()+28*86_400_000});
    try {
      seller=await todayApp(store.db,{operatorId:night});
      await edit(renewal,'owner_id',day,night);
      const aged=await detail(renewal);
      assert.deepEqual(aged.evaluation?.contributions.map(row=>[row.signalId,row.contribution]),[[answered,3]]);
      assert.deepEqual(aged.signals.map(row=>row.id),[answered,chat]);
      assert.deepEqual([aged.recommendation,aged.nextActionSignalId,aged.queueState],[null,null,'none']);
      assert.equal(await finish(seller,handled.id,'completed','Duplicate'),409);
      assert.deepEqual((await history(renewal)).map(row=>[row.by,row.outcome,row.note]),[['Robin','completed','Answered the question']]);
      await seller.json('/api/v1/workbench/opportunities/'+renewal+'/recommendation',{body:{}},200);
      const intentional=(await detail(renewal)).recommendation;
      assert.ok(intentional,'A seller can deliberately ask for a new action on the surviving reply');
      assert.deepEqual(intentional.evidenceSignalIds,[answered]);
      clock.tick(1);
      await edit(renewal,'value_cents',1000,1500);
      const active=(await detail(renewal)).recommendation!;
      assert.deepEqual(active.evidenceSignalIds,[answered]);
      assert.equal(await finish(seller,active.id,'skipped','No further work'),200);
      assert.equal((await detail(renewal)).recommendation,null);
      const incoming=await seller.event(renewal,'email.replied','Can we start?',0);
      const reopened=await detail(renewal);
      assert.deepEqual([reopened.queueState,reopened.queueReason,reopened.nextActionSignalId],['now','Customer reply',incoming]);
      assert.deepEqual(reopened.recommendation?.evidenceSignalIds,[answered,incoming].sort());

      // No intervention on this deal for 29 days. Reassign after a cold restart,
      // when only one point from the original pair of signals still counts.
      await store.close();
      clock.tick(86_400_000);
      await store.reopen();
      seller=await todayApp(store.db,{operatorId:night});
      tool=await sellerTools(store.db,night);
      await edit(idle,'owner_id',day,night);
      const pickedUp=await detail(idle);
      assert.deepEqual(pickedUp.evaluation?.contributions.map(row=>[row.signalId,row.contribution]),[[response,1]]);
      assert.deepEqual([pickedUp.ownerId,pickedUp.queueState,pickedUp.recommendation,pickedUp.nextActionSignalId],[night,'none',null,null]);
      const selected='?ownerId='+night+'&stageId='+pickedUp.stageId;
      assert.ok(!(await now(selected+'&band=low')).some(row=>row.id===idle));
      assert.equal(await finish(seller,closed.id,'completed','Duplicate after restart'),409);
      assert.deepEqual((await history(idle)).map(row=>[row.by,row.note]),[['Robin','Already answered']]);
      const freshReply=await seller.event(idle,'email.replied','Can we start?',0);
      const action=await detail(idle);
      assert.deepEqual([action.queueReason,action.nextActionSignalId],['Customer reply',freshReply]);
      assert.deepEqual(action.recommendation?.evidenceSignalIds,[response,freshReply].sort());
      assert.equal((await now(selected+'&band=medium')).filter(row=>row.id===idle).length,1);
      assert.equal((await history(idle)).length,1);
    } finally {clock.reset();}
    assert.equal(await store.db.prepare('SELECT COUNT(*) AS n FROM outbound_messages').first('n'),0);
  } finally {
    await store.dispose();
  }
}
