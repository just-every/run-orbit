import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyMove, id, planMove, type Progress} from '../../scripts/move-pipedrive';
import {readPipedriveExport} from '../../scripts/pipedrive-export';
import {undoMove} from '../../scripts/pipedrive-undo';
import {createId} from '../../src/core/shared/ids';
import type {D1UndoEffect} from '../../src/modules/import-kit/d1/index';
import {prepareUndo} from '../../src/core/features/imports/undo';
import {nativeId} from '../../src/core/features/imports/source';
import {runOrbitTimers} from '../../src/core/features/outreach/timing-repository';
import {json} from './crm-import-flow';
import type {Fixture} from './pipedrive-files';
import {newerExport} from './pipedrive-newer-proof';

const account = 'Synthetic Pipedrive move', record = (kind:string,source:string) => nativeId(`orbit:pipedrive:${account}`,kind,source);
/** An invented exporter's files. Two pipelines share a stage name, two people share an address and one visit is on nobody. */
const exports = {
 organizations:['Organization - ID,Organization - Name,Organization - Owner,Organization - Website','1,Harbour Rooms,Tess Seller,https://www.harbour.example.test/','2,Harbour Rooms BV,Tess Seller,harbour.example.test'],
 people:['Person - ID,Person - Name,Organization - ID,Person - Owner,Person - Email - Work,Person - Email - Home,Person - Phone - Work,Person - Marketing status,Person - Do not call',
  '11,Ada Rooms,2,Tess Seller,ada@harbour.example.test,,010 555 0100,Subscribed,','12,A. Rooms,1,Tess Seller,ADA@harbour.example.test,,,No consent,',
  '13,Bo Gone,1,Former Colleague,"bo@harbour.example.test, bo@home.example.test",,,Unsubscribed,','14,Cy Quiet,1,Tess Seller,,cy@home.example.test,,Subscribed,Yes',
  '16,Ed Silent,1,Tess Seller,,,010 555 0116,,Yes','18,Fay Twice,1,Tess Seller,fay@harbour.example.test,,,Subscribed,','19,Fay Twice,1,Tess Seller,fay@old.example.test,,,Unsubscribed,'],
 deals:['Deal - ID,Deal - Title,Deal - Owner,Deal - Value,Deal - Currency of Value,Organization - ID,Person - ID,Deal - Pipeline,Deal - Stage,Deal - Status,Deal - Deal created,Deal - Won time,Deal - Lost time,Deal - Room size',
  '21,Foyer,Tess Seller,12500.50,EUR,2,12,Projects,Quote sent,Open,2026-11-02 09:00:00,,,140','22,Yearly check,Former Colleague,900,EUR,1,11,Service,Quote sent,Won,2026-10-01 09:00:00,2026-11-05 16:00:00,,',
  '23,London studio,Tess Seller,8000,GBP,1,11,Projects,Quote sent,Open,2026-11-03 09:00:00,,,','24,Not priced yet,Tess Seller,,EUR,1,11,Projects,Quote sent,Open,2026-11-04 09:00:00,,,'],
 activities:['Activity - ID,Activity - Subject,Activity - Type,Activity - Due date,Activity - Due time,Activity - Duration,Activity - Done,Activity - Marked as done time,Activity - Assigned to user,Deal - ID,Person - ID,Organization - ID,Activity - Note,Activity - Location',
  '31,Measure the foyer,Site visit,2027-01-07,09:30,01:30,To do,,Tess Seller,21,12,2,<p>Bring the <b>meter</b></p>,','32,Send the drawing,Task,2027-01-08,,,To do,,Tess Seller,21,,,,',
  '33,Lunch with nobody,Meeting,2027-01-11,12:00,01:00,To do,,Tess Seller,,,,,','34,Asked about price,Call,2026-12-01,10:00,00:15,Done,2026-12-01 10:20:00,Tess Seller,21,12,,,','35,Overdue call,Call,2026-12-10,11:00,,To do,,Former Colleague,,11,,,',
  '36,Made the samples,Task,2026-12-02,10:00,00:45,Done,2026-12-02 10:45:00,Tess Seller,21,,,,Back room'],
 notes:['Note - ID,Note - Content,Note - Add time,Note - User,Deal - ID,Person - ID,Organization - ID,Lead - ID','41,<div>Prefers <b>grey</b> panels</div>,2026-11-20 14:00:00,Tess Seller,21,,,','43,Asked for a quote by phone,2026-12-15 10:05:00,Tess Seller,,,,51'],
 leads:['Lead - ID,Lead - Title,Lead - Owner,Person - ID,Organization - ID,Lead - Lead created','51,Second floor,Tess Seller,11,1,2026-12-15 10:00:00'],
};
const base = {account, currency:'EUR', files:Object.fromEntries(Object.keys(exports).map(name=>[name,`${name}.csv`])), stopColumns:['Person - Do not call'], visits:['Meeting','Site visit']};

/** The whole export through the owner's door: the plan changes nothing, apply brings what it said, and the planned work keeps its person and hour. */
export async function pipedriveMove(f:Fixture){
 const folder = await mkdtemp(join(tmpdir(),'pipedrive-move-')), path = join(folder,'manifest.json'), clock = {now:Date.parse('2026-12-23T11:00:00Z'),timezone:'Europe/Amsterdam'};
 const read = async (choices:object) => {await writeFile(path,JSON.stringify({...base,...choices})); return readPipedriveExport(path,clock);};
 try{
  await Promise.all(Object.entries(exports).map(([name,rows])=>writeFile(join(folder,`${name}.csv`),'\ufeff'+rows.join('\r\n'))));
  await assert.rejects(read({stages:{},owners:{}}),/Projects: Quote sent; Service: Quote sent[\s\S]*Former Colleague/,'Every open choice is named at once');

  await f.db.prepare("UPDATE operators SET setup_owner=1,email='founder@move.example.test' WHERE id=?").bind(f.actor).run();
  await f.db.prepare("DELETE FROM first_run_setup WHERE id='workspace'").run();
  await json(await f.request('setup','POST',{ownerName:'Olga Owner',name:'Move checks',timezone:clock.timezone,currency:'EUR',stages:'Quote sent'}));
  const seller = await json(await f.request('settings/operators','POST',{email:'tess@move.example.test',displayName:'Tess Seller'}));
  const service = createId(), quote = createId(), now = new Date().toISOString();
  await f.db.batch([f.db.prepare("INSERT INTO pipelines(id,name,created_at,updated_at) VALUES(?,'Service',?,?)").bind(service,now,now),
   f.db.prepare("INSERT INTO pipeline_stages(id,name,position,created_at,updated_at) VALUES(?,'Quote sent',90,?,?)").bind(quote,now,now),
   f.db.prepare('UPDATE pipeline_stage_rules SET pipeline_id=? WHERE stage_id=?').bind(service,quote)]);
  const {stages:list} = await json(await f.request('settings')), projects = list.find((stage:any)=>stage.name==='Quote sent' && stage.id!==quote);
  const choices = {stages:{'Projects: Quote sent':{pipeline:projects.pipeline_name,stage:'Quote sent'},'Service: Quote sent':{pipeline:'Service',stage:'Quote sent'}},owners:{'Tess Seller':'tess@move.example.test','Former Colleague':null}};

  // Without the owner's choices the copies are listed, and a deal Orbit cannot price honestly stays behind by name.
  const first = await read(choices), look = await planMove(f.request,first);
  assert.deepEqual([look.sharedWebsites.length,look.sharedAddresses.length],[1,1]);
  assert.deepEqual(look.staysBehind.map(id).sort(),['activity 33','deal 23','deal 24','lead 51','note 43']);
  const rated = await planMove(f.request,await read({...choices,rates:{GBP:'1.2'}}));
  assert.deepEqual([rated.open,rated.staysBehind.map(id).includes('deal 23')],[{deals:2,value:'22100.50'},false],'A stated rate brings the pounds in at their worth');

  const source = await read({...choices,mergeCopies:{organizations:{'2':'1'},people:{'12':'11','19':'18'}},dealsWithoutValue:'zero',otherCurrencies:'as-text',leads:{pipeline:projects.pipeline_name,stage:'Quote sent'}});
  const rows = async () => Promise.all(['companies','contacts','opportunities','sales_tasks','timeline_entries','crm_import_reviews'].map(table=>f.db.prepare(`SELECT count(*) n FROM ${table}`).first<number>('n'))), before = await rows();
  const plan = await planMove(f.request,source);
  assert.deepEqual(await rows(),before,'The plan changes nothing, not even the list of imports');
  assert.deepEqual(plan.staysBehind.map(id).sort(),['activity 33','organization 2','person 12','person 19']);
  assert.match(plan.warnings.find(row=>row.kind==='organization' && row.id==='2')!.reason,/keeps its own values.*Harbour Rooms BV/);
  assert.match(plan.staysBehind.find(row=>row.id==='33')!.reason,/Lunch with nobody.*2027-01-11 12:00, Tess Seller/);
  assert.deepEqual([plan.open,plan.won,plan.plannedWork],[{deals:3,value:'12500.50'},{deals:1,value:'900.00'},{tasks:3,of:{'Tess Seller':2,'Former Colleague':1}}]);

  let progress:Progress[] = [];
  const applied = await applyMove(f.request,source,new Set(plan.staysBehind.map(id)),progress,async saved=>{progress = structuredClone(saved); await runOrbitTimers(f.db);});
  assert.equal(await f.db.prepare("SELECT count(*) n FROM opportunities WHERE queue_reason='Opportunity became stale'").first('n'),0,'No deal is called stale before its calls and notes are in');
  assert.deepEqual([applied.counts,applied.open,applied.plannedWork],[plan.counts,plan.open,plan.plannedWork]);
  const task = (source:string) => f.db.prepare('SELECT title,due_at,owner_id,notes FROM sales_tasks WHERE id=?').bind(record('task',source)).first<any>();
  assert.deepEqual(await task('31'),{title:'Measure the foyer',due_at:'2027-01-07T08:30:00.000Z',owner_id:seller.id,notes:'Site visit. With Ada Rooms. Planned length 01:30\n\nBring the meter'});
  assert.match((await task('32')).notes,/No time was set/);
  assert.equal((await task('35')).owner_id,null,'A former colleague’s work waits for somebody to take it');
  const deal = (source:string) => f.records.detail('opportunity',record('deal',source)).then(found=>({...found.record,custom:JSON.parse(found.record.custom_fields_json)}));
  const [foyer,yearly,london,open] = await Promise.all(['21','22','23','24'].map(deal));
  assert.deepEqual([foyer.value_cents,foyer.company_id,foyer.stage_id,foyer.owner_id,foyer.custom['Deal - Room size']],[1250050,record('company','1'),projects.id,seller.id,140]);
  assert.deepEqual([yearly.lifecycle,yearly.stage_id],['won',quote]);
  assert.deepEqual([london.value_cents,london.custom['Value in Pipedrive'],open.custom['Value in Pipedrive']],[0,'8000 GBP','No value']);
  const person = (source:string) => f.db.prepare('SELECT contactability,phone FROM contacts WHERE id=?').bind(record('contact',source)).first<any>();
  assert.deepEqual((await Promise.all(['11','13','14'].map(person))).map(row=>row.contactability),['contactable','do_not_contact','do_not_contact']);
  assert.equal((await person('18')).contactability,'do_not_contact','A no on one copy holds for the person');
  const silent = await f.db.prepare('SELECT custom_fields_json FROM contacts WHERE id=?').bind(record('contact','16')).first<string>('custom_fields_json');
  assert.equal(JSON.parse(JSON.parse(silent!).import_source).mailStop,'asked','A person without an address who said no is not shown as never asked');
  const history = (source:string) => f.db.prepare('SELECT payload_json FROM timeline_entries WHERE id=?').bind(record('note',source)).first<string>('payload_json');
  assert.match((await history('activity-36'))!,/Task: Made the samples\\nLocation: Back room\. Length 00:45/);
  assert.ok(await f.db.prepare("SELECT 1 FROM crm_import_stops WHERE value_json LIKE '%bo@home.example.test%'").first(),'Every address of a stopped person is stopped');
  assert.ok(await f.db.prepare("SELECT 1 FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id WHERE r.record_type='opportunity' AND r.record_id=? AND t.payload_json LIKE '%Asked for a quote by phone%'").bind(record('deal','lead-51')).first(),'What was written on a lead comes with it');

  const after = await rows();
  await applyMove(f.request,source,new Set(plan.staysBehind.map(id)),progress,async()=>{});
  assert.deepEqual(await rows(),after,'The same apply again repeats nothing');

  // One request may ask the database 1,000 things. Undo must not ask once for each record, or a long import cannot be taken back.
  const own = (kind:string,ids:string[]) => ids.map(id=>({provenance:{id:`${kind}:${id}`},expected:{targetKind:kind,targetId:id}})) as unknown as D1UndoEffect[];
  const ids = async (query:string) => (await f.db.prepare(query).all<{id:string}>()).results.map(row=>row.id);
  const [people,imported] = [await ids("SELECT id FROM contacts"),await ids("SELECT id FROM timeline_entries WHERE kind='import.note' OR kind LIKE 'manual.%'")];
  assert.ok(people.length>2 && imported.length>1);
  const asked = async (count:number) => {let queries = 0; await prepareUndo(new Proxy(f.db,{get:(db,name)=>{if(name==='prepare') queries++; const value = Reflect.get(db,name,db); return typeof value==='function' ? value.bind(db) : value;}}),'workspace',[...own('contact-owner',people.slice(0,count)),...own('note',imported.slice(0,count))]); return queries;};
  assert.equal(await asked(1),await asked(Infinity));

  // A month later the timer has put every open deal in NOW by itself. Only what somebody did keeps a deal, so going back still takes them all.
  await runOrbitTimers(f.db,undefined,new Date(Date.now()+60*86_400_000));
  assert.equal(await f.db.prepare("SELECT count(*) n FROM opportunities WHERE queue_state='now'").first('n'),4);
  assert.deepEqual(await undoMove(f.request,progress),[]);
  assert.deepEqual((await rows()).slice(0,4),before.slice(0,4),'Going back leaves what was there before the move');
  await newerExport(f,{folder,exports,source,clock});
 }finally{await rm(folder,{recursive:true,force:true});}
}
