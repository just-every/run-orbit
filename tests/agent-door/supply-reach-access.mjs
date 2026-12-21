import assert from 'node:assert/strict';
import {autonomousPolicy, heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';

export async function accessProof({worker, tool, scopes, fixed, a, c, page, read}) {
  const {call, native, adopt} = worker;
  const grants = scopes.split(' ');
  for (const omit of grants) {
    const refusal = await call(tool, fixed, grants.filter(grant => grant !== omit).join(' '));
    assert.equal(refusal.data, undefined);
    assert.equal(refusal.code, 'insufficient_scope', omit);
  }
  for (const args of [
    {...fixed, supplyFrom: undefined}, {...fixed, supplyTo: undefined},
    {...fixed, supplyReach: {}}, {...fixed, supplyFrom: fixed.supplyTo},
    {...fixed, supplyReach: {asOf: fixed.supplyFrom}}, {...fixed, supplyReach: {asOf: '9999-12-01T00:00:00Z'}},
    {...fixed, supplyFrom: '2025-02-29T12:01:01Z'}, {...fixed, supplyTo: '2026-12-01T00:00:00.0001Z'},
    {...fixed, afterLead: c.leadId, supplyOpportunityId: a.opportunityId},
  ]) {
    const result = await call(tool, args, scopes);
    assert.equal(result.data, undefined);
    assert.equal(result.code, 'invalid_arguments');
  }
  const policy = autonomousPolicy();
  policy.rules.push({id: 'deny-read', class: 'sensitive', do: 'blocked'},
    {id: 'smaller', class: 'sensitive', max: 9, do: 'autonomous'});
  await adopt(policy);
  const blocked = await call(tool, {...fixed, supplyOpportunityId: c.opportunityId, measure: 1}, scopes);
  assert.equal(blocked.code, 'policy_blocked');
  assert.equal(blocked.data, undefined);
  // Ordinary supply still includes C's linked inbound after the fixed cutoff,
  // even though its historical receipt identity cannot verify the conversation.
  const ordinary = await call(tool, {supplyFrom: fixed.supplyFrom, supplyTo: fixed.supplyTo, limit: 1}, 'prospects:read');
  assert.equal(ordinary.data.supply.total.replied, 2);
  assert.deepEqual(ordinary.data.supply.bySource.map(row => row.replied), [1, 1]);
  assert.equal(ordinary.data.supply.reach, undefined);
  const empty = await read({supplyFrom: '2025-10-01T00:00:00Z', supplyTo: '2025-11-01T00:00:00Z',
    supplyReach: {asOf: '2025-12-01T00:00:00Z'}}, 0);
  assert.deepEqual(empty.leads, []);
  assert.deepEqual(empty.reach.total, {leads: 0, opportunities: 0, reached: 0, delivered: 0, replied: 0, matchedReplies: 0});

  await adopt();
  const detail = {...fixed, supplyReach: {...fixed.supplyReach, includeReplies: true}};
  const prior = await read(detail, 10);
  assert.ok(prior.nextReply);
  await adopt(heldPolicy());
  const pending = await call(tool, fixed, scopes);
  assert.equal(pending.data, undefined);
  const path = '/agents/api/approvals/' + pending.meta['com.runeditrun/approval'].id;
  const {approval} = await (await native(path)).json();
  assert.equal(approval.tool, tool);
  const decision = {revision: approval.revision, summary_sha256: approval.summary_sha256};
  assert.equal((await worker.agentPost(path + '/approve', decision)).status, 403);
  assert.equal((await native(path + '/approve', decision)).status, 200);
  const collect = (scope = scopes) => call(tool, fixed, scope, pending.requestState);
  const reduced = await collect('prospects:read records:read signals:read');
  assert.equal(reduced.code, 'insufficient_scope');
  assert.equal(reduced.data, undefined);
  assert.deepEqual((await collect()).data, {supply: page});

  // Model a subsequent native visibility change with the disposable Worker stopped.
  await worker.restart(async db => {
    const changed = await db.prepare("UPDATE graph_records SET visibility='restricted' WHERE kind='opportunity' AND id=? AND visibility='workspace' RETURNING id, visibility")
      .bind(c.opportunityId).all();
    assert.deepEqual(changed.results, [{id: c.opportunityId, visibility: 'restricted'}]);
  });
  const stale = await collect();
  assert.equal(stale.data, undefined);
  await adopt();
  const visible = await read({...fixed, limit: 10}, 8);
  assert.equal(visible.nextLead, null);
  const changed = await call(tool, {...detail, supplyReach: {...detail.supplyReach,
    afterReply: prior.nextReply, evidenceVersion: prior.evidenceVersion}}, scopes);
  assert.equal(changed.code, 'invalid_arguments');
  assert.equal(changed.data, undefined);
  const fresh = await read(detail, 8);
  assert.notEqual(fresh.evidenceVersion, prior.evidenceVersion);
  assert.ok(!JSON.stringify(fresh).includes(c.opportunityId));
  assert.deepEqual(visible.reach.bySource, [page.reach.bySource[0]]);
  assert.deepEqual(visible.reach.total, page.reach.bySource[0].total);
  assert.deepEqual(visible.reach.coverage, page.reach.bySource[0].coverage);
  assert.ok(!JSON.stringify(visible).includes(c.opportunityId));
  await adopt(undefined, {paused: true});
  const paused = await call(tool, fixed, scopes);
  assert.equal(paused.code, 'agents_paused');
  assert.equal(paused.data, undefined);
  await adopt(undefined, {revoked: {agents: [], consents: ['forms-consent']}});
  assert.equal((await call(tool, fixed, scopes)).status, 401);
  await adopt();
  assert.equal((await native('/api/v1/records/contact/' + a.contactId, {confirmed: true}, 'DELETE')).status, 200);
  const erased = await call(tool, fixed, scopes);
  assert.ok(erased.data);
  assert.equal(erased.data.supply.reach.total.reached, 0);
  const text = JSON.stringify(erased.data);
  const {firstReply, firstOutreach} = page.leads[0].evidence;
  for (const id of [a.contactId, firstReply.signalId, firstOutreach.messageId]) assert.ok(!text.includes(id));
  await worker.stop();
  assert.equal((await call(tool, fixed, scopes)).status, 401);
  console.log('PASS signed grants, policy size, native approval, visibility, pause, revocation, erasure and Stop');
}
