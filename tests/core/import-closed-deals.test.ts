import assert from 'node:assert/strict';
import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {finish,json} from '../support/crm-import-flow';
import {parseCsv} from '../../src/core/shared/csv';
import {defaultMapping,type ImportInput} from '../../src/core/features/imports/contracts';

const csv='id,title,stage,amount,close_date,status\n1,Old win,Done,900,2024-03-14,won\n2,Old loss,Done,100,2025-06-02,lost\n3,Won early,Done,70,2999-01-01,won\n4,Still open,Done,50,2024-01-01,open';

test('RECORD-008 a spreadsheet deal that was won or lost keeps the day it closed',async()=>{
 const f=await launchFixture();
 try{
  const source:ImportInput={vendor:'csv',account:'Old CRM',files:[{kind:'deal',name:'deals.csv',csv,mapping:defaultMapping('csv','deal',parseCsv(csv)[0]),separator:';'}],stages:{Done:f.stage},contactability:'mapped_permission'};
  await finish(f,await json(await f.request('imports/dry-run','POST',source)));
  const deals=(await f.db.prepare('SELECT title,lifecycle,closed_at FROM opportunities ORDER BY title').all()).results;
  assert.deepEqual(deals.map(deal=>({...deal})),[
   {title:'Old loss',lifecycle:'lost',closed_at:'2025-06-02T00:00:00.000Z'},
   {title:'Old win',lifecycle:'won',closed_at:'2024-03-14T00:00:00.000Z'},
   {title:'Still open',lifecycle:'open',closed_at:null},
   {title:'Won early',lifecycle:'won',closed_at:null},
  ]);
 }finally{await f.dispose();}
});
