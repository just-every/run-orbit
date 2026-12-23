import assert from 'node:assert/strict';
import {json,finish} from './crm-import-flow';
import {importCopies} from './crm-import-privacy';
import type {launchFixture} from './launch-fixture';

/** D1 takes 2 MB in one value. Each half's saved plan and the company's whole move are larger. Every half can still be taken back and brought in again,
 * and a person of it can still be erased afterwards. */
export async function erasedAfterLargeMove(f:Awaited<ReturnType<typeof launchFixture>>){
 const people=15,story='What the engineer saw on the first visit. '.repeat(900),mailbox='person-10@first-half.example.com';
 const bring=async(half:string,without=-1)=>{
  const rows=Array.from({length:people},(_,index)=>`${index},Person ${index},person-${index}@${half}.example.com,${index===4 && half==='second-half' ? `Neighbour of ${mailbox}` : story},subscribed`).filter((_,index)=>index!==without);
  const dry=await json(await f.request('imports/dry-run','POST',{vendor:'pipedrive',account:half,contactability:'mapped_permission',stages:{},files:[{kind:'contact',name:'people.csv',separator:';',csv:['ID,Name,Email,Story,Marketing status',...rows].join('\r\n'),
   mapping:{id:'ID',name:'Name',email:'Email',permission:'Marketing status'},customFields:['Story']}]}));
  await finish(f,dry);return dry;
 };
 const back=async(dry:{id:string})=>{assert.equal((await finish(f,dry,'undo')).job.state,'undone');};
 const first=await bring('first-half');
 assert.ok((await f.db.prepare("SELECT json_extract(plan_json,'$.size') AS bytes FROM ik_jobs").first<{bytes:number}>())!.bytes>2_000_000,'One saved plan must be larger than one D1 value');
 await back(first);assert.equal(await f.db.prepare('SELECT count(*) AS n FROM contacts').first('n'),0,'A large import is taken back whole');
 await bring('first-half');const others=[];for(const half of ['second-half','third','fourth'])others.push(await bring(half));
 const held=(await f.db.prepare("SELECT sum(length(original_json)) AS bytes FROM crm_import_targets").first<{bytes:number}>())!.bytes;
 assert.ok(held>2_000_000,`The move must hold more than one D1 value: ${held}`);
 const person=(await f.db.prepare('SELECT id FROM contacts WHERE email=?').bind(mailbox).first<{id:string}>())!.id;
 await f.db.prepare("CREATE TRIGGER erasure_stops BEFORE DELETE ON contacts BEGIN SELECT RAISE(ABORT,'deliberate stop'); END").run();
 assert.equal((await f.request(`records/contact/${person}`,'DELETE',{confirmed:true})).ok,false,'An erasure that stops half way does not say it is done');
 assert.ok(await f.db.prepare('SELECT id FROM contacts WHERE id=?').bind(person).first());await f.db.prepare('DROP TRIGGER erasure_stops').run();
 await json(await f.request(`records/contact/${person}`,'DELETE',{confirmed:true}));
 assert.equal((await f.db.prepare('SELECT count(*) AS n FROM contacts').first<{n:number}>())!.n,people*4-1,'Everybody else stays');
 assert.ok(!(await importCopies(f.db)).includes(mailbox),'No copy of the import names the erased person');
 assert.ok(!JSON.stringify((await f.db.prepare('SELECT * FROM contacts').all()).results).includes(mailbox),'Nor does the note about their neighbour');
 // The first one was in, out and in again: neither import, nor what the undo kept, may hold the person.
 assert.ok(!JSON.stringify((await f.db.prepare('SELECT * FROM ik_d1_reversal_reports').all()).results).includes(mailbox));
 await back(others[1]);assert.equal(await f.db.prepare('SELECT count(*) AS n FROM contacts').first('n'),people*3-1,'Another import still goes out');
 await bring('third');await bring('first-half',10);assert.equal(await f.db.prepare('SELECT count(*) AS n FROM contacts').first('n'),people*4-1,'and comes in again, and the rest of the person\'s file finds its own records');
 assert.equal(await f.db.prepare('SELECT id FROM contacts WHERE email=?').bind(mailbox).first(),null);
}
