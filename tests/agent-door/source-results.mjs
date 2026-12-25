// After build: pnpm exec tsx tests/agent-door/source-results.mjs
// Signed agent calls against the built Worker: spend, leads to won and lost, the weekly view, a
// correction, pages, and refusals. Dates are moved back only while the Worker is stopped.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {formsWorker} from '../support/forms-worker.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {heldPolicy, autonomousPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {reportWeeks} from '../../src/core/features/sources/weeks.ts';
import {shiftTaskDay} from '../../src/core/features/tasks/time.ts';

const timezone = 'Australia/Sydney';
const provider = mailTransportKeys();
const worker = await formsWorker({parseKey: provider.bindings.SENDGRID_PARSE_PUBLIC_KEY, sends: [], timezone});
const {call, native, request} = worker;
const weeks = reportWeeks(timezone, Date.now()), [before, last, current] = weeks.slice(-3);
const read = 'reports:read', write = 'costs:write', key = () => crypto.randomUUID();
const results = async (args = {}, scope = read) => call('orbit.sources.results', args, scope);
const figures = async args => {
  const answer = await results(args);
  assert.ok(answer.data, answer.code);
  return answer.data;
};
const source = (data, name) => data.sources.find(row => row.source === name);
const record = (args, scope = write) => call('orbit.costs.record', {idempotency_key: key(), ...args}, scope);
const correct = args => call('orbit.costs.correct', {idempotency_key: key(), ...args}, write);

async function operator(path, body) {
  const response = await native(path, body);
  assert.ok(response.ok, path + ' HTTP ' + response.status + ' ' + await response.clone().text());
  return response.json();
}
async function add(name, ids) {
  const answer = await call('orbit.prospects.add', {idempotency_key: key(), source: {name, asOf: new Date().toISOString()},
    leads: ids.map(id => ({company: {name: 'Synthetic ' + id, domain: id + '.example.test'},
      person: {name: id, email: 'reader@' + id + '.example.test'}, fit: {value: 'fit', reason: 'Synthetic fit'}}))}, 'prospects:write');
  assert.equal(answer.data?.counts.added, ids.length);
  return answer.data.results;
}
const value = (id, value_cents) => call('orbit.records.update', {kind: 'opportunity', id, fields: {value_cents}, idempotency_key: key()}, 'records:write');
const close = (id, state) => operator('/api/v1/records/opportunity/' + id + '/lifecycle', {state, reason: 'Synthetic outcome'});

/** A published form whose hidden field carries the page address's utm_source. */
async function enquiries(tag, addresses) {
  const forms = '/api/v2/workspaces/workspace/forms', slug = 'quote';
  const saved = await operator(forms, {form: {title: 'Quote request', consentWording: null, createOpportunity: true, fields: [
    {id: 'email', label: 'Email', required: true},
    {id: 'campaign', label: 'Campaign', required: false, type: 'hidden', hidden: {parameter: 'utm_source'}},
  ]}, landing: {title: 'Quote request', heading: 'Quote request', paragraphs: ['Ask for a quote.']}});
  const capture = {maxRecords: 5, expiresAt: null};
  const page = await operator(forms + '/compile', {formId: saved.id, revision: saved.revision, reviewedHash: saved.hash, slug, ...capture});
  const path = forms + '/publications/' + page.operationId;
  await operator(path + '/approve', {artifactHash: page.hash, formRevision: page.formRevision, capture});
  await operator(path + '/publish', {});
  for (const email of addresses) {
    const route = '/api/public/forms/' + slug, idempotencyKey = key();
    const {token: fillToken} = await (await request(route + '/challenge', {idempotencyKey})).json();
    await wait(2100);
    const sent = await request(route, {operationId: page.operationId, revision: saved.revision, idempotencyKey, fillToken,
      values: {email, ...(tag ? {campaign: tag} : {})}});
    assert.ok(sent.ok, await sent.clone().text());
  }
}

try {
  await worker.adopt();
  const tools = await worker.discover([read, write].join(' '));
  for (const name of ['orbit.sources.results', 'orbit.sources.deals', 'orbit.costs.list', 'orbit.costs.record', 'orbit.costs.correct']) {
    assert.ok(tools.some(tool => tool.name === name), name);
  }

  // Leads arrive from two named sources and a tagged form. One deal is typed in by hand.
  const [won, lost, open] = await add('Google Ads', ['alpha', 'bravo', 'charlie']);
  const [listed, sunday] = await add('Trade Directory', ['delta', 'echo']);
  await enquiries('google-ads', ['reader@foxtrot.example.test', 'reader@foxtrot.example.test']);
  const stages = await operator('/api/v1/settings');
  const pipeline = (await call('orbit.pipelines.list', {}, 'records:read')).data;
  const qualified = JSON.stringify(pipeline).match(/"id":"([0-9A-Z]{26})","name":"Qualified"/)?.[1] ?? stages.stages?.find(stage => stage.name === 'Qualified').id;
  const move = await call('orbit.records.update', {kind: 'opportunity', id: won.opportunityId, fields: {stage_id: qualified}, idempotency_key: key()}, 'records:write');
  assert.ok(move.data, move.code);
  const typed = await call('orbit.records.create', {kind: 'opportunity', idempotency_key: key(),
    record: {title: 'Walk-in', stage_id: qualified, value_cents: 90_000}}, 'records:write');
  await value(won.opportunityId, 480_000);
  await value(open.opportunityId, 150_000);
  await close(won.opportunityId, 'won');
  await close(lost.opportunityId, 'lost');
  await close(typed.data.id, 'won');

  await worker.restart(async db => {
    const at = (id, instant) => [db.prepare('UPDATE signals SET received_at=? WHERE id=?').bind(instant, id)];
    const monday = new Date(Date.parse(before.from) + 3_600_000).toISOString();
    await db.batch([won, lost, open].flatMap(lead => at(lead.leadId, monday)));
    // The last millisecond of one local week and the first of the next.
    await db.batch([...at(sunday.leadId, new Date(Date.parse(last.from) - 1).toISOString()), ...at(listed.leadId, last.from),
      db.prepare('UPDATE opportunities SET created_at=? WHERE id=?').bind(monday, typed.data.id)]);
  });

  // Nothing is recorded yet. Every spend figure is unknown, not zero.
  const empty = await figures();
  assert.equal(empty.currency, 'USD');
  assert.equal(source(empty, 'Google Ads').spendCents, null);
  assert.equal(source(empty, 'Google Ads').netSoFarCents, null);
  assert.equal(empty.totals.spendCents, null);

  const spent = {kind: 'spend', source: 'Google Ads', incurredOn: before.start, amountCents: 120_000};
  const first = await record({...spent, idempotency_key: 'first-spend', note: 'Synthetic invoice'});
  assert.equal(first.data?.leadsRecorded, true, first.code);
  assert.deepEqual((await record({...spent, idempotency_key: 'first-spend', note: 'Synthetic invoice'})).data, first.data);
  const wrong = await record({...spent, incurredOn: last.start, amountCents: 3_000_00});
  const flyers = await record({kind: 'spend', source: 'Flyer drop', incurredOn: last.start, amountCents: 251_000});
  assert.equal(flyers.data.leadsRecorded, false);
  assert.ok(flyers.data.sourcesWithLeads.includes('Google Ads'));
  assert.ok((await record({kind: 'spend', source: 'Trade Directory', incurredOn: last.start, amountCents: 9_900, currency: 'EUR'})).data);
  assert.ok((await record({kind: 'job', opportunityId: won.opportunityId, incurredOn: last.start, amountCents: 310_000})).data);

  const full = await figures(), ads = source(full, 'Google Ads');
  assert.deepEqual([ads.leads, ads.repeatEnquiries, ads.qualified, ads.won, ads.lost, ads.open], [4, 1, 1, 1, 1, 2]);
  assert.deepEqual(ads.alsoRecordedAs, ['google-ads']);
  assert.deepEqual(ads.recordedBy, ['form_tag', 'lead']);
  assert.deepEqual([ads.spendCents, ads.wonValueCents, ads.jobCostCents, ads.contributionCents], [420_000, 480_000, 310_000, 170_000]);
  assert.deepEqual([ads.openValueCents, ads.openWithoutValue], [150_000, 1]);
  assert.equal(ads.netSoFarCents, -250_000);
  assert.deepEqual(ads.weeks.map(row => [row.week, row.leads, row.won, row.spendCents]),
    [[before.start, 3, 1, 120_000], [last.start, 0, 0, 300_000], [current.start, 1, 0, null]]);
  const flyer = source(full, 'Flyer drop');
  assert.deepEqual([flyer.leads, flyer.open, flyer.netSoFarCents], [0, 0, -251_000]);
  const directory = source(full, 'Trade Directory');
  assert.deepEqual(directory.weeks.map(row => [row.week, row.leads]), [[before.start, 1], [last.start, 1]]);
  assert.equal(directory.spendCents, null);
  assert.deepEqual(directory.otherSpend, [{currency: 'EUR', spendCents: 9_900, spendEntries: 1}]);
  assert.equal(directory.netSoFarCents, null);
  // Two people from the directory, and nobody has made a deal of either yet.
  assert.deepEqual([directory.leads, directory.open, directory.leadsWithoutDeal, directory.openValueCents], [2, 0, 2, 0]);
  assert.deepEqual([full.totals.spendCents, full.totals.otherSpend.length, full.totals.netSoFarCents], [671_000, 1, null]);
  assert.deepEqual([full.noRecordedSource.deals, full.noRecordedSource.wonValueCents, full.noRecordedSource.contributionCents], [1, 90_000, null]);
  assert.match(full.meaning.source, /does not say what caused/);
  console.log('Weekly view', ads.weeks.length, 'weeks,', full.sourceCount, 'sources');

  // The won deal without a job cost is one read away.
  const missing = (await call('orbit.sources.deals', {missingJobCost: true}, read)).data;
  assert.deepEqual(missing.deals.map(deal => [deal.id, deal.source, deal.jobCostCents]), [[typed.data.id, null, null]]);
  const drill = (await call('orbit.sources.deals', {source: 'google_ads', limit: 3}, read)).data;
  assert.equal(drill.dealCount, 4);
  assert.equal((await call('orbit.sources.deals', {source: 'google_ads', limit: 3, after: drill.next}, read)).data.deals.length, 1);

  // Pages never mix two readings of the evidence.
  const page = await figures({limit: 2});
  assert.equal(page.sources.length, 2);
  const rest = await figures({limit: 2, cursor: page.next});
  assert.deepEqual([...page.sources, ...rest.sources], full.sources);
  assert.deepEqual(rest.totals, full.totals);
  assert.equal(rest.next, null);

  // The invoice was 300.00, not 3,000.00.
  const id = wrong.data.entry.id;
  const fixed = await correct({id, amountCents: 30_000, reason: 'Invoice says 300.00', expected_revision: 1});
  assert.equal(fixed.data?.entry.revision, 2, fixed.code);
  assert.equal((await correct({id, amountCents: 1, reason: 'Stale', expected_revision: 1})).code, 'revision_conflict');
  assert.equal((await results({limit: 2, cursor: page.next})).code, 'revision_conflict');
  const corrected = source(await figures(), 'Google Ads');
  assert.deepEqual([corrected.spendCents, corrected.netSoFarCents], [150_000, 20_000]);
  const history = (await call('orbit.costs.list', {id}, read)).data.history;
  assert.deepEqual(history.map(entry => [entry.revision, entry.amountCents, entry.reason]), [[2, 30_000, 'Invoice says 300.00'], [1, 300_000, null]]);
  assert.match(history[0].recordedBy, / for Test Owner$/);
  await correct({id, removed: true, reason: 'Duplicate invoice'});
  assert.equal(source(await figures(), 'Google Ads').spendCents, 120_000);
  await correct({id, removed: false, reason: 'It was a separate invoice'});

  // Refusals: the wrong grant, a future date, a currency that cannot be netted, and an address as a name.
  assert.equal((await results({}, 'records:read')).code, 'insufficient_scope');
  assert.equal((await record(spent, read)).code, 'insufficient_scope');
  for (const bad of [{...spent, incurredOn: shiftTaskDay(current.end, 7)}, {...spent, source: 'someone@example.test'}, {...spent, opportunityId: won.opportunityId},
    {kind: 'job', opportunityId: won.opportunityId, incurredOn: last.start, amountCents: 1, currency: 'EUR'}]) {
    assert.equal((await record(bad)).code, 'invalid_arguments');
  }

  // A company that reviews agent work sees the entry in its queue.
  await worker.adopt(heldPolicy());
  const held = await record({...spent, source: 'Trade Directory', amountCents: 5_000});
  assert.equal(held.meta['com.runeditrun/decision'].disposition, 'review');
  await worker.adopt(autonomousPolicy());

  const settled = await figures(), strip = ({asOf: _, ...rest}) => rest;
  await worker.restart(async db => {
    assert.equal(await db.prepare('SELECT count(*) AS n FROM cost_entries WHERE id=?').bind(id).first('n'), 4);
  });
  assert.deepEqual(strip(await figures()), strip(settled));

  // The person's own screen reads the same figures.
  const own = await operator('/api/v2/workspaces/workspace/sources/results');
  assert.deepEqual(strip(own), strip(settled));
  await worker.stop();
  assert.equal((await results()).status, 401);
  console.log('Source results: spend, outcomes, correction, pages, refusals and restart passed');
} finally {
  await worker.dispose();
}
