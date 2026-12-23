import assert from 'node:assert/strict';
import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {finish,json} from '../support/crm-import-flow';
import {runOrbitTimers} from '../../src/core/features/outreach/timing-repository';
import type {ImportInput} from '../../src/core/features/imports/contracts';

test('RECORD-008 undo takes back deals that only the timer moved, and keeps those a person changed',async()=>{
 const f=await launchFixture();
 try{
  const input:ImportInput={vendor:'csv',account:'Old CRM',files:[
   {kind:'contact',name:'contacts.csv',csv:'id,name,email,company\nk1,Ana Reis,ana@example.com,Reis Home\nk2,Ben Cole,ben@example.com,Cole Kitchens',mapping:{id:'id',name:'name',email:'email',company_name:'company'},separator:';'},
   {kind:'deal',name:'deals.csv',csv:'id,title,value,currency,stage,close,contacts\nd1,Copper pans,100,USD,Qualified,2025-01-10,k1\nd2,Cast iron,200,USD,Qualified,2025-01-10,k2',mapping:{id:'id',title:'title',amount:'value',currency:'currency',stage:'stage',close_date:'close',contact_ids:'contacts'},separator:';'}],
   stages:{Qualified:f.stage},contactability:'confirmed_contactable'};
  const entries=async()=>(await f.db.prepare("SELECT id FROM timeline_entries WHERE kind='queue.now'").all()).results.length;
  const review=await json(await f.request('imports/dry-run','POST',input));
  assert.equal((await finish(f,review)).job.state,'completed');
  await runOrbitTimers(f.db);
  const deals=async()=>(await f.db.prepare('SELECT id,title,queue_state FROM opportunities ORDER BY title').all<{id:string;title:string;queue_state:string}>()).results;
  assert.deepEqual((await deals()).map(deal=>[deal.title,deal.queue_state]),[['Cast iron','now'],['Copper pans','now']],'The timer moved both old deals to now');
  assert.equal(await entries(),2);
  const {record,contacts}=await f.records.detail('opportunity',(await deals())[0].id);
  await json(await f.request(`records/opportunity/${record.id}`,'PUT',{...record,title:'Cast iron, second order',contact_ids:contacts.map((contact:{id:string})=>contact.id),custom_fields:{}}));

  await finish(f,review,'undo');
  assert.deepEqual((await deals()).map(deal=>deal.title),['Cast iron, second order']);
  assert.deepEqual((await f.db.prepare('SELECT name FROM contacts').all()).results.map(row=>row.name),['Ben Cole'],'Only what the changed deal needs stays');
  assert.equal(await entries(),1,'The timer’s entry about a deal goes with it');
  assert.equal((await f.db.prepare("SELECT id FROM notifications WHERE kind='opportunity.now'").all()).results.length,1,'And so does its notice');

  // A deal the timer called stale and then took out of Now again, because a call came in with a later file, is as untouched as one it only moved in.
  const days=(count:number)=>new Date(Date.now()+count*86_400_000),apply=async(files:ImportInput['files'])=>{const next=await json(await f.request('imports/dry-run','POST',{...input,account:'Second CRM',files}));await finish(f,next);return next;};
  const quiet=await apply([{kind:'deal',name:'deals.csv',csv:'id,title,stage\nd3,Quiet deal,Qualified',mapping:{id:'id',title:'title',stage:'stage'},separator:';'}]);
  const state=()=>f.db.prepare("SELECT queue_state FROM opportunities WHERE title='Quiet deal'").first('queue_state');
  await runOrbitTimers(f.db,undefined,days(20));assert.equal(await state(),'now');
  const later=await apply([{kind:'note',name:'notes.csv',csv:`id,text,at,deal\nn1,They called,${new Date().toISOString()},d3`,mapping:{id:'id',text:'text',occurred_at:'at',deal_ids:'deal'},separator:';'}]);
  await runOrbitTimers(f.db,undefined,days(10));assert.equal(await state(),'none');
  await finish(f,later,'undo');await finish(f,quiet,'undo');
  assert.deepEqual((await deals()).map(deal=>deal.title),['Cast iron, second order']);
 }finally{await f.dispose();}
});
