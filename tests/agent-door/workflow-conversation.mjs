// One real Worker and one policy revision for both the manager and the seller.
// Only the first, separately approved message should reach the local mail sink.
import assert from 'node:assert/strict';
import {autonomousPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {lab,key,pending} from './conversation-lab.mjs';
import {workflowLab} from './workflow-lab.mjs';

const trial=await lab();
const {worker,lead,mail,sends,draft,args,send}=trial;
const {base,native,scopes,read,history,runs,finish,activate,pause,done,draft:save}=await workflowLab(worker);
try{
 const policy=autonomousPolicy();
 policy.rules.push({id:'review-each-email',class:'external',do:'approval',approver:['sponsor'],wait:'PT1H'});
 await worker.adopt(policy);
 const prospect=await lead(),prior=await lead();
 const initial=await draft(prospect);
 const first={id:initial.id,revision:initial.revision,evidence_id:prospect.firstEmailEvidenceId,idempotency_key:key()};
 const accepted=await mail.approve(prior);
 const next=args(prior,accepted,await draft(prior));
 const manager=[...new Set([...Object.values(scopes),'workflows:read workflows:write'].join(' ').split(' '))].join(' ');
 const available=(await worker.discover(manager)).map(tool=>tool.name);
 assert.ok(available.includes('orbit.workflows.activate'));
 for(const name of ['orbit.prospects.contact','orbit.prospects.continue'])assert.ok(!available.includes(name));
 const contact=(input,scope='outreach:send',state)=>worker.call('orbit.prospects.contact',input,scope,state);
 assert.equal((await contact(first,manager)).status,403);
 assert.equal((await send(next,manager)).status,403);
 const held=await contact(first);
 assert.ok(held.requestState,held.code);
 const path='/agents/api/approvals/'+held.meta['com.runeditrun/approval'].id;
 const {approval}=await native(path);
 assert.equal(approval.tool,'orbit.prospects.contact');
 const waiting=await pending(trial,next);
 assert.equal(sends.length,1);

 const title='Operations lead';
 const target=await save('Title review',{conditions:[{field:'job_title',operator:'empty'}],
  actions:[{kind:'set',target:'trigger',field:'job_title',value:title}],writeLimitPerHour:2});
 const page=await finish(target);
 assert.deepEqual(page.counts,{records:2,historical:0,changes:2,approvals:0,effects:0});
 const receipt=await done('activate',activate(target,page));
 await worker.tick();
 await worker.tick();
 const completed=await runs(target.id);
 assert.deepEqual(completed.map(run=>run.status),['completed','completed']);
 for(const {contactId} of [prospect,prior]){
  assert.equal((await read(contactId)).job_title,title);
  assert.equal((await history(contactId)).length,1);
 }
 assert.equal((await done('pause',pause(target,receipt))).paused,true);
 assert.equal((await native(path+'/approve',{revision:approval.revision,summary_sha256:approval.summary_sha256})).approval.state,'refused');
 assert.equal((await contact(first,'outreach:send',held.requestState)).code,'resource_unavailable');
 assert.equal((await waiting.approve()).code,'resource_unavailable');
 assert.equal(sends.length,1);

 // Reversing a value does not restore the original evidence revision.
 for(const run of completed){
  const undo=await native(base+'/runs/'+run.id+'/undo',{});
  assert.equal(undo.results[0].undone,true);
  assert.equal((await read(run.recordId)).job_title,null);
 }
 assert.equal((await contact({...first,idempotency_key:key()})).code,'resource_unavailable');
 assert.equal((await send({...next,idempotency_key:key()})).code,'resource_unavailable');
 assert.equal(sends.length,1);
 console.log('PASS no outreach grant, scheduled titles invalidate first and continuing approvals, native undo cannot revive old evidence');
}finally{await worker.dispose();}
