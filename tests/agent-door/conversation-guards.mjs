// Run after build with pnpm exec tsx tests/agent-door/conversation-guards.mjs
import assert from 'node:assert/strict';
import {autonomousPolicy,heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {lab,key,now,pending,checkCopy} from './conversation-lab.mjs';

const trial = await lab();
const {worker,sends,edge,lead,mail,draft,args,send,done,question,operator} = trial;
const {native,adopt} = worker;

async function prepare(record = false) {
  const person = await lead();
  const first = await mail.approve(person,record);
  const saved = await draft(person,!record);
  return {person,first,saved,input:args(person,first,saved)};
}

async function refuses(input) {
  const before = sends.length;
  assert.equal((await send({...input,idempotency_key:key()})).code,'resource_unavailable');
  assert.equal(sends.length,before);
}

async function changeWhileHeld(change) {
  await adopt();
  const prepared = await prepare();
  await adopt(heldPolicy());
  const review = await pending(trial,prepared.input);
  const before = sends.length;
  await change(prepared);
  const result = await review.approve();
  assert.equal(result.data,undefined);
  assert.ok(result.code);
  assert.equal(sends.length,before);
  await adopt();
  await refuses(prepared.input);
}

try {
  await changeWhileHeld(async ({saved})=>{
    const {revision,recipientEmail,subject,id} = saved;
    const updated = await native('/api/v1/drafts/'+id,{revision,subject,recipientEmail,body:'A different message.'},'PUT');
    assert.equal(updated.status,200);
    assert.equal((await updated.json()).draft.revision,revision+1);
  });
  let redirected;
  await changeWhileHeld(async ({saved,input})=>{
    const {revision,subject,body,id} = saved;
    const updated = await native('/api/v1/drafts/'+id,{revision,subject,body,recipientEmail:'other@directory.example.test'},'PUT');
    assert.equal(updated.status,200);
    redirected = {...input,revision:(await updated.json()).draft.revision};
    assert.equal(redirected.revision,revision+1);
  });
  await refuses(redirected);
  await changeWhileHeld(async ({person})=>{
    assert.equal((await native('/api/v1/records/contact/'+person.contactId,
      {base:{contactability:'contactable'},changes:{contactability:'do_not_contact'}},'PATCH')).status,200);
  });
  await changeWhileHeld(async ({person,saved})=>{
    assert.equal((await native('/api/v1/records/opportunity/'+person.opportunityId,
      {base:{owner_id:saved.authorId},changes:{owner_id:null}},'PATCH')).status,200);
  });
  await changeWhileHeld(async ({person,first})=>mail.report(first,now(),'unsubscribe'));
  await changeWhileHeld(async ({person,first})=>mail.report(first,now(),'bounce'));
  await changeWhileHeld(async ({person,input})=>{
    const selection = (await done('prospects.list',{},'prospects:read')).items.find(item=>item.company.id===person.companyId);
    await done('prospects.withdraw_claim',{companyId:person.companyId,claimId:input.evidence_id,
      expectedRevision:selection.revision,idempotency_key:key()},'prospects:write');
  });
  console.log('PASS pending changes to copy, recipient, contact permission, ownership, unsubscribe, bounce and eligibility');

  const {person,first,input} = await prepare(true);
  const inbound = await question(person,first);
  assert.ok(inbound);
  await refuses(input);
  const fresh = args(person,first,await draft(person,false),inbound);
  await adopt(heldPolicy());
  const hold = await pending(trial,fresh);
  const before = sends.length;
  const stop = await question(person,first,'No thanks. Can you stop emailing me?');
  assert.ok(stop);
  assert.equal((await hold.approve()).data,undefined);
  await adopt();
  await refuses(fresh);
  await refuses(args(person,first,await draft(person),stop));
  assert.equal(sends.length,before);

  // Two verified questions on one native opportunity message. Use the
  // newest signal and a new record draft, never the older text or identity.
  const changed = await prepare();
  const previous = await question(changed.person,changed.first);
  assert.ok(previous);
  const stale = args(changed.person,changed.first,await draft(changed.person),previous);
  const latest = await question(changed.person,changed.first,'When is the workshop?');
  assert.ok(latest);
  await refuses(stale);
  const current = await draft(changed.person);
  await refuses(args(changed.person,changed.first,current,previous));
  const review = autonomousPolicy();
  review.rules = [{id:'review-replies',class:'external',do:'review'}];
  review.reviewers = ['sponsor'];
  await adopt(review);
  const resubmitted = await send(args(changed.person,changed.first,current,latest));
  assert.equal(resubmitted.data?.state,'accepted',resubmitted.data?.failure??resubmitted.code);
  assert.ok(resubmitted.meta['com.runeditrun/review'].id);
  assert.equal(sends.at(-1).headers['In-Reply-To'],latest.event);
  await adopt();

  const refusal = await prepare();
  const negative = await question(refusal.person,refusal.first,'Could you please remove me from your list?');
  assert.ok(negative);
  await refuses(args(refusal.person,refusal.first,await draft(refusal.person),negative));
  const unlinked = await prepare();
  assert.equal(await question(unlinked.person,{...unlinked.first,reference:'<unknown@thread.example.test>'}),null);
  await refuses(unlinked.input);
  const booked = await prepare();
  await operator('workbench/opportunities/'+booked.person.opportunityId+'/events',{
    type:'meeting.booked',contactId:booked.person.contactId,occurredAt:now(),eventId:key(),subject:'Workshop meeting'});
  await refuses(args(booked.person,booked.first,await draft(booked.person)));
  const manual = await prepare();
  const event = await operator('workbench/opportunities/'+manual.person.opportunityId+'/events',{
    type:'email.replied',contactId:manual.person.contactId,occurredAt:now(),eventId:key(),subject:'Could you send details?'});
  await refuses(args(manual.person,manual.first,await draft(manual.person),event));
  const afterManual = await question(manual.person,manual.first,'¿Cuánto cuesta?');
  assert.ok(afterManual);
  await refuses(args(manual.person,manual.first,await draft(manual.person),afterManual));
  const ambiguous = await prepare();
  const other = await mail.approve(ambiguous.person,true);
  const mixed = await question(ambiguous.person,{...other,reference:other.reference+' '+ambiguous.first.reference});
  assert.ok(mixed);
  await refuses(args(ambiguous.person,other,await draft(ambiguous.person),mixed));
  const automatic = await prepare();
  assert.equal(await question(automatic.person,automatic.first,'Could you send details?',['Auto-Submitted: auto-replied']),null);
  const signals = await done('signals.list',{opportunity_id:automatic.person.opportunityId},'signals:read');
  await refuses(automatic.input);
  await refuses({...automatic.input,reply_signal_id:signals.signals.find(s=>s.type.endsWith('email.auto_replied')).id});
  console.log('PASS newest question under review policy, refusals, unlinked reply, booking, manual report, ambiguous references and automatic mail');

  // One continuous thread, first on opportunity mail, then on record mail.
  // Read every incoming and accepted message through the signed door.
  const reader = await lead();
  let prior = await mail.approve(reader);
  for (let index=0;index<11;index++) {
    assert.ok(await question(reader,prior,'Gracias por la información. Dato '+index+'.'));
  }
  for (const [request,subject,body] of [
    ['Can you share pricing and availability?','Pricing and availability','The sample workshop costs $20 and runs on Tuesdays.'],
    ['Do you have an annual plan?','Annual plan','The sample plan is monthly only.'],
    ['¿Cuánto cuesta?','Precio','El plan de ejemplo cuesta 20 dólares al mes.'],
  ]) {
    const response = await question(reader,prior,request);
    assert.ok(response);
    const {id} = await done('drafts.create',{kind:'opportunity',id:reader.opportunityId,
      contact_id:reader.contactId,subject,body,idempotency_key:key()},'drafts:write');
    const saved = await trial.readDraft(id);
    const input = args(reader,prior,saved,response);
    const before = sends.length;
    const {clear_request_sha256,...legacy} = input;
    await refuses(legacy);
    assert.equal((await send({...legacy,confirmed:true,clear_request:true})).code,'resource_unavailable');
    for (const grant of ['outreach:continue','outreach:continue signals:read drafts:read',
      'outreach:continue outreach:answer signals:read','outreach:continue outreach:answer drafts:read']) {
      assert.equal((await send({...input,idempotency_key:key()},grant)).code,'insufficient_scope');
    }
    assert.equal((await send({...input,idempotency_key:key()},'signals:read drafts:read outreach:send')).status,403);
    await refuses({...input,clear_request_sha256:'0'.repeat(64)});
    await refuses(args(reader,prior,saved,{...response,replies:response.replies.slice(0,10)}));
    await refuses(args(reader,prior,{...saved,body:'Different answer'},response));
    await refuses(args(reader,prior,saved,{...response,messages:[[prior.id,'Other','Other']]}));
    assert.equal(sends.length,before);
    const sent = await send({...input,idempotency_key:key()});
    assert.equal(sent.data?.state,'accepted',sent.code);
    assert.equal(sends.length,before+1);
    checkCopy(sends.at(-1),saved,response.event,false);
    prior = {id:sent.data.id,email:prior.email,reference:sends.at(-1).headers['Message-ID']};
  }
  console.log('PASS three clear requests in a long cross-store thread, exact review, separate scopes and buyer-language answer');

  for (const text of ['No thanks.', 'Can you share pricing? Please stop emailing me.']) {
    const buyer = await lead(), start = await mail.approve(buyer,true);
    const declined = await question(buyer,start,text);
    assert.ok(declined);
    await refuses(args(buyer,start,await draft(buyer),declined));
    const later = await question(buyer,start,'Do you have an annual plan?');
    await refuses(args(buyer,start,await draft(buyer),later));
  }
  console.log('PASS negative and mixed requests block even a matching digest and a later question');

  for (const reason of ['conflict','unsubscribe','bounce']) {
    const buyer = await lead(), start = await mail.approve(buyer,reason==='unsubscribe');
    const request = await question(buyer,start,'¿Cuánto cuesta?');
    assert.ok(request);
    const input = args(buyer,start,await draft(buyer),request);
    await adopt(heldPolicy());
    const held = await pending(trial,input), before = sends.length;
    const beforeEvent = now();
    if (reason==='conflict') await request.conflict();
    else await mail.report(start,now(),reason);
    const resumed = await held.approve();
    assert.equal(resumed.data,undefined);
    assert.ok(resumed.code);
    assert.equal(sends.length,before);
    await adopt();
    if (reason==='conflict') {
      const read = asOf => done('signals.read',{id:request.id,reply_opportunity_id:buyer.opportunityId,asOf},'signals:read');
      assert.equal((await read(beforeEvent)).reply.body,'¿Cuánto cuesta?');
      const parent = asOf => done('signals.read',{id:request.id,reply_opportunity_id:buyer.opportunityId,
        reply_contact_id:buyer.contactId,asOf},'signals:read drafts:read');
      assert.equal((await parent(beforeEvent)).parent.message_id,start.id);
      assert.deepEqual((await parent(now())).parent,{status:'unknown'});
      const disputed = await read(now());
      assert.equal(disputed.replyReceipt,null);
      assert.equal(disputed.reply,null);
    }
    await refuses(input);
  }
  console.log('PASS conflicting signed receipt, unsubscribe and bounce while a reviewed answer waits');

  const competing = await prepare();
  const {contactId,companyId,opportunityId} = competing.person;
  const {fields} = await done('records.read',{kind:'opportunity',id:opportunityId},'records:read');
  const {id:otherDeal} = await operator('records/opportunity',{title:'Second project',company_id:companyId,
    owner_id:competing.saved.authorId,stage_id:fields.stage_id,value_cents:0,contact_ids:[contactId],primary_contact_id:contactId});
  const sameContact = {...competing.person,opportunityId:otherDeal};
  const scheduled = await mail.draft(sameContact,false);
  await refuses(args(sameContact,competing.first,await trial.readDraft(scheduled.id)));
  const scheduledAt = new Date(Date.now()+86400000).toISOString();
  const held = await operator(scheduled.path+'/approve',{revision:1,scheduledAt});
  assert.equal(held.state,'scheduled');
  await refuses(competing.input);
  const hand = await prepare(true);
  const marked = await mail.draft(hand.person,true);
  await operator(marked.path+'/sent-by-hand',{});
  await refuses(hand.input);

  // Waiting for a person gives the agent no reservation on the recipient.
  const humanFirst = await prepare();
  await adopt(heldPolicy());
  const waiting = await pending(trial,humanFirst.input);
  await mail.approve(humanFirst.person);
  const afterHuman = sends.length;
  assert.equal((await waiting.approve()).code,'resource_unavailable');
  assert.equal(sends.length,afterHuman);
  await adopt();

  // Hold only the network response. A second agent action and the native
  // operator see the same in-flight submission, even across stores.
  const racing = await prepare();
  const human = await mail.draft(racing.person,false);
  const started = Promise.withResolvers(), release = Promise.withResolvers();
  edge.respond = async()=>{
    started.resolve();
    await release.promise;
    return new Response(null,{status:202});
  };
  const count = sends.length;
  const live = send(racing.input);
  try {
    await Promise.race([started.promise,live.then(r=>assert.fail(r.code??'missing mail request'))]);
    assert.equal((await native('/api/v1/'+human.path+'/approve',{revision:1})).status,409);
    await refuses(args(racing.person,racing.first,await trial.readDraft(human.id)));
  } finally { release.resolve(); }
  assert.equal((await live).data.state,'accepted');
  delete edge.respond;
  assert.equal(sends.length,count+1);
  console.log('PASS different deal for same contact, scheduled and by-hand work, in-flight competition across stores');

  const revoked = await prepare();
  await adopt(heldPolicy());
  const pendingSend = await pending(trial,revoked.input);
  const seen = sends.length;
  await adopt(heldPolicy(),{revoked:{agents:[],consents:['forms-consent']}});
  assert.equal((await pendingSend.markApproved()).status,409);
  assert.equal((await send(revoked.input)).status,401);
  assert.equal(sends.length,seen);
  console.log('PASS consent revoked while waiting for approval');
} finally { await worker.dispose(); }

const closed = await lab(false);
try {
  await closed.worker.adopt();
  const person = await closed.lead(), first = await closed.mail.approve(person);
  const saved = await closed.draft(person);
  const input = closed.args(person,first,saved);
  assert.equal((await closed.send(input)).code,'outside_sending_hours');
  const preview = await closed.operator('workbench/drafts/'+saved.id+'/approval-preview');
  assert.equal(preview.quietHours,true);
  assert.equal((await closed.send({...input,quietHoursConfirmation:preview.localTime})).code,'outside_sending_hours');
  assert.equal(closed.sends.length,1);
  console.log('PASS quiet hours require the native human confirmation path');
} finally { await closed.worker.dispose(); }
