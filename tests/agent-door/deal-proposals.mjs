// After the Orbit build, run pnpm exec tsx tests/agent-door/deal-proposals.mjs.
// One week in the built Worker: enquiries become deals, and what a proposal tool and a booking tool say shows once on the right deal.
import assert from 'node:assert/strict';
import {unstable_DevEnv} from 'wrangler';
import {isolatedDatabase} from '../support/isolated-database.ts';
import {signJws, policyEnvelope, autonomousPolicy, accessToken} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
const origin = 'https://127.0.0.1:18746', issuer = 'https://business.example.test', installationId = 'lab', business = 'lab-company', email = 'owner@orbit.test';
const {privateKey, publicKey} = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
const keys = {test: await crypto.subtle.exportKey('jwk', publicKey)}, signer = {privateKey, kid: 'test', issuer, installationId};
const values = {
  RER_OWNER_CLAIM_ISSUER: issuer, RER_OWNER_CLAIM_INSTALLATION_ID: installationId, RER_OWNER_CLAIM_APP_ORIGIN: origin,
  RER_OWNER_CLAIM_PUBLIC_KEYS: JSON.stringify(keys), AUTH_ORIGIN: origin, OWNER_EMAIL: email,
  SESSION_SECRET: crypto.randomUUID().repeat(2), SETUP_TOKEN: crypto.randomUUID().repeat(2),
  ORBIT_ENCRYPTION_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex'),
  RER_BUSINESS_TRUST: JSON.stringify({v: 1, issuer, audience: origin, subject: installationId, keys}),
};
const fixture = await isolatedDatabase(), runtime = new unstable_DevEnv();
let worker, outbound = 0, sequence = 0;
async function request(path, {method = 'POST', body, headers = {}, status = 200} = {}) {
  const response = await worker.fetch(origin + path, {method, headers: {Origin: origin, 'Content-Type': 'application/json', ...headers},
    body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual'});
  assert.equal(response.status, status, path + ' ' + response.status);
  return response;
}
/** The tool's result, or its refusal as {refused}. */
async function call(name, args, scope = 'records:read records:write prospects:write signals:read drafts:read drafts:write') {
  const bearer = await accessToken({signer, origin, business, agentId: 'seller', person: {sub: 'owner', email}, surface: {tools: []}, consent: 'seller-consent'}, {scope, client_id: 'seller-client'});
  const response = await request('/mcp', {
    body: {jsonrpc: '2.0', id: crypto.randomUUID(), method: 'tools/call', params: {name, arguments: args, _meta: {'io.modelcontextprotocol/protocolVersion': '2026-07-28'}}},
    headers: {Authorization: 'Bearer ' + bearer, 'MCP-Protocol-Version': '2026-07-28', 'MCP-Method': 'tools/call', 'MCP-Name': name},
  });
  const {result, error} = await response.json();
  assert.equal(error, undefined, name + ' ' + JSON.stringify(error));
  return result.isError ? {refused: JSON.parse(result.content[0].text)} : result.structuredContent;
}
const write = (name, args) => call(name, {...args, idempotency_key: crypto.randomUUID()});
const policy = async extra => request('/api/rer/agent-policy', {body: {policy: (await policyEnvelope({origin, business, seq: sequence, revision: sequence++, signer}, autonomousPolicy(), extra)).policy}});
try {
  await fixture.close();
  worker = await runtime.startWorker({
    config: 'dist/server/wrangler.json', bindings: Object.fromEntries(Object.entries(values).map(([name, value]) => [name, {type: 'secret_text', value}])),
    dev: {remote: false, persist: fixture.directory, watch: false, inspector: false, origin: {secure: true}, server: {hostname: '127.0.0.1', port: 18746},
      outboundService: async () => {outbound++; throw Error('unexpected outbound');}},
  });
  await worker.ready;
  const now = Math.floor(Date.now() / 1000), claims = {v: 1, iss: issuer, aud: origin, email, iat: now, exp: now + 300};
  const claimed = await request('/auth/owner-claim', {status: 303, body: {displayName: 'Seller', returnTo: '/setup',
    token: await signJws(privateKey, 'test', 'rer-owner-claim+jwt', {...claims, installationId, jti: crypto.randomUUID()})}});
  const owner = {Cookie: claimed.headers.get('set-cookie').split(';')[0]};
  await request('/api/v1/setup', {headers: owner, body: {ownerName: 'Seller', name: 'Synthetic', timezone: 'UTC', currency: 'USD', stages: 'New\nProposal'}});
  await request('/api/rer/business-settings', {body: {settings: await signJws(privateKey, 'test', 'rer-business-settings+jwt',
    {...claims, sub: installationId, business, jti: crypto.randomUUID(), rev: 1, values: {display_name: 'Synthetic'}, logo: null, team: [], owner_id: 'owner'})}});
  await policy();

  const names = ['signed', 'declined', 'expired', 'changed'], buyer = name => `buyer@${name}.example.test`;
  const added = await write('orbit.prospects.add', {source: {name: 'Enquiries', kind: 'email', asOf: new Date(Date.now() - 86400000).toISOString()},
    leads: names.map(name => ({company: {name, domain: name + '.example.test'}, person: {name: 'Buyer ' + name, email: buyer(name)}, fit: {value: 'fit', reason: 'Asked for a quote.'}}))});
  assert.equal(added.counts.added, 4);
  const deals = Object.fromEntries(names.map((name, index) => [name, added.results[index].opportunityId]));
  const start = Date.now() - 3600000;
  const unsent = await write('orbit.drafts.create', {kind: 'opportunity', id: deals.signed, contact_id: added.results[0].contactId, subject: 'Your quote', body: 'Any questions?'});
  const before = await Promise.all(names.map(name => call('orbit.records.read', {kind: 'opportunity', id: deals[name]})));
  const record = (name, status, revision = 1, extra = {}) => write('orbit.proposals.record', {opportunity_id: deals[name], source: 'Proposal tool', proposal_id: 'p-' + name,
    revision, status, occurred_at: start + revision * 60000 + (status === 'sent' ? 0 : 1000), title: 'Quote for ' + name, buyer_email: buyer(name), amount_minor: 480000, currency: 'USD', ...extra});
  for (const name of names) assert.equal((await record(name, 'sent')).recorded, true);
  assert.equal((await call('orbit.proposals.list', {status: 'sent'})).proposals.length, 4);

  // The same outcome arrives at once and again later, under new keys and another spelling of the tool's name.
  const together = await Promise.all([record('signed', 'signed'), record('signed', 'signed', 1, {source: ' proposal  TOOL'}), record('signed', 'signed')]);
  assert.equal(together.filter(item => item.recorded).length, 1);
  assert.equal(new Set([...together, await record('signed', 'signed')].map(item => item.signal_id)).size, 1);
  await record('declined', 'declined', 1, {note: 'Too expensive'});
  await record('expired', 'expired');
  await record('changed', 'changed', 2);
  await record('changed', 'sent', 2, {amount_minor: 450000});
  const latest = (await call('orbit.proposals.list', {})).proposals;
  assert.deepEqual(Object.fromEntries(latest.map(item => [item.proposal_id, [item.status, item.revision, item.deal.id]])),
    {'p-signed': ['signed', 1, deals.signed], 'p-declined': ['declined', 1, deals.declined], 'p-expired': ['expired', 1, deals.expired], 'p-changed': ['sent', 2, deals.changed]});

  // Every outcome, a signature included, leaves the deal itself exactly as it was. The buyer's unsent draft needs a fresh look.
  // Only the mark of somebody still being approached is gone: with a proposal it is a deal.
  assert.ok(before.every(deal => deal.no_deal_yet === true));
  assert.deepEqual(await Promise.all(names.map(name => call('orbit.records.read', {kind: 'opportunity', id: deals[name]}))), before.map(({no_deal_yet, ...deal}) => deal));
  const {draft} = await call('orbit.drafts.read', {id: unsent.id});
  assert.deepEqual([draft.isStale, draft.staleReason], [true, 'Customer evidence changed']);

  // Nothing lands on the wrong deal, with the wrong buyer, amount or time.
  for (const [field, attempt] of [
    ['opportunity_id', record('signed', 'withdrawn', 1, {opportunity_id: deals.declined, buyer_email: buyer('declined')})],
    ['buyer_email', record('signed', 'sent', 1, {proposal_id: 'p-new', buyer_email: buyer('declined')})],
    ['amount_minor', record('signed', 'signed', 1, {amount_minor: 1})],
    ['occurred_at', record('signed', 'sent', 2, {occurred_at: Date.now() + 3600000})],
  ]) assert.equal((await attempt).refused?.field, field);
  assert.equal((await call('orbit.proposals.list', {opportunity_id: ' '})).refused?.field, 'opportunity_id');
  const onDeal = async name => (await call('orbit.signals.list', {opportunity_id: deals[name]})).signals.filter(item => item.type.startsWith('orbit-proposals:')).map(item => item.type.split(':')[1]);
  assert.deepEqual(await onDeal('signed'), ['signed', 'sent']);
  assert.deepEqual(await onDeal('declined'), ['declined', 'sent']);
  assert.deepEqual((await onDeal('changed')).sort(), ['changed', 'sent', 'sent']);

  // A signature closes nothing. The agent closes the deal it read, once; only a person reopens it.
  const deal = await call('orbit.records.read', {kind: 'opportunity', id: deals.signed});
  assert.equal(deal.fields.lifecycle, 'open');
  const close = (state, extra = {}) => write('orbit.opp.lifecycle', {id: deals.signed, state, reason: 'Proposal signed', ...extra});
  assert.equal((await close('won', {expected_revision: deal.ref.revision - 1})).refused.code, 'revision_conflict');
  const day = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  assert.equal((await close('won', {expected_revision: deal.ref.revision, closed_on: day(3)})).refused.field, 'closed_on');
  const closed = await close('won', {expected_revision: deal.ref.revision, closed_on: day(-3)});
  assert.equal(closed.changed, true);
  assert.equal(closed.closed_at.slice(0, 10), day(-3));
  assert.equal((await close('won')).changed, false);
  assert.equal((await close('lost')).refused.code, 'invalid_arguments');
  const page = (await (await request('/api/v1/opportunities/' + deals.signed, {method: 'GET', headers: owner})).json()).opportunity;
  assert.equal(page.lifecycle, 'won');
  assert.equal(page.timeline.filter(item => item.kind === 'lifecycle.changed').length, 1);
  const shown = page.timeline.find(item => item.kind === 'signal.recorded' && item.payloadJson.includes('Proposal signed: Quote for signed · revision 1 · $4,800.00'));
  assert.equal(shown.actorType, 'agent');

  // A value changed after the deal was won leaves both amounts on its history.
  for (const value_cents of [480000, 450000]) {
    const {ref} = await call('orbit.records.read', {kind: 'opportunity', id: deals.signed});
    assert.equal((await write('orbit.records.update', {kind: 'opportunity', id: deals.signed, expected_revision: ref.revision, fields: {value_cents}})).changed, true);
  }
  const amounts = (await call('orbit.records.history', {kind: 'opportunity', id: deals.signed})).entries.filter(item => item.kind === 'record.updated').map(item => item.text);
  assert.deepEqual(amounts.slice(0, 2), ['Changed Value: 4,800.00 → 4,500.00', 'Changed Value: none → 4,800.00']);

  // A call booked in another tool, moved, and marked by mistake as missed: each change is on the deal once, and the last mark counts.
  const at = minutes => new Date(start + minutes * 60000).toISOString(), stopped = await write('orbit.drafts.create', {kind: 'opportunity', id: deals.changed, contact_id: added.results[3].contactId, subject: 'A call?', body: 'Shall we talk?'});
  const meet = (event, status, minutes, startsAt, extra = {}) => write('orbit.meetings.record', {opportunity_id: deals.changed, source: 'Booking tool', event_id: event, booking_id: 'b-1',
    status, occurred_at: at(minutes), starts_at: at(startsAt), title: 'First call', invitee_email: buyer('changed'), ...extra});
  const quiet = await call('orbit.records.read', {kind: 'opportunity', id: deals.changed});
  const booked = await Promise.all([meet('e1', 'booked', 1, 20), meet('e1', 'booked', 1, 20), meet('e1', 'booked', 1, 20, {source: ' booking  TOOL'})]);
  assert.equal(booked.filter(item => item.recorded).length, 1);
  assert.equal((await meet('e1', 'booked', 1, 20)).recorded, false);
  assert.equal((await call('orbit.drafts.read', {id: stopped.id})).draft.isStale, true);
  await meet('e2', 'rescheduled', 2, 30);
  const booking = await call('orbit.records.read', {kind: 'opportunity', id: deals.changed});
  for (const field of ['stage_id', 'value_cents', 'lifecycle']) assert.equal(booking.fields[field], quiet.fields[field], field);
  await meet('e3', 'no_show', 31, 30);
  await meet('e4', 'completed', 32, 30);
  const meetings = (await call('orbit.signals.list', {opportunity_id: deals.changed})).signals.filter(item => item.type.startsWith('meeting.')).map(item => item.type);
  assert.deepEqual(meetings.sort(), ['meeting.booked', 'meeting.completed', 'meeting.no_show.withdrawn', 'meeting.rescheduled']);
  for (const [field, attempt] of [
    ['starts_at', meet('e1', 'booked', 1, 45)],
    ['opportunity_id', meet('e5', 'cancelled', 33, 30, {opportunity_id: deals.expired, invitee_email: buyer('expired')})],
    ['invitee_email', meet('e6', 'booked', 3, 60, {booking_id: 'b-2', invitee_email: buyer('expired')})],
    ['occurred_at', meet('e7', 'cancelled', 600, 30)],
  ]) assert.equal((await attempt).refused?.field, field);

  // No signed tool can take the native source; Pause stops both writes; erasing the buyer removes their proposals.
  for (const [id, name] of [['orbit-proposals', 'Proposals'], ['orbit-meetings', 'Meetings']]) await request('/api/v1/sources/' + id, {method: 'PUT', headers: owner, status: 403, body: {name, enabled: true}});
  await policy({paused: true});
  assert.equal((await record('expired', 'withdrawn')).refused.code, 'agents_paused');
  assert.equal((await write('orbit.opp.lifecycle', {id: deals.expired, state: 'lost', reason: 'Expired'})).refused.code, 'agents_paused');
  await policy();
  assert.equal((await call('orbit.records.read', {kind: 'opportunity', id: deals.expired})).fields.lifecycle, 'open');
  await request('/api/v1/records/contact/' + added.results[1].contactId, {method: 'DELETE', headers: owner, body: {confirmed: true}});
  assert.deepEqual((await call('orbit.proposals.list', {proposal_id: 'p-declined'})).proposals, []);
  assert.equal(outbound, 0);
  console.log('Deal proposals proof passed');
} finally {
  await runtime.teardown();
  await fixture.dispose();
}
