// After the Orbit build, run pnpm exec tsx tests/agent-door/sales-facts.mjs.
// Calls, offers and payments from other tools reach the right deal in the built Worker by themselves, or stay open until one join.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {unstable_DevEnv} from 'wrangler';
import {isolatedDatabase} from '../support/isolated-database.ts';
import {signJws, policyEnvelope, autonomousPolicy, accessToken} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
const port = 18757, origin = 'https://127.0.0.1:' + port, issuer = 'https://business.example.test', installationId = 'lab', business = 'lab-company', email = 'owner@orbit.test';
const {privateKey, publicKey} = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
const keys = {test: await crypto.subtle.exportKey('jwk', publicKey)}, signer = {privateKey, kid: 'test', issuer, installationId};
const values = {
  RER_OWNER_CLAIM_ISSUER: issuer, RER_OWNER_CLAIM_INSTALLATION_ID: installationId, RER_OWNER_CLAIM_APP_ORIGIN: origin,
  RER_OWNER_CLAIM_PUBLIC_KEYS: JSON.stringify(keys), AUTH_ORIGIN: origin, OWNER_EMAIL: email,
  SESSION_SECRET: crypto.randomUUID().repeat(2), SETUP_TOKEN: crypto.randomUUID().repeat(2),
  ORBIT_ENCRYPTION_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex'),
  RER_BUSINESS_TRUST: JSON.stringify({v: 1, issuer, audience: origin, subject: installationId, keys}),
};
const fixture = await isolatedDatabase();
let runtime = new unstable_DevEnv(), worker, outbound = 0, sequence = 0;
async function request(path, {method = 'POST', body, headers = {}, status = 200} = {}) {
  const response = await worker.fetch(origin + path, {method, headers: {Origin: origin, 'Content-Type': 'application/json', ...headers},
    body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual'});
  assert.equal(response.status, status, path + ' ' + response.status + ' ' + (response.status === status ? '' : await response.text()));
  return response;
}
/** The tool's result, or its refusal as {refused}. */
async function call(name, args = {}, scope = 'records:read records:write prospects:write signals:read events:read') {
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
async function startWorker() {
  worker = await runtime.startWorker({
    config: 'dist/server/wrangler.json', bindings: Object.fromEntries(Object.entries(values).map(([name, value]) => [name, {type: 'secret_text', value}])),
    dev: {remote: false, persist: fixture.directory, watch: false, inspector: false, origin: {secure: true}, server: {hostname: '127.0.0.1', port},
      outboundService: async () => {outbound++; throw Error('unexpected outbound');}},
  });
  await worker.ready;
}
try {
  await fixture.close();
  await startWorker();
  const now = Math.floor(Date.now() / 1000), claims = {v: 1, iss: issuer, aud: origin, email, iat: now, exp: now + 300};
  const claimed = await request('/auth/owner-claim', {status: 303, body: {displayName: 'Seller', returnTo: '/setup',
    token: await signJws(privateKey, 'test', 'rer-owner-claim+jwt', {...claims, installationId, jti: crypto.randomUUID()})}});
  const owner = {Cookie: claimed.headers.get('set-cookie').split(';')[0]};
  await request('/api/v1/setup', {headers: owner, body: {ownerName: 'Seller', name: 'Synthetic', timezone: 'Pacific/Auckland', currency: 'EUR', stages: 'New\nOffer'}});
  await request('/api/rer/business-settings', {body: {settings: await signJws(privateKey, 'test', 'rer-business-settings+jwt',
    {...claims, sub: installationId, business, jti: crypto.randomUUID(), rev: 1, values: {display_name: 'Synthetic'}, logo: null, team: [], owner_id: 'owner'})}});
  await policy();

  const names = ['anna', 'bram', 'cleo', 'dina'], mail = name => `${name}@${name}.example.test`;
  const added = await write('orbit.prospects.add', {source: {name: 'Enquiries', kind: 'email', asOf: new Date(Date.now() - 86400000).toISOString()},
    leads: names.map(name => ({company: {name, domain: name + '.example.test'}, person: {name, email: mail(name)}, fit: {value: 'fit', reason: 'Asked for a quote.'}}))});
  const deals = Object.fromEntries(names.map((name, index) => [name, added.results[index].opportunityId])), people = Object.fromEntries(names.map((name, index) => [name, added.results[index].contactId]));

  // The owner connects two tools once each.
  const connect = async name => {
    const id = crypto.randomUUID(), {secret} = await (await request('/api/v1/sources/' + id, {method: 'PUT', headers: owner, body: {name, enabled: true}})).json();
    return async (event, {path = '', status = 201} = {}) => {
      const body = JSON.stringify(event), timestamp = String(Math.floor(Date.now() / 1000));
      const response = await worker.fetch(`${origin}/api/v1/signals/${id}${path}`, {method: 'POST', body, headers: {'Content-Type': 'application/json', 'X-Orbit-Timestamp': timestamp, 'X-Orbit-Signature': createHmac('sha256', secret).update(timestamp + '.' + body).digest('hex')}});
      const answer = await response.json();
      assert.equal(response.status, status, JSON.stringify(answer));
      return Object.assign(answer, {source: id});
    };
  };
  const calendar = await connect('Calendar'), offers = await connect('Offers');
  const base = Date.now() - 6 * 3600000, at = minutes => new Date(base + minutes * 60000).toISOString(), day = days => new Date(Math.ceil(Date.now() / 86400000) * 86400000 + days * 86400000).toISOString();
  const callEvent = (id, type, minutes, who, extra = {}) => ({eventId: `${id}:${type}:${minutes}`, type: 'meeting.' + type, occurredAt: at(minutes), email: mail(who), data: {name: who, call: {id, title: 'First call', ...extra}}});
  const offerEvent = (id, type, minutes, who, extra = {}) => ({eventId: `${id}:${type}:${minutes}`, type: 'proposal.' + type, occurredAt: at(minutes), email: mail(who), data: {name: who, offer: {id, revision: 1, title: 'Website', amountMinor: 121000, taxMinor: 21000, depositMinor: 36300, currency: 'EUR', ...extra}}});
  const sales = async args => call('orbit.sales.list', args), dealOf = async name => (await sales({opportunity_id: deals[name]})).deals[0];

  // A move arrives before its booking, twice, and the booking follows. The call stands at the moved time, in the company's zone.
  const moved = callEvent('c1', 'rescheduled', 20, 'anna', {previousStart: day(2), start: day(3)});
  assert.equal((await calendar(moved)).linked, true);
  assert.equal((await calendar(moved)).replayed, true);
  await calendar({...moved, data: {...moved.data, name: 'Other'}}, {status: 409});
  await calendar(callEvent('c1', 'booked', 10, 'anna', {start: day(2)}));
  let anna = await dealOf('anna');
  assert.deepEqual(anna.calls.map(item => [item.state, item.starts_at, item.source, item.by]), [['booked', day(3), 'Calendar', 'tool']]);
  assert.match(anna.calls[0].starts_local, /, 1[23]:00 \(Pacific\/Auckland\)$/);
  const history = (await call('orbit.records.history', {kind: 'opportunity', id: deals.anna})).entries.filter(item => item.kind === 'signal.recorded' && item.by === 'Calendar');
  assert.equal(history.length, 2);
  assert.match(history.at(-1).subject, /^Call booked: First call · /);
  assert.match(history.at(-1).text, /came late/);

  // A tool checks its connection without leaving anything, and one whose clock runs a little ahead loses no fact.
  assert.equal((await calendar({}, {status: 200})).connected, true);
  const soon = seconds => ({...callEvent('c0', 'booked', 0, 'dina', {start: day(1)}), eventId: 'c0:ahead', occurredAt: new Date(Date.now() + seconds * 1000).toISOString()});
  assert.equal((await calendar(soon(600), {status: 400})).field, 'occurredAt');
  assert.equal((await calendar(soon(60))).linked, true);

  // Held, then corrected to missed, then an older mark that arrives last: the newest word stands.
  await calendar(callEvent('c2', 'booked', 30, 'bram', {start: at(40), end: at(70)}));
  assert.equal((await dealOf('bram')).todo.length, 1);
  await calendar(callEvent('c2', 'completed', 80, 'bram'));
  await calendar(callEvent('c2', 'no_show', 90, 'bram'));
  await calendar(callEvent('c2', 'completed', 85, 'bram'));
  const bram = await dealOf('bram');
  assert.equal(bram.calls[0].state, 'missed');
  assert.equal(bram.calls[0].starts_at, at(40), 'A mark that leaves out the time keeps the time');
  assert.equal((await call('orbit.records.read', {kind: 'opportunity', id: deals.bram})).fields.queue_reason, 'Meeting no-show');

  // An offer its sender takes back is no longer a signed one, whatever came before it.
  await offers(offerEvent('o2', 'signed', 92, 'bram'));
  assert.equal((await offers({eventId: 'o2:withdrawn', type: 'proposal.withdrawn', occurredAt: at(94), email: mail('bram'), data: {offer: {id: 'o2', reason: 'Prices changed'}}})).linked, true);
  const taken = await dealOf('bram');
  assert.deepEqual([taken.offers.map(item => [item.state, item.reason, item.amount_minor]), taken.todo.some(line => /^Signed/.test(line))], [[['withdrawn', 'Prices changed', 121000]], false]);

  // An offer is opened, signed and its deposit comes in. The amounts keep their tax and currency; a payment without an amount is not zero.
  await offers(offerEvent('o1', 'sent', 100, 'anna'));
  await offers(offerEvent('o1', 'opened', 110, 'anna'));
  await offers(offerEvent('o1', 'changed', 115, 'anna', {revision: 2, amountMinor: 242000, taxMinor: 42000}));
  // What was signed is the first revision, at the first revision's price.
  await offers({...offerEvent('o1', 'signed', 120, 'anna'), data: {offer: {id: 'o1', revision: 1}}});
  assert.match((await dealOf('anna')).todo[0], /deposit is not known/);
  const pay = (id, minutes, extra, more = {}) => ({eventId: id, type: 'payment.received', occurredAt: at(minutes), ...more, data: {payment: {id, offerId: 'o1', kind: 'deposit', ...extra}}});
  assert.equal((await offers(pay('p1', 130, {amountMinor: 100, currency: 'EUR'}))).linked, true, 'A payment follows its offer, also without an address');
  assert.match((await dealOf('anna')).todo[0], /deposit is not known/, 'A part of the deposit is not the deposit');
  // The tool says more about the same payment, twice in one moment and under new event ids: it stays one payment, and its last amount stands.
  await Promise.all(['again', 'twice'].map(name => offers({...pay('p1', 130, {amountMinor: 36300, currency: 'EUR'}), eventId: 'p1:' + name})));
  const pending = await sales({opportunity_id: deals.anna});
  assert.deepEqual([pending.came_in, pending.deals[0].payments, pending.deals[0].retained], [[], [], []]);
  assert.ok(!pending.deals[0].todo.some(line => /deposit is not known/.test(line)), 'Check the reported deposit before asking for money');
  assert.deepEqual(pending.unassigned.map(p => [p.id, p.offer_id, p.amount_minor]), [['p1', 'o1', 36300]]);
  assert.ok(pending.deals[0].todo.includes(pending.unassigned[0].next));
  assert.match(pending.unassigned[0].next, /issuer.*payment ID/);
  assert.deepEqual((await sales()).came_in, [{currency: 'EUR', received_minor: 36300, returned_minor: 0, payments: 1, amount_unknown: 0}]);
  assert.deepEqual((await call('orbit.records.read', {kind: 'opportunity', id: deals.anna})).payments, undefined);
  const assign = (id, minutes) => offers({eventId: id + ':assignment', type: 'payment.received', occurredAt: at(minutes),
    record: {type: 'opportunity', id: deals.anna}, data: {payment: {id}}});
  await assign('p1', 131);
  assert.ok(!(await dealOf('anna')).todo.some(line => /deposit is not known/.test(line)));
  assert.deepEqual((await dealOf('anna')).retained, [{currency: 'EUR', amount_minor: 36300}]);
  await offers(pay('p2', 131, {}));
  assert.deepEqual((await sales()).unassigned.map(p => [p.id, p.amount_minor]), [['p2', null]]);
  await assign('p2', 132);
  assert.deepEqual((await sales()).unassigned, []);
  assert.equal((await offers(pay('p3', 132, {amountMinor: 1}), {status: 400})).field, 'data.payment.currency');
  anna = await dealOf('anna');
  assert.deepEqual(anna.retained, [{currency: 'EUR', amount_minor: null}, {currency: null, amount_minor: null}]);
  assert.deepEqual([anna.offers[0].state, anna.offers[0].opened_at, anna.offers[0].amount_minor, anna.offers[0].tax_minor, anna.offers[0].currency], ['signed', at(110), 121000, 21000, 'EUR']);
  assert.deepEqual(anna.payments.map(item => item.amount_minor), [36300, null]);
  const money = (await sales()).came_in;
  assert.deepEqual(money.find(item => item.currency === 'EUR'), {currency: 'EUR', received_minor: 36300, returned_minor: 0, payments: 1, amount_unknown: 0});
  // A copy an agent made of the same payment counts once, on the deal's record too.
  await write('orbit.payments.record', {opportunity_id: deals.anna, source: 'Offers', reference: 'p1', amount_minor: 36300, currency: 'EUR', paid_at: at(130)});
  assert.deepEqual((await sales()).came_in, money);
  // The same number on another customer's deal is another payment.
  await write('orbit.payments.record', {opportunity_id: deals.dina, source: 'Bank', reference: 'p1', amount_minor: 500, currency: 'EUR', paid_at: at(131)});
  assert.equal((await sales()).came_in.find(item => item.currency === 'EUR').received_minor, 36800);
  const paid = await call('orbit.records.read', {kind: 'opportunity', id: deals.anna});
  assert.deepEqual([paid.paid, paid.payments.map(item => [item.reference, item.by, item.amount_minor])], [[{currency: 'EUR', amount_minor: 36300}], [['p1', 'tool', 36300], ['p2', 'tool', null]]]);
  assert.deepEqual(money.find(item => item.currency === null), {currency: null, received_minor: null, returned_minor: null, payments: 1, amount_unknown: 1});
  const signedDeal = await call('orbit.records.read', {kind: 'opportunity', id: deals.anna});
  assert.deepEqual([signedDeal.fields.lifecycle, signedDeal.fields.queue_reason], ['open', 'Offer signed']);

  // A deal closed meanwhile keeps its later facts and stays closed.
  await write('orbit.opp.lifecycle', {id: deals.anna, state: 'won', reason: 'Signed', expected_revision: signedDeal.ref.revision});
  assert.equal((await calendar(callEvent('c1', 'cancelled', 140, 'anna'))).linked, true);
  assert.equal((await call('orbit.records.read', {kind: 'opportunity', id: deals.anna})).fields.lifecycle, 'won');
  assert.match((await call('orbit.records.history', {kind: 'opportunity', id: deals.anna})).entries.find(item => /^Call cancelled/.test(item.subject ?? '')).text, /already won\. It stays closed/);

  // Joining an offer places related Activity. The person did not pick its receipt.
  const proposal = await offers({...offerEvent('o4', 'signed', 141, 'bram'), email: undefined});
  const receipt = await offers({...pay('p4', 142, {}), data: {payment: {id: 'p4', offerId: 'o4', amountMinor: 57213, currency: 'EUR'}}});
  assert.deepEqual([proposal.linked, receipt.linked], [false, false]);
  const joined = await write('orbit.sales.join', {signal_id: proposal.id, opportunity_id: deals.bram});
  assert.deepEqual(joined.joined, [proposal.id, receipt.id]);
  const reviewed = await sales({opportunity_id: deals.bram});
  assert.deepEqual([reviewed.deals[0].payments, reviewed.came_in], [[], []]);
  assert.deepEqual(reviewed.unassigned.map(p => [p.signal_id, p.offer_id]), [[receipt.id, 'o4']]);
  assert.equal((await sales()).came_in.find(item => item.currency === 'EUR').received_minor, 94013);
  // A report with the same price might be another bank. Keep the evidence while counting the issuer once.
  const line = {opportunity_id: deals.bram, source: 'Bank', reference: 'p4', amount_minor: 57213, currency: 'EUR', paid_at: at(142)};
  const copy = await write('orbit.payments.record', line);
  assert.deepEqual([copy.recorded, copy.payments, copy.paid], [true, [], []]);
  const uncertain = await sales({opportunity_id: deals.bram});
  assert.deepEqual(uncertain.possible_copies.map(p => [p.source, p.signal_id, p.matches.map(m => m.signal_id)]), [['Bank', copy.payment.signal_id, [receipt.id]]]);
  assert.ok(uncertain.deals[0].todo.includes(uncertain.possible_copies[0].next));
  assert.deepEqual([uncertain.came_in, uncertain.deals[0].retained], [[], []]);
  assert.equal((await sales()).came_in.find(item => item.currency === 'EUR').received_minor, 94013);
  // An independent connected bank can indeed use the same reference and amount.
  const bank = await connect('Bank');
  await bank(pay('p4', 142, {amountMinor: 57213, currency: 'EUR'}, {record: {type: 'opportunity', id: deals.bram}}));
  assert.equal((await sales()).came_in.find(item => item.currency === 'EUR').received_minor, 151226);
  assert.deepEqual((await dealOf('bram')).payments.map(p => [p.id, p.source]), [['p4', 'Bank']]);
  assert.deepEqual((await call('orbit.records.read', {kind: 'opportunity', id: deals.bram})).paid, [{currency: 'EUR', amount_minor: 57213}]);
  const independent = await write('orbit.payments.record', {...line, source: 'Other bank', amount_minor: 57214});
  assert.deepEqual(independent.paid, [{currency: 'EUR', amount_minor: 114427}]);
  const foreign = await write('orbit.payments.record', {...line, source: 'Sterling account', currency: 'GBP'});
  assert.deepEqual(foreign.paid.find(p => p.currency === 'GBP'), {currency: 'GBP', amount_minor: 57213});

  const reused = await sales({opportunity_id: deals.bram});
  assert.ok(reused.balance_issues.some(issue => issue.reason === 'overlap' && issue.movements.some(p => p.signal_id === foreign.payment.signal_id)));

  // A person choosing the receipt itself supplies an explicit assignment.
  const separate = await offers({eventId: 'p5', type: 'payment.received', occurredAt: at(143),
    data: {payment: {id: 'p5', amountMinor: 41321, currency: 'EUR'}}});
  assert.equal(separate.linked, false);
  assert.deepEqual((await write('orbit.sales.join', {signal_id: separate.id, opportunity_id: deals.dina})).joined, [separate.id]);
  assert.deepEqual((await dealOf('dina')).payments.map(p => p.id), ['p1', 'p5']);
  const contactOnly = await offers({eventId: 'p6', type: 'payment.received', occurredAt: at(144),
    data: {payment: {id: 'p6', amountMinor: 41321, currency: 'EUR'}}});
  await request(`/api/v1/sources/unlinked/${contactOnly.id}/link`, {headers: owner, body: {type: 'contact', id: people.dina}});
  const byContact = await sales({opportunity_id: deals.dina});
  assert.deepEqual(byContact.deals[0].payments.map(p => p.id), ['p1', 'p5']);
  assert.deepEqual(byContact.unassigned.map(p => p.id), ['p6']);

  // A person known by another address, and one with two open deals, are never guessed. One join each settles them and what follows.
  const unknown = {...callEvent('c3', 'booked', 150, 'cleo', {start: day(1)}), email: 'cleo.private@example.test'};
  const held = await calendar(unknown);
  assert.deepEqual([held.linked, held.held], [false, 'Nobody here has this address']);
  await calendar({...callEvent('c3', 'rescheduled', 151, 'cleo', {start: day(4)}), email: 'cleo.private@example.test'});
  assert.equal((await call('orbit.waiting.list')).open_facts, 2);
  assert.equal((await write('orbit.sales.join', {signal_id: held.id, opportunity_id: deals.cleo, contact_id: people.dina})).refused.code, 'invalid_arguments', 'Dina is not on this deal');
  const settled = await write('orbit.sales.join', {signal_id: held.id, opportunity_id: deals.cleo});
  assert.deepEqual([settled.joined.length, settled.contact_id, settled.address_added], [2, people.cleo, true]);
  assert.equal((await call('orbit.waiting.list')).open_facts, 0);
  assert.deepEqual((await dealOf('cleo')).calls.map(item => [item.state, item.starts_at]), [['booked', day(4)]]);
  assert.equal((await offers({...offerEvent('o3', 'sent', 160, 'cleo'), email: 'Cleo.Private@example.test'})).linked, true, 'The address is known from now on');
  assert.match((await write('orbit.sales.join', {signal_id: held.id, opportunity_id: deals.cleo})).refused.message, /not open/);

  const second = await write('orbit.records.create', {kind: 'opportunity', record: {title: 'Second job', stage_id: signedDeal.fields.stage_id, contact_ids: [people.dina], primary_contact_id: people.dina}});
  const secondId = second.id ?? second.ref?.id ?? second.record?.ref?.id;
  assert.ok(secondId, JSON.stringify(second));
  const two = await calendar(callEvent('c4', 'booked', 170, 'dina', {start: day(1)}));
  assert.equal(two.held, 'This person has more than one open deal');
  const open = (await sales()).open;
  assert.deepEqual([open.length, open[0].signal_id, open[0].deals.length, open[0].email], [1, two.id, 2, mail('dina')]);
  // A person settles this one on Review.
  await request(`/api/v1/sources/unlinked/${two.id}/link`, {headers: owner, body: {type: 'opportunity', id: secondId}});
  assert.equal((await calendar(callEvent('c4', 'cancelled', 175, 'dina', {reason: 'Not going ahead'}))).linked, true, 'The same call follows its deal');
  const cancelled = (await sales({opportunity_id: secondId})).deals[0].calls[0];
  assert.deepEqual([cancelled.state, cancelled.reason], ['cancelled', 'Not going ahead']);

  // Somebody new: one join starts the deal. The contact may not be written to, and that is not a stop.
  const fresh = await calendar({...callEvent('c5', 'booked', 180, 'eva', {start: day(1)}), email: 'eva@example.test'});
  const started = await write('orbit.sales.join', {signal_id: fresh.id});
  assert.deepEqual([started.created, started.stopped], [['contact', 'deal'], false]);
  assert.equal((await call('orbit.records.read', {kind: 'contact', id: started.contact_id})).fields.contactability, 'do_not_contact');
  assert.deepEqual((await offers({emails: ['eva@example.test']}, {path: '/stops', status: 200})).stopped, []);

  // A stop said in one tool is known to the other before its next letter, under every address of the person. Only a stop travels.
  assert.equal((await calendar({stopped: [{email: 'cleo.private@example.test', at: at(200)}, {email: 'stranger@example.test', at: at(200)}, {email: 'not an address', at: at(200)}]}, {path: '/stops', status: 200})).recorded, 2);
  assert.deepEqual((await calendar({stopped: [{email: 'cleo.private@example.test', at: at(200)}]}, {path: '/stops', status: 200})).recorded, 0);
  assert.deepEqual((await offers({emails: [mail('cleo'), 'cleo.private@example.test', 'stranger@example.test', mail('bram')]}, {path: '/stops', status: 200})).stopped.map(item => item.email), [mail('cleo'), 'cleo.private@example.test', 'stranger@example.test']);
  const quiet = await dealOf('cleo');
  assert.deepEqual([quiet.contacts.map(item => item.no_email), quiet.todo], [[true], ['“cleo” asked for no more email. Do not write to them.']]);
  const cleo = await call('orbit.records.history', {kind: 'contact', id: people.cleo});
  assert.equal(cleo.entries.filter(item => item.kind === 'contactability.stopped' && item.by === 'Calendar').length, 1);
  await request(`/api/v1/records/contact/${people.cleo}`, {method: 'GET', headers: owner});
  assert.deepEqual(await (await request('/api/v1/sources/unlinked', {method: 'GET', headers: owner})).json(), {signals: []}, 'A stop of a stranger is not something to review');

  // The stop a tool told by itself is read back like one an agent carried, with the day and the place, and a yes from after it stands.
  const known = await call('orbit.stops.read', {}, 'stops:read');
  assert.deepEqual(known.stops.filter(item => item.email === 'cleo.private@example.test'), [{email: 'cleo.private@example.test', at: at(200), said_to: 'Calendar'}]);
  assert.equal(known.address_unknown, 1);

  // A call an agent wrote down stands beside the others until its tool says the same one itself.
  const start = day(2), copied = {opportunity_id: deals.bram, source: 'Calendar', event_id: 'copy-1', booking_id: 'c8', status: 'booked', occurred_at: at(205), starts_at: start, title: 'Second call', invitee_email: mail('bram')};
  assert.equal((await write('orbit.meetings.record', copied)).recorded, true);
  const copiedCall = async () => (await dealOf('bram')).calls.filter(item => item.id === 'c8').map(item => [item.by, item.state, item.starts_at]);
  assert.deepEqual(await copiedCall(), [['agent', 'booked', start]]);
  await calendar(callEvent('c8', 'booked', 205, 'bram', {start}));
  assert.deepEqual(await copiedCall(), [['tool', 'booked', start]]);

  // An erased person does not come back with what the tool still sends about the time before.
  await request('/api/v1/records/contact/' + people.bram, {method: 'DELETE', headers: owner, body: {confirmed: true}});
  assert.deepEqual((({id, linked, erased}) => ({id, linked, erased}))(await calendar(callEvent('c9', 'booked', 210, 'bram', {start: day(1)}))), {id: null, linked: false, erased: true});
  assert.deepEqual((await sales()).open, []);

  // Events a calendar sends today are accepted as before, with a word on what could not be read.
  const plain = {eventId: 'plain-1', type: 'meeting.booked', subject: 'Meeting booked', occurredAt: at(220), email: mail('dina')};
  assert.equal((await calendar(plain)).linked, true);
  assert.match((await calendar({...plain, eventId: 'plain-2', data: {call: {}}})).unread, /^data\.call\.id/);
  await calendar({eventId: 'x', type: 'proposal.sent', occurredAt: at(1), email: mail('dina')}, {status: 400});

  // Two reports of one receipt and one return, in either order, before and after reopening the books.
  const till = await connect('Till'), currency = 'USD';
  const sale = async () => (await write('orbit.records.create', {kind: 'opportunity', record: {title: 'Counter sale', stage_id: signedDeal.fields.stage_id}})).id;
  const post = (id, type, deal, amountMinor = type === 'received' ? 42537 : 10634, minutes = type === 'received' ? 221 : 222) =>
    till({eventId: `${id}-${type}-${minutes}`, type: 'payment.' + type, occurredAt: at(minutes),
      ...(deal && {record: {type: 'opportunity', id: deal}}), data: {payment: {id, currency, amountMinor}}});
  const cash = n => ({currency, received_minor: 42537 * n, returned_minor: 10634 * n, payments: n, amount_unknown: 0});
  const books = [];
  for (const reference of ['R1', 'R2']) {
    const opportunity_id = await sale(), report = {opportunity_id, source: 'Till card payments', reference, currency};
    const agent = async () => {
      const receipt = await write('orbit.payments.record', {...report, amount_minor: 42537, paid_at: at(220)});
      const refund = await write('orbit.refunds.record', {...report, amount_minor: 10634, refunded_at: at(223)});
      assert.deepEqual([receipt.paid, refund.refunded], [[{currency, amount_minor: 42537}], [{currency, amount_minor: 10634}]]);
      return [receipt.payment.signal_id, refund.refund.signal_id];
    };
    const early = reference === 'R1' && await agent();
    const originals = [(await post(reference, 'received', opportunity_id)).id, (await post(reference, 'refunded', opportunity_id)).id];
    books.push({opportunity_id, copies: early || await agent(), originals});
  }
  const checkBooks = async () => {
    const all = await sales();
    assert.deepEqual(all.came_in.find(p => p.currency === currency), cash(2));
    for (const {opportunity_id, copies, originals} of books) {
      const book = await sales({opportunity_id}), [deal] = book.deals;
      assert.deepEqual(deal, all.deals.find(d => d.id === opportunity_id));
      assert.deepEqual([book.came_in, book.unassigned, deal.retained], [[cash(1)], [], [{currency, amount_minor: 31903}]]);
      assert.deepEqual(deal.payments.map(p => p.signal_id), originals);
      assert.deepEqual(book.possible_copies.map(p => p.signal_id), copies);
      const record = await call('orbit.records.read', {kind: 'opportunity', id: opportunity_id});
      assert.deepEqual([record.paid, record.refunded], [[{currency, amount_minor: 42537}], [{currency, amount_minor: 10634}]]);
      const activity = await call('orbit.records.history', {kind: 'opportunity', id: opportunity_id});
      assert.deepEqual(activity.entries.filter(e => e.kind === 'signal.recorded').map(e => e.id).sort(), [...originals, ...copies].sort());
    }
  };
  await checkBooks();
  await runtime.teardown();
  runtime = new unstable_DevEnv();
  await startWorker();
  await checkBooks();

  // A correction replaces the price without resurrecting the agent's original or repeating the return.
  const snapshot = await sales({limit: 1}), firstSale = books[0].opportunity_id;
  assert.equal(snapshot.more, true);
  const correction = await post('R1', 'received', firstSale, 43537, 224);
  const updated = await sales({opportunity_id: firstSale, since: snapshot.as_of});
  assert.deepEqual(updated.came_in, [{...cash(1), received_minor: 43537, returned_minor: 0}]);
  assert.deepEqual(updated.deals[0].retained, [{currency, amount_minor: 32903}]);
  const match = updated.possible_copies.find(p => p.direction === 'in').matches[0];
  assert.deepEqual([match.signal_id, match.price_signal_id], [correction.id, books[0].originals[0]]);

  // An address link cannot convert the agent's report into an issuer assignment.
  await write('orbit.payments.record', {opportunity_id: deals.cleo, source: 'Till card payments', reference: 'R3', amount_minor: 42537, currency, paid_at: at(220)});
  const addressOnly = await till({eventId: 'by-address', type: 'payment.received', email: mail('cleo'), occurredAt: at(221), data: {payment: {id: 'R3', currency, amountMinor: 42537}}});
  const unresolved = await sales({opportunity_id: deals.cleo});
  assert.deepEqual([unresolved.came_in, unresolved.deals[0].payments, unresolved.unassigned.map(p => p.signal_id)], [[], [], [addressOnly.id]]);
  assert.equal((await call('orbit.records.read', {kind: 'opportunity', id: deals.cleo})).paid, undefined);
  assert.deepEqual((await sales()).came_in.find(p => p.currency === currency), {...cash(2), payments: 3, received_minor: 3 * 42537 + 1000});

  // A deposit reported before the offer stays held and still prevents a collection prompt.
  const early = await till({eventId: 'early', type: 'payment.received', occurredAt: at(224),
    data: {payment: {id: 'early', offerId: 'later', kind: 'deposit', currency, amountMinor: 42537}}});
  const later = await sale();
  await till({...offerEvent('later', 'signed', 225, 'cleo', {currency, depositMinor: 42537}), email: undefined, record: {type: 'opportunity', id: later}});
  const due = await sales({opportunity_id: later});
  assert.deepEqual([due.unassigned.map(p => p.signal_id), due.came_in, due.deals[0].payments], [[early.id], [], []]);
  assert.ok(!due.deals[0].todo.some(line => /deposit is not known/.test(line)));
  assert.ok((await sales()).open.some(row => row.signal_id === early.id));

  // Only a receipt assignment can settle both sides. Even a held receipt must be visible from its assigned return.
  for (const choice of ['issuer return', 'review return', 'review receipt']) {
    const opportunity_id = await sale(), incoming = await post(choice, 'received'), returned = await post(choice, 'refunded', choice === 'issuer return' && opportunity_id);
    const receiptChosen = choice === 'review receipt';
    if (choice !== 'issuer return') {
      const result = await write('orbit.sales.join', {signal_id: receiptChosen ? incoming.id : returned.id, opportunity_id});
      assert.deepEqual(result.joined, [incoming.id, returned.id]);
    }
    const book = await sales({opportunity_id}), [deal] = book.deals;
    assert.deepEqual(deal.payments.map(p => p.signal_id), receiptChosen ? [incoming.id, returned.id] : [returned.id]);
    assert.deepEqual(deal.retained, [{currency, amount_minor: receiptChosen ? 31903 : null}]);
    assert.deepEqual(book.unassigned.map(p => p.signal_id), receiptChosen ? [] : [incoming.id]);
    if (!receiptChosen) {
      assert.deepEqual(book.came_in, [{...cash(1), received_minor: 0, payments: 0}]);
      assert.ok(deal.todo.includes(book.unassigned[0].next));
      await post(choice, 'received', opportunity_id, 42537, 225);
      const settled = await sales({opportunity_id});
      assert.deepEqual([settled.unassigned, settled.deals[0].retained], [[], [{currency, amount_minor: 31903}]]);
    }
  }

  // Assign the address-only receipt to another deal for the same buyer. Then
  // reverse the order for a deposit and its return, including a price change.
  const other = (await write('orbit.records.create', {kind: 'opportunity', record: {title: 'Other job', stage_id: signedDeal.fields.stage_id,
    contact_ids: [people.cleo], primary_contact_id: people.cleo}})).id;
  const before = await sales();
  const allocation = await till({eventId: 'assign-R3', type: 'payment.received', occurredAt: at(226),
    record: {type: 'opportunity', id: other}, data: {payment: {id: 'R3'}}});
  assert.deepEqual((await sales()).came_in, before.came_in);
  const report = (opportunity_id, reference, amount_minor, refund = false) => write(refund ? 'orbit.refunds.record' : 'orbit.payments.record',
    {opportunity_id, source: 'Till card payments', reference, currency, amount_minor, [refund ? 'refunded_at' : 'paid_at']: at(refund ? 222 : 221)});
  const deposit = await till({...pay('R4', 221, {currency, amountMinor: 42537}), record: {type: 'opportunity', id: other}});
  const priceChange = await post('R4', 'received', other, 43537, 227);
  const refund = await post('R4', 'refunded', other);
  assert.deepEqual((await report(deals.cleo, 'R4', 42537)).paid, []);
  assert.deepEqual((await report(deals.cleo, 'R4', 10634, true)).refunded, []);

  const partials = [];
  for (const reference of ['total-first', 'total-last']) {
    const id = await sale(), total = () => report(id, reference, 21268, true);
    const first = reference === 'total-first' && await total();
    await post(reference, 'received', id);
    const parts = [await post(reference, 'refunded', id), await post(reference, 'refunded', id, 10634, 223)];
    partials.push({id, parts, agent: (first || await total()).refund.signal_id});
  }
  const lone = await sale(), debit = await sale(), credit = await sale(), fees = await sale();
  await post('lone', 'refunded', lone);
  await report(debit, 'split', 10634, true);
  await post('split', 'received', credit);
  // A payout can arrive after the receipt or before it, with a different price or currency.
  const gross = await post('fees', 'received', fees);
  const net = await report(fees, 'fees', 42000);
  assert.deepEqual(net.paid, [{currency, amount_minor: 42537}]);
  const fx = await sale();
  const sterling = await write('orbit.payments.record', {opportunity_id: fx, source: 'Till', reference: 'fx', currency: 'GBP', amount_minor: 33000, paid_at: at(221)});
  const receiptUSD = await post('fx', 'received', fx);
  // An excess deposit refund cannot use the payment. Two independent
  // issuers' returns cannot each use the entire agent-reported receipt.
  const shared = await sale(), excess = await sale();
  for (const [kind, amount] of [['deposit', 10634], ['payment', 42537]]) {
    for (const [type, amountMinor] of [['received', amount], ['refunded', 12000]]) {
      await till({eventId: `shared-${kind}-${type}`, type: 'payment.' + type, occurredAt: at(type === 'received' ? 221 : 222),
        record: {type: 'opportunity', id: shared}, data: {payment: {id: 'shared', kind, currency, amountMinor}}});
    }
  }
  await report(excess, 'excess', 42537);
  for (const send of [till, bank]) await send({eventId: 'excess', type: 'payment.refunded', occurredAt: at(222),
    record: {type: 'opportunity', id: excess}, data: {payment: {id: 'excess', amountMinor: 28000, currency}}});
  const simultaneous = await sale(), reports = [];
  await post('same-time', 'received', simultaneous);
  for (const eventId of ['one', 'two']) reports.push((await till({eventId, type: 'payment.refunded', occurredAt: at(222),
    record: {type: 'opportunity', id: simultaneous}, data: {payment: {id: 'same-time', amountMinor: 10634, currency}}})).id);
  // The same payment reported again and a real second one read differently, on the page's record and at the door, and so does a corrected amount.
  const told = await sale(), paidIn = (eventId, id, amountMinor, minutes) => till({eventId, type: 'payment.received', occurredAt: at(minutes), record: {type: 'opportunity', id: told}, data: {payment: {id, amountMinor, currency}}});
  const lines = {};
  for (const args of [['t1', 'T-1', 12000, 221], ['t2', 'T-1', 12000, 222], ['t3', 'T-2', 12000, 223], ['t4', 'T-1', 16000, 224]]) lines[args[0]] = (await paidIn(...args)).id;
  const noted = (await call('orbit.records.history', {kind: 'opportunity', id: told, limit: 100})).entries, note = id => noted.find(entry => entry.id === id).payment;
  assert.ok(['t1', 't2', 't4'].every(id => note(lines[id]).includes('T-1')) && note(lines.t3).includes('T-2'));
  assert.ok(note(lines.t2).includes('t1') && note(lines.t1).includes('t4') && note(lines.t4).includes('t2'), 'Each names the event it repeats, replaces or gave way to');
  const toldPage = (await (await request('/api/v1/opportunities/' + told, {method: 'GET', headers: owner})).json()).opportunity, listed = (await call('orbit.signals.list', {opportunity_id: told})).signals;
  for (const id of Object.values(lines)) assert.deepEqual([toldPage.timeline.find(entry => entry.id === id).paymentNote, toldPage.signals.find(signal => signal.id === id).paymentNote, listed.find(signal => signal.id === id).payment], [note(id), note(id), note(id)]);
  assert.deepEqual((await sales({opportunity_id: told})).came_in, [{currency, received_minor: 28000, returned_minor: 0, payments: 2, amount_unknown: 0}]);

  const checkReconciliation = async () => {
    const all = await sales();
    const read = async id => {
      const view = await sales({opportunity_id: id});
      assert.deepEqual(view.deals, [all.deals.find(d => d.id === id)]);
      return view;
    };
    for (const id of [deals.cleo, other]) {
      const view = await read(id), [deal] = view.deals;
      assert.deepEqual(view.possible_copies.flatMap(p => p.matches.map(m => [p.opportunity_id, m.opportunity_id, m.signal_id, m.price_signal_id])),
        [[deals.cleo, other, allocation.id, addressOnly.id], [deals.cleo, other, priceChange.id, deposit.id], [deals.cleo, other, refund.id, refund.id]]);
      assert.ok(view.possible_copies.every(p => p.deal_conflict && deal.todo.includes(p.next)));
      assert.deepEqual(deal.retained, id === other ? [{currency, amount_minor: 42537 + 43537 - 10634}] : []);
      assert.equal((await call('orbit.records.read', {kind: 'opportunity', id})).paid?.[0].amount_minor, id === other ? 42537 + 43537 : undefined);
    }
    for (const {id, parts, agent} of partials) {
      const view = await read(id), [copy] = view.possible_copies;
      assert.deepEqual(view.came_in, [{...cash(1), returned_minor: 21268}]);
      assert.deepEqual([copy.signal_id, copy.matches.map(m => m.signal_id)], [agent, parts.map(p => p.id)]);
      assert.deepEqual(view.deals[0].retained, [{currency, amount_minor: 21269}]);
      assert.equal((await call('orbit.records.read', {kind: 'opportunity', id})).refunded[0].amount_minor, 21268);
    }
    for (const [id, received_minor, returned_minor, payments] of [
      [lone, 0, 10634, 0], [debit, 0, 10634, 0], [credit, 42537, 0, 1], [fees, 42537, 0, 1], [fx, 42537, 0, 1],
      [shared, 53171, 24000, 2], [excess, 42537, 56000, 1], [simultaneous, 42537, 10634, 1],
    ]) {
      const view = await read(id), [deal] = view.deals, [issue] = view.balance_issues;
      assert.deepEqual(deal.retained, [{currency, amount_minor: null}]);
      assert.deepEqual(view.came_in, [{currency, received_minor, returned_minor, payments, amount_unknown: 0}]);
      assert.ok(deal.todo.includes(issue.next));
      assert.deepEqual(issue, all.balance_issues.find(item => item.id === issue.id));
      if (id === debit || id === credit) assert.deepEqual(issue.movements.map(m => m.opportunity_id), [debit, credit]);
      if (id === fees || id === fx) {
        const [issuer, payout] = id === fees ? [gross, net.payment] : [receiptUSD, sterling.payment];
        const [copy] = view.possible_copies;
        assert.deepEqual(view.possible_copies, all.possible_copies.filter(p => p.opportunity_id === id));
        assert.deepEqual([copy.signal_id, copy.currency, copy.amount_minor], [payout.signal_id, payout.currency, payout.amount_minor]);
        assert.deepEqual(copy.matches.map(m => [m.basis, m.signal_id, m.price_signal_id]), [['deal_reference', issuer.id, issuer.id]]);
        assert.equal(issue.reason, 'possible_payout');
        assert.deepEqual(issue.movements.map(m => m.signal_id), [issuer.id, payout.signal_id]);
        assert.ok(deal.todo.includes(copy.next) && copy.next.includes('USD 42537') && copy.next.includes(payout.currency + ' ' + payout.amount_minor));
        const record = await call('orbit.records.read', {kind: 'opportunity', id});
        assert.deepEqual(record.paid, [{currency, amount_minor: 42537}]);
        assert.deepEqual(record.payments.map(p => p.signal_id), [issuer.id]);
      }
      if (id === simultaneous) assert.deepEqual(issue.reports.map(r => r.signal_id), reports);
    }
    assert.equal((await dealOf('cleo')).contacts[0].no_email, true);
  };
  await checkReconciliation();
  await runtime.teardown();
  runtime = new unstable_DevEnv();
  await startWorker();
  await checkReconciliation();

  // The signed calendar and the seller must agree on the same change, including
  // when the original booking is reported last or another appointment moves.
  const appointment = await sale();
  const change = (id, status, minutes, start) => calendar({
    eventId: `appointment-${id}-${minutes}`, type: 'meeting.' + status, occurredAt: at(minutes),
    record: {type: 'opportunity', id: appointment}, data: {call: {id, start}},
  });
  const card = async () => (await (await request('/api/v1/opportunities/' + appointment,
    {method: 'GET', headers: owner})).json()).opportunity;
  const firstVisit = await change('visit', 'cancelled', 250, day(2));
  const secondVisit = await change('other', 'cancelled', 251, day(2));
  assert.equal((await card()).nextActionSignalId, secondVisit.id);
  const secondMove = await change('other', 'rescheduled', 252, day(3));
  assert.equal((await card()).nextActionSignalId, firstVisit.id, 'The first booking still needs attention');
  const changed = await change('visit', 'rescheduled', 256, day(4));
  assert.equal((await change('visit', 'rescheduled', 256, day(4))).replayed, true);
  const older = await change('visit', 'cancelled', 253, day(2));
  const originalVisit = await change('visit', 'booked', 245, day(2));
  const currentVisit = await card();
  assert.deepEqual([currentVisit.queueState, currentVisit.queueReason, currentVisit.nextActionSignalId],
    ['now', 'Meeting rescheduled', changed.id]);
  assert.equal(currentVisit.nextActionMeetingStart, day(4));
  for (const report of [firstVisit, secondVisit, secondMove, changed, older, originalVisit]) {
    assert.equal(currentVisit.signals.filter(signal => signal.id === report.id).length, 1);
  }
  const visits = (await sales({opportunity_id: appointment})).deals[0].calls;
  assert.equal(visits.length, 2);
  assert.equal(visits.find(visit => visit.id === 'visit').starts_at, day(4));
  assert.equal(visits.find(visit => visit.id === 'other').starts_at, day(3));
  const planVisit = async signal => {
    const target = 'opportunities/' + appointment + '/handoffs/confirm';
    const saved = await call('orbit.handoffs.read', {target}, 'handoffs:read');
    return call('orbit.handoffs.upsert', {target, source_revision: saved.revision, audience_revision: saved.audienceRevision,
      idempotency_key: crypto.randomUUID(), content: {title: 'Confirm new date', description: '', assigneeId: null,
        dueAt: day(1), status: 'open', evidence: [signal]}}, 'handoffs:write');
  };
  assert.equal((await planVisit(originalVisit.id)).queue.state, 'now', 'An older booking cannot answer the move');
  assert.equal((await planVisit(changed.id)).queue.state, 'next');
  await change('visit', 'cancelled', 254, day(2));
  assert.equal((await card()).queueState, 'next', 'A late cancellation cannot undo the dated handoff');

  // The agent hears of each fact; taking the connection back ends it at once.
  const heard = [];
  for (let after; ;) {
    const page = await call('orbit.events.list', {limit: 100, ...(after ? {after} : {})});
    heard.push(...page.events.map(item => item.type));
    if (!page.events.length && page.cursor === after) break;
    after = page.cursor;
  }
  for (const type of ['meeting.booked', 'meeting.cancelled', 'proposal.signed', 'payment.received', 'contact.stopped']) assert.ok(heard.includes(type), type);
  await request('/api/v1/sources/' + plainSource(await offers({}, {path: '/stops', status: 200})), {method: 'DELETE', headers: owner, body: {confirmed: true}});
  await offers({}, {path: '/stops', status: 403});
  assert.equal((await dealOf('cleo')).offers.length, 1, 'What was said stays on the deal');
  await policy({paused: true});
  assert.equal((await write('orbit.sales.join', {signal_id: fresh.id})).refused.code, 'agents_paused');
  assert.equal((await calendar(callEvent('c5', 'cancelled', 230, 'eva'))).linked, true, 'The same call follows its deal, whatever the address');
  assert.equal(outbound, 0);
  console.log('Sales facts proof passed');
} finally {
  await runtime.teardown();
  await fixture.dispose();
}
function plainSource(answer) {return answer.source;}
