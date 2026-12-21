// After build: pnpm exec tsx tests/agent-door/reply-attribution.mjs
import assert from 'node:assert/strict';
import {formsWorker} from '../support/forms-worker.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {allPages, publishRepeatForm, readCohort, scopes} from './form-cohort.mjs';
import {supplyMail} from './supply-mail.mjs';

const provider = mailTransportKeys(), sends = [];
const worker = await formsWorker({parseKey: provider.bindings.SENDGRID_PARSE_PUBLIC_KEY, sends});
const {call, native} = worker;
const now = () => new Date().toISOString();
const prospect = 'orbit.prospects.list', grants = 'prospects:read records:read drafts:read signals:read';
const counts = ({total, totals, coverage}) =>
  [(total ?? totals).matchedReplies, coverage.ambiguousReplies, coverage.unmatchedReplies];

async function operator(path, body) {
  const response = await native('/api/v1/' + path, body);
  assert.ok(response.ok, path + ' HTTP ' + response.status);
  return response.json();
}

async function supply(args) {
  const result = await call(prospect, args, grants);
  assert.ok(result.data?.supply.reach, result.code);
  assert.doesNotMatch(JSON.stringify(result.data), /@|Private|Confidential|references|recipient|subject|body/i);
  return result.data.supply;
}

async function guardedPages({prospectArgs, formArgs}, {leads, forms}) {
  assert.deepEqual(await allPages(worker, formArgs), forms);
  const cohort = {...formArgs.cohort, expected: forms.cohort.snapshot};
  assert.deepEqual(await readCohort(worker, {...formArgs, cohort}), forms);
  assert.deepEqual(await readCohort(worker, {...formArgs, cohort, limit: 1}), {
    cohort: forms.cohort, submissions: [forms.submissions[0]],
    nextBefore: forms.submissions.length > 1 ? forms.submissions[0].id : null,
  });
  const {evidenceVersion, reach} = leads;
  const supplyReach = {...prospectArgs.supplyReach, evidenceVersion};
  const first = await supply({...prospectArgs, limit: 1});
  assert.deepEqual(first.reach, reach);
  assert.equal(first.evidenceVersion, evidenceVersion);
  assert.equal(first.nextReply, leads.replies[0].signalId);
  assert.equal(first.nextLead, leads.leads.length > 1 ? leads.leads[0].leadId : null);
  const next = await supply({...prospectArgs, limit: 1, afterLead: first.nextLead ?? undefined,
    supplyReach: {...supplyReach, afterReply: first.nextReply}});
  assert.deepEqual(next.reach, reach);
  assert.equal(next.evidenceVersion, evidenceVersion);
  assert.equal(next.nextLead, null);
  assert.equal(next.nextReply, null);
  assert.deepEqual(first.nextLead ? [...first.leads, ...next.leads] : first.leads, leads.leads);
  assert.deepEqual([...first.replies, ...next.replies], leads.replies);
  assert.deepEqual(await supply({...prospectArgs, supplyReach, limit: 1}), first);
}

async function stale({prospectArgs, formArgs}, {leads, forms}) {
  const oldSupply = await call(prospect, {...prospectArgs, limit: 1, supplyReach: {...prospectArgs.supplyReach,
    evidenceVersion: leads.evidenceVersion, afterReply: leads.replies[0].signalId}}, grants);
  assert.equal(oldSupply.data, undefined);
  assert.equal(oldSupply.code, 'invalid_arguments');
  const oldForm = await call('orbit.forms.submissions', {...formArgs, limit: 1,
    cohort: {...formArgs.cohort, expected: forms.cohort.snapshot}}, scopes.join(' '));
  assert.equal(oldForm.data, undefined);
  assert.equal(oldForm.code, 'revision_conflict');
}

// New intake deduplicates an existing contact. Arrange the retained second
// source on the exact pair only with the disposable Worker stopped.
async function repeatSource(db, lead, at) {
  const id = '01J00000000000000000000001';
  const [signal, links] = await db.batch([
    db.prepare(`INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,
      payload_hash,confidence,linking_basis,created_at,payload_json)
      SELECT ?1,source_id,?1,type,subject,?2,?2,payload_hash,confidence,linking_basis,?2,
        json_set(payload_json,'$.source.name','Second') FROM signals WHERE id=?3 RETURNING id`).bind(id, at, lead.leadId),
    db.prepare(`INSERT INTO signal_links SELECT ?,record_type,record_id,linking_basis,? FROM signal_links
      WHERE signal_id=? RETURNING record_type,record_id`)
      .bind(id, at, lead.leadId),
  ]);
  assert.deepEqual(signal.results, [{id}]);
  assert.deepEqual(Object.fromEntries(links.results.map(row => [row.record_type, row.record_id])),
    {company: lead.companyId, contact: lead.contactId, opportunity: lead.opportunityId});
}

try {
  await worker.adopt();
  const {formId, from, submit} = await publishRepeatForm(worker);
  const email = 'reader@late.example.test';
  const added = await call('orbit.prospects.add', {
    idempotency_key: crypto.randomUUID(), source: {name: 'First', asOf: from},
    leads: [{company: {name: 'Synthetic', domain: 'late.example.test'}, person: {name: 'Reader', email},
      fit: {value: 'fit', reason: 'Synthetic fit'}}],
  }, 'prospects:write');
  assert.equal(added.data?.counts.added, 1);
  const [lead] = added.data.results;
  const {approve, reply} = supplyMail({worker, provider, sends, operator});
  const original = await submit(email);
  assert.equal(original.contact_id, lead.contactId);
  assert.equal(original.opportunityId, lead.opportunityId);
  const older = await approve(lead);
  const repeat = await submit(email);
  assert.equal(repeat.repeatOf, original.id);
  const to = now(), newer = await approve(lead, true);
  await reply(older, ['References: ' + newer.reference]);
  await reply({...newer,reference:''}, ['In-Reply-To: ' + newer.reference]);
  await reply(older);
  await reply(newer);
  const asOf = now(), beyond = new Date(Date.parse(asOf) + 1).toISOString();
  await worker.restart(db => repeatSource(db, lead, repeat.created_at));

  const inputs = start => ({
    prospectArgs: {supplyFrom: start, supplyTo: to, supplyReach: {asOf, includeReplies: true}},
    formArgs: {formId, cohort: {from: start, to, asOf}},
  });
  const wide = inputs(from), narrow = inputs(repeat.created_at);
  async function compare({prospectArgs, formArgs}) {
    const leads = await supply(prospectArgs);
    const forms = await readCohort(worker, formArgs);
    assert.doesNotMatch(JSON.stringify(forms), /Private mail|Confidential|references|recipient|subject|body/i);
    return {leads, forms, counts: [counts(leads.reach), counts(forms.cohort)]};
  }

  const control = await compare(wide);
  assert.deepEqual(control.counts, [[3, 1, 0], [3, 1, 0]]);
  const prior = control.leads.leads.find(row => row.source === 'First').evidence.firstOutreach;
  const humans = control.forms.submissions[1].evidence.humanReplies;
  assert.deepEqual(humans.map(r => r.messageId), [null, newer.id, older.id, newer.id]);
  assert.equal(prior.messageId, older.id);
  assert.ok(prior.acceptanceOccurredAt < humans[0].receivedAt && humans[3].receivedAt < asOf);
  const record = time => worker.restart(async db => {
    const row = await db.prepare(`UPDATE timeline_entries SET recorded_at=?
      WHERE kind='message.accepted' AND id=? RETURNING recorded_at,occurred_at`)
      .bind(time, prior.acceptanceEntryId).first();
    assert.deepEqual(row, {recorded_at: time, occurred_at: prior.acceptanceOccurredAt});
  });

  const [mixed, first, olderOnly, last] = humans;
  const parent = async ({signalId:id}) => {
    const input = {id,asOf,reply_contact_id:lead.contactId,reply_opportunity_id:lead.opportunityId};
    const result = await call('orbit.signals.read',input,'signals:read drafts:read');
    assert.ok(result.data,result.code);
    assert.equal(result.data.signal_id,id);
    assert.equal(result.data.asOf,asOf);
    assert.doesNotMatch(JSON.stringify(result.data),/@|Private|Confidential|references|recipient|subject|body/i);
    return result.data.parent;
  };
  const ambiguous = {status:'ambiguous',matches:2}, unknown = {status:'unknown'};
  assert.deepEqual(await parent(mixed),ambiguous);
  for (const [row,message,store] of [[first,newer,'record'],[olderOnly,older,'opportunity'],[last,newer,'record']]) {
    const mail = await call('orbit.drafts.read',{asOf,opportunity_id:lead.opportunityId,
      contact_id:lead.contactId,message_id:message.id},'drafts:read');
    const {approved_at,acceptedAt,receipts} = mail.data.message;
    assert.ok(acceptedAt && acceptedAt<row.receivedAt);
    assert.deepEqual(await parent(row),{status:'exact',store,message_id:message.id,draft_id:message.draftId,
      revision:message.revision,approved_at,accepted_at:acceptedAt,
      acceptance_entry_id:receipts.find(r=>r.kind==='message.accepted').entry_id});
  }
  console.log('PASS one reply with two approved candidates across stores, three exact parents and replay');
  assert.equal(mixed.attribution, 'ambiguous');
  assert.equal(control.leads.replies.find(r => r.signalId === olderOnly.signalId).messageId, older.id);
  const repeated = await compare(narrow);
  assert.deepEqual(repeated.counts, [[2, 1, 1], [2, 1, 1]]);
  assert.deepEqual(repeated.leads.replies.map(r => r.signalId), [first.signalId, last.signalId]);

  async function check(args, recorded) {
    const result = await compare(args);
    const {leads, forms} = result;
    const full = args === wide, missing = full && recorded === beyond ? 1 : 0;
    console.log(recorded === asOf ? 'at cutoff' : 'cutoff + 1ms', full ? 'full' : 'repeat',
      'prospect / form matched, ambiguous, unmatched', result.counts);
    assert.deepEqual(result.counts, [[2, 1, 1], [2, 1, 1]]);
    assert.deepEqual(leads.reach.bySource.map(row => row.source), full ? ['First', 'Second'] : ['Second']);
    for (const source of leads.reach.bySource) assert.deepEqual(counts(source), [2, 1, 1]);
    assert.equal(leads.reach.total.replied, 1);
    assert.equal(forms.cohort.totals.repliedOpportunities, 1);
    assert.equal(leads.reach.coverage.withoutAcceptance, missing);
    assert.equal(forms.cohort.coverage.withoutAcceptance, missing);
    assert.equal(leads.reach.coverage.complete, false);
    assert.equal(forms.cohort.coverage.visibleComplete, false);
    assert.equal(forms.submissions.length, full ? 2 : 1);
    const anchor = forms.submissions.at(-1).evidence;
    assert.equal(anchor.firstOutreach.messageId, newer.id);
    assert.equal(anchor.firstReply.signalId, first.signalId);
    assert.deepEqual(anchor.humanReplies, [mixed, first, {...olderOnly, attribution: 'unmatched', messageId: null}, last]);
    assert.deepEqual(leads.replies.map(r => [r.signalId, r.messageId, r.outreach.store]),
      [[first.signalId, newer.id, 'record'], [last.signalId, newer.id, 'record']]);
    for (const row of leads.leads) {
      assert.equal(row.evidence.firstReply.signalId, first.signalId);
      assert.equal(row.evidence.acceptedMessages, row.source === 'First' && recorded === asOf ? 2 : 1);
    }
    for (const hidden of [mixed.signalId, olderOnly.signalId]) assert.ok(!JSON.stringify(leads).includes(hidden));
    for (const hidden of [older.id, older.draftId, prior.acceptanceEntryId, beyond])
      assert.ok(!JSON.stringify(result).includes(hidden));
    await guardedPages(args, result);
    return result;
  }

  await record(asOf);
  assert.deepEqual(await parent(olderOnly),unknown);
  assert.deepEqual(await parent(mixed),ambiguous);
  const atCutoff = await check(wide, asOf);
  const repeatAtCutoff = await check(narrow, asOf);
  assert.deepEqual(atCutoff.leads.reach.bySource[1], repeatAtCutoff.leads.reach.bySource[0]);
  await stale(wide, control);
  await record(beyond);
  assert.deepEqual(await parent(olderOnly),unknown);
  assert.deepEqual(await parent(mixed),ambiguous);
  const after = await check(wide, beyond);
  const repeatAfter = await check(narrow, beyond);
  assert.deepEqual(after.leads.reach.bySource[1], repeatAfter.leads.reach.bySource[0]);
  await stale(wide, atCutoff);

  // A later acceptance must be indistinguishable from no retained receipt,
  // including the version and snapshot used to guard the next read.
  await worker.restart(async db => {
    const changed = await db.prepare(`UPDATE timeline_entries SET recorded_at=?,payload_json=json_remove(payload_json,'$.messageId')
      WHERE id=? AND recorded_at=? RETURNING id`).bind(prior.acceptedAt, prior.acceptanceEntryId, beyond).first('id');
    assert.equal(changed, prior.acceptanceEntryId);
  });
  assert.deepEqual(await compare(wide), after);
  assert.deepEqual(await compare(narrow), repeatAfter);

  // Changing only the old RFC ID leaves only the newer message on the thread.
  async function reference(db, id) {
    const changed = await db.prepare('UPDATE outbound_messages SET message_id=? WHERE id=? RETURNING id')
      .bind(id, older.id).first('id');
    assert.equal(changed, older.id);
  }
  await worker.restart(db => reference(db, '<changed@late.example.test>'));
  // The review cannot choose a direct parent when a second token is unresolved.
  assert.deepEqual(await parent(mixed),unknown);
  assert.deepEqual(await parent(olderOnly),unknown);
  for (const [args, previous] of [[wide, after], [narrow, repeatAfter]]) {
    await stale(args, previous);
    const changed = await compare(args);
    assert.deepEqual(changed.counts, [[3, 0, 1], [3, 0, 1]]);
    assert.notEqual(changed.leads.evidenceVersion, previous.leads.evidenceVersion);
    assert.equal(changed.forms.cohort.snapshot.roster, previous.forms.cohort.snapshot.roster);
    assert.notEqual(changed.forms.cohort.snapshot.evidence, previous.forms.cohort.snapshot.evidence);
    assert.deepEqual(changed.leads.replies.map(r => r.signalId), [mixed.signalId, first.signalId, last.signalId]);
    assert.ok(changed.leads.replies.every(r => r.messageId === newer.id));
    assert.equal(changed.forms.submissions.at(-1).evidence.humanReplies[0].messageId, newer.id);
  }

  async function link(db, at) {
    const changed = await db.prepare(`UPDATE signal_links SET linked_at=? WHERE signal_id=?
      AND record_type='opportunity' RETURNING record_id`).bind(at, last.signalId).first('record_id');
    assert.equal(changed, lead.opportunityId);
  }
  await worker.restart(async db => {
    await reference(db, older.reference);
    await link(db, beyond);
  });
  assert.deepEqual(await parent(last),unknown);
  const unlinked = await compare(narrow);
  assert.deepEqual(unlinked.counts, [[1, 1, 1], [1, 1, 1]]);
  assert.ok(!JSON.stringify(unlinked).includes(last.signalId));
  await worker.restart(db => link(db, asOf));
  await stale(narrow, unlinked);
  const linked = await compare(narrow);
  assert.deepEqual(linked.counts, repeatAfter.counts);
  assert.equal(linked.leads.replies[1].opportunityLinkedAt, asOf);
  assert.deepEqual(linked.forms, repeatAfter.forms);

  const stopped = await native('/api/v1/records/contact/' + lead.contactId,
    {base: {contactability: 'contactable'}, changes: {contactability: 'do_not_contact'}}, 'PATCH');
  assert.equal(stopped.status, 200);
  await stale(narrow, linked);
  assert.deepEqual(await parent(last),unknown);
  assert.deepEqual(await parent(mixed),unknown);
  const suppressed = await compare(narrow);
  assert.equal(suppressed.leads.reach.coverage.suppressed, 1);
  assert.deepEqual(suppressed.leads.replies, []);
  assert.equal(suppressed.leads.leads[0].evidence, null);
  assert.equal(suppressed.forms.cohort.coverage.doNotContactNow, 1);
  assert.deepEqual(suppressed.counts, [[0, 0, 0], [2, 1, 1]]);
  assert.equal(sends.length, 2);
  console.log('PASS guarded pages, absent acceptance, changed reference, inclusive link and current suppression');
} finally {
  await worker.dispose();
}
