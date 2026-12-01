import {formsBasisJourney} from './forms-basis-journey';
import {publicationAvailabilityJourney} from './forms-publication-availability';
import {formsMappedJourney} from './forms-mapped-journey';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fixture,collaborator} from './fixture';
import {FormService} from '../../src/core/features/forms/service';
import {createPublicFormRoutes} from '../../src/core/features/forms/public-routes';
import {RecordsRepository} from '../../src/core/features/records/repository';
import {TestDataRepository} from '../../tests/support/record-data';
import {publication} from './publication-fixture';
import {submitForm} from './form-submit';
import {createApp,TEST_SESSION_SECRET} from '../../tests/support/app';
import {formAbuseJourney} from './forms-abuse-journey';
test('FORM-001 mapped cross-origin capture with picklist and declared hidden fields, reviewed proposals and durable owner rotation retain fixed publication, DNC and consent',async()=>{const f=await fixture();try{
 const p=await publication(f),intake={revision:p.saved.revision,operationId:p.compiled.operationId,idempotencyKey:crypto.randomUUID(),values:{name:'Person',email:'person@example.com'}};
 assert.equal(await p.forms.publicDocument(p.slug),p.compiled.html);const first=await submitForm(p.forms,p.slug,intake);assert.equal(first.replayed,false);assert.equal(first.reviewRequired,false);
 const contact=await f.db.prepare("SELECT * FROM contacts WHERE email='person@example.com'").first<any>();assert.equal(contact.name,'Person');assert.equal(contact.contactability,'do_not_contact');assert.equal(await f.db.prepare('SELECT count(*) n FROM consent_events').first('n'),0);assert.equal(await f.db.prepare('SELECT count(*) n FROM signals').first('n'),1);assert.equal(await f.db.prepare("SELECT count(*) n FROM timeline_entries WHERE kind='signal.recorded'").first('n'),1);
 const replay=await submitForm(p.forms,p.slug,intake);assert.equal(replay.submissionId,first.submissionId);assert.equal(replay.replayed,true);assert.equal(await f.db.prepare('SELECT count(*) n FROM signals').first('n'),1);await assert.rejects(submitForm(p.forms,p.slug,{...intake,values:{email:'other@example.com',name:'Other'}}));
 const second=await submitForm(p.forms,p.slug,{...intake,idempotencyKey:crypto.randomUUID(),values:{name:'Changed',email:'person@example.com'},consent:true});assert.equal(second.reviewRequired,true);assert.equal(await f.db.prepare('SELECT name FROM contacts WHERE id=?').bind(contact.id).first('name'),'Person');const consent=await f.db.prepare('SELECT wording,artifact_hash,form_revision FROM consent_events').first<any>();assert.deepEqual(consent,{wording:'Send product updates by email',artifact_hash:p.compiled.hash,form_revision:p.saved.revision});
 await assert.rejects(submitForm(p.forms,p.slug,{...intake,idempotencyKey:crypto.randomUUID(),values:{email:'invalid',name:''}}));assert.equal(await f.db.prepare('SELECT count(*) n FROM outbound_messages').first('n'),0);
 await f.records.save('contact',{name:'Person',email:'person@example.com',contactability:'do_not_contact'},f.operator.operatorId,contact.id);await new TestDataRepository(f.db).remove('contact',contact.id,f.operator.operatorId);assert.equal(await f.db.prepare('SELECT count(*) n FROM contacts').first('n'),0);
 const resubmitted=await submitForm(p.forms,p.slug,{...intake,idempotencyKey:crypto.randomUUID()});assert.equal(resubmitted.reviewRequired,false);assert.equal(await f.db.prepare("SELECT contactability FROM contacts WHERE email='person@example.com'").first('contactability'),'do_not_contact');assert.equal(await f.db.prepare('SELECT count(*) n FROM outbound_messages').first('n'),0);
 const inquiry=await publication(f,'enquiry-without-checkbox',null),publicForms=createPublicFormRoutes(f.db,{secret:TEST_SESSION_SECRET}),app=createApp({database:f.db,assets:{fetch:async()=>new Response(null,{status:404})}}),message='Please call about a trial.\nOur team needs <five> seats & onboarding.';
 const submitInquiry=async(email:string)=>{const key=crypto.randomUUID(),challenge=await publicForms.request(`https://orbit.test/${inquiry.slug}/challenge`,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://orbit.test'},body:JSON.stringify({idempotencyKey:key})}),token=(await challenge.json() as {token:string}).token;assert.equal(challenge.status,200);await new Promise(resolve=>setTimeout(resolve,2100));const response=await publicForms.request(`https://orbit.test/${inquiry.slug}`,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://orbit.test'},body:JSON.stringify({revision:inquiry.saved.revision,operationId:inquiry.compiled.operationId,idempotencyKey:key,fillToken:token,honeypot:'',values:{name:'Requested a trial',email,message}})});assert.equal(response.status,200,await response.clone().text());};
 await submitInquiry('trial@example.com');const trial=await f.db.prepare("SELECT id FROM contacts WHERE email='trial@example.com'").first<string>('id'),detailResponse=await app.request(`https://orbit.test/api/v1/records/contact/${trial}`,{headers:{Cookie:f.cookie}});assert.equal(detailResponse.status,200);const detail=await detailResponse.json() as any;assert.equal(JSON.parse(detail.timeline.find((entry:any)=>entry.kind==='signal.recorded').payload_json).text,message);assert.equal(await f.db.prepare("SELECT contactability FROM contacts WHERE email='trial@example.com'").first('contactability'),'contactable');
 await submitInquiry('person@example.com');assert.equal(await f.db.prepare("SELECT contactability FROM contacts WHERE email='person@example.com'").first('contactability'),'do_not_contact','An enquiry never clears an existing sending stop');
 const other=await collaborator(f),actor=await f.access.resolveOperatorContext(other.operator,'workspace','denied-publication');await assert.rejects(p.forms.save(actor,{form:{},landing:{}}));await assert.rejects(p.forms.approve(actor,p.compiled.operationId,{artifactHash:p.compiled.hash,formRevision:p.saved.revision}));
 await p.forms.withdraw(await f.nativeContext(),p.compiled.operationId);await assert.rejects(p.forms.publicDocument(p.slug));await assert.rejects(submitForm(p.forms,p.slug,{...intake,idempotencyKey:crypto.randomUUID()}));
 await publicationAvailabilityJourney(f);
 }finally{await f.close();}await formsMappedJourney();await formsBasisJourney();});

test('public capture is one atomic native batch across publication revoke, source stop, consent failure and concurrent replay',async()=>{const f=await fixture();try{
 const p=await publication(f),input={revision:p.saved.revision,operationId:p.compiled.operationId,idempotencyKey:crypto.randomUUID(),values:{name:'Race person',email:'race@example.com'},consent:true};let injected=false;
 const db=new Proxy(f.db,{get(target,key){if(key==='batch')return async(statements:D1PreparedStatement[])=>{if(!injected){injected=true;await target.prepare('UPDATE access_form_authorities SET revoked_at=? WHERE id=?').bind(new Date().toISOString(),(await p.forms.operation(p.compiled.operationId)).authority_id).run();}return target.batch(statements);};const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});
 await assert.rejects(submitForm(new FormService(db),p.slug,input));for(const table of ['contacts','signals','marketing_form_submissions','consent_events'])assert.equal(await f.db.prepare(`SELECT count(*) n FROM ${table}`).first('n'),0);
 await f.db.prepare('UPDATE access_form_authorities SET revoked_at=NULL').run();await f.db.prepare("UPDATE signal_sources SET enabled=0 WHERE type='fixed_form'").run();await assert.rejects(submitForm(p.forms,p.slug,input));await f.db.prepare("UPDATE signal_sources SET enabled=1 WHERE type='fixed_form'").run();
 await assert.rejects(submitForm(p.forms,p.slug,input),'a saved refusal stays held until a person releases it');assert.equal(await f.db.prepare('SELECT reason FROM form_abuse_refusals WHERE idempotency_key=?').bind(input.idempotencyKey).first('reason'),'capture_authority');const retryInput={...input,idempotencyKey:crypto.randomUUID()};
 await f.db.prepare("CREATE TRIGGER fail_capture_consent BEFORE INSERT ON consent_events BEGIN SELECT RAISE(ABORT,'capture consent storage failure');END").run();await assert.rejects(submitForm(p.forms,p.slug,retryInput));for(const table of ['contacts','signals','marketing_form_submissions','consent_events'])assert.equal(await f.db.prepare(`SELECT count(*) n FROM ${table}`).first('n'),0);await f.db.prepare('DROP TRIGGER fail_capture_consent').run();
 const results=await Promise.all([submitForm(p.forms,p.slug,retryInput),submitForm(p.forms,p.slug,retryInput)]);assert.equal(results[0].submissionId,results[1].submissionId);assert.equal(await f.db.prepare("SELECT contactability FROM contacts WHERE email='race@example.com'").first('contactability'),'contactable');for(const table of ['contacts','signals','marketing_form_submissions','consent_events'])assert.equal(await f.db.prepare(`SELECT count(*) n FROM ${table}`).first('n'),1);
 }finally{await f.close();}});

test('FORM-001 public form HTTP refuses abuse without customer writes and releases spam exactly once',async()=>{const f=await fixture();try{const p=await publication(f),app=createPublicFormRoutes(f.db,{secret:TEST_SESSION_SECRET});for(const [headers,body,status] of [[{'Content-Type':'application/json',Origin:'https://other.test'},'{}',403],[{'Content-Type':'application/json',Origin:'https://orbit.test','Content-Encoding':'gzip'},'{}',415],[{'Content-Type':'application/json',Origin:'https://orbit.test'},' '.repeat(17000),413]] as const){const response=await app.request(`https://orbit.test/${p.slug}`,{method:'POST',headers,body});assert.equal(response.status,status);}assert.equal(await f.db.prepare('SELECT count(*) n FROM marketing_form_submissions').first('n'),0);await formAbuseJourney(f,p,app);const closed=await app.request('https://orbit.test/not-published',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://orbit.test'},body:'{}'});assert.equal(closed.status,403);assert.equal(await f.db.prepare('SELECT count(*) n FROM outbound_messages').first('n'),0);}finally{await f.close();}});

test('FORM-004 existing-contact capture keeps ownership and atomically routes form evidence to NOW exactly once',async()=>{const f=await fixture();try{const p=await publication(f),contact=await f.records.save('contact',{name:'Existing native person',email:'existing@form.test',contactability:'do_not_contact'},f.operator.operatorId),opportunity=await f.records.save('opportunity',{title:'Existing deal',stage_id:f.stage,value_cents:1200},f.operator.operatorId);await f.db.prepare('INSERT INTO opportunity_contacts(opportunity_id,contact_id,created_at) VALUES(?,?,?)').bind(opportunity.id,contact.id,new Date().toISOString()).run();const evaluationsBefore=await f.db.prepare('SELECT count(*) n FROM evaluations WHERE opportunity_id=?').bind(opportunity.id).first<number>('n');const before=await f.db.prepare('SELECT * FROM contacts WHERE id=?').bind(contact.id).first(),input={revision:p.saved.revision,operationId:p.compiled.operationId,idempotencyKey:crypto.randomUUID(),values:{name:'Untrusted replacement',email:'existing@form.test'}};const accepted=await submitForm(p.forms,p.slug,input);assert.equal(accepted.reviewRequired,true);assert.deepEqual(await f.db.prepare('SELECT * FROM contacts WHERE id=?').bind(contact.id).first(),before);const signal=await f.db.prepare('SELECT signal_id FROM marketing_form_submissions WHERE id=?').bind(accepted.submissionId).first<string>('signal_id');assert.deepEqual((await f.db.prepare('SELECT record_type,record_id FROM signal_links WHERE signal_id=? ORDER BY record_type').bind(signal).all()).results,[{record_type:'contact',record_id:contact.id},{record_type:'opportunity',record_id:opportunity.id}]);assert.equal(await f.db.prepare('SELECT score FROM opportunities WHERE id=?').bind(opportunity.id).first('score'),25);assert.equal(await f.db.prepare("SELECT count(*) n FROM evaluations WHERE opportunity_id=? AND status='current'").bind(opportunity.id).first('n'),1);assert.equal(await f.db.prepare("SELECT count(*) n FROM timeline_entries WHERE kind='signal.recorded'").first('n'),1);const replay=await submitForm(p.forms,p.slug,input);assert.equal(replay.replayed,true);assert.equal(await f.db.prepare('SELECT count(*) n FROM evaluations WHERE opportunity_id=?').bind(opportunity.id).first('n'),evaluationsBefore!+1);assert.equal(await f.db.prepare('SELECT count(*) n FROM signals').first('n'),1);assert.equal(await f.db.prepare('SELECT count(*) n FROM outbound_messages').first('n'),0);assert.equal(await f.db.prepare('SELECT count(*) n FROM drafts').first('n'),0);
}finally{await f.close();}await returningEnquiryJourney();});

async function returningEnquiryJourney(){
 const f=await fixture();
 try{
  const app=createApp({database:f.db,assets:{fetch:async()=>new Response(null,{status:404})}});
  const call=async(path:string,method='GET',body?:unknown,status=200)=>{
   const response=await app.request(`https://orbit.test${path}`,{method,headers:{Cookie:f.cookie,Origin:'https://orbit.test','Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
   assert.equal(response.status,status,await response.clone().text());
   return response.json() as Promise<any>;
  };
  const forms=new FormService(f.db),base='/api/v2/workspaces/workspace/forms',records='/api/v1/records',email='returning@form.test';
  const rep=await call('/api/v1/settings/operators','POST',{email:'contact-owner@form.test',displayName:'Contact owner'},201);
  const company=await call(`${records}/company`,'POST',{name:'Returning account'},201);
  const contact=await call(`${records}/contact`,'POST',{name:'Returning customer',email,company_id:company.id,contactability:'do_not_contact'},201);
  const ownerReview=await call(`${records}/ownership/review`,'POST',{kind:'contact',ids:[contact.id],ownerId:rep.id});
  await call(`${records}/ownership/${ownerReview.id}/apply`,'POST',{});
  const oldDeal=await call(`${records}/opportunity`,'POST',{
   title:'Previous deal',stage_id:f.stage,company_id:company.id,value_cents:100,contact_ids:[contact.id],primary_contact_id:contact.id
  },201);
  await call(`${records}/opportunity/${oldDeal.id}/lifecycle`,'POST',{state:'lost',reason:'Previous enquiry closed'});
  const readContact=()=>call(`${records}/contact/${contact.id}`);
  const pipeline=await call('/api/v1/settings/pipelines','POST',{
   name:'Returning business',stages:['Discovery','Qualification'].map(name=>({name,probability:20,requiredFields:[],staleIntervalDays:14}))
  },201);
  const options=await call(`${base}/builder-options`);
  const stage=options.stages.find((row:any)=>row.pipeline_id===pipeline.id&&row.stage_name==='Qualification');
  assert.ok(stage);
  const form={
   title:'Returning enquiries',createOpportunity:false,consentWording:null,
   opportunity:{pipelineId:pipeline.id,stageId:stage.stage_id},
   assignment:{mode:'fixed',operatorIds:[f.operator.operatorId]},
   fields:[{id:'name',label:'Name',required:true},{id:'email',label:'Email',required:true}]
  };
  const landing={title:'Enquire again',heading:'Talk with the team',paragraphs:['Tell us about your enquiry.']};
  const publish=async(saved:{id:string;revision:number;hash:string},slug:string,returningDeal?:{pipelineName:string;stageName:string})=>{
   const publication=await call(`${base}/compile`,'POST',{
    formId:saved.id,revision:saved.revision,reviewedHash:saved.hash,slug,maxRecords:1,expiresAt:new Date(Date.now()+86400000).toISOString()
   });
   assert.deepEqual(publication.returningDeal,returningDeal);
   const reopened=await call(`${base}/publications/${publication.operationId}`);
   assert.deepEqual(reopened.returningDeal,returningDeal);
   await call(`${base}/publications/${publication.operationId}/approve`,'POST',{artifactHash:publication.hash,formRevision:saved.revision});
   await call(`${base}/publications/${publication.operationId}/publish`,'POST',{});
   return {revision:saved.revision,operationId:publication.operationId,idempotencyKey:crypto.randomUUID(),values:{name:'Returning customer',email}};
  };

  const saved=await call(base,'POST',{form,landing});
  const original=await publish(saved,'returning-off');
  await submitForm(forms,'returning-off',original);
  assert.deepEqual((await readContact()).opportunities.map((deal:any)=>deal.id),[oldDeal.id]);

  const revised=await call(base,'POST',{id:saved.id,revision:saved.revision,form:{...form,createReturningOpportunity:true},landing});
  const input=await publish(revised,'returning-on',{pipelineName:'Returning business',stageName:'Qualification'});
  const accepted=await submitForm(forms,'returning-on',input);
  assert.equal(accepted.replayed,false);
  const after=await readContact();
  assert.equal(after.ownership.ownerId,rep.id);
  assert.equal(after.record.contactability,'do_not_contact');
  assert.equal(after.opportunities.length,2);
  const created=after.opportunities.find((deal:any)=>deal.id!==oldDeal.id);
  assert.ok(created);
  const {record,contacts}=await call(`${records}/opportunity/${created.id}`);
  assert.equal(record.pipeline_id,pipeline.id);
  assert.equal(record.stage_id,stage.stage_id);
  assert.equal(record.owner_id,rep.id);
  assert.equal(record.company_id,company.id);
  assert.equal(record.lifecycle,'open');
  const signalLinks=async (submissionId:string)=>(await f.db.prepare(`SELECT record_type,record_id FROM signal_links
    WHERE signal_id=(SELECT signal_id FROM marketing_form_submissions WHERE id=?) ORDER BY record_type`)
   .bind(submissionId).all()).results;
  const expectedLinks=[
   {record_type:'company',record_id:company.id},
   {record_type:'contact',record_id:contact.id},
   {record_type:'opportunity',record_id:created.id},
  ];
  assert.deepEqual(await signalLinks(accepted.submissionId),expectedLinks);
  assert.deepEqual(contacts.map((person:any)=>person.id),[contact.id]);
  const {opportunities}=await call(`/api/v1/opportunities/now?stageId=${stage.stage_id}&ownerId=${rep.id}`);
  assert.deepEqual(opportunities.map((deal:any)=>({id:deal.id,reason:deal.queueReason})),[{id:created.id,reason:'Form submitted'}]);
  const {opportunity}=await call(`/api/v1/opportunities/${created.id}`);
  assert.deepEqual(opportunity.signals.map((signal:any)=>signal.type),['form.submitted']);
  assert.equal((await call(`${records}/opportunity/${oldDeal.id}`)).record.lifecycle,'lost');

  const replay=await submitForm(forms,'returning-on',input);
  assert.deepEqual(replay,{...accepted,replayed:true});
  assert.deepEqual((await readContact()).opportunities.map((deal:any)=>deal.id).sort(),[oldDeal.id,created.id].sort());
  const followUp=await submitForm(forms,'returning-on',{...input,idempotencyKey:crypto.randomUUID()});
  assert.equal(followUp.replayed,false);
  assert.deepEqual(await signalLinks(followUp.submissionId),expectedLinks);
  assert.deepEqual((await readContact()).opportunities.map((deal:any)=>deal.id).sort(),[oldDeal.id,created.id].sort());
  const submissions=await call(`${base}/${revised.id}/submissions`);
  assert.equal(submissions.filter((submission:any)=>submission.operation_id===input.operationId).length,2);
 }finally{await f.close();}
}
