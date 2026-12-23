// Run after build with pnpm exec tsx tests/agent-door/forms-policy.mjs.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {autonomousPolicy,heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {formsWorker} from '../support/forms-worker.ts';

const worker=await formsWorker();
const {adopt,request,native}=worker;
const call=(tool,args={},scope='read')=>worker.call('orbit.forms.'+tool,args,'forms:'+scope);
async function done(...args){
 const response=await call(...args);
 assert.ok(response.data,args[0]+' '+response.status+' '+response.code);
 return response.data;
}
const open={maxRecords:null,expiresAt:null};
const definition={
 form:{title:'Test form',fields:[{id:'name',label:'Name',required:true},{id:'email',label:'Email',required:true}],
  consentWording:'I want product news',createOpportunity:false,assignment:{mode:'unassigned',operatorIds:[]}},
 landing:{title:'Test',heading:'Enquire',paragraphs:['Synthetic enquiry']},
};
try{
 await adopt();
 const saved=await done('create',{...definition,idempotency_key:'create'},'write');
 const formId=saved.id,slug='synthetic-policy';
 const source={formId,slug,revision:saved.revision,reviewedHash:saved.hash};
 assert.equal((await done('list')).forms[0].content_hash,saved.hash);
 assert.equal((await call('list',{},'write')).status,403);
 assert.equal((await call('compile',{...source,maxRecords:1,idempotency_key:'missing'},'write')).code,'invalid_arguments');
 const compiled=await done('compile',{...source,...open,idempotency_key:'compile'},'write');
 const {operationId}=compiled;
 const inspect=()=>done('inspect',{operationId});
 const page=()=>request('/p/'+slug);
 const publish=(view,capture,idempotency_key)=>({operationId,state:view.state,authorityId:view.authorityId,
  artifactHash:view.hash,formRevision:view.formRevision,capture,idempotency_key});
 assert.equal((await done('publications',{formId})).publications[0].id,operationId);
 const initial=publish(await inspect(),open,'publish');
 assert.equal((await call('publish',{...initial,artifactHash:'0'.repeat(64),idempotency_key:'wrong-hash'},'publish')).code,'invalid_arguments');
 assert.equal((await call('publish',initial,'write')).status,403);
 const missing=autonomousPolicy();missing.rules=[{id:'internal',class:'standard',do:'autonomous'}];
 await adopt(missing);
 assert.equal((await call('publish',initial,'publish')).code,'policy_unset');
 assert.equal((await page()).status,404);
 await adopt();
 const published=await done('publish',initial,'publish');
 assert.equal(published.receipt.artifactHash,compiled.hash);
 assert.equal(await (await page()).text(),compiled.html);
 const path='/api/public/forms/'+slug;
 async function intake(name,consent){
  const idempotencyKey=crypto.randomUUID(),challenge=await request(path+'/challenge',{idempotencyKey});
  assert.equal(challenge.status,200);
  return {idempotencyKey,operationId,revision:1,values:{name,email:name+'@example.test'},consent,fillToken:(await challenge.json()).token};
 }
 // Start at the old boundary, then use the real public proof, rate and capture paths.
 await worker.restart(async db=>{
  assert.equal(await db.prepare('SELECT approved_by FROM publication_operations WHERE id=?').bind(operationId).first('approved_by'),null);
  await db.prepare('UPDATE access_form_authorities SET captured_records=1000 WHERE id=?').bind(published.authorityId).run();
 });
 assert.deepEqual(await done('publish',initial,'publish'),published);
 const first=await intake('declined',false);
 assert.match(await (await request(path,{...first,idempotencyKey:crypto.randomUUID(),honeypot:'bot'})).text(),/honeypot/);
 await wait(2100);
 const accepted=await request(path,first);
 assert.equal(accepted.status,200);
 assert.equal((await (await request(path,first)).json()).replayed,true);
 assert.equal((await inspect()).capture.capturedRecords,1001);
 assert.equal((await request(path,{...first,consent:true})).status,409);
 const existing=await intake('declined',true);
 await wait(2100);
 assert.equal((await request(path,existing)).status,200);
 assert.equal((await inspect()).capture.capturedRecords,1001);
 assert.equal((await call('submissions',{formId})).status,403);
 const newest=await done('submissions',{formId,limit:1},'submissions');
 const older=await done('submissions',{formId,before:newest.nextBefore},'submissions');
 assert.equal(older.nextBefore,null);
 const receipts=[...newest.submissions,...older.submissions];
 assert.deepEqual(receipts.map(r=>r.contact_basis.accepted),[true,false]);
 assert.equal(receipts[0].contact_id,receipts[1].contact_id);
 assert.ok(!JSON.stringify(receipts).includes('@'));
 console.log('PASS signed autonomous publication, restart, 1001st contact, replay, consent, honeypot and scoped reads');

 const approvalOnly=heldPolicy();approvalOnly.rules=approvalOnly.rules.filter(rule=>rule.class==='*');
 await adopt(approvalOnly);
 const heldRead=await call('list');
 assert.equal(heldRead.data,undefined);
 await authorize(heldRead);
 const collected=await worker.call('orbit.forms.list',{},'forms:read',heldRead.requestState);
 assert.equal(collected.data?.forms[0].id,formId,collected.code);
 const restricted=autonomousPolicy();restricted.rules.push({id:'no-public',class:'external',do:'blocked'});
 await adopt(restricted);
 assert.equal((await call('publish',initial,'publish')).code,'policy_blocked');
 assert.equal((await page()).status,404);
 assert.equal((await call('publish',publish(await inspect(),open,'blocked'),'publish')).code,'policy_blocked');
 await adopt(heldPolicy());
 const finite=publish(await inspect(),{maxRecords:1,expiresAt:null},'review');
 async function authorize(held){
  const reviewPath='/agents/api/approvals/'+held.meta['com.runeditrun/approval'].id;
  const {approval}=await (await native(reviewPath)).json();
  if(approval.tool==='orbit.forms.publish'){
   // The person who says yes reads the page’s words, not its source.
   const words=approval.summary.items.join('\n');
   for(const line of ['Heading: Enquire','Text: Synthetic enquiry','Asks for: Email','their consent to hear from you: I want product news','does not open a deal'])assert.ok(words.includes(line),line+' in '+words);
   assert.doesNotMatch(words,/[{}]/);
  }
  const mark={revision:approval.revision,summary_sha256:approval.summary_sha256};
  assert.equal((await worker.agentPost(reviewPath+'/approve',mark)).status,403);
  assert.equal((await native(reviewPath+'/approve',mark)).status,200);
 }
 async function approve(input){
  const held=await call('publish',input,'publish');
  assert.equal((await inspect()).authorityId,input.authorityId);
  await authorize(held);
  return done('publish',input,'publish');
 }
 assert.equal((await page()).status,404);
 const renewed=await approve(finite);
 assert.notEqual(renewed.authorityId,published.authorityId);
 const entries=await Promise.all([intake('alice',true),intake('bob',true)]);
 await wait(2100);
 const race=await Promise.all(entries.map(entry=>request(path,entry)));
 assert.deepEqual(race.map(r=>r.status).sort(),[200,400]);
 assert.match(await race.find(r=>r.status===400).text(),/capture_authority/);
 const exhausted=await inspect();
 assert.equal(exhausted.capture.exhausted,true);
 assert.equal(exhausted.requiresAuthorization,true);
 assert.equal(exhausted.capture.capturedRecords,1);
 await worker.restart(async db=>{
  assert.ok(await db.prepare('SELECT approved_by FROM publication_operations WHERE id=?').bind(operationId).first('approved_by'));
  assert.equal(await db.prepare("SELECT contactability FROM contacts WHERE email='declined@example.test'").first('contactability'),'do_not_contact');
  for(const table of ['notifications','outbound_messages','record_mail_outbound_messages'])
   assert.equal(await db.prepare('SELECT count(*) n FROM '+table).first('n'),0);
 });
 assert.deepEqual(await done('publish',finite,'publish'),renewed);
 assert.equal((await inspect()).capture.capturedRecords,1);
 const returning=await intake('declined',false);
 await wait(2100);
 assert.equal((await request(path,returning)).status,200);
 assert.equal((await inspect()).capture.capturedRecords,1);
 console.log('PASS elected approval, policy restriction, suppression, last-slot race, durable exhaustion and no sends');

 const timed=publish(exhausted,{maxRecords:1002,expiresAt:new Date(Date.now()+6500).toISOString()},'timed');
 await approve(timed);
 assert.equal((await inspect()).capture.capturedRecords,0);
 const next=await intake('renewed',true);
 await wait(2100);
 assert.equal((await request(path,next)).status,200);
 await wait(Math.max(0,Date.parse(timed.capture.expiresAt)-Date.now()+100));
 assert.equal((await page()).status,404);
 assert.equal((await request(path,next)).status,403);
 assert.equal((await inspect()).requiresAuthorization,true);
 await adopt();
 const reopen=publish(await inspect(),open,'fresh');
 const fresh=await done('publish',reopen,'publish');
 await done('withdraw',{operationId,authorityId:fresh.authorityId,idempotency_key:'withdraw'},'publish');
 assert.deepEqual(await done('publish',reopen,'publish'),fresh);
 assert.equal((await page()).status,404);
 assert.ok(!(await call('publish',{...reopen,idempotency_key:'stale'},'publish')).data);
 const review=autonomousPolicy();review.rules=[{id:'review',class:'*',do:'review'}];review.reviewers=['sponsor'];
 await adopt(review);
 const reviewed=await call('publish',publish(await inspect(),open,'after-review'),'publish');
 assert.ok(reviewed.meta['com.runeditrun/review'].id);
 assert.equal((await page()).status,200);
 const trap={...next,honeypot:'bot'};
 let limited;
 for(let i=0;i<11;i++)limited=await request(path,{...trap,idempotencyKey:crypto.randomUUID()});
 assert.equal(limited.status,429);
 assert.match(await limited.text(),/rate_limit/);
 await adopt(autonomousPolicy(),{paused:true});
 assert.equal((await page()).status,404);
 assert.equal((await call('list')).code,'agents_paused');
 await adopt(autonomousPolicy(),{revoked:{agents:[],consents:['forms-consent']}});
 assert.equal((await call('publish',reopen,'publish')).status,401);
 assert.equal((await call('list')).status,401);
 await adopt();
 assert.equal((await call('list')).status,200);
 await worker.stop();
 assert.equal((await call('list')).status,401);
 assert.equal((await page()).status,404);
 console.log('PASS elected renewal, expiry, withdrawal, stale refusal, review, pause, consent revocation and Stop');
}finally{await worker.dispose();}
