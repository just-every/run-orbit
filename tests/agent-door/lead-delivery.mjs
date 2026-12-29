// After the Orbit build, run pnpm exec tsx tests/agent-door/lead-delivery.mjs.
import assert from 'node:assert/strict';
import {OUTSIDE_WORDS} from '../../src/base/modules/agent-door/arguments.ts';
import {unstable_DevEnv} from 'wrangler';
import {isolatedDatabase} from '../support/isolated-database.ts';
import {signJws, policyEnvelope, autonomousPolicy, accessToken} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
const origin = 'https://127.0.0.1:18744',
  issuer = 'https://business.example.test',
  installationId = 'lab',
  business = 'lab-company',
  email = 'owner@orbit.test';
const {privateKey, publicKey} = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
const keys = {test: await crypto.subtle.exportKey('jwk', publicKey)};
const signer = {privateKey, kid: 'test', issuer, installationId};
const values = {
  RER_OWNER_CLAIM_ISSUER: issuer,
  RER_OWNER_CLAIM_INSTALLATION_ID: installationId,
  RER_OWNER_CLAIM_APP_ORIGIN: origin,
  RER_OWNER_CLAIM_PUBLIC_KEYS: JSON.stringify(keys),
  AUTH_ORIGIN: origin,
  OWNER_EMAIL: email,
  SESSION_SECRET: crypto.randomUUID().repeat(2),
  SETUP_TOKEN: crypto.randomUUID().repeat(2),
  RER_BUSINESS_TRUST: JSON.stringify({v: 1, issuer, audience: origin, subject: installationId, keys}),
};
const bindings = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, {type: 'secret_text', value}]));
const fixture = await isolatedDatabase();
let outbound = 0;
let runtime, worker;
async function start() {
  runtime = new unstable_DevEnv();
  worker = await runtime.startWorker({
    config: 'dist/server/wrangler.json',
    bindings,
    dev: {
      remote: false,
      persist: fixture.directory,
      watch: false,
      inspector: false,
      origin: {secure: true},
      server: {hostname: '127.0.0.1', port: 18744},
      outboundService: async () => {
        outbound++;
        throw Error('unexpected outbound');
      },
    },
  });
  await worker.ready;
}
async function post(path, body, headers = {}, status = 200) {
  const r = await worker.fetch(origin + path, {
    method: 'POST',
    headers: {Origin: origin, 'Content-Type': 'application/json', ...headers},
    body: JSON.stringify(body),
    redirect: 'manual',
  });
  assert.equal(r.status, status, path + ' ' + r.status);
  return r;
}
async function call(name, args, scope, agent = 'reader', status = 200, discard = false) {
  const bearer = await accessToken(
    {signer, origin, business, agentId: agent, person: {sub: 'owner', email}, surface: {tools: []}, consent: agent + '-consent'},
    {scope, client_id: agent + '-client'},
  );
  const method = name ? 'tools/call' : 'resources/read';
  const r = await post(
    '/mcp',
    {
      jsonrpc: '2.0',
      id: crypto.randomUUID(),
      method,
      params: {...(name ? {name, arguments: args} : args), _meta: {'io.modelcontextprotocol/protocolVersion': '2026-07-28'}},
    },
    {Authorization: 'Bearer ' + bearer, 'MCP-Protocol-Version': '2026-07-28', 'MCP-Method': method, 'MCP-Name': name || args.uri},
    status,
  );
  if (discard) return r;
  if (status !== 200) return;
  const body = await r.json();
  if (body.error || body.result?.isError) throw Error(name + ' ' + (body.error?.message || body.result.content[0].text));
  return name ? body.result.structuredContent : JSON.parse(body.result.contents[0].text);
}
try {
  await fixture.close();
  await start();
  const claimed = await post(
    '/auth/owner-claim',
    {
      token: await signJws(privateKey, 'test', 'rer-owner-claim+jwt', {
        v: 1,
        iss: issuer,
        aud: origin,
        installationId,
        email,
        jti: crypto.randomUUID(),
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 300,
      }),
      displayName: 'Seller',
      returnTo: '/setup',
    },
    {},
    303,
  );
  const Cookie = claimed.headers.get('set-cookie').split(';')[0];
  await post(
    '/api/v1/setup',
    {ownerName: 'Seller', name: 'Synthetic', timezone: 'UTC', currency: 'USD', stages: 'Open\nQualified\nProposal'},
    {Cookie},
  );
  const iat = Math.floor(Date.now() / 1000);
  const settings = (rev, detached = false) => signJws(privateKey, 'test', 'rer-business-settings+jwt', {
    v: 1, iss: issuer, aud: origin, sub: installationId, business, email, jti: crypto.randomUUID(),
    iat, exp: iat + 300, rev, values: {display_name: 'Synthetic'}, logo: null, team: [], owner_id: 'owner',
    ...(detached ? {detached} : {}),
  });
  await post('/api/rer/business-settings', {settings: await settings(1)});
  await post('/api/rer/agent-policy', {
    policy: (await policyEnvelope({origin, business, seq: 0, revision: 0, signer}, autonomousPolicy())).policy,
  });
  const source = {
    name: 'Trade desk',
    kind: 'referral',
    asOf: new Date(Date.now() - 86400000).toISOString(),
    url: 'https://desk.example.test/leads',
  };
  const fit = {value: 'fit', reason: 'Operator reviewed the service area.'};
  const lead = {company: {name: 'Oak', domain: 'oak.example.test'}, person: {email: 'a@oak.example.test'}, fit};
  const add = (leads, idempotency_key, s = source) =>
    call('orbit.prospects.add', {source: s, idempotency_key, leads}, 'prospects:write', 'writer');
  const companyOnly = {company: {name: 'Oak', domain: 'second.example.test'}, fit, deliveryKey: 'B93'};
  const person = {...lead, deliveryKey: 'A93'};
  const read = (deliveryKey, sourceName = source.name) =>
    call('orbit.prospects.read_delivery', {sourceName, deliveryKey}, 'prospects:read');
  const list = () => call('orbit.prospects.list', {}, 'prospects:read');
  const unavailable = {status: 'unavailable', _notice: OUTSIDE_WORDS};

  // Lose the add response. Only the external source name and delivery keys survive.
  const batch = await call(
    'orbit.prospects.add',
    {source, leads: [person, companyOnly], idempotency_key: 'batch-001'},
    'prospects:write',
    'writer',
    200,
    true,
  );
  await batch.body?.cancel();
  await runtime.teardown();
  await start();
  const a = await read('A93'),
    b = await read('B93');
  assert.equal(a.deliveryKey, 'A93');
  assert.equal(b.deliveryKey, 'B93');
  assert.equal(a.status, 'found');
  assert.equal(b.status, 'found');
  assert.deepEqual(a.source, {...source, asOf: new Date(source.asOf).toISOString()});
  assert.deepEqual(b.source, a.source);
  assert.notEqual(a.companyId, b.companyId);
  assert.notEqual(a.leadId, b.leadId);
  assert.ok(a.contactId && a.opportunityId);
  assert.equal(b.contactId, null);
  assert.equal(b.opportunityId, null);
  for (const row of [a, b]) {
    const evidence = await call('', {uri: 'orbit://prospects/' + row.companyId}, 'prospects:read');
    assert.deepEqual(evidence.selection, {contactId: row.contactId, opportunityId: row.opportunityId});
    assert.deepEqual(
      evidence.claims.map((c) => [c.dimension, c.source.id]),
      [['fit', row.leadId]],
    );
    const signal = await call('orbit.signals.read', {id: row.leadId}, 'signals:read');
    assert.deepEqual(Object.fromEntries(signal.links.map((l) => [l.record_type, l.record_id])), {
      company: row.companyId,
      ...(row === a ? {contact: a.contactId, opportunity: a.opportunityId} : {}),
    });
    assert.equal(signal.signal.received_at, row.receivedAt);
  }
  assert.deepEqual(await read('a93'), unavailable);
  assert.deepEqual(await read('A93', 'Other'), unavailable);
  await call('orbit.prospects.read_delivery', {sourceName: source.name, deliveryKey: 'A93'}, 'prospects:write', 'writer', 403);
  const deal = await call('orbit.records.read', {kind: 'opportunity', id: a.opportunityId}, 'records:read');
  assert.equal(deal.ref.id, a.opportunityId);
  assert.deepEqual(deal.contacts, [{id: a.contactId, primary: true}]);
  await call('orbit.records.read', {kind: 'opportunity', id: a.opportunityId}, 'prospects:read', 'reader', 403);
  const before = (await list()).supply.total;
  assert.equal(before.contacted, 0);
  assert.equal(before.added, 2);
  assert.equal(before.open, 1);
  assert.equal(before.eligible, 0);
  assert.equal(before.qualified, 0);
  assert.equal((await add([person], 'batch-002')).results[0].outcome, 'duplicate');
  assert.equal((await add([{...person, deliveryKey: 'new'}], 'batch-003')).results[0].outcome, 'existing');
  // The same person asking again under a new key is a new enquiry on the same deal.
  const again = await read('new');
  assert.deepEqual([again.status, again.contactId, again.opportunityId], ['found', a.contactId, a.opportunityId]);
  assert.notEqual(again.leadId, a.leadId);
  const other = {...source, name: 'Other'};
  assert.equal((await add([person], 'batch-004', other)).results[0].outcome, 'existing');
  const elsewhere = await read('A93', other.name);
  assert.deepEqual([elsewhere.status, elsewhere.source.name, elsewhere.opportunityId], ['found', other.name, a.opportunityId]);
  assert.deepEqual((await list()).supply.total, before);
  await call(
    'orbit.records.update',
    {kind: 'contact', id: a.contactId, fields: {contactability: 'do_not_contact'}, idempotency_key: 'stop-001'},
    'records:write',
    'operator',
  );
  assert.equal((await add([person], 'batch-005', other)).results[0].outcome, 'suppressed');
  assert.deepEqual(await read('A93', other.name), elsewhere);
  assert.deepEqual(await read('A93'), a);
  assert.equal((await list()).supply.total.suppressed, 1);

  // A second person has no deal. A reused key on a different company
  // must not let the reader choose either signal.
  const extra = {...lead, person: {email: 'b@oak.example.test'}, deliveryKey: 'C93'};
  const conflict = {...companyOnly, company: {name: 'Oak', domain: 'third.example.test'}};
  await add([extra, conflict], 'batch-006');
  assert.deepEqual(await read('B93'), {status: 'ambiguous', _notice: OUTSIDE_WORDS});
  const c = await read('C93');
  assert.equal(c.companyId, a.companyId);
  assert.ok(c.contactId && c.contactId !== a.contactId);
  assert.equal(c.opportunityId, null);
  assert.equal((await list()).supply.total.added, 4);

  // Today's shortlist can diverge from both original deliveries.
  const current = (await list()).items.find((item) => item.company.id === a.companyId);
  await call(
    'orbit.prospects.select',
    {
      companyId: a.companyId,
      contactId: c.contactId,
      opportunityId: null,
      expectedRevision: current.revision,
      idempotency_key: 'select-001',
    },
    'prospects:write',
    'writer',
  );
  assert.deepEqual(await read('A93'), a);
  assert.deepEqual(await read('C93'), c);

  // Native erasure removes only the affected lead signal.
  const erased = await worker.fetch(origin + '/api/v1/records/contact/' + a.contactId, {
    method: 'DELETE',
    headers: {Origin: origin, Cookie, 'Content-Type': 'application/json'},
    body: JSON.stringify({confirmed: true}),
  });
  assert.equal(erased.status, 200);
  const changed = await add([{...person, deliveryKey: 'A94'}], 'changed-delivery');
  assert.equal(changed.erasedRows, 1);
  assert.equal(changed.results[0].outcome, 'suppressed');
  assert.deepEqual(await read('A94'), unavailable);
  assert.deepEqual(await read('A93'), unavailable);
  assert.deepEqual(await read('C93'), c);
  // A legacy unkeyed lead still contributes to supply. Its URL cannot
  // stand in for a delivery key. The later keyed enquiry can be read by its own.
  const legacy = {company: {name: 'Legacy', domain: 'legacy.example.test'}, fit};
  const oldSource = {...source, url: 'https://desk.example.test/legacy-001'};
  assert.equal((await add([legacy], 'batch-007', oldSource)).results[0].outcome, 'added');
  assert.equal((await add([{...legacy, deliveryKey: 'legacy-001'}], 'batch-008', oldSource)).results[0].outcome, 'existing');
  assert.equal((await read('legacy-001')).status, 'found');
  assert.equal((await list()).supply.total.added, 4);

  // Revoking one consent leaves another reader active until Business Stop.
  await post('/api/rer/agent-policy', {
    policy: (
      await policyEnvelope({origin, business, seq: 1, revision: 1, signer}, autonomousPolicy(), {
        revoked: {agents: [], consents: ['reader-consent']},
      })
    ).policy,
  });
  await call('orbit.prospects.read_delivery', {sourceName: source.name, deliveryKey: 'C93'}, 'prospects:read', 'reader', 401);
  assert.deepEqual(
    await call('orbit.prospects.read_delivery', {sourceName: source.name, deliveryKey: 'C93'}, 'prospects:read', 'other'),
    c,
  );
  await post('/api/rer/business-settings', {settings: await settings(2, true)});
  await call('orbit.prospects.read_delivery', {sourceName: source.name, deliveryKey: 'C93'}, 'prospects:read', 'other', 401);
  assert.equal(outbound, 0);
  console.log('Delivery proof passed', {person: a, companyOnly: b, totals: before});
} finally {
  await runtime?.teardown();
  await fixture.dispose();
}
