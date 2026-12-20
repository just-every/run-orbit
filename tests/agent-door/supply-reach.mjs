// After build: pnpm exec tsx tests/agent-door/supply-reach.mjs
import assert from 'node:assert/strict';
import {formsWorker} from '../support/forms-worker.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {supplyMail} from './supply-mail.mjs';
import {accessProof} from './supply-reach-access.mjs';
import {retainedProof, capacityProof} from './supply-retained.mjs';

const provider = mailTransportKeys(), sends = [];
const worker = await formsWorker({parseKey: provider.bindings.SENDGRID_PARSE_PUBLIC_KEY,
  eventKey: provider.bindings.SENDGRID_WEBHOOK_PUBLIC_KEY, sends});
const {call, native} = worker;
const now = () => new Date().toISOString();
const tool = 'orbit.prospects.list';
const scopes = 'prospects:read records:read drafts:read signals:read';
async function operator(path, body) {
  const result = await native('/api/v1/' + path, body);
  assert.ok(result.ok, path + ' HTTP ' + result.status);
  return result.json();
}
async function add(name, leads) {
  const args = {idempotency_key: crypto.randomUUID(), source: {name, asOf: now()},
    leads: leads.map(id => ({company: {name: 'Synthetic ' + id, domain: id + '.example.test'},
      ...(id === 'unknown' ? {} : {person: {name: id, email: 'reader@' + id + '.example.test'}}),
      fit: {value: 'fit', reason: 'Synthetic fit'}}))};
  const result = await call('orbit.prospects.add', args, 'prospects:write');
  assert.equal(result.data?.counts.added, leads.length);
  const replay = await call('orbit.prospects.add', args, 'prospects:write');
  assert.deepEqual(replay.data, result.data);
  return result.data.results;
}

async function read(args, units) {
  const response = await call(tool, args, scopes);
  assert.ok(response.data, response.code);
  assert.ok(response.data.supply.reach, 'Missing verified supply comparison');
  const decision = response.meta['com.runeditrun/decision'];
  assert.deepEqual(decision.classes.find(item => item.class === 'sensitive').facts,
    {kind: 'customer_correspondence', measure: units});
  assert.doesNotMatch(JSON.stringify(response.data), /Private|Confidential|@|emailPermission|contactability|recipient|subject|body/i);
  return response.data.supply;
}

try {
  await worker.adopt();
  const supplyFrom = now();
  const [a, missing] = await add('Directory', ['alpha', 'unknown']);
  const [c] = await add('Workshop', ['gamma']);
  const supplyTo = now();
  const query = (asOf = now()) => ({supplyFrom, supplyTo, supplyReach: {asOf}, limit: 1});
  const legacy = async () => (await call(tool, {supplyFrom, supplyTo, includeLeads: true}, 'prospects:read')).data.supply;
  const manual = await operator('workbench/opportunities/' + a.opportunityId + '/events', {
    type: 'email.replied', contactId: a.contactId, occurredAt: now(), eventId: crypto.randomUUID(), subject: 'Private inbound',
  });
  const initial = await legacy();
  assert.equal(initial.leads.find(row => row.leadId === a.leadId).replySignalId, manual.id);
  assert.equal(initial.total.replied, 1);
  assert.equal(initial.total.contacted, 0);
  console.log('Legacy supply before outreach', initial.total);
  const before = query();
  const baseline = await read(before, 4);
  assert.deepEqual(baseline.reach.total, {leads: 3, opportunities: 2, reached: 0, delivered: 0, replied: 0, matchedReplies: 0});
  assert.equal(baseline.reach.coverage.operatorReports, 1);
  assert.equal(baseline.reach.coverage.missing_contact, 1);
  assert.equal(baseline.reach.coverage.complete, false);
  console.log('Verified comparison before outreach', baseline.reach.total);

  const {draft, approve, reply, report} = supplyMail({worker, provider, sends, operator});
  const hand = await draft(a);
  assert.equal((await native('/api/v1/' + hand.path + '/sent-by-hand', {})).status, 200);
  assert.equal(sends.length, 0);
  const {id: other} = await operator('records/contact', {
    company_id: a.companyId, name: 'Another', email: 'other@alpha.example.test',
  });
  const edit = await call('orbit.records.update', {kind: 'opportunity', id: a.opportunityId,
    fields: {contact_ids: [a.contactId, other], primary_contact_id: a.contactId},
    idempotency_key: crypto.randomUUID()}, 'records:write');
  assert.equal(edit.data.id, a.opportunityId);
  const unrelated = await approve({...a, contactId: other});
  await reply(unrelated);
  await report(unrelated, now());
  assert.deepEqual((await read(query(), 4)).reach.total, baseline.reach.total);
  const first = await approve(a), second = await approve(a, true);
  const accepted = await read(query(), 6);
  assert.deepEqual(accepted.reach.total, {...baseline.reach.total, reached: 1});
  assert.equal(accepted.reach.coverage.deliveryUnknown, 2);
  const outbound = accepted.leads[0].evidence.firstOutreach;
  assert.equal(outbound.messageId, first.id);
  assert.equal(outbound.draftId, first.draftId);
  assert.equal(outbound.revision, first.revision);
  assert.equal(outbound.store, 'opportunity');
  assert.equal(outbound.delivery, 'unknown');
  assert.ok(outbound.acceptedAt > accepted.leads[0].addedAt);
  await reply({...first, email: unrelated.email});
  await reply(first, ['Auto-Submitted: auto-replied']);
  await reply({...first, reference: first.reference + ' ' + second.reference});
  const ambiguous = await read(query(), 7);
  assert.equal(ambiguous.reach.coverage.ambiguousReplies, 1);
  assert.equal(ambiguous.reach.total.replied, 0);
  await reply(second);
  await reply(first);
  const answeredAt = query();
  const answered = await read(answeredAt, 9);
  assert.deepEqual(answered.reach.total, {...accepted.reach.total, replied: 1, matchedReplies: 2});
  const {firstReply} = answered.leads[0].evidence;
  const atReply = await read(query(firstReply.receivedAt), 8);
  assert.deepEqual(atReply.reach.total, {...accepted.reach.total, replied: 1, matchedReplies: 1});
  assert.deepEqual(atReply.leads[0].evidence.firstReply, firstReply);
  assert.equal(firstReply.messageId, second.id);
  assert.equal(firstReply.outreach.store, 'record');
  assert.ok(firstReply.receivedAt > firstReply.outreach.acceptedAt);
  const signal = (await call('orbit.signals.read', {id: firstReply.signalId}, 'signals:read')).data.signal;
  assert.equal(signal.received_at, firstReply.receivedAt);
  assert.equal(signal.occurred_at, firstReply.occurredAt);

  // Two distinct reports and their exact retries arrive after the observation.
  await report(second, outbound.acceptedAt);
  await report(second, outbound.acceptedAt);
  assert.deepEqual(await read(answeredAt, 9), answered);
  assert.deepEqual(await read(before, 4), baseline);
  const later = await approve(c, true);
  const fixed = query();
  const witness = async () => (await call('orbit.operations.read', {}, 'operations:read')).data;
  const prior = await witness();
  assert.ok(prior);
  const page = await read(fixed, 10);
  const next = await read({...fixed, afterLead: page.nextLead}, 10);
  const last = await read({...fixed, afterLead: next.nextLead}, 10);
  assert.deepEqual([page.nextLead, next.nextLead, last.nextLead], [a.leadId, missing.leadId, null]);
  assert.deepEqual([page, next, last].map(p => p.leads[0].leadId), [a.leadId, missing.leadId, c.leadId]);
  const interval = await read({...fixed, supplyFrom: page.leads[0].addedAt, supplyTo: last.leads[0].addedAt}, 8);
  assert.deepEqual(interval.reach.bySource, [page.reach.bySource[0]]);
  assert.deepEqual(interval.reach.total, page.reach.bySource[0].total);
  assert.equal(next.leads[0].evidence, null);
  assert.equal(last.leads[0].evidence.firstOutreach.messageId, later.id);
  assert.equal(last.leads[0].evidence.firstOutreach.store, 'record');
  assert.deepEqual(next.reach, page.reach);
  assert.deepEqual(last.reach, page.reach);
  const exact = await read({...fixed, supplyOpportunityId: c.opportunityId}, 10);
  assert.deepEqual(exact, last);
  assert.deepEqual(await witness(), prior);
  assert.deepEqual(page.reach.total, {leads: 3, opportunities: 2, reached: 2, delivered: 1, replied: 1, matchedReplies: 2});
  assert.deepEqual(page.reach.bySource.map(({source, total}) => [source, total]), [
    ['Directory', {leads: 2, opportunities: 1, reached: 1, delivered: 1, replied: 1, matchedReplies: 2}],
    ['Workshop', {leads: 1, opportunities: 1, reached: 1, delivered: 0, replied: 0, matchedReplies: 0}],
  ]);
  assert.equal(page.reach.bySource[1].coverage.noMatchedReply, 1);
  const delivered = page.leads[0].evidence.firstDelivery;
  assert.equal(delivered.messageId, second.id);
  assert.ok(delivered.deliveryEntryId && delivered.acceptanceEntryId);
  assert.ok(delivered.deliveryOccurredAt < delivered.deliveredAt);
  assert.equal(delivered.deliveryOccurredAt, new Date(Math.floor(Date.parse(outbound.acceptedAt) / 1000) * 1000).toISOString());
  assert.ok(delivered.deliveredAt > answeredAt.supplyReach.asOf);
  assert.equal(page.leads[0].evidence.firstOutreach.deliveredAt, null);
  const history = await call('orbit.drafts.read', {opportunity_id: a.opportunityId, contact_id: a.contactId}, 'drafts:read');
  const receipts = history.data.messages.find(m => m.id === second.id).receipts;
  assert.equal(receipts.find(r => r.kind === 'provider.delivered').matches, 2);
  assert.equal(receipts.find(r => r.kind === 'message.accepted').recorded_at, delivered.acceptedAt);
  assert.equal(receipts.find(r => r.kind === 'message.accepted').entry_id, delivered.acceptanceEntryId);
  const ordinary = await legacy();
  assert.equal(ordinary.total.contacted, 2);
  assert.equal(ordinary.total.replied, 1);
  assert.equal(ordinary.total.open, 2);
  assert.equal(ordinary.total.qualified, 0);
  assert.equal(ordinary.leads[0].replySignalId, manual.id);
  assert.equal(sends.length, 4);
  console.log('PASS both mail stores, other recipient, manual and automatic activity, ambiguous threads, late reports and pages', page.reach.total);
  await retainedProof({worker, read, fixed, page, c, later, query, reply, report});
  await capacityProof(worker, read, missing);
  await accessProof({worker, tool, scopes, fixed, a, c, page, read});
} finally {
  await worker.dispose();
}
