// After the Orbit build: pnpm exec tsx tests/agent-door/lead-continuity.mjs
// An agent brings enquiries from other tools into Orbit. None is lost, unknown stays unknown,
// and an answered reply waits for its date. The script plays the owner once (connecting the
// booking tool) and the booking tool itself (its signed events).
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {formsWorker} from '../support/forms-worker.ts';
import {publicMailDomains} from '../../src/core/features/records/public-mail-domains.ts';

// Two invented people at the same public mail provider.
const [adaAddress, boAddress] = ['ada', 'bo'].map(name => `${name}@${publicMailDomains[0]}`);

const worker = await formsWorker();
try {
  await worker.adopt();
  let key = 0;
  const attempt = (name, args, scope) => worker.call('orbit.' + name, scope.endsWith(':write') ? {...args, idempotency_key: 'continuity-' + ++key} : args, scope);
  const call = async (name, args, scope) => {
    const result = await attempt(name, args, scope);
    assert.ok(result.data, `${name} ${result.status} ${result.code}`);
    return result.data;
  };
  const asOf = new Date(Date.now() - 3600e3).toISOString();
  const fit = {value: 'fit', reason: 'Asked for a quote.'};
  const add = async (name, lead, url) => (await call('prospects.add', {source: {name, asOf, ...(url ? {url} : {})}, leads: [lead]}, 'prospects:write')).results[0];
  const delivery = (sourceName, deliveryKey) => call('prospects.read_delivery', {sourceName, deliveryKey}, 'prospects:read');
  const deal = id => call('records.read', {kind: 'opportunity', id}, 'records:read');
  const deals = async filter => (await call('records.list', {kind: 'opportunity', ...filter}, 'records:read')).items;

  // Two strangers at a public mail provider are two companies on a new workspace.
  const eligibility = {value: 'supports', basis: 'They wrote to us first.'};
  const ada = await add('Dialler', {deliveryKey: 'a1', company: {name: 'Ada Bakery'}, person: {name: 'Ada', email: adaAddress}, fit, eligibility});
  const bo = await add('Dialler', {deliveryKey: 'b1', company: {name: 'Bo Garage'}, person: {name: 'Bo', email: boAddress}, fit, eligibility});
  assert.notEqual(ada.companyId, bo.companyId);
  for (const lead of [ada, bo]) assert.ok(lead.selected && lead.opportunityId && lead.firstEmailEvidenceId);

  // Ada asks again elsewhere: the interest, its source and its reason stay, on the open deal.
  const again = await add('Web form', {deliveryKey: 'w1', company: {name: 'Ada Bakery'}, person: {email: adaAddress}, fit: {value: 'fit', reason: 'Asks about a second oven.'}});
  assert.equal(again.outcome, 'existing');
  assert.equal(again.opportunityId, ada.opportunityId);
  assert.match(again.next, /orbit\.records\.create/);
  assert.equal((await delivery('Web form', 'w1')).leadId, again.leadId);
  const signals = async () => (await call('signals.list', {opportunity_id: ada.opportunityId}, 'signals:read')).signals;
  const kept = (await signals()).find(row => row.id === again.leadId);
  assert.deepEqual([kept.lead_source, kept.lead_reason], ['Web form', 'Asks about a second oven.']);

  // What is not known is kept as not known, and a lead without a deal says so.
  const nobody = await add('Directory', {company: {name: 'Nobody Ltd', domain: 'nobody.example.test'}, fit}, 'https://one.example.test/list');
  const rival = await add('Directory', {company: {name: 'Rival Ltd'}, person: {email: 'x@rival.example.test'}, fit: {value: 'not_fit', reason: 'Sells the same thing.'}}, 'https://two.example.test/list');
  for (const lead of [nobody, rival]) {
    assert.equal(lead.opportunityId, null);
    assert.match(lead.next, /No deal was opened/);
  }
  const caller = await add('Dialler', {person: {name: 'Pia', phone: '+14155550133'}, fit: {value: 'unknown'}});
  assert.ok(caller.outcome === 'added' && caller.contactId && caller.opportunityId);
  const {supply} = await call('prospects.list', {}, 'prospects:read');
  assert.deepEqual(supply.bySource.filter(row => row.source === 'Directory').map(row => row.url).sort(), ['https://one.example.test/list', 'https://two.example.test/list']);

  const {currency, pipelines: [{stages: [stage]}]} = await call('pipelines.list', {}, 'records:read');
  assert.equal(currency, 'USD');
  const unpriced = await call('records.create', {kind: 'opportunity', record: {title: 'No price yet', stage_id: stage.id}}, 'records:write');
  const read = await deal(unpriced.id);
  assert.deepEqual([read.fields.value_cents, read.currency], [null, 'USD']);
  assert.deepEqual((await deals({contact_id: ada.contactId, lifecycle: 'open'})).map(row => row.ref.id), [ada.opportunityId]);

  // The booking tool reports in its own spelling and time zone, then corrects itself.
  const connected = await worker.native('/api/v1/sources/booker', {name: 'Booker', enabled: true}, 'PUT');
  const {secret} = await connected.json();
  const send = async event => {
    const body = {subject: 'Oven visit', email: adaAddress, ...event}, at = String(Math.floor(Date.now() / 1000));
    const response = await worker.request('/api/v1/signals/booker', body, {'X-Orbit-Timestamp': at,
      'X-Orbit-Signature': createHmac('sha256', secret).update(at + '.' + JSON.stringify(body)).digest('hex')});
    return {status: response.status, ...await response.json()};
  };
  const ago = minutes => new Date(Date.now() - minutes * 60e3).toISOString();
  const queue = async () => (({queue_state, queue_reason, next_due_at}) => [queue_state, queue_reason, next_due_at])((await deal(ada.opportunityId)).fields);
  assert.equal((await send({eventId: 'm0', type: 'meeting.booked', occurredAt: ago(55)})).status, 201);
  assert.equal((await send({eventId: 'm1', type: 'meeting.rescheduled', occurredAt: ago(50)})).status, 201);
  const local = new Date(Date.now() - 40 * 60e3 + 2 * 3600e3).toISOString().replace('Z', '+02:00');
  assert.equal((await send({eventId: 'm2', type: 'meeting.completed', occurredAt: local})).status, 201);
  assert.deepEqual(await queue(), ['now', 'Meeting completed', null]);
  const attended = (await deal(ada.opportunityId)).fields.score;
  assert.equal((await send({eventId: 'm3', type: 'meeting.no_show', occurredAt: ago(30), corrects: 'm2'})).status, 201);
  assert.deepEqual(await queue(), ['now', 'Meeting no-show', null]);
  assert.ok((await deal(ada.opportunityId)).fields.score < attended);
  assert.deepEqual((await signals()).filter(row => row.source_id === 'booker').map(row => [row.source_event_id, row.type]).sort(),
    [['m0', 'meeting.booked'], ['m1', 'meeting.rescheduled'], ['m2', 'meeting.completed.withdrawn'], ['m3', 'meeting.no_show']]);
  // A mark is taken back once, and an unknown type says what is accepted.
  assert.equal((await send({eventId: 'm4', type: 'meeting.no_show', occurredAt: ago(29), corrects: 'm2'})).status, 409);
  assert.equal((await send({eventId: 'm5', type: 'meeting.canceled', occurredAt: ago(20)})).status, 201);
  const unknown = await send({eventId: 'm6', type: 'meeting.moved', occurredAt: ago(19)});
  assert.deepEqual([unknown.status, unknown.field, unknown.types.includes('meeting.rescheduled')], [400, 'type', true]);

  // An answered reply waits for the date the agent set. Anything newer brings the deal back.
  const reply = await send({eventId: 'r1', type: 'email.replied', subject: 'Can you do 10%?', occurredAt: ago(5)});
  assert.deepEqual(await queue(), ['now', 'Customer reply', null]);
  const dueAt = new Date(Date.now() + 2 * 86400e3).toISOString();
  const plan = async content => {
    const saved = await call('handoffs.read', {opportunity_id: ada.opportunityId, id: ada.opportunityId}, 'handoffs:read');
    return (await call('handoffs.upsert', {target: saved.target, source_revision: saved.revision, audience_revision: saved.audienceRevision,
      content: {title: 'Ask the owner about 10%', description: 'Ada wants a discount.', assigneeId: null, dueAt, status: 'open', ...content}}, 'handoffs:write')).queue;
  };
  const unanswered = await plan({});
  assert.equal(unanswered.state, 'now');
  assert.ok(unanswered.next.includes(reply.id));
  assert.deepEqual(await queue(), ['now', 'Customer reply', null]);
  const waiting = await plan({evidence: [reply.id]});
  assert.deepEqual([waiting.state, waiting.next_due_at], ['next', dueAt]);
  assert.deepEqual(await queue(), ['next', 'Waiting for: Ask the owner about 10%', dueAt]);
  const brief = await call('briefs.read', {}, 'briefs:read');
  assert.equal(brief.currency, 'USD');
  assert.deepEqual(brief.deals.find(row => row.id === ada.opportunityId).value_cents, null);
  assert.equal((await plan({evidence: [reply.id], status: 'completed'})).state, 'now');
  await plan({title: 'Send the price', evidence: [reply.id]});
  await send({eventId: 'r2', type: 'email.replied', subject: 'Any news?', occurredAt: ago(1)});
  assert.deepEqual(await queue(), ['now', 'Customer reply', null]);

  // Two payments on one bill add up, and the same bank line counts once. Nothing recorded is not shown as zero.
  assert.equal('paid' in await deal(bo.opportunityId), false);
  const payment = {opportunity_id: bo.opportunityId, source: 'Bank statement', reference: 'line-1', amount_minor: 240000, currency: 'USD', paid_at: ago(20), bill: '2027-002'};
  assert.equal((await call('payments.record', payment, 'records:write')).recorded, true);
  assert.equal((await call('payments.record', payment, 'records:write')).recorded, false);
  assert.equal((await attempt('payments.record', {...payment, amount_minor: 290400}, 'records:write')).code, 'invalid_arguments');
  await call('payments.record', {...payment, reference: 'line-2', amount_minor: 50400, paid_at: ago(12)}, 'records:write');
  const paid = await deal(bo.opportunityId);
  assert.deepEqual([paid.paid, paid.payments.map(row => [row.reference, row.amount_minor, row.bill]), 'refunded' in paid],
    [[{currency: 'USD', amount_minor: 290400}], [['line-1', 240000, '2027-002'], ['line-2', 50400, '2027-002']], false]);

  // A refund is an amount on the deal, saved once.
  const refund = {opportunity_id: bo.opportunityId, source: 'Till', reference: 'rf-1', amount_minor: 2500, currency: 'USD', refunded_at: ago(10)};
  assert.equal((await call('refunds.record', refund, 'records:write')).recorded, true);
  assert.equal((await call('refunds.record', refund, 'records:write')).recorded, false);
  assert.equal((await attempt('refunds.record', {...refund, amount_minor: 9900}, 'records:write')).code, 'invalid_arguments');
  assert.deepEqual((await deal(bo.opportunityId)).refunded, [{currency: 'USD', amount_minor: 2500}]);

  // A stranger's refusal creates nobody and stops the address. A known person is stopped too.
  const people = async () => (await call('records.list', {kind: 'contact', limit: 50}, 'records:read')).items;
  const before = (await people()).length;
  // Discover the write and check that read access alone cannot record a refusal.
  const refusal = (await worker.discover('records:write')).find(tool => tool.name === 'orbit.contacts.record_refusal');
  assert.ok(refusal.description);
  assert.equal((await worker.call(refusal.name, {email: boAddress, source: 'Phone call', idempotency_key: 'read-only'}, 'records:read')).code, 'insufficient_scope');
  const refuse = async (email, changed, contact) => {
    const {next, ...result} = await call('contacts.record_refusal', {email, source: 'Phone call'}, 'records:write');
    assert.deepEqual(result, {refused: true, changed, contact});
    assert.ok(next);
  };
  await refuse('Zoe@Elsewhere.example.test', true, null);
  await refuse('zoe@elsewhere.example.test', false, null);
  assert.equal((await people()).length, before);
  assert.equal((await add('Dialler', {company: {name: 'Elsewhere'}, person: {email: 'zoe@elsewhere.example.test'}, fit})).outcome, 'suppressed');
  await refuse(boAddress, true, {id: bo.contactId, contactability: 'do_not_contact'});
  assert.equal((await people()).find(row => row.ref.id === bo.contactId).fields.contactability, 'do_not_contact');
  // Both stops survive a restart and fresh eligibility claims from another source.
  await worker.restart(async () => {});
  for (const email of ['zoe@elsewhere.example.test', boAddress]) {
    const again = await add('Second enquiry', {company: {name: 'New request'}, person: {email}, fit, eligibility});
    assert.equal(again.outcome, 'suppressed');
  }
  const stops = await call('stops.read', {}, 'stops:read');
  assert.equal(stops.address_unknown, 1);
  assert.deepEqual(stops.stops.map(stop => stop.email), [boAddress]);
  const after = await people();
  assert.equal(after.length, before);
  assert.equal(after.find(row => row.ref.id === bo.contactId).fields.contactability, 'do_not_contact');
  console.log('PASS leads from other tools are kept, unknown stays unknown, and answered replies wait for their date');
} finally {
  await worker.dispose();
}
