import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {expect} from '@playwright/test';
import {pipedriveExport} from '../../scripts/import-pipedrive.mjs';

export async function pipedriveExportProof(page,origin,{report=()=>{}}={}) {
 const raw=await readFile(new URL('../fixtures/pipedrive/harbour-research.json',import.meta.url),'utf8'),source=JSON.parse(raw).pages;
 const approvals=source['/api/v1/users'][0].data.filter(row=>row.active_flag).map(row=>String(row.id));
 const client=pipedriveExport(page.request,origin,raw,approvals);
 const get=async path=>{
  const response=await page.request.get(origin+path,{maxRedirects:0});
  assert.ok(response.ok(),`GET failed with HTTP ${response.status()}`);
  return response.json();
 };
 const by=(rows,entity,id)=>rows.find(item=>item.entity===entity&&item.sourceId===String(id));
 const data=(endpoint,id)=>source[endpoint].flatMap(page=>page.data??[]).find(row=>row.id===id);
 const start=performance.now();
 const publicContext=await page.context().browser().newContext();
 try {
  await assert.rejects(pipedriveExport(publicContext.request,origin,raw,approvals).file('inspect'),/HTTP 40[13]/);
 } finally {await publicContext.close();}
 const inspection=await client.file('inspect');
 const settingsBefore=await get('/api/v1/settings');
 assert.ok(!settingsBefore.pipelines.some(pipeline=>pipeline.name==='Harbour Direct'));
 assert.ok(!settingsBefore.operators.some(user=>user.display_name==='Sofía Núñez'));
 const truncated=JSON.parse(raw);
 truncated.pages['/api/v2/persons'].pop();
 await assert.rejects(pipedriveExport(page.request,origin,JSON.stringify(truncated),approvals).file('inspect'),/incomplete.*pagination/i);
 await assert.rejects(client.file('prepare','a'.repeat(64)),/review the current team/i);
 report('inspect',Math.round(performance.now()-start));
 await client.file('prepare',inspection.metadataFingerprint);
 report('prepare',Math.round(performance.now()-start));
 const planned=await client.file('preview'),{rows,counts}=planned.receipt;
 for(const count of Object.values(counts)) assert.equal(count.input,count.ready+count.carried+count.not_carried);
 const expected={
  users:[15,15,0],pipelines:[2,2,0],stages:[6,6,0],organizations:[33,32,1],persons:[100,96,4],deals:[52,47,5],
  archivedDeals:[2,0,2],notes:[62,59,3],activities:[70,67,3],files:[3,0,3],leads:[1,0,1],products:[1,0,1],projects:[0,0,0],
  personFields:[1,0,1],activityFields:[1,0,1],
 };
 for (const [kind,[input,carried,held]] of Object.entries(expected)) {
  const count=counts[kind];
  assert.deepEqual([count.input,count.carried+count.ready,count.not_carried],[input,carried,held],kind);
 }
 for (const [entity,id,reason] of [
  ['persons',301,/several source IDs/i],['persons',397,/several source IDs/i],['persons',398,/deleted/i],
  ['persons',400,/visibility/i],['deals',550,/currency EUR/],['deals',552,/duplicate/i],
  ['deals',547,/contact ID 301.*several source IDs/i],['notes',780,/deal ID 570.*archive state/i],['archivedDeals',570,/archive state/i],['activities',890,/valid timed due date/i],['files',900,/download link/i],
 ]) assert.match(by(rows,entity,id).reason,reason);
 const contactsBefore=await get('/api/v1/records/contact?sort_column=name&sort_direction=asc');
 assert.ok(!contactsBefore.records.some(person=>person.email===data('/api/v2/persons',300).emails[0].value));
 report('preview',Math.round(performance.now()-start));
 const retry=await client.file('preview');
 assert.equal(retry.id,planned.id);
 assert.equal(retry.fingerprint,planned.fingerprint);
 const applied=await client.apply(retry.id,retry.fingerprint);
 for(const [entity,[input,carried,held]] of Object.entries(expected)){
  assert.deepEqual(applied.receipt.counts[entity],{input,ready:0,carried,not_carried:held});
 }
 report('apply',Math.round(performance.now()-start));
 const readRecords=async()=>{
  const [settings,contacts,companies,deals,tasks]=await Promise.all([
   get('/api/v1/settings'),
   get('/api/v1/records/contact?sort_column=name&sort_direction=asc'),
   get('/api/v1/records/company?sort_column=name&sort_direction=asc'),
   get('/api/v1/records/opportunity?sort_column=title&sort_direction=asc'),
   get('/api/v1/tasks?view=all&owner=all'),
  ]);
  const records={users:settings.operators,pipelines:settings.pipelines,stages:settings.stages,persons:contacts.records,
   organizations:companies.records,deals:deals.records,activities:tasks.tasks};
  const select=(kind,list)=>{
   const ids=new Set(rows.filter(row=>row.entity===kind&&row.status!=='not_carried').map(row=>row.recordId));
   const found=list.filter(record=>ids.has(record.id)).sort((a,b)=>a.id.localeCompare(b.id));
   assert.equal(found.length,expected[kind][1],kind);
   return found;
  };
  const snapshot=Object.fromEntries(Object.entries(records).map(([kind,list])=>[kind,select(kind,list)]));
  const noteIds=new Set(rows.filter(row=>row.entity==='notes'&&row.status==='ready').map(row=>row.recordId));
  const dealsWithNotes=await Promise.all(snapshot.deals.map(record=>get('/api/v1/records/opportunity/'+record.id)));
  snapshot.notes=dealsWithNotes.flatMap(result=>result.timeline.filter(entry=>noteIds.has(entry.id))).sort((a,b)=>a.id.localeCompare(b.id));
  assert.equal(new Set(snapshot.notes.map(entry=>entry.id)).size,expected.notes[1]);
  return snapshot;
 };
 const snapshot=await readRecords();
 const [contact,company,opportunity,activity]=await Promise.all([
  get('/api/v1/records/contact/'+by(rows,'persons',300).recordId),
  get('/api/v1/records/company/'+by(rows,'organizations',100).recordId),
  get('/api/v1/records/opportunity/'+by(rows,'deals',500).recordId),
  get('/api/v1/tasks/'+by(rows,'activities',800).recordId),
 ]);
 const p=data('/api/v2/persons',300),o=data('/api/v2/organizations',100),d=data('/api/v2/deals',500),n=data('/api/v1/notes',700),a=data('/api/v2/activities',800);
 assert.deepEqual([contact.record.name,contact.record.email,contact.record.phone,contact.record.job_title,contact.record.company_id,contact.record.contactability,contact.record.created_at,contact.record.updated_at],
  [p.name,p.emails[0].value,p.phones[0].value,p.job_title,company.record.id,'contactable','2025-10-20T11:45:00.000Z','2025-11-10T10:40:00.000Z']);
 assert.equal(contact.ownership.ownerId,by(rows,'users',p.owner_id).recordId);
 assert.ok(Object.values(JSON.parse(contact.record.custom_fields_json)).includes('VIP – 東京'));
 assert.equal(snapshot.persons.find(person=>person.id===by(rows,'persons',304).recordId).contactability,'do_not_contact');
 assert.equal(snapshot.persons.find(person=>person.id===by(rows,'persons',395).recordId).contactability,'do_not_contact');
 assert.deepEqual([company.record.name,company.ownership.ownerId,JSON.parse(company.record.custom_fields_json)['Pipedrive address'],JSON.parse(company.record.custom_fields_json)['Pipedrive website']],
  [o.name,by(rows,'users',o.owner_id).recordId,o.address.value,o.website]);
 assert.deepEqual([opportunity.record.title,opportunity.record.company_id,opportunity.contacts.find(row=>row.is_primary===1)?.id,opportunity.record.owner_id,
  opportunity.record.stage_id,opportunity.record.lifecycle,opportunity.record.value_cents,opportunity.record.expected_close_at,opportunity.record.queue_state],
  [d.title,company.record.id,contact.record.id,by(rows,'users',d.owner_id).recordId,by(rows,'stages',d.stage_id).recordId,d.status,Math.round(d.value*100),'2025-11-02T04:00:00.000Z','none']);
 assert.equal(snapshot.deals.find(record=>record.id===by(rows,'deals',502).recordId).close_reason,'Purchase deferred');
 const note=opportunity.timeline.find(entry=>entry.id===by(rows,'notes',700).recordId);
 assert.equal(note.occurred_at,'2025-11-02T05:30:00.000Z');
 assert.equal(JSON.parse(note.payload_json).text,n.content);
 assert.equal(JSON.parse(note.payload_json).importSource.owner,data('/api/v1/users',n.user_id).name);
 assert.ok(contact.timeline.some(entry=>entry.id===note.id)&&company.timeline.some(entry=>entry.id===note.id));
 assert.deepEqual([activity.task.title,activity.task.type,activity.task.notes,activity.task.status,activity.task.priority,activity.task.dueAt,activity.task.ownerId,activity.task.recordId,activity.task.reminderMinutes],
  [a.subject,'call',a.note,'completed','high','2025-03-10T13:30:00.000Z',by(rows,'users',a.owner_id).recordId,opportunity.record.id,null]);
 assert.equal(activity.history[0].payload.sourceCompletedAt,'2025-11-03T16:00:00.000Z');
 assert.equal(snapshot.users.find(user=>user.id===by(rows,'users',72).recordId).status,'active');
 assert.equal(snapshot.users.find(user=>user.id===by(rows,'users',85).recordId).status,'removed');
 report('reconcile',Math.round(performance.now()-start),expected);
 await page.goto(origin+'/app/settings/team');
 await expect(page.getByText('Sofía Núñez',{exact:true})).toBeVisible();
 await page.goto(origin+'/app/contacts/'+contact.record.id);
 await expect(page.getByLabel('Email permission',{exact:true})).toHaveValue('contactable');
 await expect(page.getByLabel('Job title',{exact:true})).toHaveValue(p.job_title);
 await page.goto(origin+'/app/companies/'+company.record.id);
 await expect(page.getByRole('heading',{name:o.name,exact:true})).toBeVisible();
 await page.goto(origin+'/app/opportunities/'+opportunity.record.id);
 await expect(page.getByRole('heading',{name:d.title,exact:true})).toBeVisible();
 await expect(page.getByTestId('record-activity')).toContainText(n.content.slice(2,52));
 const customer=await page.context().browser().newPage();
 try {
  await customer.goto(origin+'/app/contacts/'+contact.record.id);
  assert.equal(new URL(customer.url()).pathname,'/signin');
  const privateRead=await customer.request.get(origin+'/api/v1/records/contact/'+contact.record.id);
  assert.ok([401,403].includes(privateRead.status()));
 } finally {await customer.close();}
 await page.goto(origin+'/app/tasks/'+activity.task.id);
 const taskRow=page.getByRole('group',{name:a.subject,exact:true});
 await expect(taskRow.getByRole('link',{name:a.subject,exact:true})).toBeVisible();
 await expect(taskRow.locator('time')).toHaveAttribute('datetime',activity.task.dueAt);
 await expect(taskRow).toContainText('Completed');

 const repeat=await client.file('inspect'),metadata=await client.file('prepare',repeat.metadataFingerprint);
 assert.ok(metadata.rows.every(row=>row.status!=='ready'));
 const repeated=await client.file('preview');
 assert.equal(repeated.id,planned.id);
 assert.deepEqual(repeated.receipt.counts,planned.receipt.counts);
 assert.equal((await client.apply(repeated.id,repeated.fingerprint)).jobId,applied.jobId);
 assert.deepEqual(await readRecords(),snapshot);
 report('replay',Math.round(performance.now()-start));
 return {applied,rows,counts,diagnostics:planned.diagnostics};
}
