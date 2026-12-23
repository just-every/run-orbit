import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {ArchiveRow} from '../../scripts/archive-tables';
import {readCsvExport} from '../../scripts/csv-manifest';
import {csvFile,leaveFiles} from '../../scripts/leave-files';
import {csvReport,planCsvMove,undoCsvMove} from '../../scripts/move-csv';
import {applyReview} from '../../scripts/move-hubspot';
import type {Fixture} from './pipedrive-files';

/** The shapes another CRM exports: its own headers, long IDs, a firm entered twice, and notes and tasks that name one parent of any type. */
const exported={
 'Accounts.csv':'\uFEFFRecord Id,Account Owner,Account Name,Website\r\nz_1,Ana Reis,Kettle House,https://www.kettle.example.com\r\nz_2,Old Seller,KETTLE HOUSE,www.kettle.example.com\r\nz_3,Ana Reis,"Thames, Larder",',
 'Contacts.csv':'Record Id,Contact Owner,First Name,Last Name,Account Name.id,Email,Email Opt Out\nz_10,Ana Reis,Anke,Brandt,z_1,anke@kettle.example.com,false\nz_11,Old Seller,Jonas,Voss,z_2,jonas@kettle.example.com,true\nz_12,Ana Reis,Phone,Only,z_1,,false',
 'Leads.csv':'Record Id,Lead Owner,Company,First Name,Last Name,Email,Email Opt Out,Description\nz_50,Ana Reis,Kettle House,Anke,Brandt,anke@kettle.example.com,false,\nz_51,Ana Reis,Falk,Ines,Falk,ines@falk.example.com,false,Asked for the catalogue',
 'Deals.csv':'Record Id,Deal Owner,Deal Name,Account Name.id,Contact Name.id,Amount,Currency,Exchange Rate,Stage,Closing Date\nz_20,Old Seller,Spring order,z_2,z_10,8421,GBP,0.8,Closed Won,2026-01-12\nz_21,Ana Reis,Next order,z_3,,100.50,USD,,Proposal,2026-03-01\nz_22,Ana Reis,No price yet,z_3,,,EUR,1,Proposal,2026-03-01',
 'Notes.csv':'Record Id,Note Owner,Note Content,Parent ID.id,Created Time\nz_30,Ana Reis,"Half now,\nhalf later",z_20,2026-01-20 16:40:00\nz_31,Ana Reis,Likes a call,z_2,2026-01-21 09:00:00\nz_32,Ana Reis,Met Jonas,z_11,2026-01-22 09:00:00\nz_33,Ana Reis,Met at the fair,z_51,2026-01-23 09:00:00',
 'Tasks.csv':'Record Id,Task Owner,Subject,Due Date,Contact Name.id,Related To.id,Status,Priority\nz_40,Old Seller,Send the papers,2099-02-03,z_10,z_20,Not Started,High\nz_41,Old Seller,Call off the fair,2099-02-04,z_10,,Cancelled,Low',
};
const manifest={
 account:'Old CRM',
 files:[
  {kind:'company',path:'Accounts.csv',mapping:{name:'Account Name',domain:'Website',owner:'Account Owner'}},
  {kind:'contact',path:'Contacts.csv',mapping:{company_ids:'Account Name.id',dnc:'Email Opt Out'}},
  {kind:'contact',path:'Leads.csv',mapping:{company_name:'Company',owner:'Lead Owner',dnc:'Email Opt Out'}},
  {kind:'deal',path:'Deals.csv',mapping:{title:'Deal Name',company_ids:'Account Name.id',contact_ids:'Contact Name.id',close_date:'Closing Date',currency_rate:'1 / Exchange Rate'}},
  {kind:'note',path:'Notes.csv',mapping:{text:'Note Content',occurred_at:'Created Time'},parent:'Parent ID.id'},
  {kind:'task',path:'Tasks.csv',mapping:{title:'Subject',due_at:'Due Date',contact_ids:'Contact Name.id'},parent:'Related To.id'},
 ],
 stages:{} as Record<string,unknown>,owners:{'Old Seller':null},same:{company:{z_2:'z_1'},contact:{z_50:'z_10'}},
};

/** An agent moves another CRM in from its own CSV files, and takes it back. */
export async function csvMove(f:Fixture){
 const folder=await mkdtemp(join(tmpdir(),'orbit-csv-'));
 try{
  await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
  await f.db.prepare("UPDATE workspace_settings SET currency='EUR' WHERE id='workspace'").run();
  const settings=await (await f.request('settings')).json() as any,stage=settings.stages[0],save=(value:unknown)=>writeFile(join(folder,'manifest.json'),JSON.stringify(value));
  manifest.stages=Object.fromEntries(['Closed Won','Proposal'].map(name=>[name,{pipeline:stage.pipeline_name,stage:stage.name,...name==='Closed Won'?{outcome:'won'}:{}}]));
  await Promise.all(Object.entries(exported).map(([name,csv])=>writeFile(join(folder,name),csv)));
  const read=async(value:unknown)=>{await save(value);return readCsvExport(join(folder,'manifest.json'));};

  await assert.rejects(read({...manifest,same:{},files:manifest.files.slice(4)}),/z_20, which is in none of the/);
  await assert.rejects(read({...manifest,same:{},files:[{...manifest.files[0],mapping:{name:'Account'}}]}),/no column “Account”.*Account Name/);
  const stranger=await read({...manifest,owners:{'Old Seller':'nobody@example.com'}});
  await assert.rejects(planCsvMove(f.request,stranger),/nobody@example.com is not an active seller/);

  const source=await read(manifest),review=await planCsvMove(f.request,source),report=csvReport(source,review);
  assert.deepEqual(report.counts,{company:{input:3,carried:2,notCarried:1},contact:{input:5,carried:4,notCarried:1},deal:{input:3,carried:2,notCarried:1},note:{input:4,carried:4,notCarried:0},task:{input:2,carried:1,notCarried:1}});
  assert.deepEqual(report.deals,{won:{deals:1,amount:'10526.25',currency:'EUR',withoutAmount:0},open:{deals:1,amount:'0.00',currency:'EUR',withoutAmount:1}},'The owner can hold the money against the old CRM');
  assert.deepEqual(report.inCharge.map(({named,inOrbit})=>[named,inOrbit]),[['Ana Reis',null],['Old Seller',null]]);
  assert.match(report.notCarried.find(row=>row.kind==='task')!.reason,/cancelled/);
  assert.deepEqual([report.companiesNamedOnlyByPeople,report.email],[1,{permission:'mapped_permission',heldAsDoNotContact:4}],'The plan says which companies it adds and who may not be emailed, also without an address');
  assert.deepEqual(report.rates,[{rate:'1 GBP = 1.25 EUR',deals:1}],'The rates are those the deals count at');
  assert.equal(report.notCarried.find(row=>row.kind==='deal')?.id,'Deals.csv row 3');
  assert.match(report.notCarried.find(row=>row.kind==='deal')!.reason,/USD/);
  assert.ok(report.notes.some(row=>row.id==='Deals.csv row 4'&&/no amount in the file/.test(row.reason)));
  assert.equal(await f.db.prepare("SELECT count(*) n FROM companies WHERE name='Kettle House'").first('n'),0,'A plan writes no records');

  await applyReview(f.request,{id:review.id,fingerprint:review.fingerprint});
  const deal=await f.db.prepare("SELECT o.id,o.value_cents,o.lifecycle,c.name FROM opportunities o JOIN companies c ON c.id=o.company_id WHERE o.title='Spring order'").first() as any;
  assert.deepEqual([deal.value_cents,deal.lifecycle,deal.name],[1052625,'won','Kettle House']);
  const notes=(await f.db.prepare("SELECT json_extract(e.payload_json,'$.text') text,l.record_type type,c.name FROM timeline_entries e JOIN timeline_entry_records l ON l.timeline_entry_id=e.id LEFT JOIN companies c ON c.id=l.record_id WHERE e.kind='import.note' ORDER BY e.occurred_at").all()).results.map(row=>Object.values(row));
  assert.deepEqual(notes,[['Half now,\nhalf later','opportunity',null],['Likes a call','company','Kettle House'],['Met Jonas','contact',null],['Met at the fair','contact',null]]);
  assert.equal(await f.db.prepare("SELECT c.name FROM contacts p JOIN companies c ON c.id=p.company_id WHERE p.email='ines@falk.example.com'").first('name'),'Falk','A lead becomes a person with the company it names');
  const ines=JSON.parse(await f.db.prepare("SELECT custom_fields_json FROM contacts WHERE email='ines@falk.example.com'").first('custom_fields_json') as string);
  assert.equal(JSON.parse(ines.import_source).description,'Asked for the catalogue','What the old system said about a person stays with them');
  assert.equal(await f.db.prepare("SELECT opportunity_id FROM sales_tasks WHERE title='Send the papers'").first('opportunity_id'),deal.id);
  assert.equal(await f.db.prepare("SELECT contactability FROM contacts WHERE email='jonas@kettle.example.com'").first('contactability'),'do_not_contact');

  // The company can leave at any time: the files hold the same totals, and this command reads them again.
  const names=(await f.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{name:string}>()).results.map(row=>row.name);
  const tables=new Map<string,ArchiveRow[]>();for(const name of names)tables.set(name,(await f.db.prepare(`SELECT * FROM "${name}"`).all<ArchiveRow>()).results);
  const out=await leaveFiles(tables),plain=join(folder,'plain');
  await mkdir(plain);await Promise.all([...Object.entries(out.files).map(([name,rows])=>writeFile(join(plain,`${name}.csv`),csvFile(rows))),writeFile(join(plain,'manifest.json'),JSON.stringify(out.manifest))]);
  assert.deepEqual(out.counts.deals,{won:{deals:1,amount:'10526.25',withoutAmount:0},open:{deals:1,amount:'0.00',withoutAmount:1}});
  assert.equal(out.files.stops.find(row=>row.email==='jonas@kettle.example.com')?.why,'The file said they asked for no email.');
  const back=await readCsvExport(join(plain,'manifest.json')),again=csvReport(back,await planCsvMove(f.request,back));
  assert.deepEqual([again.notCarried,again.deals],[[],report.deals],'Every row of the files can come in again');

  // A long list goes as several files of one review, and a finding still names the row of the owner's own file.
  await writeFile(join(folder,'Notes.csv'),['Record Id,Note Content,Parent ID.id,Created Time',...Array.from({length:1500},(_,index)=>`n_${index},Note ${index},z_1,2026-01-20 16:40:00`)].join('\n'));
  const long=(await read(manifest)).files.filter(file=>file.kind==='note');
  assert.deepEqual(long.map(file=>[file.name,file.rows.length,file.rows[0]]),[['Notes.csv',1000,{file:'Notes.csv',row:2}],['Notes-2.csv',500,{file:'Notes.csv',row:1002}]]);

  // The owner renames one person, then takes the move back.
  const {record}=await f.records.detail('contact',(await f.db.prepare("SELECT id FROM contacts WHERE email='jonas@kettle.example.com'").first('id')) as string);
  assert.ok((await f.request(`records/contact/${record.id}`,'PUT',{...record,name:'Jonas K. Voss',custom_fields:{}})).ok);
  const undone=await undoCsvMove(f.request,{id:review.id,fingerprint:review.fingerprint});
  assert.equal(undone.state,'undone');
  assert.ok(undone.kept.some(item=>item.kind==='contact'&&item.id===record.id),'What somebody changed is named');
  assert.equal(await f.db.prepare('SELECT count(*) n FROM opportunities').first('n'),0);
  assert.deepEqual((await f.db.prepare('SELECT name FROM contacts').all()).results.map(row=>row.name),['Jonas K. Voss']);
 }finally{await rm(folder,{recursive:true,force:true});}
}
