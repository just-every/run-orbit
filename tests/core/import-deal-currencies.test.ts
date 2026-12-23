import assert from 'node:assert/strict';
import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {finish,json} from '../support/crm-import-flow';
import {parseCsv} from '../../src/core/shared/csv';
import {defaultMapping,type ImportInput} from '../../src/core/features/imports/contracts';
import {currenciesNeedingRate} from '../../src/core/features/imports/deal-currency';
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

  // A deal's own rate wins over the one for its currency, and a rate of 1 is named for somebody to check.
  const own='id,title,stage,amount,currency,worth\n11,Old order,Won stage,100,GBP,1.31\n12,Trial,Won stage,2400,GBP,1\n13,New order,Won stage,100,GBP,\n14,Broken,Won stage,100,GBP,about 1.2',ownMapping={...defaultMapping('csv','deal',parseCsv(own)[0]),currency_rate:'worth'};
  assert.deepEqual(currenciesNeedingRate(parseCsv(own),ownMapping,'USD'),['GBP'],'One deal still needs the rate for its currency');
  const second=await json(await f.request('imports/dry-run','POST',{...source,files:[{kind:'deal',name:'own.csv',csv:own,mapping:ownMapping,separator:';'}],rates:{GBP:'1.25'}}));
  assert.deepEqual(second.rows.map((row:any)=>row.status),['ready','ready','ready','rejected']);
  assert.match(second.rows[1].reason,/counts 1 GBP as 1 USD/);
  assert.match(second.rows[3].reason,/rate is not a number above 0/);
  await finish(f,second);
  assert.deepEqual((await f.db.prepare("SELECT title,value_cents FROM opportunities WHERE title IN('Old order','Trial','New order') ORDER BY title").all()).results.map(deal=>Object.values(deal)),[['New order',12500],['Old order',13100],['Trial',240000]]);
 }finally{await f.dispose();}
});
