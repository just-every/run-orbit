import assert from 'node:assert/strict';
import {autonomousPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';

export async function overlapProof({worker, operator, lead, repeat, second, match, approve, report, reply,
  read, query, detail, more, invalid, heldRead, tool, scopes, at}) {
  const {call, native} = worker;
  await reply(second);
  await reply(second);
  const {companyId, contactId, opportunityId} = lead;
  const {id: other} = await operator('records/contact', {
    company_id: companyId, name: 'Other', email: 'other@links.example.test',
  });
  const update = (kind, id, fields) => call('orbit.records.update',
    {kind, id, fields, idempotency_key: crypto.randomUUID()}, 'records:write');
  const edit = await update('opportunity', opportunityId, {contact_ids: [contactId, other], primary_contact_id: contactId});
  assert.equal(edit.data.id, opportunityId);
  const catalog = await call('orbit.pipelines.list', {}, 'records:read');
  const stage = catalog.data.pipelines.find(item => item.is_default).stages[0].id;
  const {id: deal} = await operator('records/opportunity', {title: 'Another deal', company_id: companyId,
    stage_id: stage, value_cents: 0, contact_ids: [contactId], primary_contact_id: contactId});
  const otherPerson = await approve({contactId: other, opportunityId});
  const otherDeal = await approve({contactId, opportunityId: deal}, true);
  for (const message of [otherPerson, otherDeal]) {
    await report(message, at(15));
    await reply(message);
  }
  // The repeat and its tie are on one pair in Second. The other rows share
  // only the person or only the deal. All are retained, not new intake calls.
  const tie = '01J00000000000000000000002', personLead = '01J00000000000000000000003';
  const dealLead = '01J00000000000000000000004';
  await worker.restart(async db => {
    await db.prepare("UPDATE signal_links SET linked_at=? WHERE signal_id=? AND record_type='opportunity'")
      .bind(match.opportunityLinkedAt, match.signalId).run();
    for (const [id, person, opportunity, added] of [
      [tie, contactId, opportunityId, 10], [personLead, other, opportunityId, 10], [dealLead, contactId, deal, 11],
    ]) {
      await db.batch([
        db.prepare(`INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,
          payload_hash,confidence,linking_basis,created_at,payload_json)
          SELECT ?1,source_id,?1,type,subject,occurred_at,?2,payload_hash,confidence,linking_basis,?2,payload_json
          FROM signals WHERE id=?3`).bind(id, at(added), repeat),
        db.prepare(`INSERT INTO signal_links SELECT ?,record_type,CASE record_type WHEN 'contact' THEN ?
          WHEN 'opportunity' THEN ? ELSE record_id END,linking_basis,? FROM signal_links WHERE signal_id=?`)
          .bind(id, person, opportunity, at(added), repeat),
      ]);
    }
  });

  const asOf = new Date().toISOString();
  const window = (from, to) => ({...detail(query(from, to, asOf)), limit: 50});
  const a = await read(window(1, 10), 8), b = await read(window(10, 11), 12);
  const all = await read(window(1, 11), 13);
  assert.deepEqual([a, b, all].map(row => row.reach.total.matchedReplies), [4, 4, 5]);
  assert.deepEqual(all.reach.bySource, [a.reach.bySource[0], b.reach.bySource[0]]);
  assert.deepEqual(all.reach.contacts, {linked: 2, reached: 2, delivered: 2, replied: 2});
  assert.deepEqual(all.reach.total, {leads: 4, opportunities: 1, reached: 1, delivered: 1, replied: 1, matchedReplies: 5});
  assert.equal(all.reach.pairs, 2);
  assert.equal(all.leads.find(l => l.leadId === tie).repeatOf, repeat);
  assert.equal(all.leads.find(l => l.leadId === tie).evidence, null);
  assert.equal(all.leads.find(l => l.leadId === repeat).evidence.matchedReplies, 3);
  assert.equal(all.leads.find(l => l.leadId === lead.leadId).evidence.matchedReplies, 4);
  assert.equal(all.replies.filter(r => r.leadId === lead.leadId).length, 4);
  assert.equal(all.replies.find(r => r.leadId === personLead).messageId, otherPerson.id);
  assert.equal(new Set(all.replies.map(r => r.signalId)).size, 5);
  assert.ok(!JSON.stringify(all).includes(otherDeal.id));

  const single = await read(window(11, 12), 3);
  assert.equal(single.reach.coverage.complete, true);
  assert.equal(single.replies.length, 1);
  assert.equal(single.replies[0].messageId, otherDeal.id);
  const both = window(1, 12);
  const whole = await read(both, 16);
  assert.equal(whole.reach.pairs, 3);
  assert.equal(whole.reach.total.replied, 2);
  assert.equal(whole.reach.total.matchedReplies, 6);
  assert.deepEqual(whole.reach.contacts, all.reach.contacts);
  const filtered = await read({...both, supplyOpportunityId: deal}, 16);
  assert.deepEqual(filtered.reach, whole.reach);
  assert.equal(filtered.replies.length, 1);
  assert.equal(filtered.replies[0].leadId, dealLead);
  assert.equal(filtered.replies[0].messageId, otherDeal.id);
  assert.ok(!JSON.stringify(filtered).includes(otherPerson.id));
  const small = {...both, limit: 1};
  const first = await read(small, 16);
  const leads = [], replies = [];
  let page = first, collectingLeads = true, collectingReplies = true;
  for (;;) {
    assert.equal(page.evidenceVersion, first.evidenceVersion);
    assert.deepEqual(page.reach, first.reach);
    if (collectingLeads) leads.push(...page.leads);
    if (collectingReplies) replies.push(...page.replies);
    collectingLeads &&= page.nextLead !== null;
    collectingReplies &&= page.nextReply !== null;
    if (!collectingLeads && !collectingReplies) break;
    assert.ok(leads.length + replies.length < whole.leads.length + whole.replies.length);
    page = await read(more(small, page), 16);
  }
  assert.deepEqual(leads, whole.leads);
  assert.deepEqual(replies, whole.replies);
  const recheck = {...small, supplyReach: {...small.supplyReach, evidenceVersion: first.evidenceVersion}};
  assert.deepEqual(await read(recheck, 16), first);
  await invalid({...small, afterLead: first.nextLead});
  console.log('PASS adjacent windows 4 + 4 vs 5 whole, repeats, overlapping sources, independent contacts and deals');

  const policy = autonomousPolicy();
  policy.rules.push({id: 'deny', class: 'sensitive', do: 'blocked'},
    {id: 'small', class: 'sensitive', max: 15, do: 'autonomous'});
  await worker.adopt(policy);
  const blocked = await call(tool, {...small, supplyOpportunityId: deal}, scopes);
  assert.equal(blocked.code, 'policy_blocked');
  assert.equal(blocked.data, undefined);
  await worker.adopt();
  assert.equal((await update('contact', other, {contactability: 'do_not_contact'})).data.id, other);
  await invalid(more(small, first));
  const suppressed = await read(both, 14);
  assert.equal(suppressed.reach.coverage.suppressed, 1);
  assert.equal(suppressed.reach.contacts.linked, 1);
  assert.equal(suppressed.reach.total.replied, 2);
  for (const id of [other, otherPerson.id]) assert.ok(!JSON.stringify(suppressed).includes(id));

  const collect = await heldRead(both);
  assert.deepEqual((await collect()).data, {supply: suppressed});
  assert.equal((await native('/api/v1/records/contact/' + contactId, {confirmed: true}, 'DELETE')).status, 200);
  assert.equal((await collect()).data, undefined);
  await worker.adopt();
  const erased = await read(both);
  assert.deepEqual(erased.replies, []);
  assert.equal(erased.nextReply, null);
  assert.equal(erased.reach.total.matchedReplies, 0);
  for (const id of [contactId, ...whole.replies.flatMap(r => [r.messageId, r.signalId])])
    assert.ok(!JSON.stringify(erased).includes(id));
  await worker.adopt(undefined, {revoked: {agents: [], consents: ['forms-consent']}});
  assert.equal((await collect()).status, 401);
  assert.equal((await call(tool, both, scopes)).status, 401);
  await worker.adopt();
  await worker.stop();
  assert.equal((await collect()).status, 401);
  assert.equal((await call(tool, both, scopes)).status, 401);
  console.log('PASS full policy measure, suppression, held read after deletion, revocation and Stop');
}
