// Exercise standing authority separately from the lifetime of a single call.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {autonomousPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {workflowLab} from './workflow-lab.mjs';

const {worker,base,contacts,native,call,scopes,keyed,done,processRuns,history,read,runs,rule,draft,
 finish,activate,pause,contact}=await workflowLab();
const after=async instant=>wait(Math.max(0,Date.parse(instant)-Date.now()+100));
const status=async target=>(await native(base)).workflows.find(w=>w.id===target.id).status;
const queued=async target=>{
 await processRuns();
 const [run]=await runs(target.id);
 assert.equal(run.status,'queued');
 return run.dueAt;
};
try{
 await worker.adopt();
 const {id}=await contact('Time');
 const observer=await draft('Time',{trigger:{kind:'record_changed',recordType:'contact'},
  actions:[{kind:'set',field:'job_title',value:'Unexpected chain'}]});
 const nativePage=await native(base+'/'+observer.id+'/preview',{});
 await native(base+'/'+observer.id+'/activate',{previewId:nativePage.previewId});
 const short=await draft('Time',{delayMinutes:0.08});
 const page=await finish(short);
 const expires=Math.floor(Date.now()/1000)+3;
 const response=await call('activate',activate(short,page),scopes.activate,{exp:expires});
 assert.equal(response.data?.activated,true,response.code);
 const due=await queued(short);
 await after(due);
 assert.ok(Date.now()>expires*1000);
 await processRuns();
 await processRuns();
 assert.equal((await read(id)).timezone,'UTC');
 assert.equal((await read(id)).job_title,'Time');
 assert.deepEqual(await runs(observer.id),[]);
 assert.equal((await history(id)).length,1);
 await done('pause',pause(short,response.data));
 console.log('PASS delegated effect outlives the bearer, cannot trigger a second native rule');

 const expiring=await draft('Time',{delayMinutes:0.12});
 await worker.adopt(autonomousPolicy(),{exp:Math.floor(Date.now()/1000)+6});
 await done('activate',activate(expiring,await finish(expiring)));
 await after(await queued(expiring));
 await processRuns();
 assert.equal(await status(expiring),'needs_reactivation');
 assert.equal((await runs(expiring.id))[0].status,'stopped');
 assert.equal((await history(id)).length,1);
 assert.equal(await status(observer),'active');
 await worker.adopt();
 const local=await draft('Time');
 await done('activate',activate(local,await finish(local)));
 await native('/agents/api/pause',{paused:true});
 await worker.tick();
 await processRuns();
 await native('/agents/api/pause',{paused:false});
 await processRuns();
 assert.equal(await status(local),'needs_reactivation');
 assert.deepEqual(await runs(local.id),[]);
 assert.equal(await status(observer),'active');
 console.log('PASS expired signed policy and local Pause stop delegated work while the native version stays active');

 // A pause entirely between Cron ticks must still retire this activation.
 const gap=await draft('Time',{delayMinutes:0.08});
 await done('activate',activate(gap,await finish(gap)));
 const pendingAt=await queued(gap);
 const proposed=await draft('Time');
 const ready=activate(proposed,await finish(proposed));
 const inspection={...proposed,preview_id:ready.preview_id};
 const rechecked=await done('recheck',inspection);
 await native('/agents/api/pause',{paused:true});
 await native('/agents/api/pause',{paused:false});
 assert.equal(await status(gap),'needs_reactivation');
 assert.equal((await call('activate',ready)).code,'revision_conflict');
 assert.equal((await call('activate',keyed({...ready,recheck_id:rechecked.recheck_id}))).code,'revision_conflict');
 assert.equal((await call('recheck',inspection)).code,'revision_conflict');
 assert.equal(await status(proposed),'draft');
 await after(pendingAt);
 await worker.tick();
 assert.equal((await runs(gap.id))[0].status,'stopped');
 assert.equal((await history(id)).length,1);
 assert.equal(await status(observer),'active');
 console.log('PASS local Pause between ticks withdraws a review and retires queued authority');

 const {id:erased}=await contact('Erased');
 const erasing=await draft('Erased'),key=keyed(erasing);
 const reviewed=await done('preview',key);
 assert.equal(reviewed.records[0].recordId,erased);
 const erasedPlan={...erasing,preview_id:reviewed.previewId};
 const erasedRead=await done('recheck',erasedPlan);
 const pending=await draft('Time',{delayMinutes:0.2});
 const admitted=activate(pending,await finish(pending));
 await done('activate',admitted);
 const when=await queued(pending);
 // A new native preview must not drop the running version's delegation.
 assert.ok((await native(base+'/'+pending.id+'/preview',{})).previewId);
 assert.ok((await worker.native(contacts+'/'+erased,{confirmed:true},'DELETE')).ok);
 const replay=await call('preview',key);
 assert.equal(replay.code,'subject_erased');
 assert.equal(replay.data,undefined);
 assert.equal((await call('activate',activate(erasing,reviewed))).code,'revision_conflict');
 assert.equal((await call('activate',keyed({...erasedPlan,recheck_id:erasedRead.recheck_id}))).code,'revision_conflict');
 assert.equal((await call('recheck',erasedPlan)).data,undefined);
 assert.deepEqual((await finish(erasing)).records,[]);
 assert.equal(await status(pending),'active');
 await native('/agents/api/agents/forms-agent/revoke',{});
 assert.equal((await call('activate',admitted)).status,401);
 await after(when);
 await worker.tick();
 await processRuns();
 assert.equal(await status(pending),'needs_reactivation');
 assert.equal((await runs(pending.id))[0].status,'stopped');
 assert.equal((await history(id)).length,1);
 assert.equal(await status(observer),'active');
 await native(base+'/'+observer.id+'/pause',{});
 console.log('PASS erased preview cannot replay, erasure and native re-preview preserve local agent revocation at dispatch');

 // A different manager still has a valid signed policy. Remove its sponsor
 // through the native handover path while the scheduled run is waiting.
 const operators='/api/v1/settings/operators';
 await native(operators,{email:'remaining@orbit.example.test',displayName:'Remaining operator'});
 const owner=(await native('/api/v1/settings')).operators.find(row=>row.setup_owner===1);
 const {id:person}=await contact('Sponsor');
 const {workflow}=await native(base,{name:'Waiting for owner',definition:rule('Sponsor',{delayMinutes:0.1})});
 const target={id:workflow.id,version:workflow.version};
 const manager={act:{sub:'second-manager',name:'Second manager'},consent:'second-consent'};
 const preview=await call('preview',keyed(target),scopes.preview,manager);
 assert.ok(preview.data?.complete,preview.code);
 const start=activate(target,preview.data);
 const live=await call('activate',start,scopes.activate,manager);
 assert.equal(live.data?.activated,true,live.code);
 await worker.tick();
 const [waiting]=await runs(target.id);
 assert.equal(waiting.status,'queued');
 const removal=operators+'/'+owner.id;
 const {review}=await native(removal+'/removal-review');
 const handover={review,contacts:null,companies:null,opportunities:null,tasks:null,handoffs:null};
 assert.equal((await native(removal,{confirmed:true,handover},'DELETE')).removed,true);
 assert.equal((await call('activate',start,scopes.activate,manager)).status,401);
 await after(waiting.dueAt);
 await worker.tick();
 await worker.tick();
 await worker.restart(async db=>{
  assert.equal(await db.prepare('SELECT status FROM operators WHERE id=?').bind(owner.id).first('status'),'removed');
  assert.equal(await db.prepare('SELECT status FROM workflow_versions WHERE workflow_id=?').bind(target.id).first('status'),'needs_reactivation');
  assert.equal(await db.prepare('SELECT status FROM workflow_runs WHERE id=?').bind(waiting.id).first('status'),'stopped');
  assert.equal(await db.prepare('SELECT timezone FROM contacts WHERE id=?').bind(person).first('timezone'),'Europe/Paris');
  assert.equal(await db.prepare('SELECT count(*) n FROM workflow_record_writes WHERE record_id=?').bind(person).first('n'),0);
 });
 console.log('PASS native sponsor removal stops a queued run across repeated Cron passes');
}finally{await worker.dispose();}
