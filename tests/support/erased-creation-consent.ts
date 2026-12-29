import assert from 'node:assert/strict';
import {reviewTokens} from './reviewed-merge';
import {json,finish} from './crm-import-flow';
import type {launchFixture} from './launch-fixture';

/** All creation doors reuse the same anonymous erasure fence, including merged aliases. */
export async function erasedCreationConsent(f:Awaited<ReturnType<typeof launchFixture>>){
 const primary='synthetic-orbit-erased-primary@example.test',alias='synthetic-orbit-erased-alias@example.test';
 const create=async(email:string,name:string)=>json(await f.request('records/contact','POST',{name,email,contactability:'contactable'}));
 const original=await create(primary,'Private erased name'),retired=await create(alias,'Private alias name'),control=await create('synthetic-orbit-consent-control@example.test','Unchanged customer');
 assert.equal((await json(await f.request(`records/contact/${original.id}`))).record.contactability,'contactable');
 await json(await f.request('records/contact/merge','POST',{survivorId:original.id,retiredId:retired.id,choices:{name:'survivor',email:'survivor',contactability:'survivor'},reviewed:await reviewTokens(f.db,'contact',original.id,retired.id),confirmed:true}));
 await json(await f.request(`records/contact/${original.id}`,'DELETE',{confirmed:true}));
 // There was no unsubscribe or bounce before erasure. Both addresses still start blocked.
 for(const email of [primary,alias]){
  const recreated=await create(email.toUpperCase(),'New customer');
  const detail=await json(await f.request(`records/contact/${recreated.id}`));
  assert.equal(detail.record.contactability,'do_not_contact');assert.equal(detail.record.contactability_reason,'erased_address');
  assert.ok(!JSON.stringify(detail).includes('Private erased name'));assert.ok(!JSON.stringify(detail).includes('Private alias name'));
  assert.equal((await f.request(`records/contact/${recreated.id}`,'PUT',{name:'Ordinary edit',contactability:'contactable'})).status,409);
  await json(await f.request(`records/contact/${recreated.id}/clear-do-not-contact`,'POST',{confirmed:true,email:detail.record.email,updatedAt:detail.record.updated_at,revision:detail.record.contactability_revision}));
  const cleared=await json(await f.request(`records/contact/${recreated.id}`));assert.equal(cleared.record.contactability,'contactable');assert.ok(cleared.timeline.some((entry:{kind:string})=>entry.kind==='contactability.cleared'));
  await json(await f.request(`records/contact/${recreated.id}`,'DELETE',{confirmed:true}));
 }
 const given=await create('synthetic-orbit-before-change@example.test','Existing person');
 await json(await f.request(`records/contact/${given.id}`,'PUT',{email:primary}));
 assert.equal((await json(await f.request(`records/contact/${given.id}`))).record.contactability,'do_not_contact','A record given an erased address later is held too');
 await json(await f.request(`records/contact/${given.id}`,'DELETE',{confirmed:true}));
 // Pasted rows stay out both at preview and at creation. A deliberate, typed
 // opportunity is a separate operation and can only start a fresh stopped record.
 const entry={title:'Recreated during deal entry',companyName:'Synthetic company',contactName:'New deal contact',email:primary,stageId:f.stage,valueCents:0};
 assert.deepEqual(await json(await f.request('workbench/people-preview','POST',[{name:entry.contactName,email:primary}])),{erasedRows:1,omitted:[0]});
 assert.deepEqual(await json(await f.request('workbench/opportunities','POST',{...entry,fromList:true})),{erasedRows:1});
 assert.deepEqual((await json(await f.request('records/contact?q='+encodeURIComponent(primary)))).records,[]);
 const quick=await json(await f.request('workbench/opportunities','POST',entry));
 await f.restart();
 const linked=(await json(await f.request(`records/opportunity/${quick.id}`))).contacts;
 assert.equal(linked.length,1);assert.equal(linked[0].contactability,'do_not_contact','New-deal entry also inherits erasure protection');
 assert.notEqual(linked[0].id,original.id);
 const typed=await json(await f.request(`records/contact/${linked[0].id}`));
 assert.equal(typed.record.contactability_reason,'erased_address');
 assert.doesNotMatch(JSON.stringify(typed),/Private (erased|alias) name/);
 assert.equal((await f.request('workbench/opportunities','POST',entry)).status,409);
 assert.equal((await json(await f.request('records/contact?q='+encodeURIComponent(primary)))).records.length,1);
 await json(await f.request(`records/contact/${linked[0].id}`,'DELETE',{confirmed:true}));
 const source={vendor:'csv',account:'Synthetic erased address consent',files:[{kind:'contact',name:'synthetic-orbit-consent.csv',csv:`email,name,permission\r\n${primary},Reimported primary,subscribed\r\n${alias},Reimported alias,subscribed\r\nsynthetic-orbit-consent-control@example.test,Existing customer,subscribed\r\ninvalid-email,Rejected customer,subscribed`,mapping:{email:'email',name:'name',permission:'permission'},separator:';'}],stages:{},contactability:'mapped_permission'};
 const dry=await json(await f.request('imports/dry-run','POST',source));assert.equal(dry.counts.rejected,3,'Both erased rows and the malformed row stay out');
 assert.equal(dry.erasedRows,2);assert.doesNotMatch(JSON.stringify(dry),/Reimported|synthetic-orbit-erased/i);
 await finish(f,dry);
 for(const email of [primary,alias]){
  const records=(await json(await f.request(`records/contact?q=${encodeURIComponent(email)}`))).records;assert.deepEqual(records,[]);
  const manual=await create(email,'New customer');
  const detail=await json(await f.request(`records/contact/${manual.id}`));
  assert.equal(detail.record.contactability,'do_not_contact');
  assert.equal(detail.record.contactability_reason,'erased_address');
 }
 // Once a person explicitly permits this current record, another import must preserve that choice.
 const current=(await json(await f.request(`records/contact?q=${encodeURIComponent(primary)}`))).records[0],reviewed=(await json(await f.request(`records/contact/${current.id}`))).record;
 await json(await f.request(`records/contact/${current.id}/clear-do-not-contact`,'POST',{confirmed:true,email:reviewed.email,updatedAt:reviewed.updated_at,revision:reviewed.contactability_revision}));
 const again=await json(await f.request('imports/dry-run','POST',{...source,account:'Synthetic existing consent import'}));await finish(f,again);
 assert.equal((await json(await f.request(`records/contact/${current.id}`))).record.contactability,'contactable','Import preserves an explicit clear on a current record, even with an older erasure proof');
 assert.equal((await json(await f.request(`records/contact/${control.id}`))).record.contactability,'contactable','Existing contactable customers are unchanged');
}
