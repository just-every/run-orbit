// After build: pnpm exec tsx tests/agent-door/supply-reply-links.mjs
import assert from 'node:assert/strict';
import {formsWorker} from '../support/forms-worker.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {overlapProof} from './supply-reply-overlap.mjs';
import {supplyMail} from './supply-mail.mjs';
import {heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';

const provider = mailTransportKeys(), sends = [];
const worker = await formsWorker({parseKey: provider.bindings.SENDGRID_PARSE_PUBLIC_KEY,
  eventKey: provider.bindings.SENDGRID_WEBHOOK_PUBLIC_KEY, sends});
const {call, native} = worker;
const tool = 'orbit.prospects.list';
const scopes = 'prospects:read records:read drafts:read signals:read';
const now = () => new Date().toISOString();
const at = second => new Date(Date.UTC(2025, 10, 1, 0, 0, second)).toISOString();
const query = (start, end = 11, asOf = now()) => ({supplyFrom: at(start), supplyTo: at(end), supplyReach: {asOf}});
const detail = args => ({...args, limit: 1, supplyReach: {...args.supplyReach, includeReplies: true}});
function more(args, page) {
  return {...args, ...(page.nextLead ? {afterLead: page.nextLead} : {}), supplyReach: {...args.supplyReach,
    evidenceVersion: page.evidenceVersion, ...(page.nextReply ? {afterReply: page.nextReply} : {})}};
}
async function invalid(args) {
  const refused = await call(tool, args, scopes);
  assert.equal(refused.data, undefined);
  assert.equal(refused.code, 'invalid_arguments');
}
async function operator(path, body) {
  const result = await native('/api/v1/' + path, body);
  assert.ok(result.ok, path + ' HTTP ' + result.status);
  return result.json();
}
async function read(args, measure) {
  const result = await call(tool, args, scopes);
  assert.ok(result.data?.supply.reach, result.code);
  const facts = result.meta['com.runeditrun/decision'].classes.find(entry => entry.class === 'sensitive').facts;
  assert.equal(facts.kind, 'customer_correspondence');
  if (measure !== undefined) assert.equal(facts.measure, measure);
  assert.doesNotMatch(JSON.stringify(result.data), /@|Private|Confidential|subject|body|recipient|operatorId|providerId|eventId|references/i);
  return result.data.supply;
}

async function heldRead(args) {
  await worker.adopt(heldPolicy());
  const pending = await call(tool, args, scopes);
  assert.equal(pending.data, undefined);
  const path = '/agents/api/approvals/' + pending.meta['com.runeditrun/approval'].id;
  const {approval} = await (await native(path)).json();
  const decision = {revision: approval.revision, summary_sha256: approval.summary_sha256};
  assert.equal((await worker.agentPost(path + '/approve', decision)).status, 403);
  assert.equal((await native(path + '/approve', decision)).status, 200);
  return (scope = scopes, input = args) => call(tool, input, scope, pending.requestState);
}

// Older stores can retain more than one intake of a person and opportunity.
// Keep real message, receipt, sender and signal identities. Arrange independent
// clocks and repeat intake only while the disposable Worker is stopped.
async function history(db, lead, first, second) {
  const repeat = '01J00000000000000000000001';
  await db.batch([
    db.prepare('UPDATE signals SET received_at=?1,created_at=?1 WHERE id=?2').bind(at(1), lead.leadId),
    db.prepare('UPDATE signal_links SET linked_at=? WHERE signal_id=?').bind(at(1), lead.leadId),
    db.prepare(`INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,
      payload_hash,confidence,linking_basis,created_at,payload_json)
      SELECT ?1,source_id,?1,type,subject,occurred_at,?2,payload_hash,confidence,linking_basis,?2,
        json_set(payload_json,'$.source.name','Second') FROM signals WHERE id=?3`).bind(repeat, at(10), lead.leadId),
    db.prepare('INSERT INTO signal_links SELECT ?,record_type,record_id,linking_basis,? FROM signal_links WHERE signal_id=?')
      .bind(repeat, at(10), lead.leadId),
    db.prepare('UPDATE outbound_messages SET approved_at=?1,created_at=?1 WHERE id=?2').bind(at(2), first.id),
    db.prepare('UPDATE record_mail_outbound_messages SET approved_at=?1,created_at=?1 WHERE id=?2').bind(at(10), second.id),
    ...[[first, 3, 4], [second, 12, 13]].map(([m, occurred, recorded]) => db.prepare(`UPDATE timeline_entries
      SET occurred_at=?,recorded_at=? WHERE kind='message.accepted' AND json_extract(payload_json,'$.messageId')=?`)
      .bind(at(occurred), at(recorded), m.id)),
  ]);
  return repeat;
}

try {
  await worker.adopt();
  const add = await call('orbit.prospects.add', {
    idempotency_key: crypto.randomUUID(), source: {name: 'First', asOf: at(0)},
    leads: [{company: {name: 'Synthetic', domain: 'links.example.test'},
      person: {name: 'Reader', email: 'reader@links.example.test'}, fit: {value: 'fit', reason: 'Synthetic fit'}}],
  }, 'prospects:write');
  const [lead] = add.data.results;
  const {approve, report, reply} = supplyMail({worker, provider, sends, operator});
  const first = await approve(lead), second = await approve(lead, true);
  await report(first, at(6));
  await report(second, at(14));
  await reply({...first, reference: first.reference + ' ' + second.reference});
  let repeat;
  await worker.restart(async db => { repeat = await history(db, lead, first, second); });
  const cutoff = now();
  const whole = await read(query(1, 11, cutoff)), narrow = await read(query(10, 11, cutoff));
  console.log('Two referenced messages, same cutoff, intake from second 1 and 10',
    [whole, narrow].map(({reach}) => ({matched: reach.total.matchedReplies,
      ambiguous: reach.coverage.ambiguousReplies, complete: reach.coverage.complete})));
  for (const {reach} of [whole, narrow]) {
    assert.equal(reach.coverage.ambiguousReplies, 1);
    assert.equal(reach.coverage.complete, false);
    assert.equal(reach.total.matchedReplies, 0);
    assert.equal(reach.total.replied, 0);
  }
  assert.deepEqual(whole.reach.bySource[1], narrow.reach.bySource[0]);
  assert.equal(narrow.leads[0].leadId, repeat);
  assert.equal(narrow.leads[0].evidence.firstOutreach.messageId, second.id);
  assert.ok(!JSON.stringify(narrow).includes(first.id));
  const ambiguous = await read(detail(query(10, 11, cutoff)), 4);
  assert.deepEqual(ambiguous.replies, []);
  assert.equal(ambiguous.nextReply, null);

  // A retained same-sender reference with incomplete acceptance evidence
  // must not disappear and leave a seemingly unique match to the other mail.
  const priorReceipt = whole.leads.find(row => row.leadId === lead.leadId).evidence.firstOutreach;
  const changeReceipt = time => worker.restart(async db => {
    const result = await db.prepare("UPDATE timeline_entries SET recorded_at=? WHERE id=? AND kind='message.accepted' RETURNING recorded_at")
      .bind(time, priorReceipt.acceptanceEntryId).all();
    assert.deepEqual(result.results, [{recorded_at: time}]);
  });
  await changeReceipt('2099-01-01T00:00:00.000Z');
  const incomplete = await read(detail(query(10, 11, cutoff)), 4);
  assert.equal(incomplete.reach.total.matchedReplies, 0);
  assert.equal(incomplete.reach.coverage.ambiguousReplies, 1);
  assert.equal(incomplete.reach.coverage.unmatchedReplies, 0);
  assert.equal(incomplete.reach.total.replied, 0);
  assert.deepEqual(incomplete, ambiguous);
  assert.equal(incomplete.reach.coverage.complete, false);
  assert.deepEqual(incomplete.replies, []);
  assert.ok(!JSON.stringify(incomplete).includes(first.id));
  await changeReceipt(priorReceipt.acceptedAt);
  assert.deepEqual(await read(detail(query(10, 11, cutoff)), 4), ambiguous);
  await reply(first);
  await reply(first);
  const fixed = now();
  const early = detail(query(1, 10, fixed)), late = detail(query(10, 11, fixed));
  const page = await read(early, 6);
  assert.equal(page.reach.total.matchedReplies, 2);
  assert.equal(page.replies.length, 1);
  const [{leadId, ...witness}] = page.replies;
  assert.equal(leadId, lead.leadId);
  assert.deepEqual(witness, page.leads[0].evidence.firstReply);
  assert.equal(witness.messageId, first.id);
  assert.equal(witness.outreach.approvedAt, at(2));
  assert.equal(witness.outreach.acceptanceOccurredAt, at(3));
  assert.equal(witness.outreach.acceptedAt, at(4));
  assert.ok(witness.contactLinkedAt <= fixed && witness.opportunityLinkedAt <= fixed && witness.receiptRecordedAt <= fixed);
  assert.equal(page.nextReply, witness.signalId);
  const continuation = more(early, page);
  const before = await read(continuation, 6);
  assert.equal(before.nextReply, null);
  assert.equal(before.evidenceVersion, page.evidenceVersion);
  assert.equal(before.replies[0].messageId, first.id);
  const target = before.replies[0].signalId;
  assert.notEqual(target, witness.signalId);
  assert.deepEqual((await read(late, 6)).replies, []);
  await invalid({...continuation, supplyFrom: at(0)});
  await invalid({...continuation, supplyOpportunityId: lead.opportunityId});
  await invalid({...early, supplyReach: {...early.supplyReach, afterReply: witness.signalId}});
  await invalid({...early, supplyReach: {...continuation.supplyReach, afterReply: first.id}});
  const collect = await heldRead(continuation);
  for (const omit of scopes.split(' ')) {
    const denied = await collect(scopes.split(' ').filter(g => g !== omit).join(' '));
    assert.equal(denied.data, undefined);
    assert.equal(denied.code, 'insufficient_scope');
  }
  assert.equal((await collect(scopes, early)).data, undefined);
  assert.deepEqual((await collect()).data, {supply: before});
  assert.deepEqual((await collect()).data, {supply: before});

  // Another retained history differs only in the later signal's sole reference.
  await worker.restart(async db => {
    const changed = await db.prepare(`UPDATE signals SET payload_json=json_set(payload_json,'$.data.references',?)
      WHERE id=? AND instr(json_extract(payload_json,'$.data.references'),?)>0 RETURNING id`)
      .bind(second.reference, target, first.reference).all();
    assert.deepEqual(changed.results, [{id: target}]);
  });
  assert.equal((await collect()).data, undefined);
  await worker.adopt();
  await invalid(continuation);
  const fresh = await read(early, 6);
  assert.deepEqual(fresh.reach, page.reach);
  assert.deepEqual(fresh.leads, page.leads);
  assert.deepEqual(fresh.replies, page.replies);
  assert.notEqual(fresh.evidenceVersion, page.evidenceVersion);
  const after = await read(more(early, fresh), 6);
  assert.equal(after.replies[0].signalId, target);
  assert.equal(after.replies[0].messageId, second.id);
  assert.equal(after.replies[0].outreach.store, 'record');
  assert.equal(after.replies[0].outreach.approvedAt, at(10));
  assert.equal(after.replies[0].outreach.acceptanceOccurredAt, at(12));
  assert.equal(after.replies[0].outreach.acceptedAt, at(13));
  assert.deepEqual((await read({...early, limit: 50}, 6)).replies, [...fresh.replies, ...after.replies]);
  const later = await read(late, 6);
  assert.deepEqual(later.replies, [{...after.replies[0], leadId: repeat}]);
  assert.equal(later.reach.coverage.unmatchedReplies, 1);
  for (const id of [first.id, first.draftId, witness.signalId]) assert.ok(!JSON.stringify(later).includes(id));
  console.log('PASS changed second link at fixed totals and first witnesses, stale cursors and approved retries');

  // A properly linked and receipted signal still needs the approved sender.
  const sender = (db, email) => db.prepare(`UPDATE signals SET payload_json=json_set(payload_json,'$.email',?)
    WHERE id=?`).bind(email, target).run();
  await worker.restart(db => sender(db, 'different@links.example.test'));
  const wrong = await read(late, 6);
  assert.equal(wrong.reach.coverage.unmatchedReplies, 2);
  assert.equal(wrong.reach.total.matchedReplies, 0);
  assert.deepEqual(wrong.replies, []);
  assert.ok(!JSON.stringify(wrong).includes(target));

  const approval = async (db, time) => {
    const result = await db.prepare('UPDATE record_mail_outbound_messages SET approved_at=? WHERE id=?').bind(time, second.id).run();
    assert.equal(result.meta.changes, 1);
  };
  await worker.restart(async db => {
    await sender(db, second.email);
    await approval(db, at(9));
  });
  const prior = await read(late, 6);
  assert.equal(prior.reach.total.reached, 0);
  assert.equal(prior.reach.total.matchedReplies, 0);
  assert.equal(prior.reach.coverage.complete, false);
  assert.deepEqual(prior.replies, []);
  assert.equal((await read(early, 6)).reach.total.matchedReplies, 2);
  for (const id of [target, second.id, second.draftId]) assert.ok(!JSON.stringify(prior).includes(id));
  await worker.restart(async db => {
    await approval(db, at(10));
    const future = '2099-01-01T00:00:00.000Z';
    const changed = await db.prepare(`UPDATE signal_links SET linked_at=? WHERE signal_id=? AND record_type='opportunity'
      RETURNING signal_id,record_id,linked_at`).bind(future, target).all();
    assert.deepEqual(changed.results, [{signal_id: target, record_id: lead.opportunityId, linked_at: future}]);
  });
  const unlinked = await read(late, 5);
  assert.equal(unlinked.reach.total.reached, 1);
  assert.equal(unlinked.reach.total.matchedReplies, 0);
  assert.deepEqual(unlinked.replies, []);
  assert.ok(!JSON.stringify(unlinked).includes(target));
  console.log('PASS incomplete earlier history, sender and separate approval, recorded acceptance, reply and link clocks');
  await overlapProof({worker, operator, lead, repeat, second, match: after.replies[0], approve, report, reply,
    read, query, detail, more, invalid, heldRead, tool, scopes, at});
  assert.equal(sends.length, 4);
} finally {
  await worker.dispose();
}
