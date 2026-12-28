// After build: pnpm exec tsx tests/agent-door/source-retained.mjs
// REPORT-001: follow a weekly result through the signed tools on the emitted Worker.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {cells,money} from '../../src/core/features/reports/source-format.ts';
import {formsWorker} from '../support/forms-worker.ts';
import {shiftTaskDay} from '../../src/core/features/tasks/time.ts';

const worker = await formsWorker();
const key = () => crypto.randomUUID();
const call = async (name, args, scope) => {
  const answer = await worker.call('orbit.' + name, args, scope);
  assert.ok(answer.data, name + ' ' + answer.code);
  return answer.data;
};
const write = (name, args, scope = 'records:write') => call(name, {...args, idempotency_key: key()}, scope);
const cost = args => write('costs.record', {...args, incurredOn: today}, 'costs:write');
const today = new Date().toISOString().slice(0, 10);
const report = (args = {}) => call('sources.results', {from: today, through: today, includeRetained: true, ...args}, 'reports:read signals:read');
const channel = data => data.sources.find(row => row.source === 'Channel');

try {
  await worker.adopt();
  const source = key();
  const {secret} = await (await worker.native('/api/v1/sources/' + source, {name: 'Shop', enabled: true, websiteEnquiries: true}, 'PUT')).json();
  async function post(event) {
    const body = {occurredAt: new Date().toISOString(), ...event}, stamp = String(Math.floor(Date.now() / 1000));
    const response = await worker.request('/api/v1/signals/' + source, body, {'X-Orbit-Timestamp': stamp,
      'X-Orbit-Signature': createHmac('sha256', secret).update(stamp + '.' + JSON.stringify(body)).digest('hex')});
    const answer = await response.json();
    assert.equal(response.status, 201, JSON.stringify(answer));
    return answer;
  }
  const payment = (deal, id, amountMinor, type = 'received', currency = 'USD') => post({
    type: 'payment.' + type, eventId: key(), record: {type: 'opportunity', id: deal}, data: {payment: {id, amountMinor, currency}},
  });
  for (const name of ['one', 'two', 'three', 'four']) {
    await post({type: 'form.submitted', eventId: name, subject: 'Estimate', email: name + '@example.test',
      data: {name, message: 'Please estimate', source: name === 'four' ? 'Directory' : 'Channel'}});
  }
  const {enquiries} = await call('enquiries.list', {state: 'all'}, 'signals:read');
  const ids = ['one', 'two', 'three', 'four'].map(name => enquiries.find(e => e.enquiry_id === name).opportunity_ids[0]);
  const [one, two, three, other] = ids;
  for (const id of ids) {
    await write('records.update', {kind: 'opportunity', id, fields: {value_cents: 9900}});
    const {ref} = await call('records.read', {kind: 'opportunity', id}, 'records:read');
    await write('opp.lifecycle', {id, state: 'won', reason: 'Accepted estimate', expected_revision: ref.revision});
    if (id !== other) await cost({kind: 'job', opportunityId: id, amountCents: 0});
  }
  await cost({kind: 'spend', source: 'Channel', amountCents: 18000});
  await cost({kind: 'spend', source: 'Directory', amountCents: 1000});
  await payment(other, 'p4', 9900);
  await payment(one, 'p1', 9900);
  await payment(one, 'p1', 9900); // same receipt, new event
  await payment(two, 'p2', 9900);
  const tool = (await worker.discover('reports:read')).find(tool => tool.name === 'orbit.sources.results');
  assert.equal(tool.inputSchema.properties.includeRetained.type, 'boolean');
  const plain = await call('sources.results', {from: today, through: today}, 'reports:read');
  assert.equal(channel(plain).netSoFarCents, 11700);
  for (const row of [plain.totals, channel(plain), ...channel(plain).weeks]) assert.ok(!('retained' in row));
  assert.equal((await worker.call(tool.name, {includeRetained: true}, 'reports:read')).code, 'insufficient_scope');

  const check = (label, data, amount, net) => {
    const row = channel(data);
    assert.deepEqual([row.won, row.wonValueCents, row.jobCostCents, row.spendCents, row.netSoFarCents], [3, 29700, 0, 18000, 11700]);
    assert.deepEqual([row.retained.amountCents, row.retained.netCents], [amount, net]);
    assert.deepEqual(row.weeks[0].retained, row.retained);
    const shown = cells(row);
    assert.equal(shown.net.text, money(row.netSoFarCents, row.currency));
    if (net===null) assert.ok(shown.payment.unknown);
    else {
      assert.equal(shown.payment.text, money(net, row.currency));
      assert.equal(shown.payment.loss, net<0);
      assert.ok(shown.payment.note.includes(money(amount, row.currency)));
    }
    console.log(label, shown.net, shown.payment);
    return row.retained;
  };
  assert.equal(check('Missing payment', await report(), null, null).missingReceipt, 1);
  await payment(three, 'p3', 9900);
  const paid = await report({limit: 1});
  check('Paid', paid, 29700, 11700);
  assert.ok(paid.next);
  await payment(one, 'p1', 1900, 'refunded');
  check('Partial refund', await report(), 27800, 9800);
  await payment(two, 'p2', 9900, 'refunded');
  const returned = await report();
  check('Both refunds', returned, 17900, -100);
  const directory = returned.sources.find(row => row.source === 'Directory');
  assert.deepEqual([directory.retained.amountCents, directory.wonWithoutJobCost, directory.retained.netCents], [9900, 1, null]);
  const incomplete = cells(directory).payment;
  assert.ok(incomplete.unknown && incomplete.note.includes(money(directory.retained.amountCents,directory.currency)));
  assert.deepEqual([returned.totals.retained.amountCents, returned.totals.retained.netCents], [27800, null]);
  const native = await (await worker.native('/api/v2/workspaces/workspace/sources/results?from=' + today + '&includeRetained=true')).json();
  assert.deepEqual(native.sources, returned.sources);
  const previous = shiftTaskDay(today, -7);
  assert.equal((await report({from: previous, through: previous})).sourceCount, 0);
  assert.equal((await worker.call(tool.name, {from: today, through: today, includeRetained: true, cursor: paid.next},
    'reports:read signals:read')).code, 'revision_conflict');

  const {deals} = await call('sources.deals', {source: 'Channel', state: 'won', from: today, through: today}, 'reports:read');
  assert.deepEqual(new Set(deals.map(d => d.id)), new Set([one, two, three]));
  const sales = await call('sales.list', {}, 'signals:read');
  assert.deepEqual([one, two, three].map(id => sales.deals.find(d => d.id === id).retained[0].amount_minor), [8000, 0, 9900]);
  assert.equal(sales.came_in[0].payments, 4);

  // A walk-in and an unassigned bank batch belong to neither source.
  const {fields} = await call('records.read', {kind: 'opportunity', id: one}, 'records:read');
  const walkIn = await write('records.create', {kind: 'opportunity', record: {title: 'Walk-in', stage_id: fields.stage_id}});
  await payment(walkIn.id, 'walk-in', 40000);
  await post({eventId: key(), type: 'payment.received', data: {payment: {id: 'batch', currency: 'USD', amountMinor: 80000}}});
  const bank = await call('sales.list', {}, 'signals:read');
  assert.equal(bank.came_in[0].received_minor, 159600);
  assert.equal(bank.unassigned[0].id, 'batch');
  const separate = await report();
  assert.equal(separate.totals.retained.amountCents, 27800);
  assert.equal(separate.noRecordedSource.deals, 1);
  check('Unassigned batch and walk-in', separate, 17900, -100);

  await payment(other, 'foreign', 700, 'received', 'EUR');
  const mixed = await report();
  assert.equal(mixed.sources.find(row => row.source === 'Directory').retained.incompatibleCurrency, 1);
  assert.equal(mixed.totals.retained.amountCents, null);
  check('Separate currency on another source', mixed, 17900, -100);
  await payment(three, 'p3', 725, 'refunded');
  check('Late refund on a fresh read', await report(), 17175, -825);
  const booked = await call('sources.results', {from: today, through: today, includeRetained: false}, 'reports:read');
  assert.deepEqual(channel(booked), channel(plain));
  await payment(three, 'unknown', 123, 'refunded');
  assert.equal(check('Unmatched refund', await report(), null, null).needsReview, 1);
  assert.equal((await call('sales.list', {}, 'signals:read')).balance_issues[0].reason, 'missing_receipt');

  // An apparent copy is excluded by Sales. The original balance still needs review.
  await write('payments.record', {opportunity_id: one, source: 'Statement', reference: 'p1',
    amount_minor: 9900, currency: 'USD', paid_at: new Date().toISOString()});
  const review = await call('sales.list', {}, 'signals:read');
  assert.equal(review.possible_copies.length, 1);
  assert.equal(review.deals.find(d => d.id === one).retained[0].amount_minor, 8000);
  assert.equal(check('Possible copy and unmatched refund', await report(), null, null).needsReview, 2);
} finally {
  await worker.dispose();
}
