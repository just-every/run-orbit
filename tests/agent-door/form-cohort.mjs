// Shared helpers for the signed form cohort journeys.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import {heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';

const tool = 'orbit.forms.submissions';
export const scopes = ['forms:submissions', 'forms:read', 'records:read', 'signals:read', 'drafts:read'];
const now = () => new Date().toISOString();
const args = (formId, from, to = now(), asOf = now()) => ({formId, cohort: {from, to, asOf}});
export const readCohort = async (worker, input) => {
  const result = await worker.call(tool, input, scopes.join(' '));
  assert.ok(result.data?.cohort, 'cohort HTTP ' + result.status + ' ' + result.code);
  assert.doesNotMatch(JSON.stringify(result.data), /@|Please follow up|Your workshop enquiry|Which dates|twelve participants|book a Tuesday|workshop updates/i);
  return result.data;
};

export async function publishRepeatForm(worker) {
  const {native, request} = worker;
  const path = '/api/v2/workspaces/workspace/forms';
  const title = 'Synthetic enquiries';
  const saved = await native(path, {
    form: {title, consentWording: null, createOpportunity: true, fields: [{id: 'email', label: 'Email', required: true}]},
    landing: {title, heading: title, paragraphs: ['Request details.']},
  });
  assert.ok(saved.ok);
  const {id: formId, revision, hash: reviewedHash} = await saved.json();
  const capture = {maxRecords: 2, expiresAt: null};
  const compiled = await native(path + '/compile', {formId, revision, reviewedHash, slug: 'again', ...capture});
  assert.ok(compiled.ok);
  const {operationId, hash: artifactHash, formRevision} = await compiled.json();
  const operation = path + '/publications/' + operationId;
  assert.ok((await native(operation + '/approve', {artifactHash, formRevision, capture})).ok);
  assert.ok((await native(operation + '/publish', {})).ok);
  async function submit(address) {
    const route = '/api/public/forms/again', idempotencyKey = crypto.randomUUID();
    const {token: fillToken} = await (await request(route + '/challenge', {idempotencyKey})).json();
    await wait(2100);
    const entry = {operationId, revision, idempotencyKey, values: {email: address}, fillToken};
    const {submissionId} = await (await request(route, entry)).json();
    assert.ok(submissionId);
    assert.equal((await (await request(route, entry)).json()).replayed, true);
    const result = await readCohort(worker, {formId, cohort: {from, to: now(), asOf: now()}});
    const row = result.submissions[0];
    assert.equal(row.id, submissionId);
    assert.ok(row.contact_id && row.opportunityId);
    return row;
  }
  const from = now();
  return {formId, from, submit, operationId, revision};
}

export async function stoppedCohort(worker, form, receipt) {
  const refused = await worker.call(tool, args(form.id, receipt.created_at), scopes.join(' '));
  assert.equal(refused.status, 401);
  assert.equal(refused.data, undefined);
}

export async function allPages(worker, input) {
  const pages = [], ids = new Set();
  let before;
  do {
    const page = await readCohort(worker, {...input, limit: 1, before});
    const expected = pages[0]?.cohort.snapshot;
    if (expected) assert.deepEqual(await readCohort(worker, {
      ...input, cohort: {...input.cohort, expected}, limit: 1, before,
    }), page);
    assert.match(page.cohort.snapshot.roster, /^[a-f0-9]{64}$/);
    assert.match(page.cohort.snapshot.evidence, /^[a-f0-9]{64}$/);
    assert.equal(page.cohort.coverage.complete, false);
    assert.equal(page.submissions.length, 1);
    if (pages.length) assert.deepEqual(page.cohort, pages[0].cohort);
    const id = page.submissions[0].id;
    assert.ok(!ids.has(id));
    ids.add(id);
    pages.push(page);
    before = page.nextBefore;
    if (before) assert.equal(before, id);
  } while (before);
  const {formId, from, to, asOf, totals, snapshot} = pages[0].cohort;
  assert.equal(ids.size, totals.enquiries);
  const roster = selected => createHash('sha256').update(JSON.stringify([formId, from, to, asOf, selected.sort()])).digest('hex');
  assert.equal(roster([...ids]), snapshot.roster);
  assert.notEqual(roster([...ids].slice(1)), snapshot.roster);
  const whole = await readCohort(worker, input);
  assert.deepEqual(whole.cohort, pages[0].cohort);
  assert.deepEqual(whole.submissions, pages.flatMap(page => page.submissions));
  return whole;
}

export async function ownerCohorts(worker, {form, receipt, silent, returning, ambiguous, updates, declined, info, onlyContact}) {
  const query = args(form.id, receipt.created_at);
  const {cohort, submissions} = await allPages(worker, query);
  assert.deepEqual(cohort.totals, {enquiries: 4, opportunities: 2, createdOpportunities: 2, firstOutreach: 0,
    repliedOpportunities: 0, matchedReplies: 0, pairs: 2, firstOutreachDeliveredPairs: 0});
  assert.equal(cohort.coverage.complete, false);
  assert.equal(cohort.coverage.ambiguous_opportunity, 1);
  assert.equal(cohort.coverage.noRecordedOutreach, 2);
  assert.equal(cohort.coverage.operatorReports, 1);
  assert.deepEqual(submissions.map(row => row.id), [ambiguous.id, returning.id, silent.id, receipt.id]);
  const [multiple, repeat, original, attested] = submissions;
  assert.equal(multiple.link, 'ambiguous_opportunity');
  assert.equal(multiple.opportunityId, null);
  assert.equal(multiple.evidence, null);
  assert.equal(repeat.repeatOf, original.id);
  assert.equal(repeat.createdOpportunity, false);
  assert.equal(repeat.createOpportunity, true);
  assert.equal(attested.evidence.operatorReports, 1);
  assert.equal(attested.evidence.firstReply, null);
  assert.equal(attested.evidence.firstOutreach, null);

  const firstOnly = await readCohort(worker, args(form.id, receipt.created_at, silent.created_at));
  assert.deepEqual(firstOnly.submissions, [attested]);
  const held = await readCohort(worker, args(updates.id, declined.created_at));
  assert.equal(held.cohort.totals.enquiries, 2);
  assert.equal(held.cohort.totals.opportunities, 1);
  assert.equal(held.cohort.coverage.basisNotAccepted, 1);
  assert.equal(held.cohort.coverage.doNotContactNow, 2);
  assert.equal(held.cohort.totals.firstOutreach, 0);
  const noDeal = await readCohort(worker, args(info.id, onlyContact.created_at));
  assert.equal(noDeal.submissions[0].createOpportunity, false);
  assert.equal(noDeal.cohort.coverage.no_opportunity, 1);
  assert.equal(noDeal.cohort.totals.opportunities, 0);
  assert.equal(noDeal.cohort.totals.enquiries, 1);

  for (const missing of scopes) {
    const result = await worker.call(tool, query, scopes.filter(s => s !== missing).join(' '));
    assert.equal(result.data, undefined);
    assert.equal(result.code, 'insufficient_scope');
    assert.doesNotMatch(JSON.stringify(result.contents ?? []), /enquiries|opportunities|matchedReplies/);
  }
  for (const invalid of [
    {...query, before: declined.id}, args(form.id, silent.created_at, receipt.created_at),
    args(form.id, receipt.created_at, silent.created_at, receipt.created_at),
    args(form.id, receipt.created_at, silent.created_at, '9999-12-31T00:00:00Z'),
    {...query, cohort: {from: receipt.created_at, to: silent.created_at}},
    {...query, cohort: {...query.cohort, expected: {roster: cohort.snapshot.roster}}},
    {...query, cohort: {...query.cohort, expected: {...cohort.snapshot, evidence: 'invalid'}}},
    {...query, limit: 0}, {...query, limit: 101},
    {...query, cohort: {...query.cohort, from: '2026-02-30T00:00:00Z'}},
  ]) {
    const refused = await worker.call(tool, invalid, scopes.join(' '));
    assert.equal(refused.data, undefined);
    assert.equal(refused.code, 'invalid_arguments');
  }

  const policy = heldPolicy();
  policy.rules = policy.rules.filter(rule => rule.class === '*');
  await worker.adopt(policy);
  const pending = await worker.call(tool, query, scopes.join(' '));
  assert.equal(pending.data, undefined);
  const path = '/agents/api/approvals/' + pending.meta['com.runeditrun/approval'].id;
  const {approval} = await (await worker.native(path)).json();
  assert.equal(approval.tool, tool);
  const decision = {revision: approval.revision, summary_sha256: approval.summary_sha256};
  assert.equal((await worker.agentPost(path + '/approve', decision)).status, 403);
  assert.equal((await worker.native(path + '/approve', decision)).status, 200);
  const reduced = await worker.call(tool, query, 'forms:submissions', pending.requestState);
  assert.equal(reduced.code, 'insufficient_scope');
  assert.equal(reduced.data, undefined);
  const collected = await worker.call(tool, query, scopes.join(' '), pending.requestState);
  assert.deepEqual(collected.data, {cohort, submissions, nextBefore: null});
  await worker.adopt(undefined, {paused: true});
  const paused = await worker.call(tool, query, scopes.join(' '));
  assert.equal(paused.code, 'agents_paused');
  assert.equal(paused.data, undefined);
  await worker.adopt();
  // Visibility is stored in the native graph. Only change this access precondition
  // while the disposable Worker is stopped. All receipts and evidence stay intact.
  await worker.restart(async db => {
    const changed = await db.prepare(`UPDATE graph_records SET visibility='restricted'
      WHERE kind='opportunity' AND id=? AND visibility='workspace' RETURNING id, visibility`)
      .bind(original.opportunityId).all();
    assert.deepEqual(changed.results, [{id: original.opportunityId, visibility: 'restricted'}]);
  });
  const visible = await readCohort(worker, {...query, limit: 1});
  assert.deepEqual(visible.submissions, [attested]);
  assert.equal(visible.nextBefore, null);
  assert.deepEqual(visible.cohort.totals, firstOnly.cohort.totals);
  assert.deepEqual(visible.cohort.coverage, firstOnly.cohort.coverage);
  console.log('PASS restricted evidence absent from rows, cursor, totals and gap counts');
  console.log('PASS cohort pages, repeats, ambiguous and missing joins, permission, testimony, scope and held read');
}

export async function conversationCohort(worker, {form, receipt, message, sent, reply, beforeReply, provider, submitAgain}) {
  const from = receipt.created_at, to = new Date(Date.parse(from) + 1).toISOString();
  const beforeSend = await readCohort(worker, args(form.id, from, to, to));
  assert.equal(beforeSend.cohort.totals.firstOutreach, 0);
  const accepted = await readCohort(worker, args(form.id, from, to, beforeReply));
  assert.equal(accepted.cohort.totals.firstOutreach, 1);
  assert.equal(accepted.cohort.totals.matchedReplies, 0);
  assert.equal(accepted.cohort.coverage.deliveryUnknown, 1);
  const first = accepted.submissions[0].evidence.firstOutreach;
  assert.equal(first.messageId, message.id);
  assert.equal(first.delivery, 'unknown');
  assert.equal(first.deliveredAt, null);
  assert.ok(first.acceptedAt > from && first.acceptedAt < reply.received_at);

  const cutoff = args(form.id, from, to, reply.received_at);
  const answered = await readCohort(worker, cutoff);
  assert.deepEqual(answered.cohort.totals, {enquiries: 1, opportunities: 1, createdOpportunities: 1, firstOutreach: 1,
    repliedOpportunities: 1, matchedReplies: 1, pairs: 1, firstOutreachDeliveredPairs: 0});
  assert.equal(answered.cohort.coverage.complete, false);
  assert.deepEqual(answered.submissions[0].evidence.firstReply, {
    signalId: reply.id, messageId: message.id, receivedAt: reply.received_at, occurredAt: reply.occurred_at,
  });

  // A delivery report can arrive late. Its event clock cannot rewrite the earlier observation.
  const events = [{event: 'delivered', timestamp: Math.floor(Date.parse(first.acceptedAt) / 1000),
    email: sent.personalizations[0].to[0].email, sg_event_id: crypto.randomUUID(),
    rer_product: 'orbit', rer_delivery_id: sent.custom_args.rer_delivery_id}];
  const headers = await provider.headers('sendgrid', new TextEncoder().encode(JSON.stringify(events)), '192.0.2.37');
  for (let i = 0; i < 2; i++) assert.equal((await worker.request('/api/v1/mail/events/sendgrid', events, headers)).status, 200);
  assert.deepEqual(await readCohort(worker, cutoff), answered);
  const delivered = await readCohort(worker, args(form.id, from, to));
  assert.equal(delivered.cohort.totals.firstOutreachDeliveredPairs, 1);
  assert.equal(delivered.submissions[0].evidence.firstOutreach.delivery, 'reported');

  await submitAgain();
  const input = args(form.id, from);
  const repeated = await allPages(worker, input);
  assert.deepEqual(repeated.cohort.totals, {...delivered.cohort.totals, enquiries: 2});
  assert.equal(repeated.submissions[0].repeatOf, receipt.id);
  assert.equal(repeated.submissions[0].evidence, null);
  const later = await readCohort(worker, args(form.id, repeated.submissions[0].created_at));
  assert.equal(later.cohort.totals.firstOutreach, 0);
  assert.equal(later.cohort.totals.matchedReplies, 0);

  const another = await submitAgain('temporary@workshop.example.test');
  const wider = args(form.id, from);
  const available = await readCohort(worker, wider);
  const other = available.submissions[0];
  assert.equal(other.id, another);
  assert.ok(other.contact_id && other.opportunityId && other.signal_id);
  const removed = await worker.native('/api/v1/records/contact/' + other.contact_id, {confirmed: true}, 'DELETE');
  assert.equal(removed.status, 200);
  const redacted = await readCohort(worker, wider);
  assert.equal(redacted.cohort.snapshot.roster, available.cohort.snapshot.roster);
  assert.notEqual(redacted.cohort.snapshot.evidence, available.cohort.snapshot.evidence);
  assert.equal(redacted.cohort.coverage.missing_signal, 1);
  assert.equal(redacted.cohort.coverage.visibleComplete, false);
  assert.equal(redacted.submissions[0].evidence, null);
  assert.deepEqual(redacted.cohort.totals, {...repeated.cohort.totals, enquiries: 3});
  for (const id of [other.contact_id, other.signal_id, other.opportunityId]) assert.ok(!JSON.stringify(redacted).includes(id));
  console.log('PASS contact erasure leaves only an unlinked receipt in the cohort');

  const forms = '/api/v2/workspaces/workspace/forms';
  const operation = forms + '/publications/' + receipt.operation_id;
  assert.equal((await worker.native(operation + '/withdraw', {})).status, 200);
  assert.equal((await worker.request('/p/workshop')).status, 404);
  const revision = await worker.native(forms, {id: form.id, revision: form.revision,
    form: {...form.form, createOpportunity: false}, landing: form.landing});
  assert.equal(revision.status, 200);
  assert.equal((await revision.json()).form.createOpportunity, false);
  const retired = await readCohort(worker, input);
  assert.equal(retired.cohort.snapshot.roster, repeated.cohort.snapshot.roster);
  assert.notEqual(retired.cohort.snapshot.evidence, repeated.cohort.snapshot.evidence);
  assert.deepEqual(retired.cohort, {...repeated.cohort, snapshot: retired.cohort.snapshot});
  assert.deepEqual(retired.submissions, repeated.submissions.map(row => ({...row, publicationStateNow: 'withdrawn'})));
  assert.equal(retired.submissions[1].createOpportunity, true);
  assert.equal(retired.submissions[1].formRevision, form.revision);
  console.log('PASS enquiry cutoff, exact signed reply and replay, late delivery, repeat and retired revision');
}
