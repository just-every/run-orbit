// Exercise the owner-only match and pause on the emitted Worker.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {autonomousPolicy,heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {workflowLab} from './workflow-lab.mjs';

const {worker,base,native,call,scopes,keyed,processRuns,history,read,runs,rule,draft,finish,activate,contact}=await workflowLab();
const inventory=async()=> (await native(base)).delegations;
const match=async target=>(await inventory()).find(d=>d.workflowId===target.id&&d.version===target.version);
const path=target=>base+'/'+target.id+'/pause-delegation';
const mark=target=>({version:target.version,previewId:target.previewId});
const pause=async target=>{
 const result=await native(path(target),mark(target));
 assert.deepEqual(result,{paused:true,version:target.version});
 assert.equal((await match(target)).status,'paused');
};
async function lost(label,delayMinutes=0){
 const person=await contact(label),target=await draft(label,{delayMinutes});
 const page=await finish(target);
 const response=await worker.sendCall('orbit.workflows.activate',activate(target,page),scopes.activate);
 assert.equal(response.status,200);
 await response.body?.cancel();
 return {...target,previewId:page.previewId,person};
}

try{
 // A held request to pause is not an effective pause. Even an approved
 // activation with a lost receipt can be matched by its consumed preview.
 await worker.adopt(heldPolicy());
 const guarded=await draft('Held');
 const page=await finish(guarded);
 const start=await call('activate',activate(guarded,page));
 const approvalPath='/agents/api/approvals/'+start.meta['com.runeditrun/approval'].id;
 const {approval:review}=await native(approvalPath);
 assert.equal(review.state,'pending');
 assert.equal(await match(guarded),undefined);
 const accepted=await native(approvalPath+'/approve',{revision:review.revision,summary_sha256:review.summary_sha256});
 assert.equal(accepted.approval.state,'executed');
 const current=await match(guarded);
 assert.equal(current.previewId,page.previewId);
 const stop=await call('pause',keyed({...guarded,activation_id:review.decision_id}));
 const stopPath='/agents/api/approvals/'+stop.meta['com.runeditrun/approval'].id;
 const {approval:waiting}=await native(stopPath);
 assert.equal(waiting.state,'pending');
 assert.equal((await match(guarded)).status,'active');
 await pause({...guarded,previewId:page.previewId});
 const stale=await native(stopPath+'/approve',{revision:waiting.revision,summary_sha256:waiting.summary_sha256});
 assert.equal(stale.approval.state,'refused');
 console.log('PASS pending live pause leaves the activation installed until the owner acts');

 const exp=Math.floor(Date.now()/1000)+12;
 await worker.adopt(autonomousPolicy(),{exp});
 const expired=await lost('Expired',0.3);
 await processRuns();
 const [scheduled]=await runs(expired.id);
 assert.equal(scheduled.status,'queued');
 assert.ok(Date.now()<exp*1000&&Date.parse(scheduled.dueAt)>exp*1000);
 await wait(exp*1000-Date.now()+100);
 await processRuns();
 assert.equal((await match(expired)).status,'needs_reactivation');
 await pause(expired);
 await wait(Math.max(0,Date.parse(scheduled.dueAt)-Date.now()+100));
 await worker.tick();
 assert.equal((await runs(expired.id))[0].status,'stopped');
 assert.equal((await history(expired.person.id)).length,0);
 assert.equal((await read(expired.person.id)).timezone,'Europe/Paris');
 console.log('PASS signed policy expiry retires the activation before dispatch');

 await worker.adopt();
 const early=await lost('First');
 const owner=(await native('/api/v1/settings')).operators.find(row=>row.setup_owner===1);
 await native(base+'/'+early.id,{name:'Later draft',definition:rule('Other')});
 const running=await match(early);
 assert.equal(running.name,'Lab First');
 assert.equal(running.status,'active');
 assert.ok(running.previewId===early.previewId&&running.agentId==='forms-agent'&&running.sponsorId===owner.id);
 assert.ok(Number.isFinite(Date.parse(running.activatedAt)));
 assert.deepEqual(Object.keys(running).sort(),['activatedAt','agentId','name','previewId','sponsorId','status','version','workflowId']);
 const row=(await call('list',{},'workflows:read',{consent:'replacement'})).data.workflows.find(w=>w.id===early.id);
 assert.deepEqual(Object.keys(row).sort(),['activatedAt','id','name','version']);
 assert.equal(row.version,early.version);
 assert.equal(row.activatedAt,running.activatedAt);
 assert.equal((await worker.request(base)).ok,false);
 assert.equal((await worker.agentPost(path(early),mark(early))).ok,false);
 for(const invalid of [{...mark(early),version:3},{...mark(early),previewId:'different'}]){
  assert.equal((await worker.native(path(early),invalid)).status,409);
 }
 assert.equal((await match(early)).status,'active');
 await pause(early);
 await worker.tick();
 assert.equal((await runs(early.id)).length,0);
 const draftRow=(await native(base)).workflows.find(w=>w.id===early.id);
 assert.deepEqual([draftRow.version,draftRow.status,draftRow.activeVersion],[3,'draft',null]);
 console.log('PASS owner finds a hidden version before collection, wrong evidence and bearer refused, draft intact');

 await native(base+'/field-policies',{recordType:'contact',field:'timezone',needsApproval:true});
 const held=await lost('Review');
 await processRuns();
 const [pending]=await runs(held.id);
 assert.equal(pending.status,'needs_approval');
 const approval=(await native(base)).approvals.find(a=>a.runId===pending.id);
 assert.equal(approval.status,'pending');
 await native(base+'/field-policies',{recordType:'contact',field:'timezone',needsApproval:false});
 const delayed=await lost('Delay',0.25);
 await worker.tick();
 const [queued]=await runs(delayed.id);
 assert.equal(queued.status,'queued');
 await worker.adopt(autonomousPolicy(),{revoked:{agents:[],consents:['forms-consent']}});
 await processRuns();
 for(const target of [delayed,held])assert.equal((await match(target)).status,'needs_reactivation');
 // A distinct native version may already be running when the old queue is closed.
 const newer=await native(base+'/'+delayed.id,{name:'Lab Delay',definition:rule('Never')});
 const preview=await native(base+'/'+delayed.id+'/preview',{});
 await native(base+'/'+delayed.id+'/activate',{previewId:preview.previewId});
 assert.equal((await runs(delayed.id))[0].status,'queued');
 await pause(delayed);
 assert.ok(Date.now()<Date.parse(queued.dueAt));
 assert.equal((await worker.native(path(delayed),mark(delayed))).status,409);
 assert.equal((await native(base)).workflows.find(w=>w.id===delayed.id).activeVersion,newer.workflow.version);
 await native(base+'/'+delayed.id+'/pause',{});
 await pause(held);
 assert.equal((await native(base)).approvals.find(a=>a.id===approval.id).status,'expired');
 assert.equal((await worker.native(base+'/approvals/'+approval.id+'/accept',{})).status,409);
 await worker.restart(async()=>{});
 await wait(Math.max(0,Date.parse(queued.dueAt)-Date.now()+100));
 await worker.tick();
 await processRuns();
 for(const target of [held,delayed]){
  assert.deepEqual((await runs(target.id)).map(r=>r.status),['stopped']);
  assert.equal((await match(target)).status,'paused');
 }
 for(const target of [early,held,delayed]){
  assert.equal((await history(target.person.id)).length,0);
  assert.equal((await read(target.person.id)).timezone,'Europe/Paris');
 }
 assert.ok((await native(base)).workflows.every(w=>w.activeVersion===null));
 console.log('PASS owner closes retired approvals and queues without pausing another version, no write after restart and due time');
}finally{await worker.dispose();}
