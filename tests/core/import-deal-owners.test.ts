import assert from 'node:assert/strict';
import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {finish,json} from '../support/crm-import-flow';
import type {ImportInput} from '../../src/core/features/imports/contracts';

const deals='id,title,stage,owner\n1,Hers,Open,Rui\n2,Left the firm,Open,Carla';
const tasks='id,title,due,owner,deal\n9,Call back,2099-01-01T10:00:00Z,Rui,1';

test('RECORD-016 deals and tasks from a spreadsheet keep the seller they belong to',async()=>{
 const f=await launchFixture();
 try{
  const seller=await json(await f.request('settings/operators','POST',{email:'rui@ownership.test',displayName:'Rui'}));
  const source:ImportInput={vendor:'csv',account:'Old CRM',files:[
   {kind:'deal',name:'deals.csv',csv:deals,mapping:{id:'id',title:'title',stage:'stage',owner:'owner'},separator:';'},
   {kind:'task',name:'tasks.csv',csv:tasks,mapping:{id:'id',title:'title',due_at:'due',owner:'owner',deal_ids:'deal'},separator:';'},
  ],stages:{Open:f.stage},owners:{Rui:seller.id},contactability:'mapped_permission'};
  const review=await json(await f.request('imports/dry-run','POST',source));
  assert.deepEqual(review.owners.map((owner:any)=>[owner.value,owner.count,owner.ownerName]),[['Carla',1,null],['Rui',2,'Rui']]);
  await finish(f,review);
  assert.deepEqual((await f.db.prepare('SELECT title,owner_id FROM opportunities ORDER BY title').all()).results.map(row=>({...row})),[{title:'Hers',owner_id:seller.id},{title:'Left the firm',owner_id:null}]);
  assert.equal(await f.db.prepare("SELECT owner_id FROM sales_tasks WHERE title='Call back'").first('owner_id'),seller.id);
 }finally{await f.dispose();}
});
