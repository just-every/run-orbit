// Public doors only. Also runnable against the unmodified .54 and .55 builds.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {autonomousPolicy,heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {workflowLab} from './workflow-lab.mjs';

const {worker,base,native,call,scopes,keyed,done,processRuns,history,read,runs,draft,finish,activate,contact}=await workflowLab();
const replacement={consent:'replacement'};
const renewed=(verb,args)=>call(verb,args,scopes[verb],replacement);
const state=async target=>(await native(base)).workflows.find(w=>w.id===target.id);
const pause=async target=>assert.equal((await native(base+'/'+target.id+'/pause',{})).paused,true);
const after=instant=>wait(Math.max(0,Date.parse(instant)-Date.now()+100));
async function lose(args,claims){
 const response=await worker.sendCall('orbit.workflows.activate',args,scopes.activate,undefined,claims);
 assert.equal(response.status,200);
 await response.body?.cancel();
}
async function evidence(args){
 const matches=[];
 let cursor='0';
 for(;;){
  const page=await native('/agents/api/audit?after='+cursor);
  matches.push(...page.rows.filter(row=>row.tool==='orbit.workflows.activate'&&
   row.idempotency_key===args.idempotency_key&&row.outcome==='done'));
  if(page.cursor===cursor)break;
  cursor=page.cursor;
 }
 assert.equal(matches.length,1);
 const [row]=matches;
 assert.equal(row.door,'mcp');
 assert.equal(row.resource.kind,'workflow');
 assert.equal(row.resource.id,args.id);
 assert.ok(row.sponsor.id&&row.agent.id==='forms-agent'&&row.agent.specialist==='sales rep');
 assert.ok(row.operation_id&&row.operation_id===row.id);
 return row;
}
async function queue(label){
 const person=await contact(label),target=await draft(label,{delayMinutes:0.12});
 const args=activate(target,await finish(target));
 await lose(args);
 await worker.tick();
 const [run]=await runs(target.id);
 assert.equal(run.status,'queued');
 assert.ok(Date.parse(run.dueAt)>Date.now());
 return {person,target,args,run};
}
async function unchanged({person,target,run}){
 await after(run.dueAt);
 await worker.tick();
 await processRuns();
 assert.deepEqual((await runs(target.id)).map(r=>r.status),['stopped']);
 assert.equal((await read(person.id)).timezone,'Europe/Paris');
 assert.equal((await history(person.id)).length,0);
 assert.equal((await state(target)).activeVersion,null);
}

try{
 await worker.adopt();
 const person=await contact('Clock'),target=await draft('Clock',{delayMinutes:0.09});
 const previewKey=keyed(target),page=await done('preview',previewKey);
 const args=activate(target,page),review={...target,preview_id:page.previewId};
 const checked=await done('recheck',review);
 assert.equal((await renewed('preview',previewKey)).data,undefined);
 assert.equal((await renewed('recheck',review)).code,'revision_conflict');
 assert.equal((await renewed('activate',keyed({...review,recheck_id:checked.recheck_id}))).code,'revision_conflict');
 const exp=Math.floor(Date.now()/1000)+3;
 await lose(args,{exp});
 await processRuns();
 const [run]=await runs(target.id);
 assert.equal(run.status,'queued');
 assert.ok(Date.parse(run.dueAt)>exp*1000);
 await after(run.dueAt);
 assert.ok(Date.now()>exp*1000);
 assert.deepEqual(await done('recheck',review),{...target,status:'activated'});
 assert.equal((await renewed('activate',args)).data,undefined);
 assert.equal((await renewed('recheck',review)).code,'revision_conflict');
 const row=await evidence(args);
 assert.equal((await renewed('pause',keyed({...target,activation_id:row.operation_id}))).code,'revision_conflict');
 assert.equal((await state(target)).activeVersion,target.version);
 await worker.tick();
 await processRuns();
 assert.deepEqual((await runs(target.id)).map(r=>r.status),['completed']);
 const writes=await history(person.id);
 assert.equal(writes.length,1);
 const [write]=writes;
 assert.ok(write.workflowId===target.id&&write.version===target.version&&write.actorId===row.sponsor.id);
 assert.deepEqual([write.field,write.before,write.after],['timezone','Europe/Paris','UTC']);
 assert.equal((await read(person.id)).timezone,'UTC');
 await pause(target);
 await worker.restart(async()=>{});
 assert.equal((await state(target)).status,'paused');
 const undo=base+'/runs/'+run.id+'/undo',result=await native(undo,{});
 assert.equal(result.results[0].undone,true);
 assert.deepEqual(await native(undo,{}),result);
 await worker.tick();
 assert.equal((await read(person.id)).timezone,'Europe/Paris');
 assert.equal((await history(person.id)).length,2);
 console.log('PASS lost response, replaced consent denied, expired bearer allows one edit, native pause and retained-store undo');

 await worker.adopt(heldPolicy());
 const held=await draft('Clock'),request=activate(held,await finish(held));
 const pending=await call('activate',request);
 const path='/agents/api/approvals/'+pending.meta['com.runeditrun/approval'].id;
 const {approval}=await native(path);
 assert.equal(approval.state,'pending');
 assert.equal((await renewed('activate',request)).data,undefined);
 assert.equal((await state(held)).activeVersion,null);
 await pause(held);
 const mark={revision:approval.revision,summary_sha256:approval.summary_sha256};
 assert.equal((await native(path+'/approve',mark)).approval.state,'refused');
 await worker.tick();
 assert.equal((await runs(held.id)).length,0);
 console.log('PASS owner withdraws pending review before approval');

 await worker.adopt();
 const queued=await queue('Early');
 await evidence(queued.args);
 await pause(queued.target);
 assert.ok(Date.now()<Date.parse(queued.run.dueAt));
 assert.equal((await runs(queued.target.id))[0].status,'stopped');
 const late=await contact('Early');
 await unchanged(queued);
 assert.equal((await history(late.id)).length,0);
 console.log('PASS native pause cancels a queued edit and excludes later matches');

 const withdrawn=await queue('Withdrawn');
 await worker.adopt(autonomousPolicy(),{revoked:{agents:[],consents:['forms-consent']}});
 assert.equal((await call('activate',withdrawn.args)).status,401);
 assert.ok((await call('list',{},'workflows:read',replacement)).data);
 await unchanged(withdrawn);
 assert.equal((await state(withdrawn.target)).status,'needs_reactivation');
 console.log('PASS signed withdrawal blocks queued work, replacement still has read access');

 await worker.adopt();
 const stopped=await queue('Detached');
 await worker.stop();
 assert.equal((await call('list',{},'workflows:read',replacement)).status,401);
 assert.equal((await call('activate',stopped.args)).status,401);
 await unchanged(stopped);
 assert.equal((await state(stopped.target)).status,'needs_reactivation');
 assert.ok((await native(base)).workflows.every(w=>w.activeVersion===null));
 console.log('PASS signed Business Stop blocks both grants, native reconciliation remains available');
}finally{await worker.dispose();}
