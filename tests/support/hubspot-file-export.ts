import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createApp} from './app';
import {createDependencies} from './dependencies';
import {finish,json} from './crm-import-flow';
import type {launchFixture} from './launch-fixture';

const exportFiles={
 companies:'companies.csv',contacts:'contacts.csv',deals:'deals.csv',notesApi:'notes.json',
 confirmedSubscribers:'confirmed-subscribers.csv',suppression:'suppression.csv',
 archivedContacts:'archived-contacts.json',archivedDeals:'archived-deals.json',tickets:'tickets.csv',
};
const source=async(name:string)=>readFile(new URL(`../fixtures/hubspot-move-in/${name}`,import.meta.url),'utf8');
const count=async(db:D1Database,table:string,where='1')=>db.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).first<number>('n');

export async function hubspotFileExportFlow(f:Awaited<ReturnType<typeof launchFixture>>){
 const session=await createDependencies(f.db).auth.createSession(f.actor);
 let providerRequests=0,sends=0;
 const app=createApp({database:f.db,assets:{fetch:async()=>new Response(null,{status:404})},
  captureFetch:async()=>{providerRequests++;throw Error('A file upload must not call a provider');},
  outboundMail:{send:async()=>{sends++;throw Error('A file upload must not send mail');}},
 });
 const origin='https://orbit.test',upload='imports/hubspot/files/dry-run';
 const request=(path:string,method='GET',body?:unknown,headers:Record<string,string>={})=>app.request(`${origin}/api/v1/${path}`,{
  method,headers:{Cookie:`__Host-orbit_session=${session.token}`,Origin:origin,...body instanceof FormData?{}:{'Content-Type':'application/json'},...headers},
  ...body===undefined?{}:{body:body instanceof FormData?body:JSON.stringify(body)},
 });
 const files=new FormData();
 for(const [kind,name] of Object.entries(exportFiles))files.append(kind,new Blob([await source(name)]),name);
 const stages=Object.fromEntries([['Qualified','open'],['Closed Won','won'],['Closed Lost','lost']].map(([name,lifecycle])=>[`Sales Pipeline: ${name}`,{id:f.stage,lifecycle}]));
 files.set('options',JSON.stringify({portalId:'640201',sourceCurrency:'USD',stages,owners:{'Renée Lê':f.actor,'Avery River':f.actor}}));

 assert.equal((await request(upload,'POST',files,{Cookie:''})).status,401);
 assert.equal((await request(upload,'POST',files,{Origin:'https://different.example.com'})).status,403);
 assert.equal((await request(upload,'POST',files)).status,403,'The direct file upload requires installation-owner authority');
 await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
 const counts=async()=>Promise.all([
  count(f.db,'companies'),count(f.db,'contacts'),count(f.db,'opportunities'),
  count(f.db,'timeline_entries',"kind='import.note'"),count(f.db,'opportunity_contacts'),
  count(f.db,'timeline_entry_records',"timeline_entry_id IN(SELECT id FROM timeline_entries WHERE kind='import.note')"),
  count(f.db,'outbound_messages'),count(f.db,'operators'),count(f.db,'notifications'),
 ]);
 const before=await counts();
 const incomplete=new FormData();
 for(const [key,value] of files)incomplete.append(key,value);
 incomplete.set('notesApi',new Blob([JSON.stringify({results:[],paging:{next:{after:'60'}}})]),'incomplete.json');
 assert.equal((await request(upload,'POST',incomplete)).status,400,'An incomplete API response cannot masquerade as a complete export');
 const dry=await json(await request(upload,'POST',files));
 assert.deepEqual(await counts(),before,'No customer records, access or messages are created by preview');
 const expected={suppression:[1,1,0],company:[48,48,0],contact:[242,238,4],deal:[100,100,0],note:[60,60,0],archivedNote:[1,0,1],
  attachment:[3,0,3],archivedContact:[2,0,2],archivedDeal:[1,0,1],ticket:[2,0,2],confirmedSubscriber:[106,99,7]};
 for(const [kind,[input,ready,missing]] of Object.entries(expected))
  assert.deepEqual(dry.fileExport.counts[kind],{input,ready,linked:0,reportedNotCarried:missing},kind);
 const receipt=dry.fileExport.rows as {kind:string;sourceId:string;recordId:string;disposition:string;reason:string}[];
 assert.equal(receipt.filter(row=>row.kind==='contact'&&row.sourceId==='8800000000000240'&&row.disposition==='reported-not-carried').length,2);
 assert.ok(receipt.filter(row=>row.disposition==='reported-not-carried').every(row=>row.sourceId&&row.reason));
 assert.deepEqual((await json(await request(`imports/${dry.id}`))).fileExport,dry.fileExport);
 await finish({request},dry);
 const completed=await json(await request(`imports/${dry.id}`));
 assert.equal(completed.job.state,'completed');
 assert.deepEqual(completed.fileExport,dry.fileExport);
 const expectedCounts=before.map((n,i)=>n!+[48,238,100,60,200,180,0,0,0][i]);
 assert.deepEqual(await counts(),expectedCounts);
 assert.equal(await count(f.db,'contacts',"contactability='contactable'"),99,'Stops, unknown consent and duplicates never enable email');

 const get=async(kind:string,sourceId:string)=>{
  const row=receipt.find(row=>row.kind===kind&&row.sourceId===sourceId)!;
  return json(await request(`records/${kind==='deal'?'opportunity':kind}/${row.recordId}`));
 };
 const company=await get('company','201000'),contact=await get('contact','8800000000000001'),
  optedOut=await get('contact','8800000000000004'),deal=await get('deal','308000'),wonDeal=await get('deal','308001');
 assert.deepEqual([company.record.name,company.record.primary_domain,company.ownership.ownerId],['Étoile & Fils, 東京','meridian-0.example.com',f.actor]);
 assert.deepEqual([contact.record.name,contact.record.email,contact.record.phone,contact.record.job_title,contact.record.company_id,contact.ownership.ownerId,contact.record.contactability],
  ['Zoë Dvořák 李','customer-0@example.com','+1 202 555 0100','Directrice, R&D',company.record.id,f.actor,'contactable']);
 assert.equal(optedOut.record.contactability,'do_not_contact');
 assert.deepEqual([deal.record.title,deal.record.value_cents,deal.record.expected_close_at,deal.record.company_id,deal.record.owner_id,deal.record.lifecycle,deal.record.queue_state],
  ['Déploiement “Étoile”, édition 2',1234567,'2026-12-01T07:58:00.000Z',company.record.id,f.actor,'open','none']);
 assert.equal(await count(f.db,'opportunity_contacts','is_primary=1'),0,'HubSpot association lists do not pick a primary contact');
 assert.deepEqual([wonDeal.record.lifecycle,wonDeal.record.closed_at],['won','2026-11-30T00:00:00.000Z']);
 const note=deal.timeline.find((entry:any)=>entry.id===receipt.find(row=>row.kind==='note'&&row.sourceId==='412000')!.recordId);
 const original=JSON.parse(await source('notes.json')).results[0];
 assert.equal(note.occurred_at,'2026-06-03T13:15:00.000Z');
 assert.equal(JSON.parse(note.payload_json).text,original.properties.hs_note_body,'The entire whitespace, multiline Unicode and inert link are saved');

 const snapshot=async()=>Promise.all(['companies','contacts','opportunities','opportunity_contacts','timeline_entries','timeline_entry_records','operators','outbound_messages','notifications']
  .map(table=>f.db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all().then(result=>result.results)));
 const saved=await snapshot();
 const replay=await json(await request(upload,'POST',files));
 assert.equal(replay.id,dry.id,'An identical file set and mapping reopens the completed review');
 assert.equal(replay.job.id,completed.job.id);
 await finish({request},replay);
 assert.deepEqual(await snapshot(),saved,'Replaying the same files leaves every imported native row, relationship and message unchanged');
 assert.deepEqual(await counts(),expectedCounts);
 assert.equal(providerRequests+sends,0);
}
