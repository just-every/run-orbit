// After build: pnpm exec tsx tests/agent-door/form-threads.mjs
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {formsWorker} from '../support/forms-worker.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {inbound} from './form-reply.mjs';
import {readCohort} from './form-cohort.mjs';

const provider = mailTransportKeys(), sends = [];
const worker = await formsWorker({parseKey: provider.bindings.SENDGRID_PARSE_PUBLIC_KEY, sends});
const {request, native, call} = worker;
const now = () => new Date().toISOString();
const email = 'reader@threads.example.test';

async function publish(slug, createOpportunity) {
  const write = async (name, input, scope = 'write') => {
    const result = await call('orbit.forms.' + name, {...input, idempotency_key: crypto.randomUUID()}, 'forms:' + scope);
    assert.ok(result.data, name + ' ' + result.code);
    return result.data;
  };
  const title = 'Synthetic threads';
  const saved = await write('create', {
    form: {title, fields: [{id: 'email', label: 'Email', required: true}], consentWording: null, createOpportunity},
    landing: {title, heading: title, paragraphs: ['Request details.']},
  });
  const formId = saved.id, capture = {maxRecords: 2, expiresAt: null};
  const compiled = await write('compile', {formId, slug, revision: saved.revision, reviewedHash: saved.hash, ...capture});
  const {operationId} = compiled;
  const {data: page} = await call('orbit.forms.inspect', {operationId}, 'forms:read');
  await write('publish', {operationId, state: page.state, authorityId: page.authorityId, formRevision: page.formRevision,
    artifactHash: page.hash, capture}, 'publish');
  return {formId, operationId, slug, revision: page.formRevision};
}

async function draft(deal, contactId, subject) {
  const created = await native('/api/v1/workbench/opportunities/' + deal + '/drafts', {
    contactId, subject, body: 'Private answer for the synthetic thread.',
  });
  assert.equal(created.status, 201);
  const {id} = await created.json();
  return {id, path: '/api/v1/workbench/drafts/' + id};
}

async function approve(deal, contactId, subject) {
  const {id, path} = await draft(deal, contactId, subject);
  const render = '/api/v1/library/drafts/' + id + '/render';
  const {revision, reviewHash, recipientEmail} = await (await native(render)).json();
  assert.equal(recipientEmail, email);
  assert.equal((await native(render, {revision, reviewHash})).status, 200);
  const preview = await (await native(path + '/approval-preview')).json();
  const response = await native(path + '/approve', {revision, quietHoursConfirmation: preview.localTime});
  assert.equal(response.status, 200);
  const message = await response.json();
  assert.equal(message.state, 'accepted');
  return message.id;
}

async function submit({formId, operationId, slug, revision}) {
  const path = '/api/public/forms/' + slug, idempotencyKey = crypto.randomUUID();
  const proof = await request(path + '/challenge', {idempotencyKey});
  assert.equal(proof.status, 200);
  const {token: fillToken} = await proof.json();
  assert.ok(fillToken);
  await wait(2100);
  const from = now();
  const result = await request(path, {idempotencyKey, operationId, revision, values: {email}, fillToken});
  assert.equal(result.status, 200);
  return {formId, from, to: now()};
}

try {
  await worker.adopt();
  const {formId, from, to} = await submit(await publish('threads', true));
  const check = async () => {
    const report = await readCohort(worker, {formId, cohort: {from, to, asOf: now()}});
    assert.equal(report.cohort.totals.enquiries, 1);
    assert.equal(report.cohort.totals.opportunities, 1);
    assert.doesNotMatch(JSON.stringify(report), /Private answer|Thread [AB]|Confidential/);
    return report;
  };
  const {opportunityId: deal, contact_id: contactId} = (await check()).submissions[0];
  const manual = await draft(deal, contactId, 'Hand delivery');
  assert.equal((await native(manual.path + '/sent-by-hand', {})).status, 200);
  assert.equal((await check()).cohort.totals.firstOutreach, 0);
  assert.equal(sends.length, 0);

  const first = await approve(deal, contactId, 'Thread A');
  const second = await approve(deal, contactId, 'Thread B');
  assert.equal(sends.length, 2);
  const [a, b] = sends.map(send => send.headers['Message-ID']);
  assert.ok(a && b && a !== b);
  const post = async (references, id) => {
    const deliver = await inbound(worker, provider, email, references, '<' + id + '@threads.example.test>', 'Confidential');
    assert.equal((await deliver()).status, 200);
    assert.equal((await deliver()).status, 200);
  };
  await post(a + ' ' + b, 'ambiguous');
  const uncertain = await check();
  assert.equal(uncertain.cohort.coverage.ambiguousReplies, 1);
  assert.equal(uncertain.cohort.totals.matchedReplies, 0);
  await post(b, 'one');
  await post(a, 'two');
  const witness = async () => {
    const result = await call('orbit.operations.read', {}, 'operations:read');
    assert.ok(result.data);
    return result.data;
  };
  const prior = await witness();
  const {cohort, submissions: [receipt]} = await check();
  assert.deepEqual(await witness(), prior);
  assert.equal(cohort.totals.firstOutreach, 1);
  assert.equal(cohort.totals.matchedReplies, 2);
  assert.equal(cohort.totals.repliedOpportunities, 1);
  assert.equal(cohort.coverage.deliveryUnknown, 1);
  assert.equal(receipt.evidence.firstOutreach.messageId, first);
  assert.equal(receipt.evidence.firstReply.messageId, second);
  assert.equal(receipt.evidence.matchedReplies, 2);
  assert.equal(sends.length, 2);
  // This publication can link an existing deal even though it creates none.
  const other = await submit(await publish('information', false));
  const later = await readCohort(worker, {formId: other.formId, cohort: {from, to: other.to, asOf: now()}});
  assert.equal(later.submissions[0].createOpportunity, false);
  assert.equal(later.submissions[0].opportunityId, deal);
  assert.equal(later.cohort.totals.enquiries, 1);
  assert.equal(later.cohort.totals.opportunities, 1);
  assert.equal(later.cohort.totals.createdOpportunities, 0);
  assert.equal(later.cohort.totals.firstOutreach, 0);
  assert.equal(later.cohort.totals.matchedReplies, 0);
  assert.deepEqual((await check()).cohort.totals, cohort.totals);
  console.log('PASS an existing deal on a second form inherits no prior outreach or replies');
  console.log('PASS native deal mail, by-hand exclusion, ambiguous references and two unique replies on one deal');
} finally {
  await worker.dispose();
}
