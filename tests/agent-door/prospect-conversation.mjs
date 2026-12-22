// Run against the emitted Worker with pnpm exec tsx tests/agent-door/prospect-conversation.mjs
import assert from 'node:assert/strict';
import {autonomousPolicy,heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {lab,name,scope,key,now,pending,checkCopy} from './conversation-lab.mjs';

const trial = await lab();
const {worker,sends,edge,lead,mail,draft,args,send,done,question} = trial;
const {adopt,call,native,restart} = worker;
const history = input => done('drafts.read',{opportunity_id:input.opportunity_id,
  contact_id:input.contact_id,message_id:input.id,asOf:now()},'drafts:read');
const receipt = async id => JSON.parse((await call('',{uri:'orbit://outreach/'+id},'drafts:read')).contents[0].text);

try {
  await adopt();
  const tool = (await worker.discover(scope)).find(t=>t.name===name);
  assert.ok(tool);
  assert.ok(tool.inputSchema.required.includes('reply_signal_id'));
  assert.equal(tool.inputSchema.properties.recipient_email,false);

  await trial.operator('settings/opt-out/one_to_one',{carries:true,removalAllowed:false});
  const person = await lead();
  const first = await mail.approve(person);
  const second = await draft(person);
  const input = args(person,first,second);
  assert.equal((await send(input,'outreach:send drafts:read drafts:write prospects:write')).status,403);
  assert.equal((await call('orbit.prospects.contact',{id:second.id,revision:second.revision,
    evidence_id:input.evidence_id,idempotency_key:key()},'outreach:send')).code,'resource_unavailable');
  assert.equal((await send({...input,recipient_email:'other@example.test'})).code,'invalid_arguments');
  for (const field of ['contact_id','opportunity_id','message_id','evidence_id','id','reply_signal_id']) {
    assert.equal((await send({...input,[field]:key(),idempotency_key:key()})).code,'resource_unavailable',field);
  }
  const blocked = autonomousPolicy();
  blocked.rules.push({id:'hold-outreach',class:'external',do:'blocked'});
  await adopt(blocked);
  assert.equal((await send(input)).code,'policy_blocked');
  await adopt(undefined,{paused:true});
  assert.equal((await send(input)).code,'agents_paused');
  await adopt();
  assert.equal(sends.length,1);

  // Lose the MCP response after the provider accepts. Preserve D1 across
  // an actual runtime teardown, then recover by replaying the same intent.
  const lost = await worker.sendCall(name,input,scope);
  assert.equal(lost.status,200);
  await lost.body.cancel();
  assert.equal(sends.length,2);
  checkCopy(sends[1],second,first.reference);
  await restart(async db=>{
    const message = await db.prepare('SELECT id,state,reference_ids,attempt_count FROM record_mail_outbound_messages WHERE draft_id=?')
      .bind(second.id).first();
    assert.equal(message.state,'accepted');
    assert.equal(message.reference_ids,first.reference);
    assert.equal(message.attempt_count,1);
    assert.equal(await db.prepare(`SELECT count(*) n FROM audit_entries WHERE action='message.accepted'
      AND json_extract(details_json,'$.messageId')=? AND json_extract(details_json,'$.preparedBy.agent.id')='forms-agent'`)
      .bind(message.id).first('n'),1);
  });
  const recovered = await send(input);
  const result = recovered.data;
  assert.equal(result?.state,'accepted',recovered.code);
  assert.equal(result.prior_message_id,first.id);
  const [classification] = recovered.meta['com.runeditrun/decision'].classes;
  assert.equal(classification.class,'external');
  assert.deepEqual(classification.facts,{measure:1,counterparty:'known'});
  assert.deepEqual((await send(input)).data,result);
  assert.equal((await send({...input,idempotency_key:key()})).code,'resource_unavailable');
  assert.equal((await send({...input,message_id:result.id})).code,'idempotency_conflict');
  const next = await draft(person);
  assert.equal((await send(args(person,result,next))).code,'resource_unavailable');
  assert.equal(sends.length,2);
  assert.equal((await receipt(result.id)).state,'accepted');
  const {message} = await history(result);
  assert.equal(message.body,second.body);
  assert.ok(message.acceptedAt);
  assert.equal(message.delivery,'unknown');
  const deal = await done('records.read',{kind:'opportunity',id:person.opportunityId},'records:read');
  assert.equal(deal.fields.lifecycle,'open');
  assert.equal(deal.fields.queue_state,'next');
  assert.equal(deal.fields.value_cents,null);
  const linked = {email:first.email,reference:sends[1].headers['Message-ID'],deliveryId:sends[1].custom_args.rer_delivery_id};
  await mail.report(linked,now());
  assert.equal((await receipt(result.id)).state,'delivered');
  assert.equal((await history(result)).message.delivery,'reported');
  const response = await question(person,linked);
  assert.ok(response);
  const replied = await done('records.read',{kind:'opportunity',id:person.opportunityId},'records:read');
  assert.equal(replied.fields.queue_state,'now');
  assert.equal(replied.fields.lifecycle,'open');
  assert.equal(replied.fields.value_cents,deal.fields.value_cents);
  assert.equal((await send(args(person,result,next,response))).code,'resource_unavailable');
  console.log('PASS separate grant, exact second touch, lost response, restart, replay, acceptance, delivery, response and unchanged deal value');

  // Reverse the store order. Only a fresh draft may answer the signed,
  // linked human question. The person approves on the native page.
  const answer = await draft(person,false);
  const reply = args(person,result,answer,response);
  assert.equal((await send({...reply,message_id:first.id,idempotency_key:key()})).code,'resource_unavailable');
  await adopt(heldPolicy());
  const approval = await pending(trial,reply);
  assert.ok(approval.items.includes('Subject: '+answer.subject));
  assert.ok(approval.items.includes('Body: '+answer.body));
  assert.deepEqual(approval.recipients,[answer.recipientEmail]);
  const sent = await approval.approve();
  assert.equal(sent.data?.state,'accepted',sent.data?.failure??sent.code);
  assert.equal(sent.data.reply_signal_id,response.id);
  assert.deepEqual((await send(reply)).data,sent.data);
  checkCopy(sends[2],answer,response.event);
  assert.equal(sends.length,3);
  await restart(async db=>{
    const audit = await db.prepare(`SELECT details_json FROM audit_entries WHERE action='message.accepted'
      AND json_extract(details_json,'$.messageId')=?`).bind(sent.data.id).first('details_json');
    const {preparedBy,approvers} = JSON.parse(audit);
    assert.equal(preparedBy.agent.id,'forms-agent');
    assert.equal(approvers[0].id,answer.authorId);
    // Each direct submission kept its exact wire Reply-To in its own store, across both stores, through restart.
    const stores = new Set();
    for (const wire of sends) {
      const routes = (await db.prepare(`SELECT 'opportunity' AS store,r.reply_to FROM outbound_return_routes r
        JOIN outbound_messages m ON m.id=r.outbound_id WHERE m.message_id=?1 AND r.message_id=?1
        UNION ALL SELECT 'record',r.reply_to FROM record_mail_outbound_return_routes r
        JOIN record_mail_outbound_messages m ON m.id=r.outbound_id WHERE m.message_id=?1 AND r.message_id=?1`)
        .bind(wire.headers['Message-ID']).all()).results;
      assert.deepEqual(routes.map(row=>row.reply_to),[wire.reply_to.email]);
      stores.add(routes[0].store);
    }
    assert.deepEqual([...stores].sort(),['opportunity','record']);
  });
  assert.deepEqual((await send(reply)).data,sent.data);
  assert.equal(sends.length,3);
  console.log('PASS exact approved reply across stores, native attribution and retained receipt');

  await adopt();
  for (const [status,state] of [[429,'failed'],[503,'delivery-unknown']]) {
    const buyer = await lead(), start = await mail.approve(buyer,true);
    const attempt = args(buyer,start,await draft(buyer,false));
    const before = sends.length;
    edge.respond = async()=>new Response(null,{status});
    const submitted = await send(attempt);
    delete edge.respond;
    assert.equal(submitted.data?.state,state,submitted.code);
    await restart(async db=>{
      const row = await db.prepare('SELECT state,attempt_count,scheduled_at FROM outbound_messages WHERE id=?')
        .bind(submitted.data.id).first();
      assert.deepEqual(row,{state,attempt_count:1,scheduled_at:null});
    });
    assert.deepEqual((await send(attempt)).data,submitted.data);
    assert.equal((await send(args(buyer,start,await draft(buyer)))).code,'resource_unavailable');
    assert.equal((await receipt(submitted.data.id)).state,state);
    assert.equal(sends.length,before+1);
    console.log('PASS provider',status,state,'without automatic repetition');
  }

  // Race the signed action with the operator's exact same approval.
  const buyer = await lead(), start = await mail.approve(buyer);
  const race = args(buyer,start,await draft(buyer));
  const before = sends.length;
  const [agent,human] = await Promise.all([send(race),native('/api/v1/workbench/drafts/'+race.id+'/approve',{revision:race.revision})]);
  assert.equal(Number(agent.data?.state==='accepted')+Number(human.status===200),1);
  assert.equal(sends.length,before+1);
  await worker.stop();
  assert.equal((await send(race)).status,401);
  assert.equal((await send(input)).status,401);
  assert.equal(sends.length,before+1);
  console.log('PASS simultaneous operator action and Business Stop');
} finally { await worker.dispose(); }
