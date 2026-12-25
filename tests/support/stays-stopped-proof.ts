import assert from 'node:assert/strict';
import type {launchFixture} from './launch-fixture';
import {json} from './crm-import-flow';
import {importCopies} from './crm-import-privacy';
import {createId} from '../../src/core/shared/ids';
import {readSendLog} from '../../src/core/features/switch-on/send-log';
import {mailboxStopStatements} from '../../src/core/features/ingestion/stop-repository';
import {takeStops} from '../../src/core/features/outreach/stops';

type Fixture = Awaited<ReturnType<typeof launchFixture>>;
const indexes = ['record_search','timeline_search','record_search_fields'];

/** Every word a search index still holds, also of rows that are gone. */
export async function indexedWords(db:D1Database) {
  const blocks = await Promise.all(indexes.map(async name=>(await db.prepare(`SELECT hex(block) AS block FROM ${name}_data`).all<{block:string}>()).results));
  return blocks.flat().map(row=>Buffer.from(row.block,'hex').toString('latin1')).join('\n').toLowerCase();
}

/** What a log says of somebody, and which of the two a stop is: their wish, or mail that failed. */
export function logWords() {
  const at = '2026-03-02T09:00:00Z', read = (status:string)=>{
    const log = readSendLog(`to,sent_at,Status,Event\nana@log.example.test,${at},sent,"${status}"`,{timezone:'UTC',now:new Date('2026-04-01T00:00:00Z')});
    assert.equal(log.sends.length,1,`${status}: the send still counts`);
    return !log.stopped.size ? 'none' : log.undeliveredRows.length && log.undelivered.size ? 'failed' : 'wish';
  };
  const said:Record<string,string[]> = {
    wish:['Unsubscribed','Remove me','Please remove me from your list','Take me off','Don’t contact','No - unsubscribed','Unsubscribed: no longer interested','Bounced, then unsubscribed'],
    failed:['Blocked','Blocklisted','block-listed','Blacklisted','Dropped','Undeliverable','Bounced','Unsubscribed: no, blocked'],
    none:['Not blocked','never been blocked','no longer blocked','Not yet unsubscribed','hasn’t unsubscribed','Unsubscribed: no','Bounced: false','Blocked = 0','Dropped? No','soft bounce','Delivered'],
  };
  for (const [kind,words] of Object.entries(said)) for (const word of words) assert.equal(read(word),kind,word);
}

/** An address somebody had before is still theirs: a stop said there reaches them, and it goes with them when they are erased. */
export async function leftAddresses(f:Fixture) {
  const stop = (id:string)=>f.db.prepare('SELECT contactability FROM contacts WHERE id=?').bind(id).first<string>('contactability');
  const log = async(name:string,...rows:string[])=>json(await f.request('switch-on/logs','POST',{name,csv:['to,sent_at,status',...rows].join('\n')}));
  const move = async(id:string,email:string)=>json(await f.request(`records/contact/${id}`,'PUT',{name:'Zara Zwiebelmann',email}));
  const written = async(name:string)=>{
    const person = await f.customer(`${name}@left.example.test`);
    await f.message(person.contactId,person.opportunityId,'accepted');
    await move(person.contactId,`${name}@now.example.test`);
    return person.contactId;
  };
  const bearer = {type:'source' as const,id:'news-tool'}, tell = (email:string)=>takeStops(f.db,f.db,bearer,[{email,at:'2026-03-01T09:00:00Z',said_to:'News'}],undefined,undefined);
  const byLog = await written('log'), byTool = await written('tool'), byEvent = await written('event'), failed = await written('failed');
  await log('stops.csv','log@left.example.test,2026-03-02T09:00:00Z,Unsubscribed','failed@left.example.test,2026-03-02T09:00:00Z,Bounced');
  assert.equal(await stop(byLog),'do_not_contact','A log stops whoever Orbit wrote to there');
  assert.equal(await stop(failed),'contactable','Failed mail to an address they left says nothing of the one they have');
  const again = await json(await f.request('records/contact','POST',{name:'Same address later',email:'failed@left.example.test'}));
  assert.equal(await stop(again.id),'do_not_contact','That address itself is held');
  assert.equal((await tell('tool@left.example.test')).taken,1);
  assert.equal(await stop(byTool),'do_not_contact','Another tool’s stop reaches them');
  await f.db.batch(await mailboxStopStatements(f.db,{type:'email.unsubscribed',email:'event@left.example.test'} as any,new Date().toISOString()));
  assert.equal(await stop(byEvent),'do_not_contact','A stop from a source reaches them');

  // Erased: the address Orbit wrote to, one that was only typed here, and not the one that is somebody else's by now.
  const gone = await written('erased');
  await move(gone,'typed@left.example.test');await move(gone,'shared@left.example.test');await move(gone,'last@left.example.test');
  const other = await f.customer('shared@left.example.test');
  assert.match(await indexedWords(f.db),/belmann/);
  for (const id of [byLog,byTool,byEvent,failed,gone]) await json(await f.request(`records/contact/${id}`,'DELETE',{confirmed:true}));
  const rows = ['erased','typed','last'].map(name=>`${name}@left.example.test,2026-03-03T09:00:00Z,sent`), loaded = await log('later.csv',...rows,'shared@left.example.test,2026-03-03T09:00:00Z,sent');
  assert.equal(loaded.sends,1);
  assert.deepEqual(loaded.reports.filter((report:any)=>/erased/.test(report.reason)).map((report:any)=>report.rows),[[2,3,4]]);
  assert.equal(await stop(other.contactId),'contactable','Whoever has a former address now is not erased or stopped with them');
  const kept = await Promise.all(['outside_sends','audit_entries','timeline_entries','outbound_messages'].map(async table=>(await f.db.prepare(`SELECT * FROM ${table}`).all()).results));
  assert.doesNotMatch(JSON.stringify(kept)+await importCopies(f.db),/(erased|typed|last)@left/);
  assert.doesNotMatch(await indexedWords(f.db),/belmann/,'The name leaves the search index with the person');
}

/** Orbit from before the index forgot: the update cleans what earlier erasures left behind. */
export async function indexForgets(db:D1Database, migration:string) {
  const statements = migration.split('\n').filter(line=>line && !line.startsWith('--')).map(line=>db.prepare(line));
  await db.batch(indexes.map(name=>db.prepare(`INSERT INTO ${name}(${name},rank) VALUES('secure-delete',0)`)));
  const id = createId(), now = new Date().toISOString();
  await db.prepare("INSERT INTO contacts(id,name,email,email_key,contactability,created_at,updated_at) VALUES(?,'Quentin Quittenbaum','q@old.example.test','q@old.example.test','contactable',?,?)").bind(id,now,now).run();
  await db.prepare('DELETE FROM contacts WHERE id=?').bind(id).run();
  assert.match(await indexedWords(db),/ttenbaum/,'The fixture must leave the words behind');
  await db.batch(statements);
  assert.doesNotMatch(await indexedWords(db),/ttenbaum/);
}
