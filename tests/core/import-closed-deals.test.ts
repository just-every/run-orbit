import assert from 'node:assert/strict';
import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {finish,json} from '../support/crm-import-flow';
import {parseCsv} from '../../src/core/shared/csv';
import {defaultMapping,type ImportInput} from '../../src/core/features/imports/contracts';

import {sourceStages,stageOutcomes} from '../../src/core/features/imports/deal-stages';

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

test('RECORD-008 a file without a Status column says which stages are won and lost, so closed deals never join the open pipeline',async()=>{
 const f=await launchFixture();
 try{
  const plain='id,title,stage,amount,close_date\n1,Won there,Closed Won,900,2024-03-14\n2,Lost there,Closed Lost to Competition,100,2025-06-02\n3,Open there,Negotiation,50,2999-01-01';
  const files:ImportInput['files']=[{kind:'deal',name:'deals.csv',csv:plain,mapping:defaultMapping('csv','deal',parseCsv(plain)[0]),separator:';'}];
  const outcomes=stageOutcomes(files,{});
  assert.deepEqual(outcomes,{'Closed Won':'won','Closed Lost to Competition':'lost',Negotiation:'open'});
  assert.deepEqual(stageOutcomes(files,{Negotiation:'lost'}).Negotiation,'lost','the person importing has the last word');
  await finish(f,await json(await f.request('imports/dry-run','POST',{vendor:'csv',account:'Old CRM',files,outcomes,stages:Object.fromEntries(sourceStages(files).map(stage=>[stage,f.stage]))})));
  assert.deepEqual((await f.db.prepare('SELECT title,lifecycle,closed_at FROM opportunities ORDER BY title').all()).results.map(deal=>({...deal})),[
   {title:'Lost there',lifecycle:'lost',closed_at:'2025-06-02T00:00:00.000Z'},
   {title:'Open there',lifecycle:'open',closed_at:null},
   {title:'Won there',lifecycle:'won',closed_at:'2024-03-14T00:00:00.000Z'}]);
 }finally{await f.dispose();}
});
