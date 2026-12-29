import assert from 'node:assert/strict';
import {createApp} from './app';
import {createDependencies} from './dependencies';
import {launchFixture} from './launch-fixture';
import {json,finish} from './crm-import-flow';
import {importCopies} from './crm-import-privacy';
import {createSourceSecurity} from '../../src/core/platform/source-security';
import {readScopes} from '../../src/core/features/imports/hubspot/provider';

export type Vendor='hubspot'|'pipedrive';
const former='former@example.test',changed='changed@example.test',lost='extra@example.test';
const priorCopy='earlier-copy@example.test';
const replacement='returned@example.test',ordinary='ordinary@example.test',kept='kept@example.test';
const at='2026-09-01T12:00:00Z';

/** Only the provider HTTP edge is fictional. Older HubSpot reads didn't
 * select additional emails. Allow an extra returned field to model a page
 * that actually contains it, then honour the requested fields on fresh pulls. */
export async function savedCrm(vendor:Vendor,writer=createApp){
 const hub=vendor==='hubspot',f=await launchFixture(),requests:URL[]=[];
 const security=createSourceSecurity({ORBIT_ENCRYPTION_KEY:crypto.randomUUID().replaceAll('-','').repeat(2)})!;
 const session=await createDependencies(f.db).auth.createSession(f.actor);
 await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
 let extra=writer!==createApp;
 const people=(id:number,email:string,other?:string)=>hub?
  {id:String(id),properties:{firstname:'Person '+id,email,hs_email_optout:'true',hs_additional_emails:other??''}}:
  {id,name:'Person '+id,marketing_status:'unsubscribed',emails:[{value:email,primary:true},...other?[{value:other,primary:false}]:[]]};
 const note=(id:number,person:number,text:string)=>hub?
  {id:String(id),properties:{hs_note_body:text,hs_timestamp:at}}:{id,content:text,person_id:person,add_time:at};
 let contacts=[people(1,former,lost),people(2,kept)],notes=[note(11,1,'First private history'),note(12,2,'Kept history')];
 const fetcher=async(input:string,init?:RequestInit)=>{
  const url=new URL(input),path=url.pathname;
  requests.push(url);
  if(hub){
   assert.equal(url.origin,'https://api.hubapi.com');
   if(path.startsWith('/oauth/'))return Response.json({hubId:12345,scopes:readScopes});
   const fields=url.searchParams.get('properties')?.split(',')??[];
   const rows=path.endsWith('/contacts')?contacts:path.endsWith('/notes')?notes:[];
   if(path.includes('/properties/'))return Response.json({results:Object.keys(rows[0]?.properties??{}).map(name=>({name,hubspotDefined:true,type:'string'}))});
   if(path.startsWith('/crm/v3/objects/'))return Response.json({results:rows.map(row=>({...row,properties:Object.fromEntries(Object.entries(row.properties!).filter(([name])=>fields.includes(name)||extra&&name==='hs_additional_emails'))}))});
   const link=path.match(/notes\/(\d+)\/associations\/contacts$/);
   return Response.json({results:link?[{toObjectId:String(Number(link[1])-10)}]:[]});
  }
  assert.equal(url.origin,'https://api.pipedrive.com');assert.equal(init?.method,'GET');
  return Response.json({success:true,data:path.endsWith('/users/me')?{company_id:99}:path.endsWith('/persons')?contacts:path.endsWith('/notes')?notes:[]});
 };
 const open=()=>writer({database:f.db,sourceSecurity:security,captureFetch:fetcher,pipedriveFetch:fetcher,assets:{fetch:async()=>new Response(null,{status:404})}});
 let app=open();
 const request=(path:string,method='GET',body?:unknown)=>app.request('https://orbit.test/api/v1/'+path,{method,headers:{Cookie:'__Host-orbit_session='+session.token,Origin:'https://orbit.test','Content-Type':'application/json'},...body?{body:JSON.stringify(body)}:{}});
 const api=(path:string,method='GET',body?:unknown)=>request('imports/'+vendor+path,method,body);
 const step=(id:string)=>api('/pulls/'+id+(hub?'/next':'/advance'),'POST');
 const review=(id:string)=>api('/pulls/'+id+(hub?'/review':'/preview'),'POST',{stages:{},owners:{}});
 const apply=(dry:any)=>request('imports/'+dry.id+'/apply','POST',{fingerprint:dry.fingerprint,confirmed:true});
 const detail=async(email:string)=>{
  const id=await f.db.prepare('SELECT id FROM contacts WHERE email=?').bind(email).first('id');
  return id?json(await request('records/contact/'+id)):null;
 };
 async function pull(partial=false){
  let p=await json(await api('/pulls','POST'));
  for(let i=0;i<50&&p.state==='pulling';i++){
   p=await json(await step(p.id));
   if(partial&&requests.at(-1)!.pathname.endsWith(hub?'/objects/contacts':'/persons'))break;
  }
  assert.equal(p.state,partial?'pulling':hub?'reviewable':'ready');
  return p.id as string;
 }
 async function setup(){
  await json(await api('/connection','POST',{token:crypto.randomUUID(),...hub?{}:{confirmedReadOnly:true}}));
  const dry=await json(await review(await pull()));
  assert.equal(dry.counts.input,4);assert.equal(dry.counts.rejected,0);
  await finish({request},dry);
  const first=await detail(former);
  assert.equal(first.record.contactability,'do_not_contact');
  assert.ok(first.timeline.some((row:any)=>row.payload_json.includes('First private history')));
  const path='records/contact/'+first.record.id;
  await json(await request(path,'PUT',{name:'Changed',email:changed,contactability:'do_not_contact'}));
  assert.ok(await detail(changed));
  await json(await request(path,'DELETE',{confirmed:true}));
  assert.equal(await detail(changed),null);
  assert.equal((await importCopies(f.db)).includes(former),false);
 }
 function mixed(address=former){
  contacts=[people(3,replacement,address.toUpperCase()),people(4,ordinary)];
  notes=[note(13,3,'Returning private history'),note(14,4,'Ordinary history')];
 }
 function earlier(){contacts=[people(5,priorCopy,changed)];notes=[note(15,5,'Previously applied history')];}
 function clean(){contacts=[people(4,ordinary)];notes=[note(14,4,'Ordinary history')];}
 async function reopen(factory=createApp){await f.restart();writer=factory;app=open();}
 const stored=async(id:string)=>hub?(await f.db.prepare('SELECT page_json FROM crm_import_hubspot_pages WHERE pull_id=? ORDER BY ordinal').bind(id).all<{page_json:string}>()).results.map(row=>row.page_json):
  Object.values(JSON.parse((await f.db.prepare('SELECT snapshot_json FROM crm_import_pipedrive_pulls WHERE id=?').bind(id).first<string>('snapshot_json'))!)).map(value=>JSON.stringify(value));
 return {f,strict:()=>{extra=false;},request,api,step,pull,review,apply,setup,mixed,clean,earlier,priorCopy,changed,reopen,stored,detail,requests,former,lost,replacement,ordinary,kept};
}

/** Upgrade fixtures for the regular CRM erasure journey. */
export async function savedPullErasure(vendor:Vendor){
 const x=await savedCrm(vendor),hub=vendor==='hubspot';
 try{
  await x.setup();
  // Model the on-disk page from an older writer. The separate upgrade
  // journey creates these checkpoints with 0.4.72 itself, including its
  // original review chunks. Here even a screened manifest must not
  // exempt the checkpoint from the check.
  const placeholder='unchecked@example.test';
  x.mixed(placeholder);
  const partial=await x.pull(true),ready=await x.pull(),reviewed=await x.pull();
  const pending=await json(await x.review(reviewed));
  const pulls=[partial,ready,reviewed];
  for(const id of pulls){
   const table=hub?'crm_import_hubspot_pages':'crm_import_pipedrive_pulls';
   const column=hub?'page_json':'snapshot_json',key=hub?'pull_id':'id';
   await x.f.db.prepare(`UPDATE ${table} SET ${column}=replace(${column},?,?) WHERE ${key}=?`)
    .bind(placeholder.toUpperCase(),x.former.toUpperCase(),id).run();
   assert.ok((await x.stored(id)).join('').toLowerCase().includes(x.former));
  }
  await x.reopen();
  const before=x.requests.length;
  assert.equal((await x.step(partial)).status,409);
  const source=await json(await x.api('/pulls/'+ready));
  assert.equal(source.state,'withdrawn');assert.equal(source.source,undefined);
  assert.match(source.error,/1 saved source row matched/);
  const view=await json(await x.request('imports/'+pending.id));
  assert.equal(view.sourceWithdrawalReason,'erasure');assert.equal(view.rows,undefined);
  assert.ok(!view.hubspot);
  assert.equal(await x.f.db.prepare('SELECT count(*) n FROM crm_import_review_chunks WHERE review_id=?').bind(pending.id).first('n'),0);
  await x.reopen();
  for(const id of pulls){
   assert.equal((await x.review(id)).status,409);
   assert.equal((await x.step(id)).status,409);
   assert.deepEqual(await x.stored(id),[]);
  }
  assert.equal((await x.apply(pending)).status,409);
  assert.equal(x.requests.length,before);
  assert.equal(await x.detail(x.replacement),null);
  assert.equal(await x.detail(x.ordinary),null);
  assert.equal((await x.detail(x.kept)).record.contactability,'do_not_contact');
  assert.ok(!(await importCopies(x.f.db)).includes('Returning private history'));
  await checkReplacement(x,vendor);
 }finally{await x.f.dispose();}
}

/** Run the replacement on its own fresh store as well as after the checkpoint test.
 * The source controls the data. No checkpoint or review is edited in this journey. */
export async function freshReplacement(vendor:Vendor){
 const x=await savedCrm(vendor);
 try{
  await x.setup();
  await checkReplacement(x,vendor);
  console.log(vendor,'fresh replacement, two stopped contacts and two linked notes, simulated HTTP requests',x.requests.length);
 }finally{await x.f.dispose();}
}

async function checkReplacement(x:Awaited<ReturnType<typeof savedCrm>>,vendor:Vendor){
  const hub=vendor==='hubspot';
  // Try a former primary, then an address known only as an alternate at this erasure.
  for(const address of [x.former,x.lost]){
   x.mixed(address);
   const start=await json(await x.api('/pulls','POST'));
   let error='';
   for(let i=0;i<20&&!error;i++){
    const response=await x.step(start.id);
    if(hub&&response.status===409)error=(await response.json() as any).error;
    else error=(await json(response)).error;
   }
   assert.match(error,/1 source row.*prior erasure/);
   assert.ok(!(await x.stored(start.id)).join('').toLowerCase().includes(address));
   const requested=x.requests.at(-1)!;
   if(hub){
    assert.equal(requested.pathname,'/crm/v3/objects/contacts');
    assert.deepEqual(requested.searchParams.get('properties')!.split(',').sort(),['email','firstname','hs_additional_emails','hs_email_optout']);
   }else{
    assert.equal(requested.pathname,'/api/v2/persons');
    assert.deepEqual([...requested.searchParams.keys()].sort(),['cursor','limit']);
   }
  }
  x.clean();
  const clean=await x.pull(),pages=await x.stored(clean);
  await x.reopen();
  const dry=await json(await x.review(clean));
  assert.equal(dry.counts.input,2);assert.equal(dry.counts.rejected,0);assert.equal(dry.erasedRows,0);
  await finish(x,dry);
  assert.deepEqual(await x.stored(clean),pages);
  await x.reopen();
  assert.equal(await x.detail(x.replacement),null);
  const kept=await x.detail(x.kept);
  assert.equal(kept.record.contactability,'do_not_contact');
  assert.equal(kept.timeline.filter((row:any)=>row.payload_json.includes('Kept history')).length,1);
  const person=await x.detail(x.ordinary);
  assert.equal(person.record.contactability,'do_not_contact');
  assert.equal(person.timeline.filter((row:any)=>row.payload_json.includes('Ordinary history')).length,1);
  const copies=(await importCopies(x.f.db)).toLowerCase();
  assert.ok(copies.includes(x.ordinary)&&!copies.includes(x.former)&&!copies.includes(x.lost));
  assert.ok(!copies.includes('returning private history'));
  for(const table of ['contacts','timeline_entries']){
   const predicate=table==='contacts'?'':" WHERE kind='import.note'";
   assert.equal(await x.f.db.prepare('SELECT count(*) n FROM '+table+predicate).first('n'),2);
  }
}
