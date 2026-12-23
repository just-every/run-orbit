import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readCsvExport} from '../../scripts/csv-manifest';
import {csvReport,planCsvMove,undoCsvMove} from '../../scripts/move-csv';
import {applyReview} from '../../scripts/move-hubspot';
import type {Fixture} from './pipedrive-files';

export type Files=Record<string,string[]>;
/** What a small company exported on the day it moved. */
export const export1=():Files=>({
 'Accounts.csv':['Record Id,Account Owner,Account Name,Website','c1,Ana,Kettle House,https://www.kettle.example.com','c2,Ana,Thames Larder,https://www.thames.example.com'],
 'Contacts.csv':['Record Id,Contact Owner,First Name,Last Name,Account Name.id,Email,Phone,Email Opt Out',
  'p1,Ana,Anke,Brandt,c1,anke@kettle.example.com,1,false','p2,Ana,Jonas,Voss,c1,jonas@kettle.example.com,2,true',
  'p3,Ana,Cleo,Dunn,c2,cleo@thames.example.com,3,false','p4,Ana,Dora,Ek,c2,dora@thames.example.com,4,false'],
 'Deals.csv':['Record Id,Deal Owner,Deal Name,Account Name.id,Contact Name.id,Amount,Stage,Closing Date',
  'd1,Ana,Spring order,c1,p1,1000,Proposal,2099-03-01','d2,Ana,Summer order,c2,p3,2000,Proposal,2099-04-01','d3,Ana,Autumn order,c2,p4,3000,Closed Won,2026-01-12'],
 'Notes.csv':['Record Id,Note Owner,Note Content,Parent ID.id,Created Time','n1,Ana,First talk,d1,2026-01-20 16:40:00'],
 'Tasks.csv':['Record Id,Task Owner,Subject,Due Date,Contact Name.id,Related To.id,Status,Priority','t1,Ana,Send papers,2099-02-03,p1,d1,Not Started,High','t2,Ana,Call Cleo,2099-02-04,p3,d2,Not Started,High'],
});
/** Write another value into the row with this ID. */
export function change(files:Files,name:string,id:string,column:string,value:string){
 const at=files[name][0].split(',').indexOf(column);assert.ok(at>0,column);
 files[name]=files[name].map(line=>{const cells=line.split(',');if(cells[0]!==id)return line;cells[at]=value;return cells.join(',');});
}
/** What a seller typed into the old system since. */
export function addNew(files:Files){
 files['Accounts.csv'].push('c9,Ana,New Firm,https://new.example.com');
 files['Contacts.csv'].push('p9,Ana,Nora,New,c9,nora@new.example.com,9,false');
 files['Deals.csv'].push('d9,Ana,New deal,c1,p1,9000,Proposal,2099-09-01');
 files['Notes.csv'].push('n9,Ana,New note,d1,2026-01-25 10:00:00');
 files['Tasks.csv'].push('t9,Ana,New task,2099-05-05,p1,d1,Not Started,High');
}

/** A firm with a few hundred rows more than the small one. */
export function grow(files:Files,people:number){
 for(let n=1;n<=people;n++){
  files['Accounts.csv'].push(`gc${n},Ana,Firm ${n},https://firm${n}.example.com`);
  files['Contacts.csv'].push(`gp${n},Ana,Person,Number ${n},gc${n},person${n}@firm${n}.example.com,5${n},false`);
  files['Deals.csv'].push(`gd${n},Ana,Order ${n},gc${n},gp${n},100,Proposal,2099-03-01`);
 }
 return files;
}

export async function secondLoading(f:Fixture){
 const folder=await mkdtemp(join(tmpdir(),'orbit-again-'));
 await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
 for(const [email,displayName] of [['ana@example.com','Ana'],['ben@example.com','Ben']])assert.ok((await f.request('settings/operators','POST',{email,displayName})).ok);
 const stage=(await (await f.request('settings')).json() as any).stages[0],to={pipeline:stage.pipeline_name,stage:stage.name};
 const manifest={account:'Zoho CRM',
  files:[
   {kind:'company',path:'Accounts.csv',mapping:{name:'Account Name',domain:'Website',owner:'Account Owner'}},
   {kind:'contact',path:'Contacts.csv',mapping:{company_ids:'Account Name.id',phone:'Phone',dnc:'Email Opt Out'}},
   {kind:'deal',path:'Deals.csv',mapping:{title:'Deal Name',company_ids:'Account Name.id',contact_ids:'Contact Name.id',close_date:'Closing Date'}},
   {kind:'note',path:'Notes.csv',mapping:{text:'Note Content',occurred_at:'Created Time'},parent:'Parent ID.id'},
   {kind:'task',path:'Tasks.csv',mapping:{title:'Subject',due_at:'Due Date',contact_ids:'Contact Name.id'},parent:'Related To.id'},
  ] as Record<string,unknown>[],
  stages:{Proposal:to,'Closed Won':{...to,outcome:'won'}},owners:{Ana:'ana@example.com',Ben:'ben@example.com'},contactability:'confirmed_contactable'};
 const load=async(files:Files,edit:(value:typeof manifest)=>void=()=>{})=>{
  const value=structuredClone(manifest);edit(value);
  await writeFile(join(folder,'manifest.json'),JSON.stringify(value));
  await Promise.all(Object.entries(files).map(([name,lines])=>writeFile(join(folder,name),lines.join('\n'))));
  const source=await readCsvExport(join(folder,'manifest.json')),review=await planCsvMove(f.request,source),key={id:review.id,fingerprint:review.fingerprint};
  return {review,report:csvReport(source,review),apply:(step?:()=>void)=>applyReview(f.request,key,step),undo:()=>undoCsvMove(f.request,key)};
 };
 const rows=async(sql:string)=>(await f.db.prepare(sql).all<any>()).results.map(row=>Object.values(row).join('|'));
 const idOf=async(table:string,column:string,value:string)=>await f.db.prepare(`SELECT id FROM ${table} WHERE ${column}=?`).bind(value).first('id') as string;
 const edit=async(kind:string,id:string,changes:Record<string,unknown>)=>{
  const {record}=await (await f.request(`records/${kind}/${id}`)).json() as any;
  const response=await f.request(`records/${kind}/${id}`,'PATCH',{changes,base:Object.fromEntries(Object.keys(changes).map(field=>[field,record[field]??null]))});
  assert.ok(response.ok,await response.clone().text());
 };
 const people=()=>rows('SELECT name,email,contactability,contactability_revision FROM contacts ORDER BY name');
 const deals=()=>rows('SELECT o.title,o.value_cents,o.lifecycle,p.display_name FROM opportunities o LEFT JOIN operators p ON p.id=o.owner_id ORDER BY o.title');
 return {load,rows,idOf,edit,people,deals,done:()=>rm(folder,{recursive:true,force:true})};
}
