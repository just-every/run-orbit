// DATA-002 / RECORD-008. Exercise the emitted Worker and its retained D1.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {inbound} from './form-reply.mjs';
import {formsWorker} from '../support/forms-worker.ts';
import {importCopies} from '../support/crm-import-privacy.ts';
import {finish,json} from '../support/crm-import-flow.ts';
import {publishRepeatForm} from './form-cohort.mjs';

const provider=mailTransportKeys(),sends=[];
const priorConfig=process.argv.find(arg=>arg.startsWith('--prior-config='))?.slice('--prior-config='.length);
const options={parseKey:provider.bindings.SENDGRID_PARSE_PUBLIC_KEY,sends,config:priorConfig};
const worker=await formsWorker(options);
const {native,call,request}=worker;
const api={request:(path,method,body)=>native('/api/v1/'+path,body,method)};
const read=async(path,body,method)=>json(await api.request(path,method,body));
const people='records/contact';
const find=async email=>(await read(people+'?q='+encodeURIComponent(email))).records;
const source=rows=>({vendor:'hubspot',account:'Synthetic intake',stages:{},contactability:'confirmed_contactable',
 files:[{kind:'contact',name:'customers.csv',mapping:{id:'ID',name:'Name',email:'Email'},separator:';',
 csv:['ID,Name,Email,Additional email addresses',...rows].join('\n')}]});
const removed=/private-(?:prior|now|merged|other)@example\.test|private visitor|private task|changed-private/i;
const prior='private-prior@example.test',now='private-now@example.test',alias='private-merged@example.test',other='private-other@example.test';
const good='neighbour@example.test';
const inspect=async db=>{
 assert.equal(removed.test(await importCopies(db)),false,'private import originals and plans');
 for(const {body} of (await db.prepare('SELECT body FROM crm_import_review_chunks').all()).results){
  for(const artifact of JSON.parse(body).source.artifacts)if(artifact.original?.status==='available')
   assert.equal(removed.test(Buffer.from(artifact.original.base64,'base64').toString('utf8')),false,'decoded review original');
 }
 for(const table of ['contacts','opportunities','sales_tasks','unlinked_replies','signals','agent_door_calls','agent_door_approvals','agent_door_reviews','form_spam','marketing_form_submissions','form_abuse_refusals']){
  assert.equal(removed.test(JSON.stringify((await db.prepare('SELECT * FROM '+table).all()).results)),false,table);
 }
};
// Optional rehearsal with an independently built, pre-repair Worker.
// Keep the store, stop one build before starting the other, never replay.
async function upgrade(){
 const before='before@example.test',after='after@example.test',control='control@example.test';
 const {id}=await read(people,{name:'Synthetic upgrade',email:before});
 await read(people+'/'+id,{email:after},'PUT');
 await read(people+'/'+id,{confirmed:true},'DELETE');
 const list=source(['new1,Former,'+before+',','new2,Current,'+after+',','new3,Control,'+control+',']);
 const old=await read('imports/dry-run',list);
 assert.equal(old.rows.filter(row=>row.status==='ready').length,3);
 const reopen=async config=>{
  options.config=config;
  await worker.restart(async()=>{});
 };
 await reopen(undefined);
 assert.equal((await read('imports/'+old.id)).sourceWithdrawn,true);
 assert.equal((await api.request('imports/'+old.id+'/apply','POST',{confirmed:true,fingerprint:old.fingerprint})).status,409);
 const safe=await read('imports/dry-run',list);
 assert.equal(safe.erasedRows,2);
 assert.equal((await finish(api,safe)).job.state,'completed');
 const counts=async()=>Promise.all([before,after,control].map(async address=>(await find(address)).length));
 assert.deepEqual(await counts(),[0,0,1]);
 await reopen(priorConfig);
 assert.deepEqual(await counts(),[0,0,1]);
 await reopen(undefined);
 assert.deepEqual(await counts(),[0,0,1]);
 console.log('PASS upgrade, withdrawal of unstarted review, paused read on prior build, same store, no replay');
}
try{
 if(priorConfig)await upgrade();
 await worker.adopt();
 const old=await read('imports/dry-run',source(['old,Private Visitor,'+prior+','+other]));
 assert.equal((await finish(api,old)).job.state,'completed');
 const [{id}]=await find(prior);
 await read(people+'/'+id,{email:now},'PUT');
 const merged=await read(people,{name:'Private Visitor',email:alias});
 const group=(await read(people+'/duplicates')).groups.flat();
 const token=key=>group.find(row=>row.id===key).mergeReviewToken;
 await read(people+'/merge',{survivorId:id,retiredId:merged.id,choices:{email:'survivor',custom_fields_json:'survivor'},
  reviewed:{survivor:token(id),retired:token(merged.id)},confirmed:true});
 await read(people+'/'+id,{confirmed:true},'DELETE');
 await worker.restart(inspect);

 const preview=await read('workbench/people-preview',[{name:'Private Visitor',email:alias},{name:'Neighbour',email:good}]);
 assert.deepEqual(preview,{erasedRows:1,omitted:[0]});
 const {stages}=await read('workbench');
 assert.deepEqual(await read('workbench/opportunities',{title:'Private Visitor',contactName:'Private Visitor',email:alias,
  fromList:true,stageId:stages[0].id,valueCents:0}),{erasedRows:1});
 const input=source(['changed-private,Private Visitor, '+now.toUpperCase()+' ,','new2,Private Visitor,'+prior+',',
  'new3,Private Visitor,'+alias+',','new4,Private Visitor,'+other+',','new5,Private Visitor,bad,'+alias+',extra','good,Neighbour,'+good+',']);
 input.stages.Open=stages[0].id;
 input.files.push({kind:'deal',name:'deals.csv',mapping:{id:'ID',title:'Title',stage:'Stage',contact_ids:'Contact'},separator:';',
  csv:'ID,Title,Stage,Contact\nd1,Private Visitor,Open,changed-private'});
 input.files.push({kind:'task',name:'work.csv',mapping:{id:'ID',title:'Title',contact_ids:'Contact'},separator:';',
  csv:'ID,Title,Contact\nt1,Private task,changed-private'});
 const plan=()=>call('orbit.imports.plan',{...input,idempotency_key:crypto.randomUUID()},'imports:write');
 const {data:review,code}=await plan();
 assert.ok(review?.id,code);
 assert.equal(review.erasedRows,7);
 assert.equal(review.rows.filter(row=>row.status==='ready').length,1);
 assert.equal(removed.test(JSON.stringify(review)),false);
 await worker.restart(inspect);
 assert.equal((await read('imports/'+review.id)).erasedRows,7);
 assert.equal((await finish(api,review)).job.state,'completed');
 assert.equal((await find(good)).length,1);
 for(const address of [now,prior,alias,other])assert.equal((await find(address)).length,0);
 const again=await read('imports/dry-run',input);
 assert.equal(again.erasedRows,7);
 assert.equal((await finish(api,again)).job.state,'completed');
 assert.equal((await finish(api,again,'undo')).job.state,'undone');
 assert.equal((await find(good)).length,1);
 // A mail block alone still brings the record in, without lifting the block.
 const blocked='held-only@example.test',stops=source(['hold,Ordinary stop,'+blocked+',']);
 stops.files.unshift({kind:'suppression',name:'stops.csv',mapping:{email:'Email'},separator:';',csv:'Email\n'+blocked});
 const held=await read('imports/dry-run',stops);
 assert.equal(held.erasedRows,0);
 assert.equal((await finish(api,held)).job.state,'completed');
 assert.equal((await find(blocked))[0].contactability,'do_not_contact');
 const leads=await call('orbit.prospects.add',{idempotency_key:crypto.randomUUID(),
  source:{name:'Synthetic desk',kind:'referral',asOf:new Date().toISOString()},
  leads:[{person:{email:alias},deliveryKey:'fresh',fit:{value:'fit',reason:'In the service area.'}}]},'prospects:write');
 assert.equal(leads.data?.erasedRows,1,leads.code);
 const policy=heldPolicy();
 await worker.adopt({...policy,rules:policy.rules.filter(rule=>rule.class==='*')});
 assert.equal((await plan()).code,'subject_erased');
 await worker.restart(inspect);

 const post=await inbound(worker,provider,alias,'<other@example.test>','<new-reply@example.test>','Private Visitor');
 for(let i=0;i<2;i++)assert.equal((await json(await post())).results[0].outcome,'unlinked');
 const {formId,operationId,revision}=await publishRepeatForm(worker);
 const route='/api/public/forms/again';
 async function submit(email){
  const idempotencyKey=crypto.randomUUID(),{token:fillToken}=await json(await request(route+'/challenge',{idempotencyKey}));
  await wait(2100);
  const entry={operationId,revision,idempotencyKey,values:{email},fillToken};
  const first=await json(await request(route,entry));
  assert.deepEqual(Object.keys(first).sort(),['replayed','submissionId']);
  assert.equal(first.replayed,false);
  assert.deepEqual(await json(await request(route,entry)),{...first,replayed:true});
  assert.equal((await request(route,{...entry,values:{email:'different@example.test'}})).status,409);
  return first;
 }
 const left=await submit(alias),accepted=await submit('new-visitor@example.test');
 assert.equal(left.submissionId.length,accepted.submissionId.length);
 const refusals=await json(await native('/api/v2/workspaces/workspace/forms/'+formId+'/spam'));
 assert.deepEqual(refusals.map(row=>[row.reason,row.values_json]),[['erasure','{}']]);
 await worker.restart(async db=>{
  await inspect(db);
  assert.equal(await db.prepare('SELECT count(*) n FROM marketing_form_submissions').first('n'),1);
  assert.equal(await db.prepare('SELECT id FROM marketing_form_submissions').first('id'),accepted.submissionId);
  assert.equal(await db.prepare('SELECT count(*) n FROM opportunities').first('n'),1);
 });
 assert.equal((await find(alias)).length,0);
 assert.equal((await find('new-visitor@example.test')).length,1);
 assert.equal(sends.length,0);
 console.log('PASS intake erasure, changed IDs, prior, alternate and merged addresses, mixed review, undo, agent, form and restart');
}finally{await worker.dispose();}
