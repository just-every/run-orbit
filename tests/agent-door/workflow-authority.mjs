// Real MCP, native approval, workflow and access routes on one disposable store.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {autonomousPolicy,heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {workflowLab} from './workflow-lab.mjs';

const {worker,base,contacts,native,call,scopes,keyed,done,processRuns,history,read,runs,active,timezone,rule,draft,
 finish,activate,pause,contact}=await workflowLab();
const version=async id=>(await native(base)).workflows.find(w=>w.id===id);
const edit=(id,label,zone)=>native(contacts+'/'+id,{name:'Synthetic '+label,job_title:label,timezone:zone},'PUT');
const protect=needsApproval=>native(base+'/field-policies',{recordType:'contact',field:'timezone',needsApproval});
const changeAccess=()=>native('/api/v2/access/workspaces/workspace/roles/guest',{actions:[],fields:[]},'PUT');
const run=async target=>done('activate',activate(target,await finish(target)));
const pending=async target=>{
 const args=activate(target,await finish(target));
 const response=await call('activate',{...args,confirmed:true,classes:['standard'],policy:'autonomous'});
 assert.equal(response.data,undefined);
 const decision=response.meta['com.runeditrun/decision'];
 assert.equal(decision.disposition,'approval');
 assert.equal(decision.classes[0].class,'live');
 const path='/agents/api/approvals/'+response.meta['com.runeditrun/approval'].id;
 const {approval}=await native(path);
 assert.equal(approval.summary.target.id,target.id);
 assert.ok(approval.summary.items.includes('Preview '+args.preview_id));
 assert.match(approval.summary.items.join(' '),/timezone/);
 assert.equal(await active(target.id),undefined);
 const mark={revision:approval.revision,summary_sha256:approval.summary_sha256};
 assert.equal((await worker.agentPost(path+'/approve',mark)).status,403);
 return {args,approve:async()=>(await native(path+'/approve',mark)).approval};
};
async function delayed(label){
 const {id}=await contact(label),target=await draft(label,{delayMinutes:0.1});
 const receipt=await run(target);
 await worker.tick();
 await processRuns();
 const [queued]=await runs(target.id);
 assert.equal(queued.status,'queued');
 assert.equal((await read(id)).timezone,'Europe/Paris');
 return {id,target,receipt,dueAt:queued.dueAt,check:async()=>{
  await wait(Math.max(0,Date.parse(queued.dueAt)-Date.now()+30));
  await worker.tick();
  await processRuns();
  assert.equal((await runs(target.id))[0].status,'stopped');
  assert.deepEqual(await history(id),[]);
  assert.equal((await read(id)).timezone,'Europe/Paris');
  assert.equal(await active(target.id),undefined);
 }};
}

try{
 const email='seller@orbit.example.test';
 await native('/api/v1/settings/operators',{email,displayName:'Synthetic Seller'});
 await worker.settings(2,false,[{id:'seller',email,name:'Synthetic Seller',role:'admin',invite:1}]);
 await worker.adopt();
 const seller={sub:'seller',email,act:{sub:'seller-agent',name:'Seller agent'}};
 const {id}=await contact('Lab');
 const target=await draft('Lab');
 const preview=await finish(target),args=activate(target,preview);
 for(const [verb,input] of [['preview',keyed(target)],['activate',args]]){
  const result=await call(verb,input,scopes[verb],seller);
  assert.equal(result.code,'resource_unavailable');
  assert.equal(result.data,undefined);
 }
 await edit(id,'Lab','Asia/Tokyo');
 assert.equal((await call('activate',args)).code,'revision_conflict');
 const second=await finish(target);
 assert.equal(second.records[0].changes[0].before,'Asia/Tokyo');
 await protect(true);
 assert.equal((await call('activate',activate(target,second))).code,'revision_conflict');
 const third=await finish(target);
 assert.equal(third.counts.approvals,1);
 await changeAccess();
 assert.equal((await call('activate',activate(target,third))).code,'revision_conflict');
 assert.equal(await active(target.id),undefined);
 const current=await finish(target);
 await native(base+'/'+target.id,{name:'Edited draft',definition:rule('Lab')});
 assert.equal((await call('activate',activate(target,current))).code,'revision_conflict');
 assert.equal((await call('preview',keyed(target))).code,'revision_conflict');
 await protect(false);
 console.log('PASS native owner boundary, changed data, field policy, permission epoch and superseded draft');

 for(const unsafe of [
  {kind:'webhook',url:'https://hooks.example.com/lab'}, {kind:'notify',title:'Never deliver'},
  {kind:'create_task',title:'Never assign'}, {kind:'assign_owner',mode:'account_owner'},
  {kind:'set',field:'contactability',value:'do_not_contact'}, {kind:'set',field:'email',value:'new@example.test'},
  {kind:'copy',field:'job_title',sourceField:'email'}, {...timezone,body:'extra'},
  {...timezone,target:'associated_contacts'}, {...timezone,value:'Not/AZone'}, {kind:'set',field:'job_title',value:' '}
 ]){
  const mixed=await draft('No match',{actions:[timezone,unsafe]});
  assert.equal((await call('preview',keyed(mixed))).code,'invalid_arguments',unsafe.kind);
  const nativePage=await native(base+'/'+mixed.id+'/preview',{});
  assert.equal((await call('activate',activate(mixed,nativePage))).code,'invalid_arguments',unsafe.kind);
  assert.equal((await version(mixed.id)).status,'draft');
 }
 for(const kind of ['record_created','record_changed']){
  const unscheduled=await draft('No match',{trigger:{kind,recordType:'contact'}});
  assert.equal((await call('preview',keyed(unscheduled))).code,'invalid_arguments');
  const review=await native(base+'/'+unscheduled.id+'/preview',{});
  assert.equal((await call('activate',activate(unscheduled,review))).code,'invalid_arguments');
 }
 const privateRule=await draft('Private',{conditions:[{field:'custom:private_note',operator:'not_empty'}]});
 assert.equal((await call('preview',keyed(privateRule))).code,'invalid_arguments');
 const visible=await done('drafts',{});
 assert.ok(visible.drafts.every(row=>row.id===target.id));
 assert.equal(visible.drafts.length,1);
 const nativeRule=await draft('Native');
 const nativePage=await native(base+'/'+nativeRule.id+'/preview',{});
 assert.equal((await call('activate',activate(nativeRule,nativePage))).code,'revision_conflict');
 await native(base+'/'+nativeRule.id+'/activate',{previewId:nativePage.previewId});
 assert.equal((await call('pause',keyed({...nativeRule,activation_id:'fake'}))).code,'revision_conflict');
 await native(base+'/'+nativeRule.id,{name:'Another draft',definition:rule('Lab')});
 assert.equal((await call('preview',keyed({...nativeRule,version:3}))).code,'revision_conflict');
 assert.equal((await active(nativeRule.id)).version,2);
 await native(base+'/'+nativeRule.id+'/pause',{});
 console.log('PASS mixed, extra, private and unsafe actions refused even with zero matches, native decisions preserved');

 await worker.adopt(heldPolicy());
 const held=await draft('Lab');
 const stale=await pending(held);
 await edit(id,'Lab','Europe/Paris');
 assert.equal((await stale.approve()).state,'refused');
 assert.equal(await active(held.id),undefined);
 const veto=await pending(held);
 await native(base+'/'+held.id+'/pause',{});
 assert.equal((await veto.approve()).state,'refused');
 assert.equal(await active(held.id),undefined);
 const accepted=await pending(held);
 assert.equal((await accepted.approve()).state,'executed');
 const receipt=await done('activate',accepted.args);
 assert.equal(receipt.activated,true);
 await processRuns();
 assert.equal((await read(id)).timezone,'UTC');
 assert.equal((await history(id)).length,1);
 await native(base+'/'+held.id+'/pause',{});
 const blocked=autonomousPolicy();
 blocked.rules.push({id:'deny-live',class:'live',do:'blocked'});
 await worker.adopt(blocked);
 assert.equal((await call('activate',accepted.args)).code,'policy_blocked');
 const denied=await draft('Denied');
 assert.equal((await call('activate',activate(denied,await finish(denied)))).code,'policy_blocked');
 assert.equal(await active(denied.id),undefined);
 console.log('PASS elected live approval, stale and withdrawn approvals refused, exact approval executed once, block on replay');

 await worker.adopt();
 const resumed=await draft('No direct edits');
 const first=await finish(resumed);
 await worker.adopt(autonomousPolicy(),{paused:true});
 assert.equal((await call('activate',activate(resumed,first))).code,'agents_paused');
 await worker.adopt();
 assert.equal((await call('activate',activate(resumed,first))).code,'revision_conflict');
 const paused=await delayed('Pause');
 await done('pause',pause(paused.target,paused.receipt));
 assert.equal((await runs(paused.target.id))[0].status,'stopped');
 await paused.check();
 const old=await delayed('Old version');
 const next=await native(base+'/'+old.target.id,{name:'Replacement',definition:rule('No such contact')});
 assert.equal((await active(old.target.id)).version,old.target.version);
 const page=await native(base+'/'+old.target.id+'/preview',{});
 await native(base+'/'+old.target.id+'/activate',{previewId:page.previewId});
 assert.equal((await runs(old.target.id))[0].status,'stopped');
 assert.equal((await call('pause',pause(old.target,old.receipt))).code,'revision_conflict');
 await wait(Math.max(0,Date.parse(old.dueAt)-Date.now()+30));
 await worker.tick();
 assert.deepEqual(await history(old.id),[]);
 assert.equal((await read(old.id)).timezone,'Europe/Paris');
 assert.equal((await active(old.target.id)).version,next.workflow.version);
 await native(base+'/'+old.target.id+'/pause',{});
 const revised=await delayed('Revision');
 await worker.adopt();
 await revised.check();
 assert.equal((await version(revised.target.id)).status,'needs_reactivation');
 const restricted=await delayed('Permissions');
 await changeAccess();
 await restricted.check();
 const revoked=await delayed('Revoked');
 await worker.adopt(autonomousPolicy(),{revoked:{agents:[],consents:['forms-consent']}});
 assert.equal((await call('preview',keyed(revoked.target))).status,401);
 await worker.adopt();
 await revoked.check();
 console.log('PASS pause, native replacement, signed revision change, native permission change and consent revocation stop delayed effects without revival');

 const reviewContact=await contact('Per-record');
 await protect(true);
 const elected=await draft('Per-record');
 await run(elected);
 await processRuns();
 const [approval]=(await native(base+'/approvals?recordType=contact&recordId='+reviewContact.id)).approvals;
 assert.equal(approval.before,'Europe/Paris');
 assert.equal(approval.after,'UTC');
 assert.equal((await runs(elected.id))[0].status,'needs_approval');
 await protect(false);
 const stopping=await delayed('Stop');
 await worker.settings(3,true);
 assert.equal((await call('preview',keyed(stopping.target))).status,401);
 assert.equal((await worker.native(base+'/approvals/'+approval.id+'/accept',{})).status,409);
 assert.equal((await read(reviewContact.id)).timezone,'Europe/Paris');
 await wait(Math.max(0,Date.parse((await runs(stopping.target.id))[0].dueAt)-Date.now()+30));
 await worker.tick();
 await processRuns();
 assert.equal((await runs(stopping.target.id))[0].status,'stopped');
 assert.equal((await version(stopping.target.id)).status,'needs_reactivation');
 await worker.restart(async db=>{
  for(const table of ['notifications','outbound_messages','sales_tasks','record_mail_outbound_messages'])
   assert.equal(await db.prepare('SELECT count(*) n FROM '+table).first('n'),0,table);
  assert.equal(await db.prepare('SELECT count(*) n FROM workflow_record_writes').first('n'),1);
 });
 console.log('PASS Business Stop prevents scheduled dispatch and later native acceptance of a pending field change');
}finally{await worker.dispose();}
