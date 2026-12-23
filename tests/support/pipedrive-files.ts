import assert from 'node:assert/strict';
import type {ImportInput,ImportKind} from '../../src/core/features/imports/contracts';
import {defaultMapping} from '../../src/core/features/imports/contracts';
import {nativeId} from '../../src/core/features/imports/source';
import {json,finish} from './crm-import-flow';
import type {launchFixture} from './launch-fixture';

export type Fixture=Awaited<ReturnType<typeof launchFixture>>;
export const account='Synthetic Pipedrive files';
export const id=(kind:string,source:string)=>nativeId(`orbit:pipedrive:${account}`,kind,source);
const csv=(rows:string[][])=>rows.map(row=>row.map(value=>'"'+value.replaceAll('"','""')+'"').join(',')).join('\r\n');
/** One exported file, mapped the way Orbit suggests for its column names. */
export const exported=(kind:ImportKind,rows:string[][],mapping:Record<string,string>=defaultMapping('pipedrive',kind,rows[0]))=>
 ({kind,name:`${kind}.csv`,csv:csv(rows),mapping,separator:';' as const});
export async function move(f:Fixture,files:ImportInput['files'],more:Partial<ImportInput>={}){
 const review=await json(await f.request('imports/dry-run','POST',{vendor:'pipedrive',account,files,contactability:'mapped_permission',stages:{Qualified:f.stage},...more}));
 return {review,apply:()=>finish(f,review),undo:()=>finish(f,review,'undo')};
}

export const people=exported('contact',[['Person - ID','Person - Name','Email','Organization - ID','Marketing status'],
 ['1','Ada Files','ada@files.example.test','9','subscribed'],['2','Already Here','known@files.example.test','','subscribed']]);
export const organizations=exported('company',[['Organization - ID','Organization - Name'],['9','Files Company']]);

/** Two sellers' deals and follow-ups stay with their own seller. A former colleague's stay visibly unassigned until somebody chooses. */
export async function sellers(f:Fixture){
 const seller=await json(await f.request('settings/operators','POST',{email:'seller@files.example.test',displayName:'Receiving seller'}));
 const deals=exported('deal',[['Deal - ID','Deal - Title','Stage','Owner'],['11','Seller deal','Qualified','Tess Seller'],['12','Owner deal','Qualified','Olga Owner'],['13','Former deal','Qualified','Former Colleague']]);
 const headers=['id','title','due_at','status','priority','task_type','deal_ids','owner'];
 const tasks=exported('task',[headers,['21','Call back','2027-01-05T09:00:00Z','NOT_STARTED','','CALL','11','Tess Seller']],Object.fromEntries(headers.map(header=>[header,header])));
 const owned=await move(f,[deals,tasks],{owners:{'Tess Seller':seller.id,'Olga Owner':f.actor}});
 assert.deepEqual(owned.review.owners.map((row:any)=>[row.value,row.ownerId,row.count]),[['Former Colleague',null,1],['Olga Owner',f.actor,1],['Tess Seller',seller.id,2]]);
 await owned.apply();
 const owner=async(source:string)=>(await f.records.detail('opportunity',id('deal',source))).record.owner_id;
 assert.deepEqual(await Promise.all(['11','12','13'].map(owner)),[seller.id,f.actor,null]);
 assert.equal(await f.db.prepare('SELECT owner_id FROM sales_tasks WHERE id=?').bind(id('task','21')).first('owner_id'),seller.id);
 const again=await move(f,[deals,tasks],{owners:{'Tess Seller':seller.id,'Olga Owner':f.actor}});await again.apply();await again.undo();
 assert.equal(await owner('11'),seller.id,'The same file again changes nothing');
 await owned.undo();
}

/** A won deal is won on the day it was won. An open one stays open, and another currency is refused by name. */
export async function outcomes(f:Fixture){
 const headers=['Deal - ID','Deal - Title','Stage','Value','Currency','Status','Deal created','Deal closed on','Expected close date'];
 const deals=exported('deal',[headers,
  ['31','Won deal','Qualified','18500','USD','Won','2026-03-02 09:15:00','2026-05-04 16:30:00','2026-06-01'],
  ['32','Lost deal','Qualified','900','USD','Lost','2026-03-03 10:00:00','2026-04-01 08:00:00',''],
  ['33','Open deal','Qualified','700','USD','Open','2026-03-04 10:00:00','','2027-02-01'],
  ['34','Pound deal','Qualified','100','GBP','Open','2026-03-04 10:00:00','','']]);
 await json(await f.request('settings','PUT',{name:'Launch checks',timezone:'Europe/Amsterdam',currency:'USD',workingHours:{days:[1,2,3,4,5],start:'09:00',end:'17:00'},staleIntervalDays:14,awaitingResponseWorkingDays:5,freeMailDomains:[]}));
 const imported=await move(f,[deals]);
 assert.deepEqual(imported.review.rows.map((row:any)=>row.status),['ready','ready','ready','rejected']);assert.match(imported.review.rows[3].reason,/what 1 GBP is worth in USD/);
 await imported.apply();
 const native=(await Promise.all(['31','32','33'].map(source=>f.records.detail('opportunity',id('deal',source))))).map(({record}:any)=>[record.lifecycle,record.created_at,record.closed_at]);
 assert.deepEqual(native,[
  ['won','2026-03-02T08:15:00.000Z','2026-05-04T14:30:00.000Z'],
  ['lost','2026-03-03T09:00:00.000Z','2026-04-01T06:00:00.000Z'],
  ['open','2026-03-04T09:00:00.000Z',null]]);
 await imported.undo();
}

/** The export's own column names need no hand mapping, and a home page says which company it is. */
export async function ownHeaders(f:Fixture){
 const company=exported('company',[['Organization - ID','Organization - Name','Organization - Owner','Organization - Website'],
  ['41','Website Company','Tess Seller','https://www.Website.example.test/'],['42','Page of another','','https://www.facebook.com/page-of-another']]);
 assert.deepEqual(company.mapping,{id:'Organization - ID',name:'Organization - Name',domain:'Organization - Website',owner:'Organization - Owner'});
 const contact=exported('contact',[['Person - ID','Person - Name','Person - Owner','Person - Email - Work','Person - Email - Home','Person - Phone - Work','Person - Marketing status','Organization - ID'],['43','Ada Headers','Tess Seller','ada@website.example.test','','+31 10 000 0000','Subscribed','41']]);
 assert.deepEqual(contact.mapping,{id:'Person - ID',name:'Person - Name',email:'Person - Email - Work',phone:'Person - Phone - Work',company_ids:'Organization - ID',owner:'Person - Owner',permission:'Person - Marketing status'});
 assert.deepEqual(defaultMapping('pipedrive','deal',['Deal - ID','Deal - Title','Deal - Owner','Deal - Value','Deal - Currency of Value','Deal - Stage','Deal - Status','Deal - Deal created','Deal - Deal closed on','Deal - Expected close date','Organization - ID','Person - ID']),
  {id:'Deal - ID',title:'Deal - Title',owner:'Deal - Owner',amount:'Deal - Value',currency:'Deal - Currency of Value',stage:'Deal - Stage',status:'Deal - Status',created_at:'Deal - Deal created',closed_at:'Deal - Deal closed on',close_date:'Deal - Expected close date',company_ids:'Organization - ID',contact_ids:'Person - ID'});
 assert.deepEqual(defaultMapping('pipedrive','note',['Note - ID','Note - Content','Note - Add time','Note - User','Deal - ID']),{id:'Note - ID',text:'Note - Content',occurred_at:'Note - Add time',owner:'Note - User',deal_ids:'Deal - ID'});
 const imported=await move(f,[company,contact]);
 assert.deepEqual(imported.review.rows.map((row:any)=>row.status),['ready','ready','ready']);assert.match(imported.review.rows[1].reason,/page on a site many companies share/);
 await imported.apply();
 assert.equal((await f.records.detail('company',id('company','42'))).record.primary_domain,null,'Two companies with a page there are not one company');
 assert.equal((await f.records.detail('company',id('company','41'))).record.primary_domain,'website.example.test');
 assert.equal((await f.records.detail('contact',id('contact','43'))).record.contactability,'contactable');
 await imported.undo();
}

/** An exported time is the time on the seller's own screen, and a note reads as it was written, not as markup. */
export async function wordsAndHours(f:Fixture){
 const first=await move(f,[organizations]);await first.apply();
 const headers=['id','text','at','company'],mapping={id:'id',text:'text',occurred_at:'at',company_ids:'company'};
 const note=exported('note',[headers,['51','<p>Agreed: <b>40% on order</b>, 60% after.</p><p>Ada &amp; Bo</p>','2026-06-10 09:30:00','9'],['52','A call at ten','2026-01-10T10:00:00+02:00','9'],['53','<p></p>','2026-06-10 09:30:00','9'],['54','Never','2026-02-31 09:30:00','9']],mapping);
 const task=exported('task',[['id','title','text','due','company'],['55','Visit','<div>Bring the meter</div>','2027-01-07 09:30','9']],{id:'id',title:'title',text:'text',due_at:'due',company_ids:'company'});
 const history=await move(f,[note,task]);
 assert.deepEqual(history.review.rows.map((row:any)=>row.status),['ready','ready','rejected','rejected','ready']);
 await history.apply();
 const entries=(await f.db.prepare("SELECT occurred_at,payload_json FROM timeline_entries WHERE kind='import.note' ORDER BY occurred_at").all<any>()).results.map(row=>[row.occurred_at,JSON.parse(row.payload_json).text]);
 assert.deepEqual(entries,[['2026-01-10T08:00:00.000Z','A call at ten'],['2026-06-10T07:30:00.000Z','Agreed: 40% on order, 60% after.\nAda & Bo']]);
 assert.deepEqual(await f.db.prepare('SELECT due_at,timezone,notes FROM sales_tasks WHERE id=?').bind(id('task','55')).first(),{due_at:'2027-01-07T08:30:00.000Z',timezone:'Europe/Amsterdam',notes:'Bring the meter'},
  'The person who does it reads 09:30 on their list');
 await history.undo();await first.undo();
}

/** History follows in later files. Each row keeps the records the first file brought or recognised, and names one that never came. */
export async function laterFiles(f:Fixture){
 const known=await f.customer('known@files.example.test'),first=await move(f,[organizations,people]);
 assert.equal(first.review.counts.rejected,0);await first.apply();
 const deals=exported('deal',[['Deal - ID','Deal - Title','Stage','Organization - ID','Person - ID'],['5','Later deal','Qualified','9','2'],['6','Deal of nobody','Qualified','404','']]);
 const second=await move(f,[deals]);
 assert.deepEqual(second.review.rows.map((row:any)=>row.status),['ready','rejected']);assert.match(second.review.rows[1].reason,/company ID that is not in the companies file, nor in an earlier import/);
 await second.apply();
 const deal=await f.records.detail('opportunity',id('deal','5'));
 assert.equal(deal.record.company_id,id('company','9'));assert.deepEqual(deal.contacts.map((row:any)=>row.id),[known.contactId],'A person Orbit already had is the person the later file names');
 const noteRows=[['Note ID','Content','Add time','Deal - ID','Person - ID'],['7','A later note','2026-09-01T12:00:00Z','5','1']];
 const third=await move(f,[exported('note',noteRows)]);assert.equal(third.review.counts.rejected,0);await third.apply();
 assert.equal((await f.records.detail('contact',id('contact','1'))).timeline.filter((row:any)=>row.kind==='import.note').length,1);
 // Another account's export has its own IDs, so it never reaches these records.
 const stranger=await move(f,[deals],{account:'Another account'});assert.equal(stranger.review.counts.rejected,2);
 // Undoing the first file keeps the records later files still need; undoing from the last leaves nothing behind.
 await third.undo();await second.undo();await first.undo();
 assert.equal(await f.db.prepare('SELECT id FROM companies WHERE id=?').bind(id('company','9')).first(),null);assert.equal(await f.db.prepare('SELECT id FROM opportunities WHERE id=?').bind(id('deal','5')).first(),null);
}
