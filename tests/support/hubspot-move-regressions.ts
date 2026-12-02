import assert from 'node:assert/strict';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readHubSpotExport} from '../../scripts/hubspot-export';
import {applyReview, moveReceipt, prepareMove} from '../../scripts/move-hubspot';
import {launchFixture} from './launch-fixture';
import {checkReceiptOrigin} from './hubspot-receipt-origin';
import {readImport} from '../../src/core/features/imports/source';
import {json} from './crm-import-flow';

const deals = 'Record ID,Deal name,Deal stage,Amount,Currency,Deal Status,Close date,Create date';
const contacts = 'Record ID,Email,Unsubscribed from all email,Email hard bounce reason,Email address quarantined,Opted out of email: News';
const expectedClosed = '2026-11-01T14:30:00.000Z';

export async function hubSpotMoveRegressions(){
 const dir=await mkdtemp(join(tmpdir(),'hubspot-export-'));
 const f=await launchFixture();
 try {
  await f.db.prepare("UPDATE workspace_settings SET timezone='America/New_York' WHERE id='workspace'").run();
  await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
  const actor=await f.db.prepare('SELECT email FROM operators WHERE id=?').bind(f.actor).first<string>('email');
  const settings=await json(await f.request('settings'));
  const stage=settings.stages.find((stage:{id:string})=>stage.id===f.stage);
  const config={account:'Deal and consent checks',files:{company:'companies.csv',contact:'contacts.csv',deal:'deals.csv'},
   stages:{Qualified:{pipeline:stage.pipeline_name,stage:stage.name}}, subscriptions:{optedIn:'optins.csv',type:'News'},
   members:{active:'team.csv',operatorIds:['2'],owners:{}}};
  const write=(file:string,text:string)=>writeFile(join(dir,file),text);
  const read=()=>readHubSpotExport(join(dir,'manifest.json'));
  await Promise.all([
   write('manifest.json',JSON.stringify(config)),write('companies.csv','Record ID,Company name,Reference amount\n1,Exact numbers,123456789012345.6789'),
   write('contacts.csv',contacts+'\n10,stopped@example.test,false,,false,Yes\n11,alias@example.test,false,,false,No'),
   write('optins.csv','Record ID,Email\n10,stopped@example.test\n11,alias@example.test'),
   write('team.csv',`User ID,First name,Last name,Email address\n1,Existing,Owner,${actor}\n2,New,Seller,seller@example.test`),
   write('deals.csv',[deals,'21,Accurate deal,Qualified,51.29,USD,Won,2026-11-01 09:30,2026-09-12 10:15',
    '22,Fractional cent,Qualified,1.005,USD,Open,,','23,Unknown amount,Qualified,,USD,Open,,',
    '24,Unknown currency,Qualified,33,,Open,,','25,Unknown status,Qualified,33,USD,,,'].join('\n')),
  ]);
  const survivor=await f.customer('current@example.test');
  await f.db.prepare("UPDATE contacts SET contactability='contactable' WHERE id=?").bind(survivor.contactId).run();
  await f.db.prepare("INSERT INTO record_aliases VALUES('contact',?,?,?,?)").bind('alias@example.test',survivor.contactId,f.actor,new Date().toISOString()).run();
  const source=await read(), plan=await prepareMove(f.request,source,true);
  const preview=await moveReceipt(f.request,source,plan);
  await f.db.prepare("UPDATE operators SET status='removed' WHERE email='seller@example.test'").run();
  const final=await moveReceipt(f.request,source,plan,true);
  const deal=await f.db.prepare("SELECT value_cents,closed_at,expected_close_at,created_at FROM opportunities WHERE title='Accurate deal'").first();
  const permission=await f.db.prepare("SELECT contactability FROM contacts WHERE email='stopped@example.test'").first('contactability');
  // Changing display currency between review and Apply must fence the actual native writes.
  await write('deals.csv',deals+'\n31,Currency fence,Qualified,0.29,USD,Open,,');
  const changed=await read(), next=await prepareMove(f.request,changed,false);
  await f.db.prepare("UPDATE workspace_settings SET currency='EUR' WHERE id='workspace'").run();
  const currencyResponse=await f.request(`imports/${next.review.id}/apply`,'POST',{fingerprint:next.review.fingerprint,confirmed:true});
  const currencyDeal=await f.db.prepare("SELECT value_cents FROM opportunities WHERE title='Currency fence'").first('value_cents');
  await f.db.prepare("UPDATE workspace_settings SET currency='USD' WHERE id='workspace'").run();
  await applyReview(f.request,next.review);
  const retried=await f.db.prepare("SELECT value_cents FROM opportunities WHERE title='Currency fence'").first('value_cents');
  const ownerCheck=await prepareMove(f.request,changed,false);
  await f.db.prepare('UPDATE operators SET setup_owner=0 WHERE id=?').bind(f.actor).run();
  const refusedFormerOwner=await moveReceipt(f.request,changed,ownerCheck,true).then(()=>false,()=>true);
  const ownerJob=(await json(await f.request(`imports/${ownerCheck.review.id}`))).job?.state??null;
  await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
  const page=(id:string,archived:boolean,more=false)=>JSON.stringify({results:[{id,archived,createdAt:'2026-10-20',updatedAt:'2026-10-20',
   properties:{hs_note_body:'History',hs_timestamp:'2026-10-20T12:15:00Z'},associations:{contacts:{results:[{id:'10',type:'note_to_contact'}]}}}],
   ...(more?{paging:{next:{after:id}}}:{})});
  await write('active.json',page('41',false,true));await write('archived.json',page('43',true));
  await write('manifest.json',JSON.stringify({...config,activities:{note:['active.json','archived.json']}}));
  const incomplete=await read().then(()=>false,()=>true);
  await Promise.all(['active','archive'].map(sub=>mkdir(join(dir,sub))));
  await write('active/page.json',page('61',false).replace('"id":"10"','"id":"99"'));
  await write('archive/page.json',page('62',true));
  await write('manifest.json',JSON.stringify({...config,activities:{note:['active/page.json','archive/page.json']}}));
  const collision=await read(), reviewed=await moveReceipt(f.request,collision,await prepareMove(f.request,collision,false));
  const excludedNotes=reviewed.reportedNotCarried.filter(row=>row.kind==='note').map(row=>row.id).sort();
  await write('manifest.json',JSON.stringify(config));
  const missingColumns:Record<string,boolean>={};
  for(const missing of ['Amount','Currency','Deal Status']){
   const headers=deals.split(',').filter(header=>header!==missing);
   const values:Record<string,string>={'Record ID':'51','Deal name':'Missing column','Deal stage':'Qualified',Amount:'10',Currency:'USD','Deal Status':'Won'};
   await write('deals.csv',[headers.join(','),headers.map(header=>values[header]??'').join(',')].join('\n'));
   missingColumns[missing]=await read().then(()=>false,()=>true);
  }
  await write('deals.csv',deals+',Pipeline\n81,A,Qualified,10,USD,Open,,,Outbound\n82,B,Qualified,20,USD,Open,,,Renewals');
  const ambiguousStages=await read().then(()=>false,()=>true);
  await write('deals.csv',deals);
  const body='  Customer said “yes”.\n ';
  await write('active.json',page('91',false).replace('"History"',JSON.stringify(body)));
  await write('manifest.json',JSON.stringify({...config,activities:{note:['active.json']}}));
  const exactSource=await read();
  const note=readImport(exactSource.input).rows.find(row=>row.kind==='note');
  const reference=await f.db.prepare("SELECT json_extract(custom_fields_json,'$.\"Reference amount\"') FROM companies WHERE name='Exact numbers'").first();
  const referenceValue=Object.values(reference!)[0];
  await checkReceiptOrigin(dir,exactSource.digest);
  assert.equal(ambiguousStages,true,'Repeated stage labels from different pipelines must stop planning');
  assert.equal(note?.data.text,body);
  assert.equal(referenceValue,'123456789012345.6789');
  assert.deepEqual(final.reportedNotCarried.filter(item=>item.kind==='deal').map(item=>item.id).sort(),['22','23','24','25']);
  assert.deepEqual(deal,{value_cents:5129,closed_at:expectedClosed,expected_close_at:expectedClosed,created_at:'2026-09-12T14:15:00.000Z'});
  assert.equal(permission,'do_not_contact');
  assert.ok(final.reportedNotCarried.some(row=>row.kind==='subscription'&&row.id==='11'));
  assert.equal(preview.eligible!.subscription.carried,0);
  assert.equal(final.counts.member.carried,1);
  assert.deepEqual([refusedFormerOwner,ownerJob],[true,null]);
  assert.deepEqual([currencyResponse.status,currencyDeal,retried],[409,null,29]);
  assert.equal(incomplete,true);
  assert.deepEqual(excludedNotes,['61','62']);
  assert.deepEqual(missingColumns,{Amount:true,Currency:true,'Deal Status':true});
 } finally {await f.dispose();await rm(dir,{recursive:true,force:true});}
}
