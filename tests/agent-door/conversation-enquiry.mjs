// Exact first-contact authority stays separate from a continuation.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {lab,key,pending,checkCopy} from './conversation-lab.mjs';

import {managedJourney} from './managed-journey.mjs';

await enquiry(await lab());
await enquiry(await lab(true,'https://managed.example.test/send'));

async function enquiry(trial) {
const {worker,sends,operator,draft,done,send,args,question} = trial;
const {request,native,call,adopt} = worker;

try {
  await adopt();
  const seller = (await operator('settings')).operators.find(row=>row.setup_owner===1);
  const root = '/api/v2/workspaces/workspace/forms';
  async function post(path,body) {
    const response = await native(root+path,body);
    assert.ok(response.ok,path+' HTTP '+response.status);
    return response.json();
  }
  const title = 'Synthetic workshop', slug = 'workshop';
  const form = await post('',{form:{title,consentWording:null,createOpportunity:true,companyByEmailDomain:true,
    assignment:{mode:'fixed',operatorIds:[seller.id]},fields:['name','email','message'].map(id=>({id,label:id,required:true}))},
    landing:{title,heading:title,paragraphs:['Ask a question.']}});
  const capture = {maxRecords:5,expiresAt:new Date(Date.now()+3600000).toISOString()};
  const page = await post('/compile',{slug,formId:form.id,revision:form.revision,reviewedHash:form.hash,...capture});
  const path = '/publications/'+page.operationId;
  await post(path+'/approve',{artifactHash:page.hash,formRevision:form.revision,capture});
  await post(path+'/publish',{});
  async function submit(email) {
    const idempotencyKey = key(), endpoint = '/api/public/forms/'+slug;
    const challenge = await request(endpoint+'/challenge',{idempotencyKey});
    const values = {name:'Reader',email,message:'Please send workshop information.'};
    await wait(2100);
    const submitted = await request(endpoint,{operationId:page.operationId,revision:page.formRevision,idempotencyKey,
      values,fillToken:(await challenge.json()).token});
    assert.equal(submitted.status,200);
    const {submissions:[receipt]} = await done('forms.submissions',{formId:form.id},'forms:submissions');
    assert.equal(receipt.id,(await submitted.json()).submissionId);
    const {links} = await done('signals.read',{id:receipt.signal_id},'signals:read');
    const deals = links.filter(l=>l.record_type==='opportunity');
    assert.equal(deals.length,1);
    return {contactId:receipt.contact_id,opportunityId:deals[0].record_id,firstEmailEvidenceId:receipt.signal_id};
  }
  if(trial.edge.managed)return await managedJourney(trial,submit);
  const email = 'reader@workshop.example.test';
  const person = await submit(email);
  const initial = await draft(person);
  const firstArgs = {id:initial.id,revision:initial.revision,evidence_id:person.firstEmailEvidenceId,idempotency_key:key()};
  assert.equal((await call('orbit.prospects.contact',firstArgs,'outreach:continue')).status,403);
  assert.equal((await send(args(person,{id:key()},initial))).code,'resource_unavailable');
  assert.equal(sends.length,0);
  const first = await done('prospects.contact',firstArgs,'outreach:send');
  assert.equal(first.state,'accepted');
  const second = await draft(person);
  const next = args(person,first,second);
  assert.equal((await call('orbit.prospects.contact',{...firstArgs,id:second.id,idempotency_key:key()},'outreach:send')).code,'resource_unavailable');
  assert.equal((await send(next)).data?.state,'accepted');
  checkCopy(sends[1],second,sends[0].headers['Message-ID'],false);
  assert.equal(sends.length,2);
  const history = await done('drafts.read',{opportunity_id:person.opportunityId,contact_id:person.contactId},'drafts:read');
  const latest = history.messages.find(row=>row.draft_id===second.id);
  const inbound = await question(person,{reference:sends[1].headers['Message-ID'],email});
  assert.ok(inbound);
  const saved = await draft(person);
  const reply = await send(args(person,latest,saved,inbound));
  assert.equal(reply.data?.state,'accepted',reply.data?.failure??reply.code);
  checkCopy(sends[2],saved,inbound.event,false);

  const secondPerson = await submit('second@request.example.test');
  const prior = await trial.mail.approve(secondPerson);
  const requestReply = await question(secondPerson,prior);
  assert.ok(requestReply);
  const answer = args(secondPerson,prior,await draft(secondPerson),requestReply);
  await adopt(heldPolicy());
  const held = await pending(trial,answer);
  await post(path+'/withdraw',{});
  assert.equal((await held.approve()).data,undefined);
  await adopt();
  assert.equal((await send({...answer,idempotency_key:key()})).code,'resource_unavailable');
  assert.equal(sends.length,4);
  console.log('PASS signed first email, independent second touch, autonomous answer, owner withdrawal during pending reply');
} finally { await worker.dispose(); }
}
