import assert from 'node:assert/strict';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyReview} from '../../scripts/move-hubspot';
import {csvText, takeOut} from '../../scripts/take-out';
import {planSheet, readSheetFolder, sheetReceipt, undoSheet} from '../../scripts/move-sheet';
import {json} from './crm-import-flow';

/** A firm that sold from one sheet and one mail folder: an agent brings both, and the owner can hold the totals against the sheet. */
export async function sheetMoveFlow(f:any){
 const dir = await mkdtemp(join(tmpdir(),'sheet-move-'));
 try{
  await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
  await f.db.prepare("UPDATE workspace_settings SET timezone='Europe/London'").run();
  const seller = await f.db.prepare('SELECT email FROM operators WHERE id=?').bind(f.actor).first('email');
  const stage = (await json(await f.request('settings'))).stages.find((item:{id:string})=>item.id===f.stage);
  const files:Record<string,string> = {
   'move.json':JSON.stringify({source:'Our sales sheet',stages:{Quoted:{pipeline:stage.pipeline_name,stage:stage.name}},owners:{Dele:seller,Kim:null}}),
   'stops.csv':'email\nleave@sheet.example.test',
   'companies.csv':'id,name,Also written as\nc1,Heron Dental,Heron Dntl; HERON\nc2,Quiet Cycles,',
   'contacts.csv':'id,name,email,phone,company_ids\np1,Ana Heron,ana@sheet.example.test,,c1\np2,No Mail,,0207,c1\np3,Leave Me,leave@sheet.example.test,,c2',
   'deals.csv':'id,title,company_ids,contact_ids,stage,status,amount,close_date,created,owner,Row in the sheet\nr3,Books,c1,p1,Quoted,won,1200,2024-04-03,2024-03-20,Dele,3\nr4,Payroll,c1,p2,Quoted,lost,720,2024-05-09,2024-05-01,,4\nr5,Year end,c1,p1,Quoted,open,,,2026-11-02,Kim,5\nr6,VAT,c1,p1,Quoted,won,960,17/03/2024,,,6',
   'emails.csv':'id,title,text,occurred_at,direction,contact_ids,deal_ids\nm1,Your quote,Here it is.,2026-11-02T09:00:00Z,sent,p1,r5',
   'tasks.csv':'id,title,due_at,deal_ids,owner\nt1,Ring Ana,2026-07-06T09:00,r5,Dele',
  };
  for(const [name,text] of Object.entries(files)) await writeFile(join(dir,name),text);
  const source = await readSheetFolder(dir), before = await f.db.prepare('SELECT count(*) n FROM opportunities').first('n');
  const review = await planSheet(f.request,source), receipt = sheetReceipt(source,review);
  assert.equal(await f.db.prepare('SELECT count(*) n FROM opportunities').first('n'),before,'A plan saves no record');
  assert.deepEqual(receipt.counts['deals.csv'],{inFile:4,comes:3,staysBehind:1});assert.deepEqual(receipt.counts['contacts.csv'],{inFile:3,comes:3,staysBehind:0});
  assert.deepEqual(receipt.deals,{won:{deals:1,amount:1200,withoutAmount:0},lost:{deals:1,amount:720,withoutAmount:0},open:{deals:1,amount:0,withoutAmount:1}});
  assert.deepEqual(receipt.staysBehind.map(({file,row,id})=>({file,row,id})),[{file:'deals.csv',row:5,id:'r6'}]);assert.match(receipt.staysBehind[0].reason,/YYYY-MM-DD/);
  assert.match(receipt.inCharge.Dele,/, 2 records$/);assert.equal(receipt.inCharge.Kim,'nobody, 1 record');
  await applyReview(f.request,review);
  const deal = await f.db.prepare("SELECT * FROM opportunities WHERE title='Books'").first();
  assert.equal(deal.lifecycle,'won');assert.equal(deal.closed_at,'2024-04-02T23:00:00.000Z','Midnight on the London clock');assert.equal(JSON.parse(deal.custom_fields_json)['Row in the sheet'],3);
  assert.equal(deal.owner_id,f.actor,'The deal is with the seller the sheet names');assert.equal(await f.db.prepare("SELECT owner_id FROM opportunities WHERE title='Year end'").first('owner_id'),null);
  assert.equal(await f.db.prepare("SELECT contactability FROM contacts WHERE email='leave@sheet.example.test'").first('contactability'),'do_not_contact');
  assert.equal(await f.db.prepare("SELECT count(*) n FROM timeline_entries WHERE kind='import.email'").first('n'),1);
  const task = await f.db.prepare("SELECT due_at,timezone,owner_id FROM sales_tasks WHERE title='Ring Ana'").first();
  assert.equal(task.timezone,'Europe/London');assert.equal(task.due_at,'2026-07-06T08:00:00.000Z','Nine in the morning at the company');assert.equal(task.owner_id,f.actor);
  await assert.rejects(planSheet(f.request,{...source,config:{...source.config,owners:{Dele:'nobody@example.test'}}}),/Settings › Team/);
  // Leaving: files another tool can read, whose totals are the store's, and which this same command could read again.
  const out = await takeOut(f.request), rows = (name:string)=>out.files.find(file=>file.name===name)!.rows, total = await f.db.prepare("SELECT count(*) deals,sum(value_cents)/100.0 amount FROM opportunities WHERE lifecycle='won'").first();
  assert.equal(out.counts.deals.won.deals,total.deals);assert.equal(out.counts.deals.won.amount,total.amount);assert.equal(rows('contacts.csv').length,await f.db.prepare('SELECT count(*) n FROM contacts').first('n'));
  const books = rows('deals.csv').find(row=>row.title==='Books')!;assert.deepEqual([books.company,books.person,books.status,books.amount,books.close_date,books['Row in the sheet']],['Heron Dental','Ana Heron','won','1200.00','2024-04-03',3]);
  assert.equal(rows('deals.csv').find(row=>row.title==='Year end')!.amount,'','An unknown amount stays empty, never 0');
  assert.ok(rows('stops.csv').some(row=>row.email==='leave@sheet.example.test'));const letters = rows('emails.csv').filter(row=>row.text==='Here it is.');assert.equal(letters.length,1,'A letter on a person and a deal is one row');assert.equal(letters[0].direction,'sent');
  assert.match(csvText({name:'x',columns:['a','b'],rows:[{a:'=1+1',b:'+44 20 7946 0000'}]}),/'=1\+1,\+44 20/);
  const back = join(dir,'back');await mkdir(back);for(const file of out.files) await writeFile(join(back,file.name),csvText(file));await writeFile(join(back,'move.json'),JSON.stringify(out.move));
  const again = await readSheetFolder(back), readable = sheetReceipt(again,await planSheet(f.request,again));assert.deepEqual(readable.deals,out.counts.deals);assert.equal(readable.counts['emails.csv'].comes,rows('emails.csv').length);
  const undone = await undoSheet(f.request,review.id);assert.equal(undone.undone,true);
  assert.equal(await f.db.prepare('SELECT count(*) n FROM opportunities').first('n'),before,'The way back removes what the move added');
 }finally{await rm(dir,{recursive:true,force:true});}
}
