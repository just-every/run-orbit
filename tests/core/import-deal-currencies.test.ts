import assert from 'node:assert/strict';
import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {finish,json} from '../support/crm-import-flow';
import {parseCsv} from '../../src/core/shared/csv';
import {defaultMapping,type ImportInput} from '../../src/core/features/imports/contracts';
import {defaultCustomFields} from '../../src/core/features/operator/ui/imports-mapping';

const csv='id,title,stage,amount,currency,status\n1,Home order,Won stage,900.00,USD,won\n2,London order,Won stage,12480.00,GBP,won\n3,Paris order,Open stage,1500.50,EUR,open\n4,No price yet,Open stage,,GBP,open';

test('RECORD-008 a spreadsheet of deals in several currencies never passes one currency off as another',async()=>{
 const f=await launchFixture();
 try{
  const headers=parseCsv(csv)[0],mapping=defaultMapping('csv','deal',headers);
  const source:ImportInput={vendor:'csv',account:'Old CRM',files:[{kind:'deal',name:'deals.csv',csv,mapping,customFields:defaultCustomFields('csv','deal',headers,mapping),separator:';'}],
   stages:{'Won stage':f.stage,'Open stage':f.stage},contactability:'mapped_permission'};

  // Without a rate from the owner, an amount in another currency waits and says what is missing.
  const unanswered=await json(await f.request('imports/dry-run','POST',source));
  assert.deepEqual(unanswered.rows.map((row:any)=>row.status),['ready','rejected','rejected','ready']);
  assert.match(unanswered.rows[1].reason,/is GBP.*counts in USD.*what 1 GBP is worth/);

  const review=await json(await f.request('imports/dry-run','POST',{...source,rates:{GBP:'1.25',EUR:'1.1'}}));
  assert.equal(review.counts.rejected,0,JSON.stringify(review.rows));
  await finish(f,review);
  const deals=(await f.db.prepare("SELECT title,lifecycle,value_cents,json_extract(custom_fields_json,'$.\"Original value\"') AS original,json_extract(custom_fields_json,'$.\"Rate used\"') AS rate FROM opportunities ORDER BY title").all()).results;
  assert.deepEqual(deals.map(deal=>({...deal})),[
   {title:'Home order',lifecycle:'won',value_cents:90000,original:null,rate:null},
   {title:'London order',lifecycle:'won',value_cents:1560000,original:'GBP 12480.00',rate:'1 GBP = 1.25 USD'},
   {title:'No price yet',lifecycle:'open',value_cents:0,original:'GBP, no amount in the file',rate:null},
   {title:'Paris order',lifecycle:'open',value_cents:165055,original:'EUR 1500.50',rate:'1 EUR = 1.1 USD'},
  ]);
 }finally{await f.dispose();}
});
