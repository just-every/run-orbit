import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {freshReplacement,savedCrm,type Vendor} from '../support/saved-crm';
import {json,finish} from '../support/crm-import-flow';
import {importCopies} from '../support/crm-import-privacy';
import {reviewPlan} from '../../src/core/features/imports/reviews';

// Use an extracted 0.4.72 tree with the same frozen dependencies and
// migrations. Only the provider responses are simulated. Never open an
// installation's database or write directly to any import table.
const application=async(tree:string)=>(await import(pathToFileURL(resolve(tree,'tests/support/app.ts')).href)).createApp;
const previous=await application(process.argv[2]);
const baseline=process.argv[3]?await application(process.argv[3]):undefined;
for(const vendor of ['hubspot','pipedrive'] as const){
 if(baseline)for(const partial of [true,false])await reproduce(vendor,partial);
 await upgrade(vendor);
 await freshReplacement(vendor);
}

// Optional comparison against the pre-repair writer, always on its own
// disposable store. A provider response must stay identical on validation.
async function reproduce(vendor:Vendor,partial:boolean){
 const x=await savedCrm(vendor,previous);
 try{
  await x.setup();x.mixed();
  const id=await x.pull(partial),other=await x.pull(),pending=await json(await x.review(other));
  await x.reopen(baseline);
  assert.equal((await json(await x.request('imports/'+pending.id))).sourceWithdrawn,true);
  const leftover=await x.stored(other);
  assert.ok(leftover.join('').toLowerCase().includes(x.former));
  let progress=await json(await x.step(id));
  for(let i=0;i<50&&progress.state==='pulling';i++)progress=await json(await x.step(id));
  const dry=await json(await x.review(id));
  assert.equal(dry.counts.input,4);assert.equal(dry.erasedRows,0);
  await finish(x,dry);
  const person=await x.detail(x.replacement);
  assert.equal(person.record.contactability,'do_not_contact');
  assert.equal(person.timeline.filter((r:any)=>r.payload_json.includes('Returning private history')).length,1);
  assert.ok(await x.detail(x.ordinary));
  assert.ok((await importCopies(x.f.db)).toLowerCase().includes(x.former));
  console.log(vendor,partial?'partial':'complete','baseline recreated a stopped person and note, erased rows',dry.erasedRows,'pages or resources after review withdrawal',leftover.length);
 }finally{await x.f.dispose();}
}

async function upgrade(vendor:Vendor){
 const x=await savedCrm(vendor,previous);
 const {f}=x;
 const count=async(table:string)=>f.db.prepare('SELECT count(*) n FROM '+table).first<number>('n');
 const chunks=async(id:string)=>f.db.prepare('SELECT count(*) n FROM crm_import_review_chunks WHERE review_id=?').bind(id).first<number>('n');
 const status=async(id:string)=>json(await x.request('imports/'+id));
 const source=async(id:string)=>json(await x.api('/pulls/'+id));
 const inspect=async(id:string)=>{
  const manifest=await f.db.prepare('SELECT plan_json FROM crm_import_reviews WHERE id=?').bind(id).first<string>('plan_json');
  const plan=JSON.parse(await reviewPlan(f.db,id,manifest!));
  return plan.source.artifacts.filter((a:any)=>a.original?.status==='available').map((a:any)=>Buffer.from(a.original.base64,'base64').toString('utf8')).join('\n').toLowerCase();
 };
 async function native(){
  const person=await x.detail(x.kept);
  assert.equal(person.record.contactability,'do_not_contact');
  assert.equal(person.timeline.filter((e:any)=>e.payload_json.includes('Kept history')).length,1);
  assert.equal(await x.detail(x.replacement),null);
  const notes=(await f.db.prepare("SELECT payload_json FROM timeline_entries WHERE kind='import.note'").all<{payload_json:string}>()).results;
  assert.ok(!JSON.stringify(notes).includes('Returning private history'));
  return {contacts:await count('contacts'),notes:notes.length};
 }
 try{
  await x.setup();x.mixed();
  const partial=await x.pull(true),complete=await x.pull(),pending=await x.pull();
  const dry=await json(await x.review(pending)),sibling=await json(await x.review(pending));
  assert.ok((await inspect(dry.id)).includes(x.former));
  const pulls=[partial,complete,pending];
  const saved=await Promise.all(pulls.map(x.stored));
  assert.ok(saved.every(rows=>rows.join('').toLowerCase().includes(x.former)));
  if(vendor==='hubspot')assert.ok(!x.requests.findLast(url=>url.pathname.endsWith('/objects/contacts'))!.searchParams.get('properties')!.includes('hs_additional_emails'));
  // Two different limits. The previous writer discarded the only
  // alternate when it erased person 1. It also allowed an actual copy
  // bearing a marked address to be applied before the update.
  x.mixed(x.lost);
  const lost=await x.pull(true);
  x.earlier();
  const appliedPull=await x.pull(),applied=await json(await x.review(appliedPull));
  await finish(x,applied);
  assert.ok((await inspect(applied.id)).includes(x.changed));
  x.strict();
  // A HubSpot provider that returns only selected fields hides the same
  // marked secondary from .72. Also save a checkpoint just before that GET.
  let missing:string|undefined,queued:string|undefined;
  if(vendor==='hubspot'){
   x.mixed();
   missing=await x.pull(true);
   const pull=await json(await x.api('/pulls','POST'));
   for(let i=0;i<20;i++){
    await json(await x.step(pull.id));
    if(x.requests.at(-1)!.pathname==='/crm/v3/properties/contacts')break;
   }
   assert.equal(x.requests.at(-1)!.pathname,'/crm/v3/properties/contacts');
   queued=pull.id;
  }
  x.clean();
  const good=await x.pull(),goodDry=await json(await x.review(good)),original=await inspect(goodDry.id);
  assert.ok(original.includes(x.ordinary));
  const before=await native();
  assert.deepEqual(before,{contacts:2,notes:2});
  console.log(vendor,'before',before,'saved pages or resources',saved.map(rows=>rows.length),'review chunks',await chunks(dry.id),'secondary in decoded review',true);
  await x.reopen();
  const requests=x.requests.length;
  assert.equal((await x.step(partial)).status,409);
  assert.equal((await x.review(complete)).status,409);
  assert.equal((await x.apply(dry)).status,409);
  await x.reopen();
  for(const id of pulls){
   const view=await source(id);
   assert.equal(view.state,'withdrawn');assert.match(view.error,/1 saved source row matched/);
   assert.equal(view.source,undefined);assert.equal((await x.stored(id)).length,0);
   assert.equal((await x.step(id)).status,409);
   assert.equal((await x.review(id)).status,409);
  }
  for(const review of [dry,sibling]){
   const view=await status(review.id);
   assert.equal(view.sourceWithdrawn,true);assert.equal(view.sourceWithdrawalReason,'erasure');
   assert.equal(view.job,null);assert.equal(view.rows,undefined);assert.ok(!view.hubspot);
   assert.equal(await chunks(review.id),0);assert.equal((await x.apply(review)).status,409);
  }
  assert.equal((await source(lost)).state,'pulling');
  assert.ok((await x.stored(lost)).join('').toLowerCase().includes(x.lost));
  const previousJob=await status(applied.id);
  assert.equal(previousJob.job.state,'completed');
  assert.equal(previousJob.sourceWithdrawn,true);
  assert.equal(previousJob.rows,undefined);
  assert.equal((await x.apply(applied)).status,409);
  assert.deepEqual(await x.stored(appliedPull),[]);
  assert.ok((await inspect(applied.id)).includes(x.changed));
  assert.equal((await x.detail(x.priorCopy)).record.contactability,'do_not_contact');
  assert.equal(x.requests.length,requests);
  if(vendor==='hubspot'){
   assert.equal((await source(missing!)).state,'pulling');
   const data=(await x.stored(missing!)).join('').toLowerCase();
   assert.ok(data.includes(x.replacement)&&!data.includes(x.former));
   const clean=await source(good);
   assert.ok(clean.source.boundaries.some((line:string)=>line.includes('Additional email data is missing')));
   assert.ok(!(await x.stored(good)).some(page=>JSON.parse(page).data.results.some((r:any)=>r.properties?.hs_additional_emails!==undefined)));
  }
  console.log(vendor,'unmarked alternate still present, applied job retained',previousJob.job.state);
  assert.deepEqual(await native(),before);
  assert.equal(await inspect(goodDry.id),original);
  assert.equal((await status(goodDry.id)).fingerprint,goodDry.fingerprint);
  assert.ok(!(await importCopies(f.db)).toLowerCase().includes(x.former));
  console.log(vendor,'withdrawn',pulls.length,'remaining affected pages and review chunks',0,'new provider requests',0);
  await finish(x,goodDry);
  const after=await native();
  assert.deepEqual(after,{contacts:3,notes:3});
  const person=await x.detail(x.ordinary);
  assert.equal(person.record.contactability,'do_not_contact');
  assert.equal(person.timeline.filter((e:any)=>e.payload_json.includes('Ordinary history')).length,1);
  const decoded=(await importCopies(f.db)).toLowerCase();
  assert.ok(decoded.includes(x.ordinary)&&!decoded.includes(x.former)&&!decoded.includes('returning private history'));
  // Return on the same current D1 for inspection only. No re-apply or undo.
  await x.reopen(previous);
  assert.deepEqual(await native(),after);
  for(const id of pulls)assert.equal((await source(id)).state,'withdrawn');
  await x.reopen();assert.deepEqual(await native(),after);
  console.log(vendor,'clean review applied and inspected across return',after);
  if(queued){
   x.mixed();
   let response:Response;
   for(let i=0;i<20;i++){
    response=await x.step(queued);
    if(response.status===409)break;
    await json(response);
   }
   assert.equal(response!.status,409);
   assert.match(await response!.text(),/1 source row.*prior erasure/);
   const request=x.requests.at(-1)!;
   assert.equal(request.pathname,'/crm/v3/objects/contacts');
   assert.deepEqual(request.searchParams.get('properties')!.split(',').sort(),['email','firstname','hs_additional_emails','hs_email_optout']);
   assert.ok(!(await x.stored(queued)).join('').toLowerCase().includes(x.former));
   console.log(vendor,'missing secondary stays unknown, queued request selected additional addresses and refused the page');
  }
 }finally{await f.dispose();}
}
