// After build: pnpm exec tsx tests/agent-door/source-retained.mjs
// REPORT-001: follow a weekly result through the signed tools on the emitted Worker.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {cells,money} from '../../src/core/features/reports/source-format.ts';
import {formsWorker} from '../support/forms-worker.ts';
import {shiftTaskDay} from '../../src/core/features/tasks/time.ts';

const key = () => crypto.randomUUID();
const today = new Date().toISOString().slice(0, 10);
const channel = data => data.sources.find(row => row.source === 'Channel');

for (const journey of [changeEstimate, compareSources, walkInReturn]) {
  const worker = await formsWorker();
  try {
    await journey(await shop(worker));
  } finally {
    await worker.dispose();
  }
}

async function shop(worker) {
  const call = async (name, args, scope) => {
    const answer = await worker.call('orbit.' + name, args, scope);
    assert.ok(answer.data, name + ' ' + answer.code);
    return answer.data;
  };
  const write = (name, args, scope = 'records:write') => call(name, {...args, idempotency_key: key()}, scope);
  const report = (args = {}) => call('sources.results', {from: today, through: today, includeRetained: true, ...args}, 'reports:read signals:read');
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
  const payment = (deal, id, amountMinor, type = 'received', currency = 'USD', occurredAt = new Date().toISOString()) => post({
    type: 'payment.' + type, eventId: key(), occurredAt, record: {type: 'opportunity', id: deal}, data: {payment: {id, amountMinor, currency}},
  });
  const win = async id => {
    const {ref, fields} = await call('records.read', {kind: 'opportunity', id}, 'records:read');
    await write('opp.lifecycle', {id, state: 'won', reason: 'Accepted estimate', expected_revision: ref.revision});
    return fields;
  };
  return {worker, call, write, report, post, payment, win};
}

// A booking estimate can change without changing any receipt, cost or spend.
async function changeEstimate({worker, call, write, report, post, payment, win}) {
  const previous = shiftTaskDay(today, -7), week = {from: previous, through: previous};
  for (const [name, source] of Object.entries({first: 'Channel', second: 'Channel', open: 'Channel', other: 'Directory'})) {
    await post({type: 'form.submitted', eventId: name, subject: 'Estimate', email: name + '@example.test',
      data: {name, message: 'Please estimate', source}});
  }
  const {enquiries} = await call('enquiries.list', {state: 'all'}, 'signals:read');
  const lead = name => enquiries.find(e => e.enquiry_id === name);
  const [first, second, open] = ['first', 'second', 'open'].map(name => lead(name).opportunity_ids[0]);
  await worker.restart(async db => {
    await db.prepare('UPDATE signals SET received_at=? WHERE id=?').bind(previous + 'T12:00:00.000Z', lead('first').id).run();
  });
  const estimate = (id, value_cents) => write('records.update', {kind: 'opportunity', id, fields: {value_cents}});
  const cost = args => write('costs.record', {incurredOn: today, ...args}, 'costs:write');
  await estimate(first, 15000);
  await win(first);
  await payment(first, 'first', 15000);
  await payment(first, 'first', 1500, 'refunded');
  await cost({kind: 'job', opportunityId: first, amountCents: 3000});
  const spend = {kind: 'spend', source: 'Channel', incurredOn: previous};
  const {entry} = await cost({...spend, amountCents: 2000});
  await estimate(second, 10000);
  await win(second);
  await payment(second, 'second', 9000);
  await cost({kind: 'job', opportunityId: second, amountCents: 2000});
  await cost({kind: 'job', opportunityId: open, amountCents: 500});
  await cost({kind: 'spend', source: 'Channel', amountCents: 500});

  const original = await report(week);
  await estimate(first, null);
  const cleared = await report(week);
  await estimate(first, 15000);
  const restored = await report(week);
  assert.deepEqual(restored.sources, original.sources);
  assert.deepEqual(restored.totals, original.totals);
  assert.deepEqual([channel(original).wonValueCents, channel(original).netSoFarCents, channel(original).retained.netCents], [15000, 10000, 8500]);
  for (const row of [channel(cleared), channel(cleared).weeks[0], cleared.totals]) {
    assert.deepEqual([row.won, row.wonWithoutValue, row.wonValueCents, row.contributionCents, row.netSoFarCents], [1, 1, null, null, null]);
    assert.deepEqual([row.jobCostCents, row.spendCents, row.retained.amountCents, row.retained.netCents], [3000, 2000, 13500, 8500]);
    assert.ok(cells(row).net.unknown);
    assert.deepEqual(cells(row).payment, {text: '$85', loss: false, note: 'Retained $135'});
  }

  // The second week includes a cost on an open deal. Directory has no spend entry yet.
  await estimate(first, null);
  const partial = await report({from: previous});
  assert.deepEqual([partial.totals.sourcesWithoutSpend, partial.totals.spendCents, partial.totals.retained.amountCents,
    partial.totals.retained.netCents], [1, 2500, 22500, null]);
  assert.equal(cells(partial.totals).payment.note, 'Retained $225 · Spend missing for 1 source');
  assert.equal(channel(partial).retained.netCents, 14500);
  await cost({kind: 'spend', source: 'Directory', amountCents: 0});
  const grouped = await report({from: previous});
  assert.equal(grouped.totals.sourcesWithoutSpend, 0);
  const native = await (await worker.native('/api/v2/workspaces/workspace/sources/results?from=' + previous + '&includeRetained=true')).json();
  assert.deepEqual(native.sources, grouped.sources);
  assert.deepEqual(native.totals, grouped.totals);
  assert.deepEqual(channel(grouped).weeks.map(row => [row.netSoFarCents, row.retained.netCents]), [[null, 8500], [7000, 6000]]);
  for (const row of [channel(grouped), grouped.totals]) {
    assert.deepEqual([row.won, row.wonWithoutValue, row.contributionDeals, row.netSoFarCents], [2, 1, 1, null]);
    assert.deepEqual([row.jobCostCents, row.otherDealCostCents, row.spendCents, row.retained.amountCents, row.retained.netCents],
      [5000, 500, 2500, 22500, 14500]);
    assert.equal(cells(row).payment.text, '$145');
  }
  console.log('Estimate set, cleared, restored and both weeks', [original, cleared, restored, grouped].map(data => cells(channel(data)).payment.text));

  // A missing estimate must never obscure missing or incompatible spend.
  await write('costs.correct', {id: entry.id, removed: true, reason: 'Wrong invoice', expected_revision: 1}, 'costs:write');
  const missing = channel(await report(week));
  assert.deepEqual([missing.spendCents, missing.retained.amountCents, missing.retained.netCents], [null, 13500, null]);
  assert.deepEqual(cells(missing).payment, {text: 'Unknown', unknown: true, note: 'Retained $135 · Spend missing'});
  await cost({...spend, amountCents: 10500});
  assert.deepEqual(cells(channel(await report(week))).payment, {text: '$0', loss: false, note: 'Retained $135'});
  await cost({...spend, amountCents: 1});
  assert.deepEqual(cells(channel(await report(week))).payment, {text: '-$0.01', loss: true, note: 'Retained $135'});
  await cost({...spend, amountCents: 100, currency: 'EUR'});
  const mixed = channel(await report(week));
  assert.deepEqual([mixed.spendCents, mixed.retained.amountCents, mixed.retained.netCents], [10501, 13500, null]);
  assert.equal(cells(mixed).payment.note, 'Retained $135 · Spend in another currency');
}

async function compareSources({worker, call, write, report, post, payment, win}) {
  const cost = args => write('costs.record', {...args, incurredOn: today}, 'costs:write');
  for (const name of ['one', 'two', 'three', 'four']) {
    await post({type: 'form.submitted', eventId: name, subject: 'Estimate', email: name + '@example.test',
      data: {name, message: 'Please estimate', source: name === 'four' ? 'Directory' : 'Channel'}});
  }
  const {enquiries} = await call('enquiries.list', {state: 'all'}, 'signals:read');
  const ids = ['one', 'two', 'three', 'four'].map(name => enquiries.find(e => e.enquiry_id === name).opportunity_ids[0]);
  const [one, two, three, other] = ids;
  for (const id of ids) {
    await write('records.update', {kind: 'opportunity', id, fields: {value_cents: 9900}});
    await win(id);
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
  const direct = tool.outputSchema.properties.noRecordedSource.properties;
  assert.deepEqual(direct.retained.properties.amountCents.type, ['integer', 'null']);
  assert.deepEqual(direct.weeks.items.properties.retained, direct.retained);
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
  assert.match(incomplete.note, /Job cost missing/);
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
  assert.equal(separate.noRecordedSource.retained.amountCents, null); // The walk-in is still open.
  assert.deepEqual(separate.noRecordedSource.weeks[0].retained, separate.noRecordedSource.retained);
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
}

// One buyer, two wins. The earlier enquiry is evidence for the first deal only.
async function walkInReturn({worker, call, write, report, post, payment, win}) {
  const week = {from: '2026-12-21', through: '2026-12-27'};
  const tuesday = '2026-12-22T12:00:00.000Z', friday = '2026-12-25T12:00:00.000Z';
  await post({type: 'form.submitted', eventId: 'one', occurredAt: tuesday, subject: 'Estimate', email: 'one@example.test',
    data: {name: 'one', message: 'Please estimate', source: 'Channel'}});
  const {enquiries: [lead]} = await call('enquiries.list', {state: 'all'}, 'signals:read');
  const [first] = lead.opportunity_ids;
  await write('records.update', {kind: 'opportunity', id: first, fields: {value_cents: 3700}});
  const {stage_id} = await win(first);
  await payment(first, 'p1', 3700, 'received', 'USD', tuesday);
  const {id: walkIn} = await write('records.create', {kind: 'opportunity', record: {title: 'Walk-in', stage_id,
    contact_ids: [lead.contact_id], primary_contact_id: lead.contact_id, value_cents: 9900}});
  await win(walkIn);
  await payment(walkIn, 'walk-in', 9900, 'received', 'USD', friday);

  // As in source-results, set the fixture's arrival dates only while the Worker is stopped.
  await worker.restart(async db => {
    const dated = (id, at) => db.prepare('UPDATE opportunities SET created_at=?1,closed_at=?1 WHERE id=?2').bind(at, id);
    await db.batch([db.prepare('UPDATE signals SET received_at=? WHERE id=?').bind(tuesday, lead.id),
      dated(first, tuesday), dated(walkIn, friday)]);
  });
  const plain = await call('sources.results', week, 'reports:read');
  for (const row of [plain.noRecordedSource, ...plain.noRecordedSource.weeks]) assert.ok(!('retained' in row));

  async function read(gross, returned) {
    const result = await report(week), direct = result.noRecordedSource, sourced = channel(result);
    const drill = await call('sources.deals', {...week, unattributed: true, state: 'won'}, 'reports:read');
    assert.equal(drill.dealCount, 1);
    assert.deepEqual(drill.deals.map(d => [d.id, d.source, d.recordedBy, d.week, d.valueCents]),
      [[walkIn, null, null, week.from, 9900]]);
    const sales = await call('sales.list', {}, 'signals:read');
    assert.deepEqual([sales.more, sales.unassigned, sales.balance_issues, sales.possible_copies], [false, [], [], []]);
    const original = sales.deals.find(d => d.id === first), sale = sales.deals.find(d => d.id === drill.deals[0].id);
    assert.deepEqual([original.contacts[0].id, sale.contacts[0].id], [lead.contact_id, lead.contact_id]);
    assert.deepEqual(original.retained, [{currency: 'USD', amount_minor: 3700}]);
    assert.deepEqual(sale.retained, [{currency: 'USD', amount_minor: gross - returned}]);
    assert.deepEqual(sales.came_in, [{currency: 'USD', payments: 2, received_minor: 3700 + gross,
      returned_minor: returned, amount_unknown: 0}]);
    assert.deepEqual([result.from, result.through, result.sourceCount], [week.from, week.through, 1]);
    for (const row of [sourced, sourced.weeks[0], result.totals]) {
      assert.deepEqual([row.won, row.wonValueCents, row.retained.amountCents], [1, 3700, original.retained[0].amount_minor]);
    }
    const amountCents = sale.retained[0].amount_minor;
    assert.deepEqual(direct.weeks.map(row => row.week), [week.from]);
    for (const row of [direct, ...direct.weeks]) {
      assert.deepEqual([row.deals, row.won, row.currency, row.wonValueCents, row.jobCostCents], [1, 1, 'USD', 9900, null]);
      assert.deepEqual(row.retained, {amountCents, netCents: null, missingReceipt: 0, needsReview: 0, incompatibleCurrency: 0, more: false});
      assert.ok(cells(row).payment.note.includes(money(amountCents, row.currency)));
      assert.match(cells(row).payment.note, /No source spend assigned/);
    }
    const native = await (await worker.native('/api/v2/workspaces/workspace/sources/results?'
      + new URLSearchParams({...week, includeRetained: 'true'}))).json();
    assert.deepEqual(native.noRecordedSource, direct);
    console.log('Walk-in (USD cents)', {gross, returned, sales: amountCents, direct: direct.retained.amountCents,
      week: direct.weeks[0].retained.amountCents, sourced: sourced.retained.amountCents, totals: result.totals.retained.amountCents});
  }
  await read(9900, 0);
  await payment(walkIn, 'walk-in', 1900, 'refunded', 'USD', '2026-12-28T12:00:00.000Z');
  await read(9900, 1900);
  await payment(walkIn, 'walk-in', 9400, 'received', 'USD', '2026-12-28T13:00:00.000Z');
  await read(9400, 1900);
  const booked = await call('sources.results', {...week, includeRetained: false}, 'reports:read');
  assert.deepEqual(booked.noRecordedSource, plain.noRecordedSource);
  const later = await report({from: '2026-12-28', through: '2026-12-28'});
  assert.deepEqual([later.totals.won, later.noRecordedSource.deals, later.noRecordedSource.won, later.noRecordedSource.weeks], [0, 0, 0, []]);
  assert.equal(later.noRecordedSource.retained.amountCents, null);
}
