import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {readHubSpotExport} from '../../scripts/hubspot-export';
import {applyReview, moveReceipt, prepareMove, type RequestOrbit} from '../../scripts/move-hubspot';
import {nativeId} from '../../src/core/features/imports/source';
import {launchFixture} from './launch-fixture';
import {json} from './crm-import-flow';

const fixture = new URL('../fixtures/hubspot-meridian/',import.meta.url);
export const hubSpotManifest = fileURLToPath(new URL('manifest.json',fixture));
export const hubSpotId = (kind:string,id:string) => nativeId('orbit:hubspot:Meridian Instruments',kind,id);
export const expectedHubSpotCounts = {
 company:{input:64,carried:62,reportedNotCarried:2},
 contact:{input:181,carried:179,reportedNotCarried:2},
 deal:{input:84,carried:83,reportedNotCarried:1},
 attachment:{input:3,carried:0,reportedNotCarried:3},
 note:{input:44,carried:41,reportedNotCarried:3},
 call:{input:12,carried:12,reportedNotCarried:0},
 meeting:{input:10,carried:10,reportedNotCarried:0},
 task:{input:14,carried:14,reportedNotCarried:0},
 email:{input:3,carried:3,reportedNotCarried:0},
 member:{input:24,carried:22,reportedNotCarried:2},
 subscription:{input:42,carried:41,reportedNotCarried:1},
};

export async function checkHubSpotRecords(request:RequestOrbit){
 const detail = async (kind:string,id:string) => json(await request(`records/${kind}/${hubSpotId(kind==='opportunity'?'deal':kind,id)}`));
 const settings = await json(await request('settings'));
 const first = settings.operators.find((person:{email:string})=>person.email==='seller-01@meridian.example.com');
 const second = settings.operators.find((person:{email:string})=>person.email==='seller-02@meridian.example.com');
 assert.deepEqual([first?.display_name,first?.status,first?.collaborator],['Anaïs Mori','active',0]);
 assert.deepEqual([second?.display_name,second?.status,second?.collaborator],['Søren Voss','active',0]);
 assert.equal(settings.operators.filter((person:{status:string})=>person.status==='active').length,22);
 assert.ok(!settings.operators.some((person:{email:string})=>/^(former|pending)@/.test(person.email)));

 const company = await detail('company','801000');
 const companyFields = JSON.parse(company.record.custom_fields_json);
 assert.deepEqual([company.record.name,company.record.primary_domain,companyFields['Number of employees']],
  ['Atelier Étoile, 東京','atelier.example.com',3]);
 const companyHistory = JSON.parse(companyFields.import_source);
 assert.equal(companyHistory.description,'Paris and Tokyo, procurement said "review in January".\nRegional terms differ.');
 assert.equal(companyHistory.owner,'Anaïs Mori');
 assert.equal(companyHistory.ownerId,first.id);

 const contact = await detail('contact','9901000000000000');
 assert.deepEqual([contact.record.name,contact.record.email,contact.record.phone,contact.record.job_title,contact.record.company_id,contact.record.contactability],
  ['Inés 森','ines.mori@example.com','+1 202 555 0100','Directrice, achats',hubSpotId('company','801000'),'contactable']);
 const contactHistory = JSON.parse(JSON.parse(contact.record.custom_fields_json).import_source);
 assert.equal(contactHistory.owner,'Søren Voss');
 assert.equal(contactHistory.ownerId,second.id);
 const stopped = await detail('contact','9901000000000001');
 assert.equal(stopped.record.contactability,'do_not_contact');
 assert.equal((await detail('contact','9901000000000003')).record.contactability,'do_not_contact');
 assert.equal((await detail('contact','9901000000000062')).record.contactability,'do_not_contact');
 assert.equal((await detail('contact','9901000000000063')).record.contactability,'do_not_contact');
 assert.equal((await detail('contact','9901000000000101')).record.contactability,'do_not_contact');

 const deal = await detail('opportunity','540000');
 assert.deepEqual([deal.record.title,deal.record.lifecycle,deal.record.owner_id,deal.record.company_id,deal.record.value_cents,deal.record.expected_close_at,deal.record.queue_state],
  ['Extension annuelle, Tokyo','won',first.id,hubSpotId('company','801000'),432125,'2026-11-01T04:00:00.000Z','none']);
 assert.equal(settings.stages.find((stage:{id:string})=>stage.id===deal.record.stage_id)?.name,'Won');
 assert.equal(JSON.parse(JSON.parse(deal.record.custom_fields_json).import_source).description,'Pilot, “phase 2”\nRequires two owner reviews.');
 assert.equal(deal.contacts.length,2);
 const lost = await detail('opportunity','540001');
 assert.equal(lost.record.lifecycle,'lost');

 const note = deal.timeline.find((entry:{id:string})=>entry.id===hubSpotId('note','610000'));
 const exported = JSON.parse(await readFile(new URL('notes-1.json',fixture),'utf8')).results[0];
 assert.equal(note.kind,'import.note');
 assert.equal(note.occurred_at,exported.properties.hs_timestamp);
 const notePayload = JSON.parse(note.payload_json);
 assert.equal(notePayload.text,exported.properties.hs_note_body);
 assert.equal(notePayload.importSource.owner,'7101');
 assert.ok(contact.timeline.some((entry:{id:string})=>entry.id===note.id));
 assert.ok(company.timeline.some((entry:{id:string})=>entry.id===note.id));
 const call = deal.timeline.find((entry:{id:string})=>entry.id===hubSpotId('call','620000'));
 assert.equal(JSON.parse(call.payload_json).durationMinutes,3);
 const meeting = deal.timeline.find((entry:{id:string})=>entry.id===hubSpotId('meeting','630000'));
 assert.equal(JSON.parse(meeting.payload_json).durationMinutes,60);

 const tasks = await json(await request('tasks?view=all&owner=all'));
 const task = tasks.tasks.find((item:{id:string})=>item.id===hubSpotId('task','640000'));
 assert.deepEqual([task.title,task.notes,task.status,task.priority,task.ownerId,task.dueAt],
  ['Review renewal 00','Check purchasing terms.','completed','high',first.id,'2026-10-20T12:15:00.000Z']);
}

export async function hubSpotMoveProof(){
 const f = await launchFixture();
 try{
  // Claim the test bootstrap identity, then finish company setup using the normal handler.
  await f.db.prepare("UPDATE operators SET setup_owner=1,email='founder@meridian.example.com' WHERE id=?").bind(f.actor).run();
  await f.db.prepare("DELETE FROM first_run_setup WHERE id='workspace'").run();
  await json(await f.request('setup','POST',{ownerName:'Róża Sato',name:'Meridian Instruments',timezone:'America/New_York',currency:'USD',stages:'Qualified\nProposal\nWon\nLost'}));
  const source = await readHubSpotExport(hubSpotManifest);
  assert.ok(source.warnings.some(item=>item.kind==='deal'&&item.id==='540000'&&item.file==='deals.csv'&&item.row===2),
   'The closed deal has no source creation time for its sales cycle');
  const snapshot = async () => Object.fromEntries(await Promise.all([
   'operators','access_memberships','access_invitations','identity_proofs','companies','contacts','opportunities','opportunity_contacts',
   'record_ownership','timeline_entries','timeline_entry_records','sales_tasks','crm_import_stops','outbound_messages','record_mail_outbound_messages',
  ].map(async table=>[table,(await f.db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()).results])));
  const initial = await snapshot();
  const preview = await moveReceipt(f.request,source,await prepareMove(f.request,source,false));
  assert.deepEqual(await snapshot(),initial);
  assert.equal(preview.eligible!.member.carried,1);
  assert.equal(preview.eligible!.subscription.reportedNotCarried,1);
  assert.equal(preview.reportedNotCarried.filter(row=>row.kind==='contact'&&row.id==='9901000000000179').length,2);
  const prepared = await prepareMove(f.request,source,true);
  const result = await moveReceipt(f.request,source,prepared,true);
  assert.equal(result.addedMembers,21);
  assert.deepEqual(result.counts,expectedHubSpotCounts);
  assert.ok(result.reportedNotCarried.some(row=>row.kind==='deal'&&row.id==='540083'&&row.reason.includes('currency')));
  assert.ok(result.reportedNotCarried.some(row=>row.file==='notes-2.json'&&row.id==='610041'&&row.reason.includes('association')));
  const loaded = await snapshot();
  assert.deepEqual([loaded.companies.length,loaded.contacts.length,loaded.opportunities.length,loaded.sales_tasks.length],[62,179,83,14]);
  assert.equal(loaded.contacts.filter(row=>row.contactability==='contactable').length,41);
  assert.deepEqual(['import.note','manual.call','manual.meeting','import.email'].map(kind=>loaded.timeline_entries.filter(row=>row.kind===kind).length),[41,12,10,3]);
  assert.deepEqual([loaded.access_invitations.length,loaded.identity_proofs.length,loaded.outbound_messages.length,loaded.record_mail_outbound_messages.length],[0,0,0,0]);
  await checkHubSpotRecords(f.request);
  for(const [kind,id] of [['contact','9901000000000000'],['company','801000'],['deal','540000']]){
   const response = await f.request(`records/${kind==='deal'?'opportunity':kind}/${hubSpotId(kind,id)}`,'GET',undefined,{Cookie:''});
   assert.equal(response.status,401);
  }
  let mutations=0;
  const sameReview = await applyReview((path,method,body)=>{if(method==='POST')mutations++; return f.request(path,method,body);},prepared.review);
  assert.equal(sameReview.state,'completed');
  assert.equal(mutations,0,'a completed review replay is read-only');
  const replay = await moveReceipt(f.request,source,await prepareMove(f.request,source,true),true);
  assert.equal(replay.addedMembers,0);
  assert.deepEqual(replay.counts,result.counts);
  assert.deepEqual(await snapshot(),loaded);
 }finally{await f.dispose();}
}
