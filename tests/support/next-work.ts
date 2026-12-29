import assert from 'node:assert/strict';
import {createId} from '../../src/core/shared/ids';
import {evidenceTools} from '../../src/core/features/agent-door/evidence';
import {handoffTools} from '../../src/core/features/agent-door/handoffs';
import {meetingTools} from '../../src/core/features/agent-door/meetings';
import {orbitPeople} from '../../src/core/features/agent-door/people';
import {recordHistoryTools} from '../../src/core/features/agent-door/record-history';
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
  const tools=[...evidenceTools(bindings),...meetingTools(bindings),...recordHistoryTools(bindings),...handoffTools(bindings)];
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
export async function exerciseNextWork() {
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
    const tool=await sellerTools(store.db,night);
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

    const checkCancellation=async(id:string,signal:string)=>{
      const record=await detail(id);
      assert.equal((await now()).find(row=>row.id===id)?.queueReason,'Meeting cancelled');
      assert.equal((await brief()).find(row=>row.id===id)?.queue_reason,'Meeting cancelled');
      assert.equal(record.nextActionSignalId,signal);
      assert.deepEqual(record.evaluation?.contributions.map(row=>row.signalType),['meeting.booked']);
    };
    await checkCancellation(visit,cancelled);
    // An explicit, dated next step can answer a cancellation. A change of value leaves it waiting.
    const dueAt=new Date(Date.now()+86_400_000).toISOString();
    const plan=async(id:string,signal:string)=>{
      const saved=await tool<{target:string;revision:string;audienceRevision:string}>('orbit.handoffs.read',{opportunity_id:id,id:createId()});
      const {queue}=await tool<{queue:{state:string}}>('orbit.handoffs.upsert',{
        target:saved.target,source_revision:saved.revision,audience_revision:saved.audienceRevision,idempotency_key:createId(),
        content:{title:'Review new dates',description:'',assigneeId:null,dueAt,status:'open',evidence:[signal]},
      });
      assert.equal(queue.state,'next','A handoff can answer the cancellation on the action card');
    };
    await plan(visit,cancelled);
    await edit(visit,'value_cents',1000,1500);
    const waiting=(await brief()).find(row=>row.id===visit)!;
    assert.deepEqual([waiting.queue_state,waiting.queue_reason,waiting.next_due_at],['next','Waiting for: Review new dates',dueAt]);
    // Two different cancellations can have the same occurred time. Cite the one that brought it back.
    const again=await seller.json<{id:string}>('/api/v1/workbench/opportunities/'+visit+'/events',{body:{
      type:'meeting.cancelled',eventId:createId(),occurredAt:(await detail(visit)).signals.find(row=>row.id===cancelled)!.occurredAt,subject:'Second visit cancelled'}},201);
    await checkCancellation(visit,again.id);
    assert.equal((await brief()).find(row=>row.id===visit)?.next_due_at,null);
    const bounce=await seller.event(visit,'email.bounced','Delivery failure',1);
    await seller.event(visit,'meeting.cancelled','Another cancellation',0);
    const urgent=await detail(visit);
    assert.deepEqual([urgent.queueReason,urgent.nextActionSignalId],['Delivery problem',bounce]);

    const demo=await deal('Demo');
    const meeting=(status:string,event_id=status,secondsEarlier=0,booking_id='demo')=>tool<{signal_id:string;recorded:boolean}>('orbit.meetings.record',{
      opportunity_id:demo,source:'Trial diary',booking_id,event_id,status,occurred_at:new Date(Date.parse(occurredAt)-secondsEarlier*1000).toISOString(),
      starts_at:new Date(Date.parse(occurredAt)+3600000).toISOString(),invitee_email:'demo@example.test',title:'Demo',
    });
    await meeting('booked','booked',300);
    await meeting('rescheduled','moved',100);
    const rescheduled=await detail(demo);
    const late=await meeting('cancelled','old',200);
    const unchanged=await detail(demo);
    assert.ok(unchanged.signals.some(row=>row.id===late.signal_id));
    assert.equal(unchanged.queueReason,rescheduled.queueReason,'A report older than the reschedule cannot move this booking');
    const change=await meeting('cancelled');
    await checkCancellation(demo,change.signal_id);
    await meeting('cancelled','another-old',150);
    assert.equal((await detail(demo)).nextActionSignalId,change.signal_id);
    assert.equal((await detail(demo)).recommendation,null,'A reported meeting remains inferred');
    await plan(demo,change.signal_id);
    // A backdated change on a different booking can still be new work.
    const another=await meeting('cancelled','other-change',60,'other-booking');
    await checkCancellation(demo,another.signal_id);
    await plan(demo,another.signal_id);
    const missed=await tool<{signal_id:string}>('orbit.meetings.record',{
      opportunity_id:demo,source:'Trial diary',booking_id:'earlier',event_id:'missed',status:'no_show',occurred_at:occurredAt,
      starts_at:new Date(Date.parse(occurredAt)-3600000).toISOString(),invitee_email:'demo@example.test',title:'Earlier demo',
    });
    const noShow=await detail(demo);
    assert.deepEqual([noShow.queueReason,noShow.nextActionSignalId],['Meeting no-show',missed.signal_id]);
    await reply(demo);
    assert.equal((await meeting('cancelled')).recorded,false);
    await seller.event(demo,'meeting.cancelled','Second cancellation',0);
    assert.equal((await detail(demo)).queueReason,'Customer reply');
    await seller.json('/api/v1/records/opportunity/'+demo+'/lifecycle',{body:{state:'lost',reason:'No further meetings'}},200);
    await seller.event(demo,'meeting.cancelled','After closing',0);
    assert.equal((await detail(demo)).queueState,'none');
    assert.ok(!(await brief()).some(row=>row.id===demo));
    assert.equal(await store.db.prepare('SELECT COUNT(*) AS n FROM outbound_messages').first('n'),0);
  } finally {
    await store.dispose();
  }
}
