import assert from 'node:assert/strict';
import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {finish,json} from '../support/crm-import-flow';
import type {ImportInput} from '../../src/core/features/imports/contracts';

test('RECORD-008 finished tasks stay finished and times keep the clock they were written on',async()=>{
 const f=await launchFixture();
 try{
  await f.db.prepare("UPDATE workspace_settings SET timezone='America/New_York' WHERE id='workspace'").run();
  const source:ImportInput={vendor:'csv',account:'Old CRM',files:[
   {kind:'company',name:'companies.csv',csv:'id,name\n1,Firm',mapping:{id:'id',name:'name'},separator:';'},
   {kind:'note',name:'notes.csv',csv:'id,text,at,company\n5,Called,2026-01-20 16:40:00,1\n6,With zone,2026-01-20T16:40:00Z,1',mapping:{id:'id',text:'text',occurred_at:'at',company_ids:'company'},separator:';'},
   {kind:'task',name:'tasks.csv',csv:'id,title,due,status,priority,company\n7,Old one,2026-01-10,Completed,Low,1\n8,Next one,2099-07-01 09:00,Not Started,Highest,1',mapping:{id:'id',title:'title',due_at:'due',status:'status',priority:'priority',company_ids:'company'},separator:';'},
   {kind:'deal',name:'deals.csv',csv:'id,title,stage,status,close\n9,Evening win,Done,won,2026-01-20 21:15',mapping:{id:'id',title:'title',stage:'stage',status:'status',close_date:'close'},separator:';'},
  ],stages:{Done:f.stage},contactability:'mapped_permission'};
  await finish(f,await json(await f.request('imports/dry-run','POST',source)));
  assert.deepEqual((await f.db.prepare("SELECT occurred_at FROM timeline_entries WHERE kind='import.note' ORDER BY occurred_at").all()).results.map(row=>row.occurred_at),['2026-01-20T16:40:00.000Z','2026-01-20T21:40:00.000Z']);
  assert.deepEqual((await f.db.prepare('SELECT title,due_at,status,priority FROM sales_tasks ORDER BY title').all()).results.map(row=>({...row})),[
   {title:'Next one',due_at:'2099-07-01T13:00:00.000Z',status:'open',priority:'high'},
   {title:'Old one',due_at:'2026-01-10T05:00:00.000Z',status:'completed',priority:'low'}]);
  assert.equal(await f.db.prepare('SELECT closed_at FROM opportunities').first('closed_at'),'2026-01-21T02:15:00.000Z','A deal won in the evening was not won that afternoon');
 }finally{await f.dispose();}
});

test('RECORD-008 an email without a time is refused as an email',async()=>{
 const f=await launchFixture();
 try{
  const source:ImportInput={vendor:'csv',account:'Old CRM',files:[
   {kind:'contact',name:'contacts.csv',csv:'id,name,email\n1,Ana,ana@example.com',mapping:{id:'id',name:'name',email:'email'},separator:';'},
   {kind:'email',name:'emails.csv',csv:'id,title,at,person\n2,Prices,,1',mapping:{id:'id',title:'title',occurred_at:'at',contact_ids:'person'},separator:';'},
  ],stages:{},contactability:'mapped_permission'};
  const review=await json(await f.request('imports/dry-run','POST',source));
  assert.match(JSON.stringify(review),/The occurrence time of this email is missing, unreadable or later than now/);
 }finally{await f.dispose();}
});
