import assert from 'node:assert/strict';
import {orbitAgentDoor} from '../../src/core/features/agent-door';
import {identityResponse, requireStepUp} from '../../src/core/features/identity';
import type {PlatformBindings} from '../../src/core/platform/assets';
import {businessOpenPosts, openedFromBusiness} from './business-open';
import {sessionCookieName, testAuth} from './test-auth';
import {TEST_SESSION_SECRET} from './worker-identity.mjs';

type Sign = (typ: string, claims: object) => Promise<string>;
type Json = Record<string, any>;

/** A door as an owner's browser and an owner's own agent reach it. */
function doorFor(bindings: PlatformBindings) {
  const origin = bindings.AUTH_ORIGIN!, door = orbitAgentDoor(bindings);
  const page = async (cookie: string, path: string, body?: object) => {
    const response = (await door.handle(new Request(origin + path, {method: body ? 'POST' : 'GET', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json'},
      ...(body ? {body: JSON.stringify(body)} : {})})))!;
    const text = await response.text();
    return {status: response.status, text, body: (text.startsWith('{') ? JSON.parse(text) : {}) as Json};
  };
  const agent = (token: string) => async (method: string, params: Json) => {
    const response = (await door.handle(new Request(origin + '/mcp', {method: 'POST', headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2026-07-28', 'MCP-Method': method, ...(params.name ? {'MCP-Name': params.name} : {})},
      body: JSON.stringify({jsonrpc: '2.0', id: crypto.randomUUID(), method, params: {...params, _meta: {'io.modelcontextprotocol/protocolVersion': '2026-07-28'}}})})))!;
    return {status: response.status, body: await response.json() as Json};
  };
  const decide = async (cookie: string, id: string, action: string) => {
    const review = (await page(cookie, '/agents/api/approvals/' + id)).body.approval;
    return page(cookie, `/agents/api/approvals/${id}/${action}`, {revision: review.revision, summary_sha256: review.summary_sha256});
  };
  return {page, agent, decide};
}

/**
 * The owner of a linked Orbit no mail reaches opens it from the Business, makes a key for their own agent and says the
 * first yes. The claim only reads. Returns the cookies of that Open.
 */
export async function ownAgentKeyProof({bindings, sign, claimCookie}: {bindings: PlatformBindings; sign: Sign; claimCookie: string}) {
  const {DB: db} = bindings, {page, agent, decide} = doorFor(bindings), make = {name: 'My helper', access: 'work', days: 30};
  const company = (name: string) => ({name: 'orbit.records.create', arguments: {kind: 'company', record: {name}, idempotency_key: crypto.randomUUID()}});
  assert.deepEqual([(await page(claimCookie, '/agents/api/keys', make)).status, (await page(claimCookie, '/agents/api/keys', make)).body.code], [403, 'person_proof_required']);

  // Only the Business's own signature about this Open, posted by the browser that got its first answer, opens as the owner.
  await assert.rejects(openedFromBusiness(bindings, sign, {ownerId: 'somebody-else'}));
  await assert.rejects(openedFromBusiness(bindings, sign, {claims: {jti: 'business_open:another'}}));
  await assert.rejects(openedFromBusiness(bindings, sign, {claims: {exp: Math.floor(Date.now() / 1000) - 1}}));
  const copied = await businessOpenPosts(bindings, sign), first = await copied.begin();
  assert.equal((await copied.complete(new Response(null))).status, 400, 'a copied form is worth nothing in another browser');
  assert.equal((await copied.complete(first)).status, 303);
  assert.equal((await copied.complete(first)).status, 400, 'an Open works once');
  const unsigned = await openedFromBusiness(bindings, null);
  assert.equal((await page(unsigned, '/agents/api/keys', make)).body.code, 'person_proof_required', 'an Open the Business did not sign only reads');

  const cookie = await openedFromBusiness(bindings, sign);
  // Nor does the claim move the address a sign-in link goes to, which would let it show a person next.
  const moves = (cookies: string) => requireStepUp(new Request(bindings.AUTH_ORIGIN + '/api/v1/settings/owner', {method: 'PUT', headers: {Cookie: cookies, Origin: bindings.AUTH_ORIGIN!}}), bindings, 'email:change');
  assert.equal((await (await moves(claimCookie))!.json() as Json).code, 'person_proof_required');
  assert.equal(await moves(cookie), null);
  assert.match((await page(cookie, '/agents/keys')).text, /Look and work/);
  const made = await page(cookie, '/agents/api/keys', make);
  assert.equal(made.status, 201);
  const {key, connect} = made.body;
  assert.equal(connect.address, bindings.AUTH_ORIGIN + '/mcp');
  assert.ok(!connect.claude_code.includes(key.token) && connect.claude_code.includes(connect.address));
  const name = /claude mcp add-json --scope user (\S+) -/.exec(connect.claude_code)?.[1];
  assert.ok(name && (await page(cookie, '/agents/keys')).text.includes(name));
  assert.ok(connect.codex.includes(`[mcp_servers.${name}]`) && connect.codex.includes(connect.address) && connect.codex.includes(key.token));
  const call = agent(made.body.key.token), tools = (await call('tools/list', {})).body.result.tools.map((tool: {name: string}) => tool.name) as string[];
  const withdraw = 'orbit.approvals.withdraw';
  for (const name of ['orbit.records.create', 'orbit.drafts.create', 'orbit.contacts.record_refusal', withdraw]) assert.ok(tools.includes(name), name);
  for (const name of tools) assert.doesNotMatch(name, /capture|workflows\.(activate|pause)|forms\.publish|prospects\.(contact|continue)/);
  // The first call waits, the claim cannot answer it, and the Open can: no mail was sent for any of it.
  const held = await call('tools/call', company('Own Key Company')), id = held.body.result._meta['com.runeditrun/approval'].id as string;
  assert.equal((await decide(claimCookie, id, 'approve')).body.code, 'person_proof_required');
  assert.equal(await db.prepare("SELECT count(*) n FROM companies WHERE name='Own Key Company'").first('n'), 0);
  assert.equal((await decide(cookie, id, 'approve')).status, 200);
  assert.equal(await db.prepare("SELECT count(*) n FROM companies WHERE name='Own Key Company'").first('n'), 1);

  // "Look only" writes nothing, a stopped key opens nothing, and signing out ends what the Open showed.
  const look = (await page(cookie, '/agents/api/keys', {...make, access: 'look'})).body.key, looks = agent(look.token);
  assert.equal((await looks('tools/list', {})).body.result.tools.some((tool: {name: string}) => [withdraw, 'orbit.records.create'].includes(tool.name)), false);
  // A second agent for the same owner cannot take back the first agent's request.
  const pending = company('Withdrawn Company');
  const request = (await call('tools/call', pending)).body.result._meta['com.runeditrun/approval'];
  const takeBack = {name: withdraw, arguments: {request: request.url}};
  const peer = agent((await page(cookie, '/agents/api/keys', {...make, name: 'Another helper'})).body.key.token);
  const error = (reply: Json) => reply.body.result._meta['com.runeditrun/error'].code;
  assert.equal(error(await peer('tools/call', takeBack)), 'request_unknown');
  assert.deepEqual((await call('tools/call', takeBack)).body.result.structuredContent, {request: request.id, state: 'taken_back'});
  assert.equal(error(await call('tools/call', pending)), 'taken_back');
  assert.equal(error(await call('tools/call', {name: withdraw, arguments: {request: id}})), 'request_not_waiting');
  assert.equal((await page(cookie, '/agents/api/approvals/' + request.id)).body.approval.state, 'refused');
  assert.equal(await db.prepare("SELECT count(*) n FROM companies WHERE name='Withdrawn Company'").first('n'), 0);
  assert.equal((await page(cookie, `/agents/api/agents/${encodeURIComponent(look.agent)}/revoke`, {})).status, 200);
  assert.equal((await looks('tools/list', {})).status, 401);
  assert.equal((await db.prepare('SELECT count(*) n FROM agent_door_installer_grants WHERE token_hash LIKE ?').bind('rerk_%').first('n')), 0, 'only the digest is kept');

  // Where mail reaches the owner, a key asks for a sign-in of the last ten minutes that showed them.
  const mailed = {...bindings, MAIL_FROM: 'auth@example.test', SENDGRID_API_KEY: ['synthetic', 'key'].join('-')} as PlatformBindings, late = doorFor(mailed);
  await db.prepare("UPDATE sessions SET created_at=strftime('%Y-%m-%dT%H:%M:%fZ','now','-11 minutes') WHERE id IN(SELECT session_id FROM identity_sessions)").run();
  assert.notEqual((await late.page(cookie, '/agents/api/keys', make)).status, 201);

  const signOut = await openedFromBusiness(bindings, sign);
  const ended = (await identityResponse(new Request(bindings.AUTH_ORIGIN + '/auth/signout', {method: 'POST', body: new URLSearchParams(),
    headers: {Origin: bindings.AUTH_ORIGIN!, Cookie: signOut, 'CF-Connecting-IP': '192.0.2.1', 'Content-Type': 'application/x-www-form-urlencoded'}}), bindings, {ownerClaimed: async () => true}))!;
  assert.ok(ended.headers.getSetCookie().some(value => /^__Host-business-open-proof=;/.test(value)), 'sign-out drops the signed statement');
  assert.equal((await page(signOut, '/agents/api/keys')).status, 401);
  return openedFromBusiness(bindings, sign);
}

/** An Orbit linked to no Business keeps its rule: every session of its owner decides, and mail asks for a fresh proof. */
export async function unlinkedOwnKeyProof(db: D1Database, ownerId: string) {
  const bindings = {DB: db, AUTH_ORIGIN: 'https://orbit.example.test', OWNER_EMAIL: 'morgan@example.test', SESSION_SECRET: TEST_SESSION_SECRET,
    ORBIT_ENCRYPTION_KEY: '5c'.repeat(32)} as unknown as PlatformBindings;
  const plain = async (proof: boolean) => sessionCookieName + '=' + (await testAuth(db).createSession(ownerId, undefined, {proof})).token;
  const unproved = await plain(false), make = {name: 'My helper', access: 'look', days: 7};
  assert.equal((await doorFor(bindings).page(unproved, '/agents/api/keys', make)).status, 201);
  const mailed = doorFor({...bindings, MAIL_FROM: 'auth@example.test', SENDGRID_API_KEY: ['synthetic', 'key'].join('-')} as PlatformBindings);
  assert.equal((await mailed.page(unproved, '/agents/api/keys', make)).body.code, 'step_up_required');
  assert.equal((await mailed.page(await plain(true), '/agents/api/keys', make)).status, 201);
}
