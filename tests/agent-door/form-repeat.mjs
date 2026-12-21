// After build: pnpm exec tsx tests/agent-door/form-repeat.mjs
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {autonomousPolicy, heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {formsWorker} from '../support/forms-worker.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {supplyMail} from './supply-mail.mjs';
import {retainedCohorts} from './form-retained.mjs';
import {inbound} from './form-reply.mjs';
import {allPages, readCohort, scopes} from './form-cohort.mjs';

const provider = mailTransportKeys(), sends = [];
const worker = await formsWorker({parseKey: provider.bindings.SENDGRID_PARSE_PUBLIC_KEY,
  eventKey: provider.bindings.SENDGRID_WEBHOOK_PUBLIC_KEY, sends});
const {native, call, request} = worker;
const now = () => new Date().toISOString();
const tool = 'orbit.forms.submissions', grants = scopes.join(' ');
const path = '/api/v2/workspaces/workspace/forms';
const email = 'again@repeat.example.test';
const refusal = 'No thank you. Please do not contact me again.';

async function publish() {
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
  return {formId, from, submit};
}

async function operator(route, body) {
  const result = await native('/api/v1/' + route, body);
  assert.ok(result.ok, route + ' HTTP ' + result.status);
  return result.json();
}

async function held(input, snapshot) {
  const pending = await call(tool, input, grants);
  assert.equal(pending.data, undefined);
  const route = '/agents/api/approvals/' + pending.meta['com.runeditrun/approval'].id;
  const {approval} = await (await native(route)).json();
  assert.deepEqual(approval.summary.nativeTarget, {kind: 'form_cohort', id: snapshot.evidence});
  const decision = {revision: approval.revision, summary_sha256: approval.summary_sha256};
  assert.equal((await worker.agentPost(route + '/approve', decision)).status, 403);
  return {
    approve: async () => (await (await native(route + '/approve', decision)).json()).approval,
    collect: (args = input) => call(tool, args, grants, pending.requestState),
  };
}

function guarded(input, expected, before) {
  return {...input, cohort: {...input.cohort, expected}, before, limit: 1};
}

async function changed(args) {
  const response = await call(tool, args, grants);
  assert.equal(response.data, undefined);
  assert.equal(response.code, 'revision_conflict');
  assert.doesNotMatch(JSON.stringify(response.meta), /restricted|enquiries|coverage|snapshot/);
}

try {
  await worker.adopt();
  const {formId, from, submit} = await publish();
  const {approve, reply, report} = supplyMail({worker, provider, sends, operator});
  const original = await submit(email);
  const pair = {opportunityId: original.opportunityId, contactId: original.contact_id};
  const a = await approve(pair);
  const repeat = await submit(email);
  assert.equal(repeat.repeatOf, original.id);
  const to = now(), b = await approve(pair, true);
  const post = await inbound(worker, provider, email, a.reference + ' ' + b.reference,
    '<declined@repeat.example.test>', refusal);
  for (let i = 0; i < 2; i++) assert.equal((await post()).status, 200);
  const window = {formId, cohort: {from: repeat.created_at, to, asOf: now()}};
  const narrow = await readCohort(worker, window);
  const wide = await readCohort(worker, {formId, cohort: {...window.cohort, from}});
  assert.equal(wide.cohort.totals.enquiries, 2);
  assert.equal(wide.cohort.coverage.ambiguousReplies, 1);
  assert.equal(wide.cohort.totals.matchedReplies, 0);
  assert.equal(narrow.submissions[0].evidence.firstOutreach.messageId, b.id);

  const quiet = await readCohort(worker, {formId, cohort: {...window.cohort, asOf: to}});
  assert.equal(quiet.cohort.totals.firstOutreach, 0);
  assert.equal(quiet.cohort.coverage.visibleComplete, false);
  assert.deepEqual(quiet.submissions[0].evidence.humanReplies, []);
  const evidence = narrow.submissions[0].evidence;
  assert.equal(evidence.firstReply, null);
  assert.deepEqual(evidence.humanReplies, wide.submissions[1].evidence.humanReplies);
  assert.equal(evidence.humanReplies.length, 1);
  const [human] = evidence.humanReplies;
  assert.equal(human.attribution, 'ambiguous');
  assert.equal(human.messageId, null);
  assert.doesNotMatch(JSON.stringify(narrow), /Confidential|No thank you|Private mail|do not contact me/i);
  const sensitive = {id: human.signalId, reply_opportunity_id: pair.opportunityId, asOf: window.cohort.asOf};
  const readReply = () => call('orbit.signals.read', sensitive, 'signals:read');
  const limited = autonomousPolicy();
  limited.rules.push({id: 'hold-text', class: 'sensitive', do: 'blocked'});
  await worker.adopt(limited);
  assert.equal((await readReply()).code, 'policy_blocked');
  assert.deepEqual(await readCohort(worker, window), narrow);
  await worker.adopt();
  const recovered = (await readReply()).data;
  assert.equal(recovered.signal.received_at, human.receivedAt);
  assert.equal(recovered.reply.body, refusal);
  const mail = (await call('orbit.drafts.read', {opportunity_id: pair.opportunityId, contact_id: pair.contactId,
    asOf: window.cohort.asOf}, 'drafts:read')).data.messages;
  assert.deepEqual(mail.map(m => [m.id, m.store]), [[a.id, 'opportunity'], [b.id, 'record']]);
  assert.ok(mail[0].acceptedAt < repeat.created_at && mail[1].acceptedAt > repeat.created_at);
  console.log('PASS exact refusal recovered by sensitive read from a verified ambiguous signal');

  const control = await submit('single@repeat.example.test');
  const one = await approve({opportunityId: control.opportunityId, contactId: control.contact_id});
  await report(one, now());
  await reply(one);
  const fixed = {formId, cohort: {from, to: now(), asOf: now()}};
  const before = await allPages(worker, fixed);
  assert.equal(before.cohort.totals.enquiries, 3);
  assert.equal(before.submissions[0].evidence.firstReply.messageId, one.id);
  assert.equal(before.cohort.totals.matchedReplies, 1);
  assert.equal(before.cohort.totals.repliedOpportunities, 1);
  assert.equal(before.submissions[0].evidence.humanReplies[0].attribution, 'matched');
  // A later reply naming only the older message stays real but cannot be
  // credited in the repeat window. The original cutoff must stay stable.
  await reply(a);
  const later = await readCohort(worker, {formId, cohort: {...window.cohort, asOf: now()}});
  assert.equal(later.cohort.totals.matchedReplies, 0);
  assert.equal(later.cohort.coverage.unmatchedReplies, 1);
  assert.deepEqual(later.submissions[0].evidence.humanReplies.map(r => r.attribution), ['ambiguous', 'unmatched']);
  await reply(b);
  const unique = await readCohort(worker, {formId, cohort: {...window.cohort, asOf: now()}});
  assert.equal(unique.cohort.totals.matchedReplies, 1);
  assert.equal(unique.cohort.totals.repliedOpportunities, 1);
  assert.equal(unique.cohort.coverage.ambiguousReplies, 1);
  assert.equal(unique.cohort.coverage.unmatchedReplies, 1);
  assert.equal(unique.submissions[0].evidence.firstReply.messageId, b.id);
  assert.deepEqual(unique.submissions[0].evidence.humanReplies.map(r => r.messageId), [null, null, b.id]);
  assert.deepEqual(await readCohort(worker, window), narrow);
  console.log('PASS one true match for B alongside A-only and A+B replies in the repeat window');

  const cursor = before.submissions[0].id;
  await changed(guarded(fixed, narrow.cohort.snapshot));
  assert.equal((await native('/api/v1/records/contact/' + pair.contactId,
    {base: {contactability: 'contactable'}, changes: {contactability: 'do_not_contact'}}, 'PATCH')).status, 200);

  const stopped = await readCohort(worker, fixed);
  assert.equal(stopped.cohort.snapshot.roster, before.cohort.snapshot.roster);
  assert.notEqual(stopped.cohort.snapshot.evidence, before.cohort.snapshot.evidence);
  assert.deepEqual(stopped.cohort.totals, before.cohort.totals);
  assert.equal(stopped.cohort.coverage.doNotContactNow, 2);
  assert.deepEqual(stopped.submissions[2].evidence.humanReplies, [human]);
  assert.equal(stopped.submissions[2].contactabilityNow, 'do_not_contact');
  assert.equal((await readReply()).data.reply, null);
  await changed(guarded(fixed, before.cohort.snapshot, cursor));
  console.log('PASS a later native stop changes evidence on another page, hides text and retains the signal');

  const policy = heldPolicy();
  policy.rules = policy.rules.filter(rule => rule.class === '*');
  await worker.adopt(policy);
  const executed = await held(fixed, stopped.cohort.snapshot);
  assert.equal((await executed.approve()).state, 'executed');
  assert.deepEqual((await executed.collect()).data, stopped);
  assert.equal((await executed.collect(window)).code, 'invalid_arguments');
  const pending = await held({...fixed, limit: 1}, stopped.cohort.snapshot);

  // Change just the access precondition with this disposable Worker stopped.
  await worker.restart(async db => {
    const changed = await db.prepare("UPDATE graph_records SET visibility='restricted' WHERE kind='opportunity' AND id=? RETURNING id")
      .bind(pair.opportunityId).first('id');
    assert.equal(changed, pair.opportunityId);
  });
  assert.equal((await pending.approve()).code, 'approval_evidence_changed');
  for (const read of [executed, pending]) {
    const result = await read.collect();
    assert.equal(result.code, 'approval_evidence_changed');
    assert.equal(result.data, undefined);
  }
  await worker.adopt();
  await changed(guarded(fixed, stopped.cohort.snapshot, cursor));
  await changed(guarded(fixed, stopped.cohort.snapshot));
  const after = await readCohort(worker, fixed);
  assert.equal(after.cohort.totals.enquiries, 1);
  assert.deepEqual({
    repeatMatches: narrow.cohort.totals.matchedReplies,
    repeatAmbiguous: narrow.cohort.coverage.ambiguousReplies,
    historicalComplete: after.cohort.coverage.complete,
  }, {repeatMatches: 0, repeatAmbiguous: 1, historicalComplete: false});
  assert.notEqual(after.cohort.snapshot.roster, stopped.cohort.snapshot.roster);
  assert.equal(after.cohort.coverage.visibleComplete, true);
  assert.equal(after.cohort.coverage.reason, 'retained_records_only');
  assert.deepEqual(after.submissions, [before.submissions[0]]);
  assert.equal(after.nextBefore, null);
  assert.deepEqual(after.cohort.totals, {enquiries: 1, opportunities: 1, createdOpportunities: 1, firstOutreach: 1,
    repliedOpportunities: 1, matchedReplies: 1, pairs: 1, firstOutreachDeliveredPairs: 1});
  for (const id of [original.id, repeat.id, pair.contactId, pair.opportunityId, human.signalId, a.id, b.id])
    assert.ok(!JSON.stringify(after).includes(id));
  assert.doesNotMatch(JSON.stringify(after), /restricted|hidden|No thank you|Private mail|Confidential/);
  assert.equal(sends.length, 3);
  console.log('PASS ambiguous cross-store refusal on repeat and reduced visibility after three enquiries');
  await retainedCohorts(worker, {pair, mail, fixed, window, stopped, repeat, one, reply});
  assert.equal(sends.length, 3);
} finally {
  await worker.dispose();
}
