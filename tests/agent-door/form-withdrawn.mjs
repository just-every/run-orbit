// After build: pnpm exec tsx tests/agent-door/form-withdrawn.mjs
// People who asked through a form are answered once, whatever happened to its page since. Fictional people only.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {lab,key} from './conversation-lab.mjs';

const trial = await lab();
const {worker,sends,draft,done,operator,lead} = trial, {request,native,call,adopt} = worker;
const open = {maxRecords:null,expiresAt:null}, base = 'v2/workspaces/workspace/forms';

try {
  await adopt();
  const seller = (await operator('settings')).operators.find(row=>row.setup_owner===1);
  const write = (tool,args,scope='forms:publish') => done('forms.'+tool,{...args,idempotency_key:key()},scope);
  const inspect = operationId => done('forms.inspect',{operationId},'forms:read');
  const definition = (title,consentWording=null) => ({form:{title,consentWording,createOpportunity:true,assignment:{mode:'fixed',operatorIds:[seller.id]},
    fields:['name','email','message'].map(id=>({id,label:id,required:true}))},landing:{title,heading:title,paragraphs:['Ask a question.']}});
  async function release(page) {
    const {state,authorityId,hash,formRevision} = await inspect(page.operationId);
    await write('publish',{operationId:page.operationId,state,authorityId,artifactHash:hash,formRevision,capture:open});
    return page;
  }
  async function publish(slug) {
    const form = await write('create',definition('Ask '+slug),'forms:write');
    const {operationId} = await write('compile',{formId:form.id,revision:form.revision,reviewedHash:form.hash,slug,...open},'forms:write');
    return release({operationId,slug,formId:form.id,revision:form.revision});
  }
  const withdraw = async (page,extra={}) => write('withdraw',{operationId:page.operationId,authorityId:(await inspect(page.operationId)).authorityId,...extra});
  // The owner's own steps in Settings, Forms.
  async function owner(path,body) {
    const response = await native('/api/'+base+path,body);
    assert.ok(response.ok,path+' '+await response.clone().text());
    return response.json();
  }
  /** A visitor fills in the public page. */
  async function asks(page,name,consent) {
    const idempotencyKey = key(), endpoint = '/api/public/forms/'+page.slug, email = name+'@asked.example.test';
    const {token:fillToken} = await (await request(endpoint+'/challenge',{idempotencyKey})).json();
    await wait(2100);
    const sent = await request(endpoint,{operationId:page.operationId,revision:page.revision,idempotencyKey,fillToken,
      values:{name,email,message:'Can you mend a chair?'},...(consent===undefined?{}:{consent})});
    assert.equal(sent.status,200,await sent.clone().text());
    const {submissionId} = await sent.json(), row = (await receipts(page)).find(item=>item.id===submissionId);
    const {links} = await done('signals.read',{id:row.signal_id},'signals:read');
    return {page,email,id:row.signal_id,contactId:row.contact_id,opportunityId:links.find(link=>link.record_type==='opportunity').record_id};
  }
  const receipts = async page => (await done('forms.submissions',{formId:page.formId},'forms:submissions signals:read')).submissions;
  const waiting = async person => (await done('waiting.list',{limit:50},'signals:read')).waiting.find(item=>item.id===person.id);
  async function contact(person,saved,evidence=person.id) {
    saved ??= await draft(person);
    const input = {id:saved.id,revision:saved.revision,evidence_id:evidence,idempotency_key:key()};
    return {input,...await call('orbit.prospects.contact',input,'outreach:send')};
  }
  /** The list of who waits, the form's receipts and the sending tool say one thing. */
  async function answered(person) {
    const item = await waiting(person), row = (await receipts(person.page)).find(entry=>entry.signal_id===person.id), before = sends.length;
    assert.deepEqual([item.can_answer,row.can_answer],[true,true],item.why_not);
    assert.deepEqual(row.answer_with,item.answer_with);
    assert.equal((await contact(person)).data?.state,'accepted');
    assert.equal(sends.length,before+1);
    assert.equal(await waiting(person),undefined);
    assert.equal((await contact(person)).code,'resource_unavailable','one enquiry permits one answer');
    assert.equal(sends.length,before+1);
  }
  async function closed(person,reason,saved) {
    const item = await waiting(person), row = (await receipts(person.page)).find(entry=>entry.signal_id===person.id), before = sends.length;
    assert.deepEqual([item?.can_answer??false,row.can_answer],[false,false]);
    assert.match(row.why_not,reason);
    if (item) assert.equal(item.why_not,row.why_not);
    const refused = await contact(person,saved);
    assert.equal(refused.code,'resource_unavailable');
    assert.equal(sends.length,before);
    return refused.meta['com.runeditrun/error'];
  }

  const [down,edited,replaced,wrong] = await Promise.all(['down','edited','replaced','wrong'].map(publish));
  const [first,second,refuser,gone,early,older,junk] = await Promise.all([asks(down,'first'),asks(down,'second'),asks(down,'refuser'),asks(down,'gone'),
    asks(edited,'early'),asks(replaced,'older'),asks(wrong,'junk')]);
  await answered(first);

  // Taken down: whoever asked is still answered. A refusal and an erased person still win.
  assert.equal((await withdraw(down)).stopAnswers,undefined,'a plain withdrawal reports no stop');
  assert.equal((await request('/p/down')).status,404);
  const unsent = await draft(refuser);
  await done('contacts.record_refusal',{email:refuser.email,source:'Phone',idempotency_key:key()},'records:write');
  await closed(refuser,/Do not contact/,unsent);
  await answered(second);
  assert.equal((await native('/api/v1/records/contact/'+gone.contactId,{confirmed:true},'DELETE')).status,200);
  assert.equal(await waiting(gone),undefined);

  // Edited, then published again: the page as it was is what this person saw.
  await owner('',{id:edited.formId,revision:edited.revision,...definition('Edited')});
  await answered(early);

  // The page at that address now asks for marketing instead. The older question gets its answer and nothing more.
  const marketing = await owner('',definition('Studio news','Send me studio news'));
  const next = await owner('/compile',{slug:replaced.slug,formId:marketing.id,revision:marketing.revision,reviewedHash:marketing.hash,...open});
  await owner('/publications/'+next.operationId+'/approve',{artifactHash:next.hash,formRevision:next.formRevision});
  await owner('/publications/'+next.operationId+'/publish',{});
  const reader = await asks({...next,slug:replaced.slug,formId:marketing.id,revision:marketing.revision},'reader',true);
  await closed(reader,/no record that the words/);
  const researched = await lead();
  assert.equal((await contact(researched,undefined,older.id)).code,'resource_unavailable','an enquiry never covers another person');
  await answered(older);

  // Taken down because it was abused, while an answer waits for approval: the approval sends nothing.
  await adopt(heldPolicy());
  const held = await contact(junk), before = sends.length;
  assert.ok(held.requestState,held.code);
  await owner('/publications/'+wrong.operationId+'/withdraw',{stopAnswers:true});
  const approval = '/agents/api/approvals/'+held.meta['com.runeditrun/approval'].id, {approval:{revision,summary_sha256}} = await (await native(approval)).json();
  await native(approval+'/approve',{revision,summary_sha256});
  assert.equal((await call('orbit.prospects.contact',held.input,'outreach:send',held.requestState)).data,undefined);
  assert.equal(sends.length,before);
  await adopt();
  assert.match((await closed(junk,/stopped when it was taken down/)).reason,/stopped when it was taken down/);

  // The same page published again takes new questions. What was stopped stays stopped.
  await release(wrong);
  const later = await asks(wrong,'later');
  await closed(junk,/stopped when it was taken down/);
  await withdraw(wrong);
  await answered(later);
  await closed(junk,/stopped when it was taken down/);
  console.log('PASS withdrawn, edited and replaced forms: each person answered once; stopped, refused, erased and marketing-only are not');
} finally { await worker.dispose(); }
