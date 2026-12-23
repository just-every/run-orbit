// After build: pnpm exec tsx tests/agent-door/form-first.mjs
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {formsWorker} from '../support/forms-worker.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {ownerCohorts, stoppedCohort} from './form-cohort.mjs';
import {matchedReply} from './form-reply.mjs';

const provider = mailTransportKeys();
await run({provider, eventKey: provider.bindings.SENDGRID_WEBHOOK_PUBLIC_KEY, parseKey: provider.bindings.SENDGRID_PARSE_PUBLIC_KEY, sends: []});
await run();

async function run(mail) {
  const worker = await formsWorker(mail);
  try {
    await journey(worker, mail);
  } finally {
    await worker.dispose();
  }
}

async function journey(worker, mail) {
  const {native, request, call} = worker;
  const forms = '/api/v2/workspaces/workspace/forms';
  const title = 'Workshop enquiry';
  const question = 'Please follow up about a workshop for our team.';
  const name = 'Lee Park';
  const email = 'lee@workshop.example.test';

  async function operator(path, body) {
    const response = await native(path, body);
    assert.ok(response.ok, path + ' HTTP ' + response.status);
    return response.json();
  }

  async function publish(slug, title, consentWording, createOpportunity = true, seller) {
    const saved = await operator(forms, {
      form: {title, consentWording, createOpportunity, companyByEmailDomain: true,
        assignment: seller ? {mode: 'fixed', operatorIds: [seller]} : {mode: 'unassigned', operatorIds: []},
        fields: [...['name', 'email', 'message', 'company'].map(id => ({id, label: id, required: id !== 'company'})),
          {id: 'campaign', label: 'Campaign', required: false, type: 'hidden', hidden: {value: 'autumn-mailer'}}]},
      landing: {title, heading: title, paragraphs: ['Tell us what you need.']},
    });
    const capture = {maxRecords: 5, expiresAt: new Date(Date.now() + 3600000).toISOString()};
    const page = await operator(forms + '/compile', {
      formId: saved.id, revision: saved.revision, reviewedHash: saved.hash, slug, ...capture,
    });
    const operation = forms + '/publications/' + page.operationId;
    await operator(operation + '/approve', {artifactHash: page.hash, formRevision: page.formRevision, capture});
    await operator(operation + '/publish', {});
    const published = await request(page.path);
    assert.equal(published.status, 200);
    assert.equal(await published.text(), page.html);
    return {slug, page};
  }

  // Anonymous visitor. No operator cookie, agent credentials or direct database setup.
  async function submission({slug, page}, address, consent) {
    const path = '/api/public/forms/' + slug, idempotencyKey = crypto.randomUUID();
    const challenge = await request(path + '/challenge', {idempotencyKey});
    assert.equal(challenge.status, 200);
    const input = {operationId: page.operationId, revision: page.formRevision, idempotencyKey,
      values: {name, email: address, message: question, company: 'Park Workshops'}, consent, fillToken: (await challenge.json()).token};
    await wait(2100);
    return async () => {
      const response = await request(path, input);
      assert.equal(response.status, 200);
      return response;
    };
  }

  async function manager(tool, args, scope) {
    const result = await call('orbit.' + tool, args, scope);
    assert.ok(result.data, tool + ' HTTP ' + result.status + ' ' + result.code);
    return result.data;
  }
  const submissions = (formId, page = {}) => manager('forms.submissions', {formId, ...page}, 'forms:submissions');
  const read = (kind, id) => manager('records.read', {kind, id}, 'records:read');
  const signals = async id => (await manager('signals.list', {opportunity_id: id}, 'signals:read')).signals;
  const signal = id => manager('signals.read', {id}, 'signals:read');
  const draft = async id => (await manager('drafts.read', {id}, 'drafts:read')).draft;
  const ids = (evidence, kind) => evidence.links.filter(link => link.record_type === kind).map(link => link.record_id);

  async function enquiry(formId, receipt) {
    const evidence = await signal(receipt.signal_id);
    assert.equal(evidence.signal.type, 'form.submitted');
    assert.deepEqual(receipt.tags, {campaign: 'autumn-mailer'});
    assert.equal(evidence.signal.source_id, 'form:' + formId);
    assert.equal(evidence.signal.source_event_id, receipt.id);
    assert.equal(evidence.signal.received_at, receipt.created_at);
    assert.deepEqual(ids(evidence, 'contact'), [receipt.contact_id]);
    assert.doesNotMatch(JSON.stringify([receipt, evidence]), /@|Please follow up/);
    // What the person wrote is one named read away, marked as their own words.
    const {enquiry: words} = await manager('signals.read', {id: receipt.signal_id, customer_words: true}, 'signals:read');
    assert.equal(words.said_by, 'customer');
    assert.ok(words.answers.some(item => item.question === 'message' && item.answer), JSON.stringify(words));
    return evidence;
  }

  await worker.adopt();
  let seller;
  if (mail) {
    const {operators} = await manager('forms.list', {}, 'forms:read');
    assert.equal(operators.length, 1);
    seller = operators[0].id;
    assert.ok(seller);
    assert.equal(operators[0].display_name, 'Test Owner');
  }
  const site = await publish('workshop', title, null, true, seller);
  const disclosure = site.page.html.match(/<p id="inquiry-disclosure">([^<]+)<\/p>/)?.[1];
  assert.ok(disclosure);
  const sendForm = await submission(site, email);
  await (await sendForm()).body.cancel(); // Visitor lost the response.

  // First manager turn starts with no form, submission, company, person or deal IDs.
  const catalogue = await manager('forms.list', {}, 'forms:read');
  const published = catalogue.forms.filter(row => row.latest_publication_state === 'published');
  assert.equal(published.length, 1);
  const [form] = published;
  assert.equal(form.form.title, title);
  const first = await submissions(form.id);
  assert.equal(first.submissions.length, 1);
  const [receipt] = first.submissions;
  assert.equal(receipt.operation_id, site.page.operationId);
  assert.equal(receipt.review_required, 0);
  assert.deepEqual(receipt.contact_basis, {
    kind: 'inquiry', accepted: true, formRevision: form.revision, artifactHash: site.page.hash,
    occurredAt: receipt.created_at, wording: disclosure,
  });
  const original = await enquiry(form.id, receipt);
  const deals = ids(original, 'opportunity');
  assert.equal(deals.length, 1);
  const [id] = deals, contact = receipt.contact_id;
  const person = await read('contact', contact), deal = await read('opportunity', id);
  assert.equal(person.fields.email, email);
  assert.equal(person.fields.contactability, 'contactable');
  assert.ok(deal.fields.company_id);
  assert.deepEqual(ids(original, 'company'), [deal.fields.company_id]);
  assert.equal(person.fields.company_id, deal.fields.company_id);
  // The company they typed names it, not the domain of their email address.
  assert.equal((await read('company', deal.fields.company_id)).fields.name, 'Park Workshops');
  assert.deepEqual(deal.contacts, [{id: contact, primary: true}]);
  assert.equal(deal.fields.lifecycle, 'open');
  assert.equal(deal.fields.owner_id, seller ?? null);
  assert.equal(deal.stage_name, 'Open');
  assert.deepEqual(deal.movementHistory, []);
  assert.deepEqual((await signals(id)).map(row => row.id), [receipt.signal_id]);

  // Explicit private preparation. Simulate losing the result before retaining the draft ID.
  const prepare = {kind: 'opportunity', id, contact_id: contact, subject: 'Your workshop enquiry',
    body: 'Which dates would suit your team?', idempotency_key: crypto.randomUUID()};
  assert.equal((await call('orbit.drafts.create', prepare, 'drafts:write')).status, 200);
  await worker.restart(async db => {
    assert.equal(await db.prepare('SELECT count(*) n FROM record_mail_drafts').first('n'), 1);
    assert.equal(await db.prepare('SELECT count(*) n FROM record_mail_outbound_messages').first('n'), 0);
  });
  const retry = await (await sendForm()).json();
  assert.equal(retry.replayed, true);
  assert.equal(retry.submissionId, receipt.id);
  assert.deepEqual(await submissions(form.id), first);
  assert.equal((await call('orbit.drafts.create', prepare, 'drafts:read')).status, 403);
  const saved = await manager('drafts.create', prepare, 'drafts:write');
  const privateDraft = await draft(saved.id);
  assert.equal(privateDraft.opportunityId, id);
  assert.equal(privateDraft.recipientContactId, contact);
  assert.equal(privateDraft.recipientEmail, person.fields.email);
  assert.equal(privateDraft.subject, prepare.subject);
  assert.equal(privateDraft.body, prepare.body);
  assert.equal(privateDraft.revision, 1);
  assert.ok(privateDraft.authorLabel);
  assert.equal(privateDraft.isStale, false);
  assert.equal(privateDraft.sentByHand, undefined);
  assert.deepEqual((await signals(id)).map(row => row.type), ['form.submitted']);
  assert.deepEqual((await read('opportunity', id)).movementHistory, []);
  console.log('PASS anonymous form, signed discovery and private draft recovered after restart');

  if (mail) {
    assert.equal(seller, privateDraft.authorId);
    await matchedReply({worker, mail, manager, read, signals, signal, ids, form, receipt, id, privateDraft, catalogue,
      submitAgain: (address = email) => submitAgain(address)});
    return;
  }

  // Later, an operator independently records a customer observation on the exact pair.
  const events = '/api/v1/workbench/opportunities/' + id + '/events';
  const observation = {type: 'email.replied', contactId: contact, eventId: crypto.randomUUID(),
    occurredAt: new Date().toISOString(), subject: 'Buyer confirmed twelve participants and asked for dates'};
  assert.equal((await worker.agentPost(events, observation)).status, 401);
  const recorded = await operator(events, observation);
  assert.deepEqual(await operator(events, observation), recorded);

  // Next manager turn. Rediscover the signal, without passing the operator's response to MCP.
  const replies = (await signals(id)).filter(row => row.type === 'email.replied');
  assert.equal(replies.length, 1);
  const reply = await signal(replies[0].id);
  assert.equal(reply.signal.id, recorded.id);
  assert.equal(reply.signal.type, 'email.replied');
  assert.notEqual(reply.signal.id, original.signal.id);
  assert.ok(reply.signal.occurred_at > privateDraft.createdAt);
  assert.equal(reply.signal.source_id, 'operator:' + privateDraft.authorId);
  assert.equal(reply.signal.source_event_id, observation.eventId);
  assert.equal(reply.signal.occurred_at, observation.occurredAt);
  assert.equal(reply.signal.subject, observation.subject);
  assert.ok(reply.signal.received_at > privateDraft.createdAt && privateDraft.createdAt > receipt.created_at);
  assert.deepEqual(ids(reply, 'opportunity'), [id]);
  assert.deepEqual(ids(reply, 'contact'), [contact]);
  assert.equal((await manager('signals.read', {id: reply.signal.id, reply_opportunity_id: id}, 'signals:read')).reply, null);
  assert.equal((await draft(saved.id)).isStale, true);
  const before = await read('opportunity', id);
  assert.equal(before.stage_name, 'Open');
  assert.deepEqual(before.movementHistory, []);

  // A separate seller decision. This workspace has a single pipeline with no required extras.
  const stages = catalogue.stages;
  const pipeline = stages.find(stage => stage.stage_id === before.fields.stage_id).pipeline_id;
  const targets = stages.filter(stage => stage.pipeline_id === pipeline && stage.stage_name === 'Qualified');
  assert.equal(targets.length, 1);
  const stage = targets[0].stage_id;
  const qualify = {kind: 'opportunity', id, fields: {stage_id: stage},
    expected_revision: before.ref.revision, idempotency_key: crypto.randomUUID()};
  assert.equal((await call('orbit.records.update', qualify, 'records:read')).status, 403);
  assert.deepEqual((await read('opportunity', id)).movementHistory, []);
  const updated = await manager('records.update', qualify, 'records:write');
  assert.equal(updated.id, id);
  await worker.restart(async db => {
    const moves = await db.prepare(`SELECT count(*) n FROM timeline_entries t
      JOIN timeline_entry_records r ON r.timeline_entry_id=t.id
      WHERE t.kind='stage.changed' AND r.record_type='opportunity' AND r.record_id=?`).bind(id).first('n');
    assert.equal(moves, 1);
  });
  assert.deepEqual(await manager('records.update', qualify, 'records:write'), updated);
  const after = await read('opportunity', id);
  assert.equal(after.fields.lifecycle, 'open');
  assert.equal(after.fields.owner_id, deal.fields.owner_id);
  assert.deepEqual(after.contacts, deal.contacts);
  assert.ok(after.ref.revision > before.ref.revision);
  const stale = {...qualify, fields: {stage_id: before.fields.stage_id}, idempotency_key: crypto.randomUUID()};
  assert.equal((await call('orbit.records.update', stale, 'records:write')).code, 'revision_conflict');
  assert.equal(after.fields.stage_id, stage);
  assert.equal(after.movementHistory.length, 1);
  const [move] = after.movementHistory;
  assert.equal(move.previous, before.fields.stage_id);
  assert.equal(move.current, stage);
  assert.equal(move.currentPipelineId, pipeline);
  assert.equal(move.actor_id, privateDraft.authorId);
  assert.equal(move.actor_name, privateDraft.authorLabel);
  assert.ok(move.id && move.occurred_at > reply.signal.received_at);
  assert.deepEqual(await signal(receipt.signal_id), original);
  assert.deepEqual(await signal(reply.signal.id), reply);
  const detail = await operator('/api/v1/records/opportunity/' + id);
  const entry = (kind, field, value) => {
    const rows = detail.timeline.filter(row => row.kind === kind && JSON.parse(row.payload_json)[field] === value);
    assert.equal(rows.length, 1);
    return rows[0];
  };
  const intakeEntry = entry('signal.recorded', 'signalId', receipt.signal_id);
  assert.equal(intakeEntry.actor_type, 'source');
  assert.equal(intakeEntry.source, original.signal.source_id);
  assert.equal(JSON.parse(intakeEntry.payload_json).text, question);
  assert.equal(entry('signal.recorded', 'signalId', recorded.id).actor_type, 'operator');
  for (const row of [entry('draft.created', 'draftId', saved.id), entry('stage.changed', 'current', stage)]) {
    assert.equal(row.actor_type, 'agent');
    assert.equal(JSON.parse(row.payload_json).preparedBy.agent.id, 'forms-agent');
  }
  assert.equal(entry('stage.changed', 'current', stage).id, move.id);
  console.log('PASS separate operator reply and agent stage move', {
    form: form.id, submission: receipt.id, intake: receipt.signal_id, company: deal.fields.company_id,
    contact, opportunity: id, draft: saved.id, reply: reply.signal.id, received: reply.signal.received_at,
    movement: move.id, stage, qualified: move.occurred_at,
  });

  // Same name and company, distinct exact email. The other buyer's reply never transfers.
  const quiet = 'another@workshop.example.test';
  async function submitAgain(address, publication = site, consent) {
    const visit = await submission(publication, address, consent);
    const accepted = await (await visit()).json();
    assert.equal(accepted.replayed, false);
    return accepted.submissionId;
  }
  const silentSubmission = await submitAgain(quiet);
  const newest = await submissions(form.id, {limit: 1});
  const [silent] = newest.submissions;
  assert.equal(silent.id, silentSubmission);
  assert.notEqual(silent.contact_id, contact);
  assert.deepEqual((await submissions(form.id, {before: newest.nextBefore})).submissions, [receipt]);
  const quietEvidence = await enquiry(form.id, silent);
  assert.deepEqual(ids(quietEvidence, 'company'), [deal.fields.company_id]);
  const [quietId] = ids(quietEvidence, 'opportunity');
  assert.ok(quietId && quietId !== id);
  assert.equal((await read('contact', silent.contact_id)).fields.name, person.fields.name);
  const wrong = {...prepare, contact_id: silent.contact_id, idempotency_key: crypto.randomUUID()};
  assert.equal((await call('orbit.drafts.create', wrong, 'drafts:write')).code, 'invalid_arguments');
  assert.equal((await native(events, {...observation, eventId: crypto.randomUUID(), contactId: silent.contact_id})).status, 400);

  // Returning to one existing deal leaves the identity and owner alone, with review flagged.
  await submitAgain(quiet.toUpperCase());
  const [returning] = (await submissions(form.id)).submissions;
  assert.equal(returning.review_required, 1);
  assert.equal(returning.contact_id, silent.contact_id);
  assert.deepEqual(ids(await enquiry(form.id, returning), 'opportunity'), [quietId]);
  const existing = await read('opportunity', quietId);
  assert.equal(existing.stage_name, 'Open');
  assert.equal(existing.fields.owner_id, null);
  assert.deepEqual(existing.contacts, [{id: silent.contact_id, primary: true}]);
  assert.deepEqual((await signals(quietId)).map(row => row.type), ['form.submitted', 'form.submitted']);

  // A genuinely separate project starts at Qualified. No customer reply follows from that stage.
  const other = await operator('/api/v1/records/opportunity', {title: 'Independent project',
    company_id: deal.fields.company_id, stage_id: stage, value_cents: 0,
    contact_ids: [silent.contact_id], primary_contact_id: silent.contact_id});
  await submitAgain(quiet);
  const [ambiguous] = (await submissions(form.id)).submissions;
  assert.equal(ambiguous.review_required, 1);
  assert.equal(ambiguous.contact_id, silent.contact_id);
  assert.deepEqual(ids(await enquiry(form.id, ambiguous), 'opportunity').sort(), [quietId, other.id].sort());
  const unbound = {...wrong, kind: 'contact', id: silent.contact_id, idempotency_key: crypto.randomUUID()};
  assert.equal((await call('orbit.drafts.create', unbound, 'drafts:write')).code, 'invalid_arguments');
  assert.equal((await read('opportunity', other.id)).stage_name, 'Qualified');
  for (const dealId of [quietId, other.id]) {
    assert.deepEqual((await signals(dealId)).filter(row => row.type === 'email.replied'), []);
    assert.deepEqual((await read('opportunity', dealId)).movementHistory, []);
  }
  console.log('PASS silent namesake, existing deal, ambiguous deals, wrong recipient and stage without reply');

  // An unchecked custom box provides no basis. A later submission cannot clear the stop.
  const newsletter = await publish('updates', 'Workshop updates', 'Send workshop updates');
  const held = 'held@workshop.example.test';
  await submitAgain(held, newsletter, false);
  const updates = (await manager('forms.list', {}, 'forms:read')).forms.find(row => row.form.title === 'Workshop updates');
  const [declined] = (await submissions(updates.id)).submissions;
  assert.equal(declined.contact_basis.accepted, false);
  assert.equal((await read('contact', declined.contact_id)).fields.contactability, 'do_not_contact');
  const [heldId] = ids(await enquiry(updates.id, declined), 'opportunity');
  await submitAgain(held, newsletter, true);
  const [again] = (await submissions(updates.id)).submissions;
  assert.equal(again.contact_basis.accepted, true);
  assert.equal(again.contact_id, declined.contact_id);
  assert.deepEqual(ids(await enquiry(updates.id, again), 'opportunity'), [heldId]);
  assert.equal((await read('contact', again.contact_id)).fields.contactability, 'do_not_contact');
  const blocked = {...prepare, id: heldId, contact_id: again.contact_id, idempotency_key: crypto.randomUUID()};
  assert.equal((await call('orbit.drafts.create', blocked, 'drafts:write')).code, 'invalid_arguments');

  // A form with opportunity creation disabled has no exact deal to move.
  const information = await publish('information', 'Information request', null, false);
  await submitAgain('info@workshop.example.test', information);
  const info = (await manager('forms.list', {}, 'forms:read')).forms.find(row => row.form.title === 'Information request');
  const [onlyContact] = (await submissions(info.id)).submissions;
  assert.deepEqual(ids(await enquiry(info.id, onlyContact), 'opportunity'), []);

  await ownerCohorts(worker, {form, receipt, silent, returning, ambiguous, updates, declined, info, onlyContact});

  // Independent comparison only. An enquiry never became supply, even after qualification.
  const {supply} = await manager('prospects.list', {supplyOpportunityId: id}, 'prospects:read');
  assert.deepEqual(supply.leads, []);
  assert.deepEqual([supply.total.added, supply.total.replied, supply.total.qualified], [0, 0, 0]);
  for (const [tool, args, scope] of [
    ['forms.submissions', {formId: form.id}, 'forms:read'],
    ['signals.read', {id: recorded.id}, 'forms:submissions'],
    ['records.read', {kind: 'contact', id: contact}, 'signals:read'],
    ['drafts.read', {id: saved.id}, 'drafts:write'],
    ['records.update', qualify, 'records:read'],
  ]) {
    const refused = await call('orbit.' + tool, args, scope);
    assert.equal(refused.status, 403);
    assert.equal(refused.data, undefined);
  }
  await worker.adopt(undefined, {revoked: {agents: [], consents: ['forms-consent']}});
  await stoppedCohort(worker, form, receipt);
  assert.equal((await call('orbit.signals.read', {id: recorded.id}, 'signals:read')).status, 401);
  assert.equal((await call('orbit.records.update', qualify, 'records:write')).status, 401);
  await worker.adopt();
  assert.deepEqual(await signal(recorded.id), reply);
  await worker.stop();
  await worker.restart(async db => {
    for (const [table, count] of Object.entries({
      companies: 1, contacts: 4, opportunities: 4, marketing_form_submissions: 7,
      record_mail_drafts: 1, drafts: 0, outbound_messages: 0, record_mail_outbound_messages: 0,
    })) assert.equal(await db.prepare('SELECT count(*) n FROM ' + table).first('n'), count, table);
    // Native NOW triggers record one local queue entry when the submission brings each deal into NOW.
    // Account for every row. Drafting, replay, the operator's own reply and qualification add none.
    const notices = await db.prepare('SELECT kind, operator_id, opportunity_id, created_at FROM notifications ORDER BY opportunity_id').all();
    const entered = new Map([[id, receipt], [quietId, silent], [other.id, ambiguous], [heldId, declined]]);
    assert.deepEqual(notices.results, [...entered.keys()].sort().map(opportunity_id => ({
      kind: 'opportunity.now', operator_id: privateDraft.authorId, opportunity_id, created_at: entered.get(opportunity_id).created_at,
    })));
  });
  await stoppedCohort(worker, form, receipt);
  assert.equal((await call('orbit.forms.submissions', {formId: form.id}, 'forms:submissions')).status, 401);
  assert.equal((await call('orbit.signals.read', {id: recorded.id}, 'signals:read')).status, 401);
  assert.equal((await call('orbit.drafts.create', prepare, 'drafts:write')).status, 401);
  assert.equal((await call('orbit.records.update', qualify, 'records:write')).status, 401);
  const undoMove = {...stale, expected_revision: after.ref.revision, idempotency_key: crypto.randomUUID()};
  assert.equal((await call('orbit.records.update', undoMove, 'records:write')).status, 401);
  assert.deepEqual((await operator('/api/v1/records/opportunity/' + id)).movementHistory, [move]);
  console.log('PASS suppression, no lead supply, scope removal, revocation, durable Stop and no outbound work');

  // Both pieces of a client's work are settled. Their next enquiry is new work, on one new deal.
  for (const [dealId, state] of [[quietId, 'won'], [other.id, 'lost']])
    await operator('/api/v1/records/opportunity/' + dealId + '/lifecycle', {state, reason: 'Settled'});
  await submitAgain(quiet);
  await submitAgain(quiet);
  await worker.restart(async db => {
    const {results} = await db.prepare(`SELECT o.id, o.lifecycle, o.company_id, o.queue_state FROM opportunities o
      JOIN opportunity_contacts c ON c.opportunity_id=o.id WHERE c.contact_id=?`).bind(silent.contact_id).all();
    assert.deepEqual(results.filter(row => [quietId, other.id].includes(row.id)).map(row => row.lifecycle).sort(), ['lost', 'won']);
    const opened = results.filter(row => ![quietId, other.id].includes(row.id));
    assert.deepEqual(opened.map(({id: _, ...row}) => row), [{lifecycle: 'open', company_id: deal.fields.company_id, queue_state: 'now'}]);
  });
  console.log('PASS a client with no open deal asks again and gets one new deal, never two');
}
