import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readHubSpotExport} from '../../scripts/hubspot-export';
import {moveReceipt, prepareMove} from '../../scripts/move-hubspot';
import {launchFixture} from './launch-fixture';
import {json} from './crm-import-flow';

/** A few years of logged email is more than one file of a review holds. It stays one review with its links. */
export async function hubSpotLongHistory(emails = 1_030){
 const dir = await mkdtemp(join(tmpdir(),'hubspot-long-')), f = await launchFixture();
 try {
  await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
  const {stages:[stage]} = await json(await f.request('settings'));
  await writeFile(join(dir,'companies.csv'),'Record ID,Company name\n1,Studio');
  await writeFile(join(dir,'contacts.csv'),'Record ID,Email,Associated Company IDs\n10,long@example.test,1');
  await writeFile(join(dir,'deals.csv'),'Record ID,Deal name,Deal stage,Amount,Deal Status,Associated Contact IDs\n20,Long talk,Offer,100,Open,10');
  // The last one names nobody, so its reason has to point at its own place in the export.
  const results = Array.from({length:emails},(_,index)=>({id:String(3_000+index),archived:false,createdAt:'2026-01-01',updatedAt:'2026-01-01',
   properties:{hs_timestamp:new Date(Date.parse('2026-01-01T08:00:00Z')+index*60_000).toISOString(),hs_email_direction:'EMAIL',hs_email_status:'SENT',hs_email_subject:`Mail ${index}`,hs_email_text:'Text'},
   associations:index===emails-1 ? {} : {contacts:{results:[{id:'10',type:'c'}]},deals:{results:[{id:'20',type:'d'}]}}}));
  await writeFile(join(dir,'emails.json'),JSON.stringify({results}));
  await writeFile(join(dir,'manifest.json'),JSON.stringify({account:'Long history',currency:'USD',files:{company:'companies.csv',contact:'contacts.csv',deal:'deals.csv'},
   activities:{email:['emails.json']},stages:{Offer:{pipeline:stage.pipeline_name,stage:stage.name}}}));
  const source = await readHubSpotExport(join(dir,'manifest.json'));
  assert.deepEqual(source.input.files.filter(file=>file.kind==='email').map(file=>file.name),['hubspot-email.csv','hubspot-email-2.csv']);
  const receipt = await moveReceipt(f.request,source,await prepareMove(f.request,source,false));
  assert.deepEqual(receipt.eligible!.email,{input:emails,carried:emails-1,reportedNotCarried:1});
  assert.deepEqual(receipt.reportedNotCarried.filter(row=>row.kind==='email').map(row=>[row.id,row.file,row.row]),[[String(3_000+emails-1),'emails.json',emails]]);
 } finally {await f.dispose(); await rm(dir,{recursive:true,force:true});}
}
