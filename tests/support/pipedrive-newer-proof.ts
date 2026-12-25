import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {applyMove, id, planMove, type Progress} from '../../scripts/move-pipedrive';
import {readPipedriveExport, type PipedriveExport} from '../../scripts/pipedrive-export';
import {undoMove} from '../../scripts/pipedrive-undo';
import {nativeId} from '../../src/core/features/imports/source';
import type {Fixture} from './pipedrive-files';

/** People worked on in Pipedrive after the move. The newer export brings what is new, and names what is different on records Orbit has. */
export async function newerExport(f:Fixture, {folder,exports,source,clock}:{folder:string; exports:Record<string,string[]>; source:PipedriveExport; clock:{now:number; timezone:string}}){
 const later = join(folder,'later'), manifest = join(later,'manifest.json');
 const move = async (from:PipedriveExport) => {
  const plan = await planMove(f.request,from);
  let progress:Progress[] = [];
  const applied = await applyMove(f.request,from,new Set(plan.staysBehind.map(id)),progress,async done=>{progress = structuredClone(done);});
  return {plan,applied,progress};
 };
 const first = await move(source);
 await mkdir(later);
 // A new person with a deal, the foyer is won in Pipedrive, Ada wants no more mail, and one deal was deleted there.
 const said = {...exports,
  people:[...exports.people.map(row=>row.replace('0100,Subscribed','0100,Unsubscribed')),'15,Dee New,1,Tess Seller,dee@new.example.test,,,Subscribed,'],
  deals:[...exports.deals.filter(row=>!row.startsWith('24,')).map(row=>row.replace('Open,2026-11-02 09:00:00,,','Won,2026-11-02 09:00:00,2026-11-28 10:00:00,')),'25,Attic,Tess Seller,4000,EUR,1,15,Projects,Quote sent,Open,2026-12-29 09:00:00,,,'],
  notes:[...exports.notes,'42,Wants to start in March,2026-12-14 14:00:00,Tess Seller,21,,,']};
 await Promise.all(Object.entries(said).map(([name,rows])=>writeFile(join(later,`${name}.csv`),rows.join('\r\n'))));
 const read = async (account=source.choices.account,choices:object=source.choices) => {await writeFile(manifest,JSON.stringify({...choices,account})); return readPipedriveExport(manifest,{now:Date.parse('2026-12-30T11:00:00Z'),timezone:clock.timezone});};
 assert.match((await planMove(f.request,await read('Pipedrive again'))).otherImport!,new RegExp(`already imported as “${source.choices.account}”`));

 await assert.rejects(read(undefined,{...source.choices,after:{manifest:'../manifest.json',receipt:'first.json'}}),/Remove the “after” line and plan again/);
 // A deal without a value stays behind when nobody chose what it counts as. It is still in the export, so it is not called gone.
 const {dealsWithoutValue:_,...unchosen} = source.choices, unpriced = exports.deals.find(row=>row.startsWith('24,'))!;
 await writeFile(join(later,'deals.csv'),[...said.deals,unpriced].join('\r\n'));
 const asked = await planMove(f.request,await read(undefined,unchosen));
 assert.deepEqual([asked.goneFromTheFiles,asked.staysBehind.map(id).filter(name=>name==='deal 24')],[undefined,['deal 24']]);
 await writeFile(join(later,'deals.csv'),said.deals.join('\r\n'));

 const {plan,applied,progress} = await move(await read());
 assert.deepEqual([plan.counts.person,plan.counts.deal,plan.counts.note,plan.open],
  [{exported:8,comes:1,staysBehind:2,alreadyInOrbit:4,differentInOrbit:1},{exported:4,comes:1,staysBehind:0,alreadyInOrbit:2,differentInOrbit:1},{exported:3,comes:1,staysBehind:0,alreadyInOrbit:2},{deals:1,value:'4000.00'}]);
 const rows = plan.differentInOrbit!.rows;
 assert.ok(rows.includes('Deal “Foyer” (deals.csv row 2). Status: Orbit holds open, the file says won.') && rows.some(row=>row.startsWith('Person “Ada Rooms”')),`What is different is named, for a person to do: ${rows.join('\n')}`);
 assert.ok(rows.every(row=>/“(Foyer|Ada Rooms)”/.test(row)),rows.join('\n'));
 assert.match(plan.stoppedInOrbit!,/^1 person .*“Ada Rooms”/);
 assert.deepEqual(plan.goneFromTheFiles,['1 deal from an earlier import is no longer in these files. Orbit keeps it: “Not priced yet”.']);
 assert.deepEqual([applied.counts,applied.differentInOrbit,applied.stoppedInOrbit],[plan.counts,plan.differentInOrbit,plan.stoppedInOrbit],'The apply says what the plan said');
 const at = (kind:string,source_id:string) => nativeId(`orbit:pipedrive:${source.choices.account}`,kind,source_id);
 const deal = (source_id:string) => f.db.prepare('SELECT lifecycle,value_cents FROM opportunities WHERE id=?').bind(at('deal',source_id)).first();
 const mail = (source_id:string) => f.db.prepare('SELECT contactability FROM contacts WHERE id=?').bind(at('contact',source_id)).first<string>('contactability');
 assert.deepEqual([await deal('21'),await deal('25')],[{lifecycle:'open',value_cents:1250050},{lifecycle:'open',value_cents:400000}],'A record that was there stays as the people in Orbit have it');
 assert.deepEqual([await mail('11'),await mail('15')],['do_not_contact','contactable'],'A new stop holds for somebody who came before');

 assert.deepEqual(await undoMove(f.request,progress),[],'The newer export goes out again by itself');
 assert.deepEqual((await undoMove(f.request,first.progress)).map(kept=>[kept.kind,kept.id]),[['contact',at('contact','11')],['company',at('company','1')]],'Whoever said no since is named as staying');
}
