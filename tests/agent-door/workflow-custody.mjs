// Exercise standing authority separately from the lifetime of a single call.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {autonomousPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {workflowLab} from './workflow-lab.mjs';

const {worker,base,contacts,native,call,scopes,keyed,done,processRuns,history,read,runs,draft,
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
 await processRuns();
 await native('/agents/api/pause',{paused:false});
 await processRuns();
 assert.equal(await status(local),'needs_reactivation');
 assert.deepEqual(await runs(local.id),[]);
 assert.equal(await status(observer),'active');
 console.log('PASS expired signed policy and local Pause stop delegated work while the native version stays active');

 const {id:erased}=await contact('Erased');
 const erasing=await draft('Erased'),key=keyed(erasing);
 const reviewed=await done('preview',key);
 assert.equal(reviewed.records[0].recordId,erased);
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
 assert.deepEqual((await finish(erasing)).records,[]);
 assert.equal(await status(pending),'active');
 await native('/agents/api/agents/forms-agent/revoke',{});
 assert.equal((await call('activate',admitted)).status,401);
 await after(when);
 await processRuns();
 assert.equal(await status(pending),'needs_reactivation');
 assert.equal((await runs(pending.id))[0].status,'stopped');
 assert.equal((await history(id)).length,1);
 assert.equal(await status(observer),'active');
 await native(base+'/'+observer.id+'/pause',{});
 console.log('PASS erased preview cannot replay, erasure and native re-preview preserve local agent revocation at dispatch');
}finally{await worker.dispose();}
