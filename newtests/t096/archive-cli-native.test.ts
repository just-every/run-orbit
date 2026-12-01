import {rerTransfer} from './rer-transfer';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fixture,nativeRecord,signIn} from './fixture';
import {emittedWorker} from './emitted-fixture';
import {ArchiveImportRepository} from '../../src/core/features/records/archive-import';
import {ArchiveExportRepository} from '../../src/core/features/records/archive-export';
import {readArchiveFile} from '../../src/core/shared/archive-file';
import {archiveHash,type ArchivePart} from '../../src/core/features/records/archive-schema';
import {createApp} from '../../tests/support/app';
import {assertRestoredQuote,createQuoteArchiveFixture,quoteTables} from '../../tests/support/deal-quote-archive.mjs';

async function shippedCli(worker:Awaited<ReturnType<typeof emittedWorker>>,operation:'export'|'import',file:string,cookie:string,directory:string){const session=join(directory,'cli-native-session');await writeFile(session,cookie,{mode:0o600});return rerTransfer(operation,worker.origin,session,file,worker.certificate.certPath);}
async function decoded(text:string){const entries=[];for await(const entry of readArchiveFile(new Response(text).body!))entries.push(entry);return entries;}
function quoteRequest(db:D1Database,cookie:string){
 const app=createApp({database:db,assets:{fetch:async()=>new Response(null,{status:404})}}),origin='https://orbit.test';
 return (path:string,options:RequestInit={})=>app.request(origin+path,{...options,headers:{...options.headers,Cookie:cookie,Origin:origin}});
}
const quoteRows=(parts:ArchivePart[])=>parts.flatMap(p=>p.records).filter(row=>quoteTables.includes(row.table));

test('shipped CLI streams the complete authenticated emitted v3 archive, rejects tamper and EOF, then restores and reexports typed native data',async()=>{const source=await fixture(),target=await fixture();let worker:Awaited<ReturnType<typeof emittedWorker>>|undefined;try{
 const savedQuote=await createQuoteArchiveFixture(quoteRequest(source.db,source.cookie));
 for(const f of [source,target])await f.db.prepare('CREATE TABLE owner_cli(id TEXT PRIMARY KEY,payload BLOB,marker TEXT,integer_value INTEGER)').run();await source.db.prepare("INSERT INTO owner_cli VALUES('blob',?,?,?)").bind(Uint8Array.of(0,1,127,128,255).buffer,'orbit-cell-v1:blob:ordinary text',Number.MAX_SAFE_INTEGER).run();await nativeRecord(source,'contact',{name:'CLI native contact',email:'cli-native@fixture.test'});const file=join(source.target.directory,'complete.orbit.json');worker=await emittedWorker(source.target);const exported=await shippedCli(worker,'export',file,source.cookie,source.target.directory);assert.equal(exported.ok,true,exported.stderr);assert.match(exported.stdout,/Verified archive saved/);await worker.dispose();worker=undefined;await source.target.reopen();const text=await readFile(file,'utf8'),document=JSON.parse(text),entries=await decoded(text);assert.equal(entries.length,document.manifest.parts+1);assert.equal(document.manifest.version,3);assert.ok(document.manifest.tables.some((t:any)=>t.name==='analytics_snapshot_sources'));const exportId=await source.db.prepare("SELECT id FROM archive_jobs WHERE kind='export' AND state='ready'").first<string>('id');await new ArchiveExportRepository(source.db).abort(exportId!,source.operator.operatorId);
 const quotes=quoteRows(document.parts);
 assert.deepEqual(quoteTables.map(table=>quotes.filter(row=>row.table===table).length),[1,1,2]);
 const variants=[{name:'truncated',text:text.replace(/\n\]}\s*$/,'\n')},{name:'hash',text:text.replace(document.parts[0].sha256,'0'.repeat(64))}];const mistyped=structuredClone(document),part=mistyped.parts.find((p:any)=>p.records.some((r:any)=>r.table==='owner_cli'));part.records.find((r:any)=>r.table==='owner_cli').row.integer_value=1.5;part.sha256=await archiveHash(part.records);variants.push({name:'unsafe-scalar',text:JSON.stringify({format:mistyped.format,version:mistyped.version,manifest:mistyped.manifest}).slice(0,-1)+',"parts":[\n'+mistyped.parts.map((p:any,i:number)=>(i?',':'')+JSON.stringify(p)).join('\n')+'\n]}\n'});
 for(const variant of variants){const path=join(source.target.directory,variant.name+'.orbit.json');await writeFile(path,variant.text,{mode:0o600});worker=await emittedWorker(target.target);const rejected=await shippedCli(worker,'import',path,target.cookie,target.target.directory);assert.equal(rejected.ok,false,variant.name);assert.doesNotMatch(rejected.stdout,/Archive restored into/);await worker.dispose();worker=undefined;await target.target.reopen();assert.equal(await target.db.prepare('SELECT count(*) n FROM contacts').first('n'),0);assert.equal(await target.db.prepare('SELECT count(*) n FROM owner_cli').first('n'),0);assert.equal(await target.db.prepare('SELECT count(*) n FROM outbound_messages').first('n'),0);const imports=new ArchiveImportRepository(target.db,true),jobs=(await target.db.prepare("SELECT id FROM archive_jobs WHERE kind='import' AND state='uploading'").all<{id:string}>()).results;for(const job of jobs)await imports.abort(job.id,target.operator.operatorId);assert.equal(await target.db.prepare('SELECT count(*) n FROM archive_storage_reservations').first('n'),0);}
 worker=await emittedWorker(target.target);const imported=await shippedCli(worker,'import',file,target.cookie,target.target.directory);assert.equal(imported.ok,true,imported.stderr);assert.match(imported.stdout,/Archive restored into the empty customer database/);await worker.dispose();worker=undefined;await target.target.reopen();assert.equal(await target.db.prepare("SELECT name FROM contacts WHERE email='cli-native@fixture.test'").first('name'),'CLI native contact');assert.equal(await target.db.prepare('SELECT hex(payload) h FROM owner_cli').first('h'),'00017F80FF');assert.equal(await target.db.prepare('SELECT marker FROM owner_cli').first('marker'),'orbit-cell-v1:blob:ordinary text');assert.equal(await target.db.prepare('SELECT integer_value FROM owner_cli').first('integer_value'),Number.MAX_SAFE_INTEGER);assert.equal(await target.db.prepare('SELECT count(*) n FROM sessions').first('n'),0);
 const fresh=await signIn(target.db,'owner@fold.test');
 await assertRestoredQuote(quoteRequest(target.db,fresh.cookie),savedQuote);
 const second=join(target.target.directory,'reexport.orbit.json');worker=await emittedWorker(target.target);const reexported=await shippedCli(worker,'export',second,fresh.cookie,target.target.directory);assert.equal(reexported.ok,true,reexported.stderr);await worker.dispose();worker=undefined;await target.target.reopen();const roundtrip=await decoded(await readFile(second,'utf8'));assert.ok(roundtrip.length>1);const id=await target.db.prepare("SELECT id FROM archive_jobs WHERE kind='export' AND state='ready'").first<string>('id');await new ArchiveExportRepository(target.db).abort(id!,fresh.operator.operatorId);
 assert.deepEqual(quoteRows(roundtrip.flatMap(entry=>entry.kind==='part'?[entry.part]:[])),quotes);
 }finally{await worker?.dispose();await source.close();await target.close();}});
