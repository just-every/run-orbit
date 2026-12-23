import assert from 'node:assert/strict';
import {test} from 'node:test';
import {applyBatches, itemKey, reviewBatches, type Item} from '../../scripts/pipedrive-batches';
import {csvMove} from '../support/csv-move-proof';
import {launchFixture} from '../support/launch-fixture';
import {pipedriveMove} from '../support/pipedrive-move-proof';

/** A long export goes in parts, and nothing goes before what it names. */
function partsInOrder(){
 const item=(kind:Item['kind'],id:number,cells={}):Item=>({kind,origin:{kind,file:`${kind}.csv`,row:id+2,id:String(id)},cells:{id:String(id),...cells}});
 const items=[...Array.from({length:300},(_,n)=>item('company',n)),...Array.from({length:2100},(_,n)=>item('contact',n,{company_ids:String(n%300)})),...Array.from({length:1500},(_,n)=>item('task',n,{contact_ids:String(2099-n)}))];
 const sent=new Set<string>(),parts=applyBatches(items);
 for(const part of parts){
  const own=[...part.items.values()];
  assert.ok(part.files.every(file=>file.csv.split('\r\n').length<=1001));
  assert.ok(own.length<=700,'Undo can take every part back');
  for(const row of own)sent.add(itemKey(row));
  for(const row of own)for(const [field,kind] of [['company_ids','company'],['contact_ids','contact']])if(row.cells[field])assert.ok(sent.has(`${kind}:${row.cells[field]}`),`${itemKey(row)} came before ${kind} ${row.cells[field]}`);
 }
 assert.equal(sent.size,items.length);
 assert.equal(parts.reduce((sum,part)=>sum+part.items.size,0),items.length);
 const reviewed=new Set<string>();
 for(const part of reviewBatches(items)){
  const own=new Set([...part.items.values()].map(itemKey));
  assert.ok(part.files.every(file=>file.csv.split('\r\n').length<=1001));
  for(const row of part.items.values()){reviewed.add(itemKey(row));if(row.cells.contact_ids)assert.ok(own.has(`contact:${row.cells.contact_ids}`));}
 }
 assert.equal(reviewed.size,items.length);
}

test('RECORD-008 MIGRATE-002 one command moves a company in from Zoho or Pipedrive files, with its deals, promises and planned work, and back out',async()=>{
 partsInOrder();
 const f=await launchFixture();try{await csvMove(f);await pipedriveMove(f);}finally{await f.dispose();}
});
