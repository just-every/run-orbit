import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {applyMove, id, planMove, type Progress} from '../../scripts/move-pipedrive';
import {readNewerExport, type NewerExport} from '../../scripts/pipedrive-newer';
import {undoMove} from '../../scripts/pipedrive-undo';
import {nativeId} from '../../src/core/features/imports/source';
import type {Fixture} from './pipedrive-files';

/** People worked on in Pipedrive after the move. The newer export brings what is new, and names what changed on records Orbit has. */
export async function newerExport(f:Fixture, {folder,exports,source,clock}:{folder:string; exports:Record<string,string[]>; source:NewerExport; clock:{now:number; timezone:string}}){
 const receipt = join(folder,'first-receipt.json'), later = join(folder,'later'), manifest = join(later,'manifest.json'), saved = {readAt:clock.now,timezone:clock.timezone,digest:source.digest};
 const move = async (from:NewerExport) => {
  const plan = await planMove(f.request,from);
  let progress:Progress[] = [];
  const applied = await applyMove(f.request,from,new Set(plan.staysBehind.map(id)),progress,async done=>{progress = structuredClone(done);});
  return {plan,applied,progress};
 };
 const first = await move(source);
 await mkdir(later); await writeFile(join(folder,'first.json'),await readFile(join(folder,'manifest.json'))); await writeFile(receipt,JSON.stringify(saved));
 // A new person with a deal, the foyer is won in Pipedrive, and Ada wants no more mail.
 const said = {...exports,
  people:[...exports.people.map(row=>row.replace('0100,Subscribed','0100,Unsubscribed')),'15,Dee New,1,Tess Seller,dee@new.example.test,,,Subscribed,'],
  deals:[...exports.deals.map(row=>row.replace('Open,2026-11-02 09:00:00,,','Won,2026-11-02 09:00:00,2026-12-28 10:00:00,')),'25,Attic,Tess Seller,4000,EUR,1,15,Projects,Quote sent,Open,2026-12-29 09:00:00,,,'],
  notes:[...exports.notes,'42,Wants to start in March,2026-12-14 14:00:00,Tess Seller,21,,,']};
 await Promise.all(Object.entries(said).map(([name,rows])=>writeFile(join(later,`${name}.csv`),rows.join('\r\n'))));
 const read = async (after?:object) => {await writeFile(manifest,JSON.stringify({...source.choices,after})); return readNewerExport(manifest,{now:Date.parse('2026-12-30T11:00:00Z'),timezone:clock.timezone});};
 assert.match((await planMove(f.request,await read())).warnings[0].reason,/already holds a move of this account.*“after”/);
 const after = {manifest:'../first.json',receipt:'../first-receipt.json'};
 await assert.rejects(read(after),/its receipt has no finished apply/);
 await writeFile(receipt,JSON.stringify({...saved,applied:first.applied}));

 const {plan,progress} = await move(await read(after));
 assert.deepEqual([plan.counts.person.comes,plan.open,plan.counts.note.comes,plan.alreadyInOrbit!.deal],[1,{deals:1,value:'4000.00'},1,4]);
 assert.deepEqual(plan.changedSince!.map(change=>[change.kind,change.id,change.changes.filter(field=>/^(status|permission):/.test(field))]),
  [['person','11',['permission: Subscribed → Unsubscribed']],['deal','21',['status: open → won']]],'What changed since is named, for a person to do');
 const at = (kind:string,source_id:string) => nativeId(`orbit:pipedrive:${source.choices.account}`,kind,source_id);
 const deal = (source_id:string) => f.db.prepare('SELECT lifecycle,value_cents FROM opportunities WHERE id=?').bind(at('deal',source_id)).first();
 const mail = (source_id:string) => f.db.prepare('SELECT contactability FROM contacts WHERE id=?').bind(at('contact',source_id)).first<string>('contactability');
 assert.deepEqual([await deal('21'),await deal('25')],[{lifecycle:'open',value_cents:1250050},{lifecycle:'open',value_cents:400000}],'A record that was there stays as the people in Orbit have it');
 assert.deepEqual([await mail('11'),await mail('15')],['do_not_contact','contactable'],'A new stop holds for somebody who came before');

 assert.deepEqual(await undoMove(f.request,progress),[],'The newer export goes out again by itself');
 assert.deepEqual((await undoMove(f.request,first.progress)).map(kept=>[kept.kind,kept.id]),[['contact',at('contact','11')],['company',at('company','1')]],'Whoever said no since is named as staying');
}
