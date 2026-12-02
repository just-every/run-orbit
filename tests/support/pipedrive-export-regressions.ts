import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {projectExport} from '../../src/core/features/imports/pipedrive/export-source';
import {endpoints,parseExport} from '../../src/core/features/imports/pipedrive/export-file';
import {json,finish} from './crm-import-flow';
import {runOrbitTimers} from '../../src/core/features/outreach/timing-repository';
import {launchFixture} from './launch-fixture';

export async function privateCliError(){
 const directory=await mkdtemp(join(tmpdir(),'orbit-cli-privacy-'));
 try{
  const path=join(directory,'invalid.json'),marker='private-example-storage-content';
  await writeFile(path,marker,{mode:0o600});
  const result=spawnSync(process.execPath,['scripts/import-pipedrive.mjs','inspect','http://127.0.0.1',path,path],{encoding:'utf8'});
  assert.equal(result.status,1);
  assert.ok(result.stderr.trim());
  assert.ok(!(result.stdout+result.stderr).includes('private-ex'), 'File content escaped into CLI diagnostics');
 }finally{await rm(directory,{recursive:true,force:true});}
}

export async function pipedriveExportRegressions(){
 await privateCliError();
 const f=await launchFixture();
 try{
  await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
  const vendor=await f.records.save('company',{name:'Native company'},f.actor);
  const existing=await f.records.save('contact',{name:'Local buyer',email:'office@example.test',company_id:vendor.id},f.actor);
  const stopped=await f.customer('opted-out@example.test');
  const prior=await f.customer('assigned@example.test');
  await f.db.prepare("INSERT INTO record_ownership(record_type,record_id,owner_id,revision,updated_at) VALUES('contact',?,?,1,?)").bind(prior.contactId,f.actor,new Date().toISOString()).run();
  const pages:Record<string,{success:boolean;data:Record<string,unknown>[];additional_data?:object}[]>={};
  for(const [kind,path] of Object.entries(endpoints)){
   const extra=path.includes('/v2/')?{next_cursor:null}:{pagination:{start:0,limit:100,more_items_in_collection:false}};
   pages[path]=[{success:true,data:[],...(kind==='users'?{}:{additional_data:extra})}];
  }
  pages[endpoints.pipelines][0].data=[{id:1,name:'Move'}];
  pages[endpoints.stages][0].data=[{id:2,name:'Offer',pipeline_id:1,deal_probability:52}];
  pages[endpoints.organizations][0].data=[{id:4,name:'Source company',visible_to:7}];
  const person=(id:number,address:string,extra:object)=>({id,name:'Buyer',visible_to:7,emails:[{value:address,primary:true}],marketing_status:'subscribed',...extra});
  pages[endpoints.persons][0].data=[
   person(5,'office@example.test',{org_id:4}),person(6,stopped.email,{visible_to:1,marketing_status:'unsubscribed'}),
   person(7,prior.email,{owner_id:888}),person(8,'a@example.test',{emails:[{value:'a@example.test'},{value:'b@example.test'}]}),
   person(9,'field@example.test',{custom_fields:{['a'.repeat(40)]:' 1.00 '}}),
  ];
  pages[endpoints.personFields][0].data=[{field_code:'a'.repeat(40),field_name:'Reference',field_type:'varchar',is_custom_field:true}];
  const deal=(id:number,extra:object)=>({id,title:'Deal '+id,value:12.34,currency:'USD',status:'open',stage_id:2,pipeline_id:1,visible_to:7,...extra});
  pages[endpoints.activities][0].data=[{id:20,subject:'Follow up',type:'call',person_id:9,due_date:'2025-05-04',due_time:'10:00:00',done:false,priority:263}];
  pages[endpoints.deals][0].data=[
   deal(10,{value:1.005}),deal(11,{status:'won',close_time:'2025-05-04T23:32:14+02:00'}),
   deal(12,{org_id:4,person_id:5}),deal(13,{person_id:'invalid'}),deal(14,{value:19.99,expected_close_date:'2099-06-05'}),
  ];
  const requestCursors=Object.fromEntries(Object.keys(pages).filter(path=>path.startsWith('/api/v2/')).map(path=>[path,[null]]));
  const file={account:'200',pages,requestCursors};
  // Drop a middle response and its request together, leaving a terminal response.
  const gap=structuredClone(file);
  gap.pages[endpoints.persons]=[
   {...pages[endpoints.persons][0],data:[pages[endpoints.persons][0].data[0]],additional_data:{next_cursor:'second'}},
   {...pages[endpoints.persons][0],data:[pages[endpoints.persons][0].data[2]]},
  ];
  Object.assign(gap.requestCursors,{[endpoints.persons]:[null,'third']});
  assert.throws(()=>parseExport(JSON.stringify(gap)),{status:400});
  const raw=JSON.stringify(file);
  const duplicate=raw.replace('"pages":{','"pages":{"/api/v2/persons":[],');
  const precision=raw.replace('"value":19.99','"value":19.9900000000000000001');
  const mapped=projectExport(parseExport(precision),{rows:[],ownerIds:{},ownerNames:{},stageIds:{'1:2':f.stage},statements:[],fingerprint:''},{currency:'USD',timezone:'UTC'});
  assert.deepEqual({
   duplicateAccepted:(()=>{try{parseExport(duplicate);return true;}catch{return false;}})(),
   roundedDeal:mapped.projected.some(row=>row.kind==='deal'&&row.item.id==='14'),
  },{duplicateAccepted:false,roundedDeal:false});
  const route='imports/pipedrive/export/';
  const inspect=await json(await f.request(route+'inspect','POST',file));
  await json(await f.request(route+'prepare','POST',file,{'If-Match':inspect.metadataFingerprint}));
  const review=await json(await f.request(route+'preview','POST',file));
  const retry=await json(await f.request(route+'preview','POST',file));
  assert.equal(retry.id,review.id);
  assert.equal(retry.fingerprint,review.fingerprint);
  await f.db.prepare('UPDATE operators SET setup_owner=0 WHERE id=?').bind(f.actor).run();
  const status=await f.request('imports/'+review.id);
  await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
  const applied=await finish(f,review);
  assert.deepEqual(applied.receipt?.counts.deals,{input:5,ready:0,carried:2,not_carried:3});
  const disposition=(entity:string,id:number)=>review.receipt.rows.find((row:any)=>row.entity===entity&&row.sourceId===String(id));
  assert.equal(disposition('activities',20).status,'not_carried');
  const native=async(table:string,entity:string,id:number)=>f.db.prepare('SELECT * FROM '+table+' WHERE id=?').bind(disposition(entity,id).recordId??'').first<any>();
  const owner=await f.db.prepare("SELECT owner_id FROM record_ownership WHERE record_type='contact' AND record_id=?").bind(prior.contactId).first('owner_id');
  const ambiguous=await native('contacts','persons',8);
  const field=await native('contacts','persons',9);
  const landedDeals=await f.db.prepare("SELECT title FROM opportunities WHERE title LIKE 'Deal %' ORDER BY title").all<{title:string}>();
  await runOrbitTimers(f.db,undefined,new Date('2099-06-06T00:00:00Z'));
  assert.deepEqual({
   dueDealQueue:(await native('opportunities','deals',14))?.queue_state,
   fractionalCent:disposition('deals',10).status,
   closeInstant:(await native('opportunities','deals',11))?.closed_at??null,
   valueCents:(await native('opportunities','deals',14))?.value_cents,
   linkedAcrossCompanies:disposition('persons',5).status,
   dependentDeal:disposition('deals',12).status,
   malformedAssociation:disposition('deals',13).status,
   landedDeals:landedDeals.results.map(row=>row.title),
   nativeCompany:(await f.records.detail('contact',existing.id)).record.company_id,
   nativeOwner:owner===f.actor,
   stopped:(await f.records.detail('contact',stopped.contactId)).record.contactability,
   ambiguousConsent:ambiguous?.contactability==='contactable',
   customText:JSON.parse(field.custom_fields_json)['Pipedrive '+ 'a'.repeat(40)+': Reference'],
   privateReviewVisibleAfterOwnerChange:status.ok,
  },{
   dueDealQueue:'now',fractionalCent:'not_carried',closeInstant:'2025-05-04T21:32:14.000Z',valueCents:1999,
   linkedAcrossCompanies:'not_carried',dependentDeal:'not_carried',malformedAssociation:'not_carried',
   landedDeals:['Deal 11','Deal 14'],nativeCompany:vendor.id,nativeOwner:true,stopped:'do_not_contact',
   ambiguousConsent:false,customText:' 1.00 ',privateReviewVisibleAfterOwnerChange:false,
  });
  // A completed job is still historical evidence after a later native deletion.
  await f.db.prepare('DELETE FROM opportunities WHERE id=?').bind(disposition('deals',14).recordId).run();
  const replay=await finish(f,review);
  assert.equal(replay.job.id,applied.job.id);
  assert.deepEqual(replay.receipt.counts.deals,{input:5,ready:0,carried:1,not_carried:4});
 }finally{await f.dispose();}
}
