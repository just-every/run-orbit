import {nextMailDate,expectReturn} from '../support/return-mailbox.ts';
import assert from 'node:assert/strict';
import {autonomousPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {conversationCohort, stoppedCohort} from './form-cohort.mjs';
import {replyCutoff} from './reply-cutoff.mjs';
import {reviewedConsent} from '../support/delegation-consent.mjs';
import {random} from '../../src/core/features/delegation/protocol.ts';
import {challenge} from '../../src/core/features/delegation/token.ts';

export async function inbound(worker, provider, from, reference, messageId, text, extraHeaders = [], route) {
  const form = new FormData();
  form.set('from', from);
  const destination = route ?? worker.returnRoutes.get(reference.split(' ')[0]);
  if (destination) {
    form.set('to', destination);
    form.set('envelope', JSON.stringify({from, to:[destination]}));
  }
  form.set('subject', 'Re: Your workshop enquiry');
  form.set('text', text);
  form.set('headers', [`Message-ID: ${messageId}`, `Date: ${await nextMailDate()}`,
    `In-Reply-To: ${reference}`, `References: ${reference}`, ...extraHeaders].join('\r\n'));
  const request = new Request('https://orbit.example.test/', {method: 'POST', body: form});
  const raw = new Uint8Array(await request.arrayBuffer());
  const type = {'Content-Type': request.headers.get('content-type')};
  assert.equal((await worker.inbound(raw, type)).status, 401);
  const headers = {...type, ...await provider.headers('reply', raw, '192.0.2.29')};
  return () => worker.inbound(raw, headers);
}

export async function matchedReply({worker, mail, manager, read, signals, signal, ids, form, receipt, id, privateDraft, catalogue, submitAgain}) {
  const {call, native} = worker;
  const {sends, provider} = mail;
  const {revision, recipientEmail} = privateDraft;
  const exact = {id: privateDraft.id, revision, evidence_id: receipt.signal_id, idempotency_key: crypto.randomUUID()};
  const contact = (args = exact, scope = 'outreach:send') => call('orbit.prospects.contact', args, scope);
  assert.equal((await contact(exact, 'drafts:write')).status, 403);
  assert.equal((await contact({...exact, evidence_id: receipt.id, idempotency_key: crypto.randomUUID()})).code, 'resource_unavailable');
  // Deny a correctly linked request even during permitted recipient hours.
  const restricted = autonomousPolicy();
  restricted.rules.push({id: 'deny-send', class: 'external', do: 'blocked'});
  await worker.adopt(restricted);
  const path = '/api/v1/workbench/drafts/' + exact.id;
  const previewTime = async () => (await native(path + '/approval-preview')).json();
  const beforeCall = await previewTime();
  const denial = await contact();
  const afterCall = await previewTime();
  const expected = [beforeCall, afterCall].map(p => p.quietHours ? 'outside_sending_hours' : 'policy_blocked');
  assert.ok(expected.includes(denial.code), denial.code);
  console.log('PASS denied exact outreach', denial.code);
  await worker.adopt(undefined, {revoked: {agents: [], consents: ['forms-consent']}});
  assert.equal((await contact()).status, 401);
  assert.equal(sends.length, 0);

  // Only the operator reviews and approves. No agent send or clock override.
  const render = '/api/v1/library/drafts/' + exact.id + '/render';
  const review = await (await native(render)).json();
  assert.equal(review.revision, revision);
  assert.equal(review.recipientEmail, recipientEmail);
  assert.equal(review.subject, privateDraft.subject);
  assert.equal(review.body, privateDraft.body);
  assert.equal((await native(render, {revision, reviewHash: review.reviewHash})).status, 200);
  const preview = await previewTime();
  assert.equal(preview.available, true);
  const approval = {revision, quietHoursConfirmation: preview.localTime};
  assert.equal((await worker.agentPost(path + '/approve', approval)).status, 401);
  assert.equal((await native(path + '/approve', {...approval, revision: revision + 1})).status, 409);
  assert.equal(sends.length, 0);
  const approved = await native(path + '/approve', approval);
  assert.equal(approved.status, 200);
  const message = await approved.json();
  assert.equal(message.state, 'accepted');
  assert.equal((await native(path + '/approve', approval)).status, 409);
  assert.equal(sends.length, 1);
  const [sent] = sends;
  assert.deepEqual(sent.personalizations.map(p => p.to.map(t => t.email)), [[recipientEmail]]);
  assert.equal(sent.subject, privateDraft.subject);
  assert.equal(sent.content[0].value, privateDraft.body);
  const reference = sent.headers['Message-ID'];
  assert.ok(reference);
  await worker.adopt();
  assert.equal((await contact({...exact, idempotency_key: crypto.randomUUID()})).code, 'resource_unavailable');
  assert.equal(sends.length, 1);
  const resource = await call('', {uri: 'orbit://outreach/' + message.id}, 'drafts:read');
  const delivery = JSON.parse(resource.contents[0].text);
  assert.equal(delivery.id, message.id);
  assert.equal(delivery.draft_id, exact.id);
  assert.equal(delivery.revision, revision);
  assert.equal(delivery.recipient_email, recipientEmail);
  assert.equal(delivery.state, 'accepted');
  const replies = async () => (await signals(id)).filter(row => row.type === 'email.replied');
  const wrong = await inbound(worker, provider, recipientEmail, '<wrong@example.test>', '<other@example.test>', 'Unrelated');
  await expectReturn(await wrong(), 'unlinked');
  assert.deepEqual(await replies(), []);
  const namesake = await inbound(worker, provider, 'lee2@workshop.example.test', reference, '<namesake@example.test>', 'Other sender');
  await expectReturn(await namesake(), 'conflict');
  assert.deepEqual(await replies(), []);
  // Only the retained wire Reply-To routes a return. The From mailbox cannot stand in for it.
  assert.notEqual(worker.returnRoutes.get(reference), 'seller@orbit.example.test');
  const fromRoute = await inbound(worker, provider, recipientEmail, reference, '<from-route@example.test>', 'Routed to From', [],
    'seller@orbit.example.test');
  await expectReturn(await fromRoute(), 'conflict');
  assert.deepEqual(await replies(), []);
  const rotated = 'rotated@orbit.example.test';
  await worker.restart(async db => {
    assert.equal(await db.prepare('SELECT reply_to FROM record_mail_outbound_return_routes WHERE outbound_id=?')
      .bind(message.id).first('reply_to'), sent.reply_to.email);
  }, rotated);
  const currentRoute = await inbound(worker, provider, recipientEmail, reference, '<rotated@example.test>', 'New settings', [], rotated);
  await expectReturn(await currentRoute(), 'conflict');
  assert.deepEqual(await replies(), []);
  const automatic = await inbound(worker, provider, recipientEmail, reference, '<auto@example.test>',
    'Out of office', ['Auto-Submitted: auto-replied']);
  await expectReturn(await automatic(), 'applied');
  assert.equal((await signals(id)).filter(row => row.type === 'sendgrid-replies:email.auto_replied').length, 1);
  assert.deepEqual(await replies(), []);
  const event = '<buyer-reply@example.test>';
  const body = 'We have twelve participants. Could we book a Tuesday workshop?';
  const submit = await inbound(worker, provider, recipientEmail, reference, event, body);
  assert.deepEqual(await replies(), []);
  const beforeReply = new Date().toISOString();
  const lost = await submit();
  assert.equal(lost.status, 200);
  await lost.body.cancel();
  await worker.restart(async db => {
    const row = await db.prepare(`SELECT message_id, contact_id, opportunity_id, mailbox_source_id, mailbox_address
      FROM record_mail_outbound_messages WHERE id=?`).bind(message.id).first();
    assert.deepEqual(row, {message_id: reference, contact_id: receipt.contact_id, opportunity_id: id,
      mailbox_source_id: null, mailbox_address: null});
    // Orbit's own route survives the restart unchanged and cannot be rewritten.
    const route = 'SELECT reply_to, message_id FROM record_mail_outbound_return_routes WHERE outbound_id=?';
    assert.deepEqual((await db.prepare(route).bind(message.id).all()).results,
      [{reply_to: worker.returnRoutes.get(reference), message_id: reference}]);
    await assert.rejects(db.prepare('UPDATE record_mail_outbound_return_routes SET reply_to=? WHERE outbound_id=?')
      .bind('seller@orbit.example.test', message.id).run(), /immutable/);
    assert.equal(await db.prepare('SELECT count(*) n FROM unlinked_replies WHERE opportunity_id IS NULL').first('n'), 4);
    assert.equal(await db.prepare("SELECT count(*) n FROM signals WHERE type='email.replied'").first('n'), 1);
  });
  // A later manager can recover the pair without receiving the provider's response.
  const page = await manager('forms.submissions', {formId: form.id}, 'forms:submissions');
  assert.deepEqual(page.submissions, [receipt]);
  const intake = await signal(page.submissions[0].signal_id);
  assert.deepEqual(ids(intake, 'opportunity'), [id]);
  const persisted = await replies();
  assert.equal(persisted.length, 1);
  await expectReturn(await submit(), 'duplicate-of-applied');
  const found = await replies();
  assert.deepEqual(found, persisted);
  const reply = await signal(found[0].id);
  assert.equal(reply.signal.source_id, 'sendgrid-replies');
  assert.equal(reply.signal.source_event_id, event);
  assert.deepEqual(ids(reply, 'contact'), [receipt.contact_id]);
  assert.deepEqual(ids(reply, 'opportunity'), [id]);
  assert.ok(!JSON.stringify([reply, found]).includes(body));
  const sensitive = {id: reply.signal.id, reply_opportunity_id: id};
  assert.equal((await call('orbit.signals.read', sensitive, 'records:read')).status, 403);
  const limited = autonomousPolicy();
  limited.rules.push({id: 'deny-body', class: 'sensitive', do: 'blocked'});
  await worker.adopt(limited);
  assert.deepEqual(await signal(reply.signal.id), reply);
  assert.equal((await call('orbit.signals.read', sensitive, 'signals:read')).code, 'policy_blocked');
  assert.equal((await call('orbit.signals.read', {...sensitive, asOf:reply.signal.received_at}, 'signals:read')).code, 'policy_blocked');
  await worker.adopt();
  const correspondence = args => manager('signals.read', args, 'signals:read');
  assert.equal((await correspondence({...sensitive, reply_opportunity_id: crypto.randomUUID()})).reply, null);
  assert.equal((await correspondence(sensitive)).reply.body, body);
  const person = await read('contact', receipt.contact_id);
  assert.equal(person.fields.email, recipientEmail);
  assert.equal(person.fields.contactability, 'contactable');
  const before = await read('opportunity', id);
  assert.equal(before.fields.lifecycle, 'open');
  assert.equal(before.fields.owner_id, privateDraft.authorId);
  assert.deepEqual(before.contacts, [{id: receipt.contact_id, primary: true}]);
  assert.deepEqual(before.movementHistory, []);
  assert.equal(before.stage_name, 'Open');
  assert.ok(reply.signal.received_at > privateDraft.createdAt);
  console.log('PASS signed reply after approval, lost responses, duplicate, wrong reference and sensitive read');

  // Only now does the seller choose to qualify. Re-read the connector after the move.
  const connector = await connect(worker, id);
  const original = await connector.evidence();
  assert.equal(original.fields.stage_id, before.fields.stage_id);
  const pipeline = catalogue.stages.find(s => s.stage_id === before.fields.stage_id).pipeline_id;
  const targets = catalogue.stages.filter(s => s.pipeline_id === pipeline && s.stage_name === 'Qualified');
  assert.equal(targets.length, 1);
  const stage = targets[0].stage_id;
  const qualify = {kind: 'opportunity', id, fields: {stage_id: stage}, expected_revision: before.ref.revision,
    idempotency_key: crypto.randomUUID()};
  // The response is lost. Retry only the same operation.
  assert.equal((await call('orbit.records.update', qualify, 'records:write')).status, 200);
  assert.equal((await manager('records.update', qualify, 'records:write')).id, id);
  const after = await read('opportunity', id);
  assert.equal(after.fields.lifecycle, 'open');
  assert.equal(after.fields.stage_id, stage);
  assert.equal(after.fields.owner_id, before.fields.owner_id);
  assert.deepEqual(after.contacts, before.contacts);
  assert.equal(after.movementHistory.length, 1);
  const [move] = after.movementHistory;
  assert.equal(move.actor_id, privateDraft.authorId);
  assert.equal(move.current, stage);
  assert.ok(move.occurred_at > reply.signal.received_at);
  const current = await connector.evidence();
  assert.notEqual(current.revision, original.revision);
  assert.equal(current.fields.stage_id, stage);
  await connector.revoke();
  assert.equal((await correspondence(sensitive)).reply.body, body);
  assert.deepEqual(await signal(reply.signal.id), reply);
  await conversationCohort(worker, {form, receipt, message, sent, reply: reply.signal, beforeReply, provider, submitAgain});
  await replyCutoff(worker, {receipt, message, sensitive, beforeReply, signal:reply.signal, body, stage});
  await worker.stop();
  await worker.restart(async db => {
    assert.equal(await db.prepare('SELECT count(*) n FROM record_mail_outbound_messages').first('n'), 1);
    assert.equal(await db.prepare("SELECT count(*) n FROM signals WHERE type='email.replied'").first('n'), 1);
  });
  await stoppedCohort(worker, form, receipt);
  assert.equal((await contact()).status, 401);
  assert.equal((await call('orbit.signals.read', sensitive, 'signals:read')).status, 401);
  assert.equal((await call('orbit.signals.read', {...sensitive, asOf:reply.signal.received_at}, 'signals:read')).status, 401);
  assert.equal((await call('orbit.drafts.read', {opportunity_id:id, asOf:beforeReply}, 'drafts:read')).status, 401);
  assert.equal((await call('orbit.records.update', qualify, 'records:write')).status, 401);
  assert.equal(sends.length, 1);
  console.log('PASS separate qualification, exact connector, revocation and Stop', {
    formId: form.id, operation_id: receipt.operation_id, submission: receipt.id, signal_id: receipt.signal_id, contact_id: receipt.contact_id,
    opportunity_id: id, draft: exact.id, outreach: message.id, reply: reply.signal.id,
    received_at: reply.signal.received_at, stage_id: stage, movement: move.id, qualified: move.occurred_at,
    installationId: current.installationId, target: current.target,
  });
}

// Independent native consent, limited to this opportunity. Never follow the callback off Worker.
async function connect({native, formPost, request}, id) {
  const target = 'opportunities/' + id;
  const client_id = 'workshop', redirect_uri = 'https://booking.example.test/callback';
  assert.equal((await formPost('/delegation/clients', {id: client_id, redirect_uri}, true)).status, 303);
  const verifier = random(), state = random();
  const input = {client_id, redirect_uri, state, response_type: 'code', account_id: 'workspace',
    code_challenge: await challenge(verifier), code_challenge_method: 'S256',
    scope: 'crm.evidence.read', targets: JSON.stringify([target])};
  const consent = await formPost('/delegation/authorize', await reviewedConsent(input, native), true);
  assert.equal(consent.status, 303);
  const callback = new URL(consent.headers.get('Location'));
  assert.equal(callback.origin + callback.pathname, redirect_uri);
  assert.ok(callback.searchParams.get('state') === state);
  const root = '/api/delegation/v1';
  const exchange = await formPost(root + '/token', {client_id, redirect_uri, grant_type: 'authorization_code',
    code: callback.searchParams.get('code'), code_verifier: verifier});
  assert.equal(exchange.status, 200);
  const {access_token} = await exchange.json();
  const get = (path, body) => request(root + path, body, {Authorization: 'Bearer ' + access_token});
  const identity = await (await get('/identity')).json();
  assert.ok(identity.installationId);
  assert.deepEqual(identity.targets, [target]);
  const {items} = await (await get('/records?kind=crm.opportunity')).json();
  assert.deepEqual(items.map(row => row.target), [target]);
  const query = '?target=' + encodeURIComponent(target);
  async function evidence() {
    const record = await (await get('/evidence' + query)).json();
    assert.equal(record.provider, 'orbit');
    assert.equal(record.installationId, identity.installationId);
    assert.equal(record.target, target);
    const {opportunity, contacts, company} = JSON.parse(record.text);
    assert.equal(opportunity.id, id);
    assert.equal(opportunity.lifecycle, 'open');
    assert.deepEqual(contacts, []);
    assert.equal(company, null);
    const check = await (await get('/check' + query)).json();
    assert.ok(record.revision);
    assert.equal(check.revision, record.revision);
    assert.equal(check.installationId, identity.installationId);
    assert.equal(check.target, target);
    return {...record, fields: opportunity};
  }
  async function revoke() {
    assert.equal((await get('/revoke', {})).status, 200);
    assert.equal((await get('/evidence' + query)).status, 401);
  }
  return {evidence, revoke};
}

// Mixed parents are never admitted. Separately exercise the historical reader
// with a retained ambiguity, as in supply-reply-links. Only add a competing
// reference to a different, genuinely received reply while the Worker is down.
// Never promote the held item, create a signal, or change a receipt or link.
export async function retainedAmbiguity(worker, provider, from, references, event, text) {
  const [parent, other] = references.split(' ');
  assert.ok(parent && other && parent !== other);
  assert.equal(worker.returnRoutes.get(parent), worker.returnRoutes.get(other));
  const held = await inbound(worker, provider, from, references, event, text);
  for (let i = 0; i < 2; i++) await expectReturn(await held(), 'unlinked');
  const separate = '<' + crypto.randomUUID() + '@retained.example.test>';
  const post = await inbound(worker, provider, from, parent, separate, text);
  await expectReturn(await post(), 'applied');
  await expectReturn(await post(), 'duplicate-of-applied');
  await worker.restart(async db => {
    assert.equal(await db.prepare('SELECT count(*) FROM unlinked_replies WHERE provider_event_id=? AND opportunity_id IS NULL')
      .bind(event).first('count(*)'), 1);
    assert.equal(await db.prepare("SELECT count(*) FROM signals WHERE source_id='sendgrid-replies' AND source_event_id=?")
      .bind(event).first('count(*)'), 0);
    const changed = await db.prepare(`UPDATE signals SET payload_json=json_set(payload_json,'$.data.references',?)
      WHERE source_id='sendgrid-replies' AND source_event_id=? AND type='email.replied'
      AND json_extract(payload_json,'$.data.references')=?
      RETURNING source_event_id, json_extract(payload_json,'$.data.references') AS parents`)
      .bind(references, separate, parent+' '+parent).all();
    assert.deepEqual(changed.results, [{source_event_id:separate, parents:references}]);
  });
  return separate;
}
