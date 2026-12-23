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
