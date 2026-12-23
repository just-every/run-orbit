// An agent answers a customer from one read of the draft, before and after the deal is won.
// After the Orbit build: pnpm exec tsx tests/agent-door/whole-thread.mjs
import assert from 'node:assert/strict';
import {heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {inbound} from './form-reply.mjs';
import {answerScope,key,lab,pending} from './conversation-lab.mjs';

const {worker,provider,mail,sends,lead,draft,done,operator,send} = await lab();
const reading = 'drafts:read signals:read';
const read = (saved,grant = reading) => worker.call('orbit.drafts.read',{id:saved.id,thread:true},grant);
const refusal = async (tool,args,scope) => {
  const {result} = await (await worker.sendCall('orbit.'+tool,args,scope)).json();
  assert.ok(result.isError,tool+' was accepted');
  return result.content[0].text;
};

try {
  await worker.adopt();
  const person = await lead(), first = await mail.approve(person);
  /** The customer answers the last letter they got. */
  const asks = async text => {
    const post = await inbound(worker,provider,first.email,sends.at(-1).headers['Message-ID'],'<'+key()+'@customer.example.test>',text);
    assert.equal((await post()).status,200);
  };

  const early = await draft(person);
  const quiet = (await read(early)).data;
  assert.equal(quiet.answer,null);
  assert.deepEqual(quiet.thread.messages.map(m=>m.id),[first.id]);
  assert.deepEqual(quiet.thread.replies,[]);

  await asks('Which dates do you have in May?');
  const saved = await draft(person), {data:open} = await read(saved);
  assert.deepEqual(open.draft,saved);
  assert.deepEqual(open.thread.replies.map(r=>r.body),['Which dates do you have in May?']);
  // Their letters need the grant to read them, and the draft alone hands out no digest.
  assert.equal((await read(saved,'drafts:read')).code,'insufficient_scope');
  assert.deepEqual(Object.keys((await done('drafts.read',{id:saved.id},'drafts:read'))),['draft']);

  // The digest is good for the letters and the draft it was read with, and for nothing later.
  await asks('And in June?');
  assert.equal((await send({...open.answer,idempotency_key:key()},answerScope)).code,'resource_unavailable');
  const current = await draft(person), stale = (await read(current)).data;
  await done('drafts.update',{id:current.id,recipient_email:first.email,subject:'Dates',body:'The 12th of May and the 9th of June.',
    expected_revision:current.revision,idempotency_key:key()},'drafts:write');
  assert.ok((await send({...stale.answer,idempotency_key:key()},answerScope)).code);
  const {data:both} = await read(current);
  assert.deepEqual(both.thread.replies.map(r=>r.body),['And in June?','Which dates do you have in May?']);
  const answered = await send({...both.answer,idempotency_key:key()},answerScope);
  assert.equal(answered.data?.state,'accepted',answered.code);
  assert.equal(sends.at(-1).content[0].value,'The 12th of May and the 9th of June.');
  console.log('PASS one read answers both letters, and an older read answers nothing');

  // Won. The next letter names no deal, and the customer answers that one.
  const {ref} = await done('records.read',{kind:'opportunity',id:person.opportunityId},'records:read');
  await done('opp.lifecycle',{id:ref.id,state:'won',reason:'Said yes',expected_revision:ref.revision,idempotency_key:key()},'records:write');
  const thanks = await draft(person), pair = {opportunity_id:person.opportunityId,contact_id:person.contactId};
  const next = {id:thanks.id,revision:thanks.revision,...pair,message_id:answered.data.id,evidence_id:null,reply_signal_id:null};
  const later = await send({...next,idempotency_key:key()},answerScope);
  assert.equal(later.data?.state,'accepted',later.code);
  const byDeal = (await done('drafts.read',pair,'drafts:read')).messages.map(m=>m.id);
  assert.ok(!byDeal.includes(later.data.id));
  await asks('Could you also come to Leeds?');
  const leeds = await draft(person);
  // The deal shows an older letter as the latest. The refusal names the one that is.
  const {data:won} = await read(leeds);
  assert.ok((await refusal('prospects.continue',{...won.answer,message_id:answered.data.id,idempotency_key:key()},answerScope)).includes(later.data.id));
  assert.deepEqual(won.thread.messages.map(m=>m.id),[later.data.id,answered.data.id,first.id]);
  assert.equal(won.thread.replies.length,3);

  // Where a person approves sending, they see the digest the read gave.
  await worker.adopt(heldPolicy());
  const sent = await (await pending({worker,send,sends},{...won.answer,idempotency_key:key()})).approve();
  assert.equal(sent.data?.state,'accepted',sent.code);
  await worker.adopt();
  console.log('PASS a client on a won deal, with a letter that names no deal');

  // Part of the thread on a deal the agent may no longer see: none of it, and no digest.
  const {fields} = await done('records.read',{kind:'opportunity',id:person.opportunityId},'records:read');
  const {id:otherDeal} = await operator('records/opportunity',{title:'Second project',company_id:person.companyId,
    owner_id:leeds.authorId,stage_id:fields.stage_id,value_cents:0,contact_ids:[person.contactId],primary_contact_id:person.contactId});
  const elsewhere = await draft({...person,opportunityId:otherDeal});
  assert.equal((await read(elsewhere)).data.thread.messages.length,4);
  await worker.restart(async db => {
    await db.prepare("UPDATE graph_records SET visibility='restricted' WHERE kind='opportunity' AND id=?").bind(person.opportunityId).run();
  });
  const hidden = await read(elsewhere);
  assert.deepEqual([hidden.data,hidden.code],[undefined,'resource_unavailable']);
  await worker.restart(async db => {
    await db.prepare("UPDATE graph_records SET visibility='workspace' WHERE kind='opportunity' AND id=?").bind(person.opportunityId).run();
  });
  console.log('PASS a letter the agent may not see withholds the whole thread');

  await done('contacts.record_refusal',{email:first.email,source:'reply email',idempotency_key:key()},'records:write');
  assert.match(await refusal('drafts.read',{id:leeds.id,thread:true},reading),/not to be contacted/);
  console.log('PASS nothing to answer once they asked to be left alone');
} finally { await worker.dispose(); }
