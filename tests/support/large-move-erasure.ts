import assert from 'node:assert/strict';
import {json,finish} from './crm-import-flow';
import {importCopies} from './crm-import-privacy';
import type {launchFixture} from './launch-fixture';

/** D1 takes 2 MB in one value. A company's whole move keeps more than that beside its records, and a person of it can still be erased. */
export async function erasedAfterLargeMove(f:Awaited<ReturnType<typeof launchFixture>>){
 const people=15,story='What the engineer saw on the first visit. '.repeat(900),mailbox='person-10@first-half.example.com';
 for(const half of ['first-half','second-half','third','fourth']){
  const rows=Array.from({length:people},(_,index)=>`${index},Person ${index},person-${index}@${half}.example.com,${index===4 && half==='second-half' ? `Neighbour of ${mailbox}` : story},subscribed`);
  const dry=await json(await f.request('imports/dry-run','POST',{vendor:'pipedrive',account:half,contactability:'mapped_permission',stages:{},files:[{kind:'contact',name:'people.csv',separator:';',csv:['ID,Name,Email,Story,Marketing status',...rows].join('\r\n'),
   mapping:{id:'ID',name:'Name',email:'Email',permission:'Marketing status'},customFields:['Story']}]}));
  await finish(f,dry);
 }
 const held=(await f.db.prepare("SELECT sum(length(original_json)) AS bytes FROM crm_import_targets").first<{bytes:number}>())!.bytes;
 assert.ok(held>2_000_000,`The move must hold more than one D1 value: ${held}`);
 const person=(await f.db.prepare('SELECT id FROM contacts WHERE email=?').bind(mailbox).first<{id:string}>())!.id;
 await json(await f.request(`records/contact/${person}`,'DELETE',{confirmed:true}));
 assert.equal((await f.db.prepare('SELECT count(*) AS n FROM contacts').first<{n:number}>())!.n,people*4-1,'Everybody else stays');
 assert.ok(!(await importCopies(f.db)).includes(mailbox),'No copy of the import names the erased person');
 assert.ok(!JSON.stringify((await f.db.prepare('SELECT * FROM contacts').all()).results).includes(mailbox),'Nor does the note about their neighbour');
}
