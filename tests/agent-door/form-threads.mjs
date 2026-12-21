// After build: pnpm exec tsx tests/agent-door/form-threads.mjs
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {formsWorker} from '../support/forms-worker.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {inbound} from './form-reply.mjs';
import {incompleteReplies} from './reply-cutoff.mjs';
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

// Exercise the other correspondence store and a real operator correction.
// The deleted link cannot be reconstructed from the current association.
async function capturedReply(deal,contactId,reference) {
  const before = now(), subject = 'Captured workshop reply', body = 'Please reserve an afternoon.';
  const raw = ['From: '+email,'To: owner@orbit.example.test','Subject: '+subject,
    'Date: '+new Date(Date.now()-60000).toUTCString(),'Message-ID: <capture@threads.example.test>',
    'In-Reply-To: '+reference,'Content-Type: text/plain; charset=utf-8','',body].join('\r\n');
  const files = new FormData();
  files.append('files',new File([raw],'reply.eml',{type:'message/rfc822'}));
  const upload = await native('/api/v1/capture/imports',files);
  assert.equal(upload.status,201,await upload.text());
  const {signals} = (await call('orbit.signals.list',{opportunity_id:deal},'signals:read')).data;
  const {id,received_at:asOf} = signals.find(s=>s.subject===subject);
  const read = (reply_opportunity_id,through=asOf) =>
    call('orbit.signals.read',{id,asOf:through,reply_opportunity_id},'signals:read');
  assert.equal((await read(deal,before)).code,'resource_unavailable');
  assert.ok(!JSON.stringify(await read()).includes(body));
  const linked = (await read(deal)).data;
  assert.deepEqual(linked.replyReceipt,{source:'capture',recorded_at:asOf});
  assert.equal(linked.reply.body,body);
  const review = await call('orbit.signals.read',{id,asOf,reply_opportunity_id:deal,reply_contact_id:contactId},
    'signals:read drafts:read');
  assert.deepEqual(review.data.parent,{status:'unknown'});
  assert.doesNotMatch(JSON.stringify(review.data),/@|afternoon|subject|body/i);

  const stage_id = (await call('orbit.records.read',{kind:'opportunity',id:deal},'records:read')).data.fields.stage_id;
  const saved = await native('/api/v1/records/opportunity',{title:'Other project',stage_id,value_cents:0,
    contact_ids:[contactId],primary_contact_id:contactId});
  assert.equal(saved.status,201);
  const {id:other} = await saved.json();
  const path = '/api/v1/capture/signals/'+id+'/deal-links';
  const {revision} = await (await native(path)).json();
  assert.equal((await native(path,{opportunityId:other,revision,requestId:crypto.randomUUID()})).status,200);
  const old = (await read(other)).data;
  assert.ok(!old.links.some(l=>l.record_type==='opportunity'));
  assert.equal(old.reply,null);
  assert.equal(old.coverage.complete,false);
  assert.equal((await read(deal)).data.reply,null);
  const corrected = (await read(other,now())).data;
  const changed = corrected.links.find(l=>l.record_id===other).linked_at;
  assert.ok(changed>asOf);
  assert.equal((await read(other,changed)).data.reply.body,body);
  assert.equal((await native('/api/v1/records/contact/'+contactId,
    {base:{contactability:'contactable'},changes:{contactability:'do_not_contact'}},'PATCH')).status,200);
  const suppressed = (await read(other,changed)).data;
  assert.equal(suppressed.reply,null);
  assert.equal(suppressed.links.find(l=>l.record_id===contactId).contactabilityNow,'do_not_contact');
  console.log('PASS capture receipt, native relink, missing old link, inclusive new link and later stop');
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
  const mail = await call('orbit.drafts.read', {opportunity_id:deal,contact_id:contactId,asOf:receipt.evidence.firstOutreach.acceptedAt}, 'drafts:read');
  assert.deepEqual(mail.data.messages.map(m=>[m.store,m.id,m.acceptedAt,m.delivery]),
    [['opportunity',first,receipt.evidence.firstOutreach.acceptedAt,'unknown']]);
  await incompleteReplies(worker,deal,contactId);
  await capturedReply(deal,contactId,a);
  assert.equal(sends.length,2);
  console.log('PASS an existing deal on a second form inherits no prior outreach or replies');
  console.log('PASS native deal mail, by-hand exclusion, ambiguous references and two unique replies on one deal');
} finally {
  await worker.dispose();
}
