import assert from 'node:assert/strict';
import type {Hono} from 'hono';
import {archiveHttp,httpArchive,httpRestore} from '../../newtests/t096/archive-http-proof';
import {createApp} from './app';
import {fixture} from '../../newtests/t096/fixture';
import {clickTrackingPolicy} from '../../src/core/features/outreach/click-tracking-settings';
import {localArchiveRoundTrip} from './capture-privacy-archive';
import {isolatedDatabase} from './isolated-database';

export async function proveClickArchive(db:D1Database,app:Hono<any>,session:string,messageIds:string[],link:string,disclosure:string){
 const source=archiveHttp(app,()=>'__Host-orbit_session='+session);
 const archive=await httpArchive(source);
 assert.ok(!archive.manifest.tables.some(table=>table.name==='outreach_click_links'));
 assert.ok(!JSON.stringify(archive.parts).includes(new URL(link).pathname.split('/').pop()!));
 await source('/exports/'+archive.id+'/abort','POST',{});
 const history=async(database:D1Database)=>({
  messages:await Promise.all(['outbound_messages','record_mail_outbound_messages'].map((table,index)=>
   database.prepare(`SELECT body,render_snapshot_json FROM ${table} WHERE id=?`).bind(messageIds[index]).first())),
  visits:(await database.prepare("SELECT * FROM timeline_entries WHERE kind='outreach.link_visit' ORDER BY id").all()).results,
 });
 const expected=await history(db);
 assert.ok(expected.messages.every(Boolean)&&expected.visits.length>0);
 const records=await fixture();
 try{
  await httpRestore(archiveHttp(createApp({database:records.db,assets:{fetch:async()=>new Response(null,{status:404})}}),()=>records.cookie),archive);
  const local=await isolatedDatabase();
  try{
   await localArchiveRoundTrip(db,local.db);
   for(const restored of [records.db,local.db]){
    assert.deepEqual(await history(restored),expected);
    assert.deepEqual(await clickTrackingPolicy(restored),{enabled:false,disclosure,version:''});
    assert.equal(await restored.prepare('SELECT COUNT(*) AS n FROM outreach_click_links').first('n'),0);
   }
  }finally{await local.dispose();}
 }finally{await records.close();}
}
