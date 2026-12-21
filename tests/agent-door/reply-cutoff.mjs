import {replyPages} from './reply-pages.mjs';
import assert from 'node:assert/strict';
import {heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';

const name = 'orbit.signals.read', scope = 'signals:read';
const deals = row => row.links.filter(l => l.record_type==='opportunity').map(l => l.record_id);

// Start with three real threaded replies. Model an incomplete retained
// store only after checking their original signed reads and cohort.
export async function incompleteReplies(worker,deal,person) {
  const {call} = worker;
  const list = await call('orbit.signals.list',{opportunity_id:deal},scope);
  const replies = list.data.signals.filter(s=>s.type==='email.replied');
  assert.equal(replies.length,3);
  const [missing,unclocked,delayed] = replies;
  const read = ({id,received_at},asOf=received_at) => call(name,{id,reply_opportunity_id:deal,asOf},scope);
  for (const row of replies) assert.equal((await read(row)).data.reply.body,'Confidential');
  await replyPages(worker,deal,person,replies);
  const later = new Date().toISOString();
  await worker.restart(async db=>{
    await db.prepare("UPDATE signals SET received_at='' WHERE id=?").bind(missing.id).run();
    await db.prepare("UPDATE signal_links SET linked_at='' WHERE signal_id=? AND record_type='contact'").bind(unclocked.id).run();
    const result = await db.prepare(`UPDATE mail_provider_events SET created_at=?
      WHERE payload_hash=(SELECT payload_hash FROM signals WHERE id=?)`).bind(later,delayed.id).run();
    assert.equal(result.meta.changes,1);
  });
  assert.equal((await read(missing)).code,'resource_unavailable');
  const incomplete = (await read(unclocked)).data;
  assert.equal(incomplete.links.some(l=>l.record_type==='contact'),false);
  assert.equal(incomplete.reply,null);
  assert.equal(incomplete.coverage.complete,false);
  const parent = (row,asOf=row.received_at) => call(name,{id:row.id,reply_opportunity_id:deal,
    reply_contact_id:person,asOf},'signals:read drafts:read');
  for (const row of [unclocked,delayed]) assert.deepEqual((await parent(row)).data.parent,{status:'unknown'});
  assert.notEqual((await parent(delayed,later)).data.parent.status,'unknown');
  const pending = (await read(delayed)).data;
  assert.equal(pending.replyReceipt,null);
  assert.equal(pending.reply,null);
  const backed = (await read(delayed,later)).data;
  assert.equal(backed.replyReceipt.recorded_at,later);
  assert.equal(backed.reply.body,'Confidential');
  console.log('PASS absent receipt and link clocks, independent delayed reply evidence');
}

export async function replyCutoff(worker, {receipt, message, sensitive, beforeReply, signal, body, stage}) {
  const {call, native} = worker;
  const asOf = signal.received_at, deal = sensitive.reply_opportunity_id;
  const args = {...sensitive, asOf}, read = changes => call(name, {...args,...changes}, scope);
  const mail = {opportunity_id:deal, contact_id:receipt.contact_id, message_id:message.id, asOf};
  const discover = async (opportunity_id=deal,through=asOf) =>
    (await call('orbit.signals.list',{opportunity_id,contact_id:receipt.contact_id,asOf:through},scope)).data.signals;
  const original = await discover();
  assert.deepEqual(original.map(row=>row.id),[signal.id]);
  const mailRead = () => call('orbit.drafts.read',mail,'drafts:read');
  assert.ok(signal.occurred_at <= beforeReply && beforeReply < asOf);
  for (const reply_opportunity_id of [undefined,deal]) {
    const early = await read({asOf:beforeReply,reply_opportunity_id});
    assert.equal(early.code,'resource_unavailable');
    assert.equal(early.data,undefined);
  }
  const metadata = await call(name,{id:signal.id,asOf},scope);
  assert.deepEqual(metadata.meta['com.runeditrun/decision'].classes.map(c=>c.facts),[{measure:1}]);
  assert.ok(!JSON.stringify(metadata).includes(body));
  const exact = await read();
  assert.deepEqual(exact.meta['com.runeditrun/decision'].classes.map(c=>c.facts),
    [{measure:1},{kind:'customer_correspondence',measure:1}]);
  assert.equal(exact.meta['com.runeditrun/untrusted'],true);
  assert.deepEqual(exact.data,{...metadata.data,reply:{body}});
  assert.deepEqual(exact.data.signal,{...signal,created_at:asOf});
  assert.deepEqual(exact.data.replyReceipt,{source:'sendgrid-replies',recorded_at:asOf});
  assert.deepEqual(deals(exact.data),[deal]);
  assert.equal(exact.data.links.find(l=>l.record_type==='contact').contactabilityNow,'contactable');
  assert.ok(exact.data.links.every(l=>l.linked_at===asOf));
  assert.equal(exact.data.coverage.complete,false);

  // The cohort already saw a later, backdated provider report. Its earlier
  // evidence must agree with the exact approval read after that report.
  const outbound = (await mailRead()).data.message;
  const parent = (through=asOf) => call(name,{...args,asOf:through,reply_contact_id:receipt.contact_id},
    'signals:read drafts:read');
  const evidence = (await parent()).data;
  assert.equal(evidence.parent.message_id,message.id);
  assert.equal(evidence.parent.revision,outbound.revision);
  assert.equal(outbound.store,'record');
  assert.equal(outbound.delivery,'unknown');
  assert.ok(outbound.acceptedAt && outbound.acceptedAt<asOf);
  assert.deepEqual(outbound.receipts.map(r=>r.kind),['message.accepted']);
  assert.ok(outbound.body);
  assert.equal('state' in outbound,false);
  assert.equal('provider_message_id' in outbound,false);
  await worker.adopt(undefined,{revoked:{agents:[],consents:['forms-consent']}});
  assert.equal((await read()).status,401);
  assert.equal((await parent()).status,401);
  assert.equal((await mailRead()).status,401);
  await worker.adopt();

  const saved = await native('/api/v1/records/opportunity',{title:'Separate workshop',stage_id:stage,value_cents:0,
    contact_ids:[receipt.contact_id],primary_contact_id:receipt.contact_id});
  assert.equal(saved.status,201);
  const {id:other} = await saved.json();
  const later = new Date().toISOString();
  assert.ok(later>asOf);
  // A retained second link has an independent clock. Arrange only the
  // legacy association while the disposable Worker is stopped.
  await worker.restart(async db=>{
    for (const id of [signal.id,receipt.signal_id]) {
      await db.prepare("INSERT INTO signal_links VALUES(?,'opportunity',?,'Additional deal',?)").bind(id,other,later).run();
    }
  });
  assert.deepEqual((await parent()).data,evidence);
  assert.deepEqual((await parent(later)).data.parent,{status:'unknown'});
  assert.deepEqual(await discover(),original);
  assert.deepEqual(await discover(other),[]);
  assert.equal((await discover(other,later))[0].ambiguousLinks,true);
  assert.deepEqual((await read()).data,exact.data);
  assert.equal((await read({reply_opportunity_id:other})).data.reply,null);
  for (const id of [signal.id,receipt.signal_id]) {
    assert.deepEqual(deals((await call(name,{id,asOf},scope)).data),[deal]);
    const ambiguous = (await read({id,asOf:later})).data;
    assert.deepEqual(deals(ambiguous),[deal,other].sort());
    assert.equal(ambiguous.links.find(l=>l.record_id===other).linked_at,later);
    assert.equal(ambiguous.reply,null);
  }
  assert.equal((await read({reply_opportunity_id:other,asOf:later})).data.reply,null);
  console.log('PASS late human reply, independent link clocks, exact historical body and later ambiguity');

  // Collect the same signed read after native approval. Even a post-cutoff
  // restriction on a later link must hide the whole signal on replay.
  await worker.adopt(heldPolicy());
  const heldParent = await parent();
  assert.equal(heldParent.data,undefined);
  assert.ok(heldParent.meta['com.runeditrun/approval'].id);
  const pending = await read();
  assert.equal(pending.data,undefined);
  const path = '/agents/api/approvals/'+pending.meta['com.runeditrun/approval'].id;
  const {approval} = await (await native(path)).json();
  const decision = {revision:approval.revision,summary_sha256:approval.summary_sha256};
  assert.equal((await worker.agentPost(path+'/approve',decision)).status,403);
  assert.equal((await native(path+'/approve',decision)).status,200);
  const collect = input => call(name,input,scope,pending.requestState);
  assert.equal((await collect({...args,asOf:later})).code,'invalid_arguments');
  assert.deepEqual((await collect(args)).data,exact.data);
  await worker.restart(async db=>{
    const changed = await db.prepare("UPDATE graph_records SET visibility='restricted' WHERE kind='opportunity' AND id=? RETURNING id")
      .bind(other).first('id');
    assert.equal(changed,other);
  });
  assert.equal((await collect(args)).code,'resource_unavailable');
  await worker.adopt();
  for (const input of [args,{id:receipt.signal_id,asOf},{id:signal.id,asOf}]) {
    const restricted = await call(name,input,scope);
    assert.equal(restricted.code,'resource_unavailable');
    assert.equal(restricted.data,undefined);
  }
  assert.equal((await parent()).code,'resource_unavailable');
  assert.deepEqual(await discover(),[]);
  assert.deepEqual((await mailRead()).data.message,outbound);
  console.log('PASS approval binds cutoff, replay rechecks current restrictions, revocation and independent mail');
}
