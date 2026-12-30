// After the Orbit build, run pnpm exec tsx tests/agent-door/switch-on.mjs [--screens=DIR].
// The owner's page and the signed agent door, on fictional people, with sending off.
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium, expect as playwrightExpect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {unstable_DevEnv} from 'wrangler';
import {isolatedDatabase} from '../support/isolated-database.ts';
import {signJws, policyEnvelope, renewalEnvelope, autonomousPolicy, accessToken} from '../../src/base/modules/agent-door/conformance/crypto.mjs';

const port = 18746, origin = `https://127.0.0.1:${port}`, issuer = 'https://business.example.test', installationId = 'lab', business = 'lab-company', email = 'owner@orbit.test';
const screens = process.argv.find((item) => item.startsWith('--screens='))?.slice(10);
if (screens) mkdirSync(screens, {recursive: true});
const {privateKey, publicKey} = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
const keys = {test: await crypto.subtle.exportKey('jwk', publicKey)}, signer = {privateKey, kid: 'test', issuer, installationId};
const values = {
  RER_OWNER_CLAIM_ISSUER: issuer, RER_OWNER_CLAIM_INSTALLATION_ID: installationId, RER_OWNER_CLAIM_APP_ORIGIN: origin,
  RER_OWNER_CLAIM_PUBLIC_KEYS: JSON.stringify(keys), AUTH_ORIGIN: origin, OWNER_EMAIL: email,
  SESSION_SECRET: crypto.randomUUID().repeat(2), SETUP_TOKEN: crypto.randomUUID().repeat(2),
  RER_BUSINESS_TRUST: JSON.stringify({v: 1, issuer, audience: origin, subject: installationId, keys}),
};
const bindings = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, {type: 'secret_text', value}]));
const fixture = await isolatedDatabase(), browserHome = mkdtempSync(join(tmpdir(), 'orbit-switch-on-'));
let outbound = 0, runtime, worker, browser, page, Cookie;
const problems = [], expect = playwrightExpect.configure({timeout: 40_000});

async function start() {
  runtime = new unstable_DevEnv();
  worker = await runtime.startWorker({config: 'dist/server/wrangler.json', bindings, dev: {
    remote: false, persist: fixture.directory, watch: false, inspector: false, origin: {secure: true},
    server: {hostname: '127.0.0.1', port, secure: true}, outboundService: async () => { outbound++; throw Error('unexpected outbound'); },
  }});
  await worker.ready;
}
/** Work on the stored rows while the worker is down. */
async function stored(work) {
  await page?.goto('about:blank');
  await runtime.teardown();
  await fixture.reopen();
  const result = await work(fixture.db);
  await fixture.close();
  await start();
  return result;
}
async function request(method, path, body, status = 200) {
  const response = await worker.fetch(origin + path, {method, headers: {Origin: origin, 'Content-Type': 'application/json', ...(Cookie ? {Cookie} : {})}, ...(body ? {body: JSON.stringify(body)} : {}), redirect: 'manual'});
  const text = await response.text();
  assert.equal(response.status, status, `${method} ${path} ${response.status} ${text.slice(0, 300)}`);
  return Object.assign(text.startsWith('{') ? JSON.parse(text) : {}, {cookie: response.headers.get('set-cookie')});
}
let sequence = 0, renewPolicy = async () => {};
async function tool(name, args, scope = 'prospects:write', status = 200) {
  const bearer = await accessToken({signer, origin, business, agentId: 'manager', person: {sub: 'owner', email}, surface: {tools: []}, consent: 'manager-consent'}, {scope, client_id: 'manager-client'});
  const write = !name.endsWith('.read') && !name.endsWith('.list');
  await renewPolicy();
  const response = await worker.fetch(origin + '/mcp', {method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + bearer, 'MCP-Protocol-Version': '2026-07-28', 'MCP-Method': 'tools/call', 'MCP-Name': name},
    body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name, arguments: {...args, ...(write ? {idempotency_key: `switch-on-${++sequence}`} : {})}, _meta: {'io.modelcontextprotocol/protocolVersion': '2026-07-28'}}})});
  assert.equal(response.status, status, `${name} ${response.status}`);
  if (status !== 200) return null;
  const body = await response.json();
  if (body.error || body.result?.isError) throw Error(`${name} ${body.error?.message ?? body.result.content[0].text}`);
  return body.result.structuredContent;
}
async function rowCounts(db) {
  const {results} = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'").all();
  const counts = await db.batch(results.map(({name}) => db.prepare(`SELECT count(*) AS n FROM "${name}"`)));
  return Object.fromEntries(results.map(({name}, index) => [name, counts[index].results[0].n]));
}
const ago = (days, hour = 9) => { const at = new Date(Date.now() - days * 86_400_000); at.setUTCHours(hour, 15, 0, 0); return at.toISOString().replace('.000', ''); };
const standings = (plan) => Object.fromEntries(plan.people.map((person) => [person.email, person.standing]));
const reported = (reading) => Object.fromEntries(reading.reports.map((item) => [`${item.kind}: ${item.reason}`, item.rows]));

try {
  await fixture.close();
  await start();
  const seconds = Math.floor(Date.now() / 1000);
  await request('GET', '/api/v1/switch-on', null, 401);
  const claimed = await request('POST', '/auth/owner-claim', {displayName: 'Seller', returnTo: '/setup', token: await signJws(privateKey, 'test', 'rer-owner-claim+jwt',
    {v: 1, iss: issuer, aud: origin, installationId, email, jti: crypto.randomUUID(), iat: seconds, exp: seconds + 300})}, 303);
  Cookie = claimed.cookie.split(';')[0];
  await request('POST', '/api/v1/setup', {ownerName: 'Seller', name: 'Synthetic', timezone: 'UTC', currency: 'USD', stages: 'Open\nQualified\nProposal'});
  await request('POST', '/api/rer/business-settings', {settings: await signJws(privateKey, 'test', 'rer-business-settings+jwt', {v: 1, iss: issuer, aud: origin, sub: installationId,
    business, email, jti: crypto.randomUUID(), iat: seconds, exp: seconds + 300, rev: 1, values: {display_name: 'Synthetic'}, logo: null, team: [], owner_id: 'owner'})});
  const adopted = await policyEnvelope({origin, business, seq: 0, revision: 0, signer}, autonomousPolicy());
  await request('POST', '/api/rer/agent-policy', {policy: adopted.policy});
  // The Business renews its policy every few minutes, however long this takes.
  let renewed = Date.now();
  renewPolicy = async () => {
    if (Date.now() - renewed < 120_000) return;
    await request('POST', '/api/rer/agent-policy', {policy: (await renewalEnvelope({signer}, adopted.payload)).policy});
    renewed = Date.now();
  };

  // People Orbit already knows: one contacted by a script under an old address, one who said stop, one with a waiting draft.
  const company = (await request('POST', '/api/v1/records/company', {name: 'Alder Joinery', primary_domain: 'alder.example.test'}, 201)).id;
  const contact = async (name, address, more = {}) => (await request('POST', '/api/v1/records/contact', {name, email: address, company_id: company, ...more}, 201)).id;
  const ana = await contact('Ana Alder', 'ana@alder.example.test'), dana = await contact('Dana Birch', 'dana@birch.example.test');
  await contact('Sam Stop', 'sam@stop.example.test', {contactability: 'do_not_contact'});
  const settings = await request('GET', '/api/v1/settings');
  const deal = (await request('POST', '/api/v1/records/opportunity', {title: 'Birch refit', stage_id: settings.stages[0].id, value_cents: 0, contact_ids: [dana], primary_contact_id: dana}, 201)).id;
  const draft = await tool('orbit.drafts.create', {kind: 'opportunity', id: deal, contact_id: dana, subject: 'Your refit dates', body: 'Hello Dana, are the May dates still open?'}, 'drafts:write');
  const before = await stored(rowCounts), supply = (await tool('orbit.prospects.list', {}, 'prospects:read')).supply.total;

  // Nothing loaded: collisions are unknown, never zero.
  const empty = await request('GET', '/api/v1/switch-on');
  assert.equal(empty.senderReady, false);
  assert.equal(empty.coverage, null);
  assert.deepEqual(standings(empty), {'dana@birch.example.test': 'unknown'});
  const proposal = (address, step, sendAt, subject) => ({email: address, step, sendAt, subject, body: `Hello, a short note about ${subject.toLowerCase()}.\n\nThe Synthetic team`, reason: 'They asked for workshop scheduling at the spring fair.'});
  const proposed = await tool('orbit.switch_on.propose', {
    summary: 'I would write to these people over the next week, one email each, then follow up once after five working days.',
    needs: ['Confirm which name the emails should come from.'],
    proposals: [
      {...proposal('ANA@alder.example.test', 'First email', ago(-2), 'Workshop scheduling'), name: 'Ana Alder'},
      proposal('ana@alder.example.test', 'Follow-up', ago(-9), 'Workshop scheduling, once more'),
      {...proposal('ben@cedar.example.test', 'First email', ago(-2, 10), 'Fewer missed deliveries'), name: 'Ben Cedar'},
      {...proposal('cleo@dogwood.example.test', 'First email', ago(20), 'Quieter handovers'), name: 'Cleo Dogwood'},
      {...proposal('sam@stop.example.test', 'First email', ago(-3), 'Workshop scheduling'), name: 'Sam Stop'},
      {...proposal('eli@elm.example.test', 'First email', ago(-3, 11), 'Quotes that follow up'), name: 'Eli Elm'},
    ],
  });
  assert.equal(proposed.saved, 6);
  assert.ok(proposed.people.every((person) => person.standing === 'unknown'));
  assert.equal(proposed.page, origin + '/app/settings/mail/switch-on');
  await assert.rejects(tool('orbit.switch_on.propose', {proposals: [{email: 'not an address', subject: 'x', body: 'y'}]}));
  await tool('orbit.switch_on.propose', {proposals: []}, 'prospects:read', 403);

  // A past period with no log: what the scripts did is unknown, never zero.
  const replay = (from, to) => tool('orbit.switch_on.replay', {from, to}, 'prospects:read');
  const measured = (answer, words) => { const {old, new: now, better} = answer.measures.find((item) => item.label.startsWith(words)); return [old, now, better]; };
  const month = [ago(30), ago(1)], blind = await replay(...month);
  assert.deepEqual([blind.basis, blind.period, blind.cases], ['replay', {from: new Date(month[0]).toISOString(), to: new Date(month[1]).toISOString()}, 1]);
  assert.deepEqual(measured(blind, 'People written to'), [null, '1', null]);
  assert.deepEqual(measured(blind, 'People who had said no'), [null, '0', null]);
  assert.match(blind.not_compared[0], /unknown, not clear/);
  assert.match(blind.not_compared[1], /last saved on .+, so it may draw on what had already happened/);
  // Two results come from how the comparison is made, and it says so.
  assert.match(blind.not_compared[1], /anyone written to before then is held back/);
  assert.match(blind.not_compared.join(' '), /Orbit's 0 for people who had said no is its rule, not a count/);
  await assert.rejects(replay(ago(30), ago(-1)), /must already have ended/);

  // A messy export. Every row that is not kept whole is named by its row number.
  const cedar = ago(12), csv = ['Recipient Email,Date Sent,Subject,Outcome,Notes',
    `ana@alder.example.test,${ago(18)},Workshop scheduling,sent,`,
    `"Old Ana <ana.old@alder.example.test>",${ago(30)},"Hello, Ana",no,`,
    `cleo@dogwood.example.test,${ago(23)},Quieter handovers,sent,`,
    `eli@elm.example.test,sometime in May,Quotes,sent,`,
    `ben at cedar,${cedar},Deliveries,sent,`,
    `,${cedar},Deliveries,sent,`,
    `ben@cedar.example.test,${cedar},Deliveries,failed,bounced before sending`,
    `ana@alder.example.test,${ago(18)},Workshop scheduling,sent,`,
    `finn@fir.example.test,${ago(5)},Hello,sent,`].join('\r\n');
  const preview = await tool('orbit.switch_on.load_sends', {name: 'march-script.csv', csv, preview: true});
  assert.deepEqual([preview.rows, preview.sends, preview.people, preview.untimed], [9, 5, 5, 1]);
  assert.deepEqual(preview.columns, {recipient: 'Recipient Email', time: 'Date Sent', subject: 'Subject', status: 'Outcome'});
  assert.deepEqual(preview.ignored, ['Notes']);
  assert.deepEqual(reported(preview), {'partial: the time could not be read': [5], 'refused: the recipient is not an email address': [6], 'refused: there is no recipient': [7],
    'not_sent: the file says "failed"': [8], 'repeated: the same send is on an earlier row': [9]});
  assert.equal((await request('GET', '/api/v1/switch-on')).logs.length, 0, 'A preview stores nothing');

  // The owner loads it on the page.
  // The worker's certificate is self-signed. Accepted by the page alone, it restarts every request that opens a connection,
  // and a font that loses that race too often fails with ERR_TOO_MANY_RETRIES. The browser accepts it once instead.
  browser = await chromium.launch({headless: true, args: ['--ignore-certificate-errors', '--use-mock-keychain','--password-store=basic'], env: {...process.env, HOME: process.env.RER_OWNER_BROWSER_HOME ?? browserHome}});
  const context = await browser.newContext({ignoreHTTPSErrors: true, viewport: {width: 1440, height: 900}, locale: 'en-AU', timezoneId: 'UTC'});
  const [name, ...rest] = Cookie.split('=');
  await context.addCookies([{name, value: rest.join('='), url: origin}]);
  page = await context.newPage();
  page.setDefaultTimeout(40_000);
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  page.on('pageerror', (error) => problems.push(error.message));
  const look = async (label) => {
    for (const width of [1440, 390]) {
      await page.setViewportSize({width, height: 900});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} fits ${width}`);
      const axe = await new AxeBuilder({page}).include('main').analyze();
      assert.deepEqual(axe.violations.filter((item) => ['serious', 'critical'].includes(item.impact)).map((item) => [item.id, item.nodes.map((node) => node.html.slice(0, 160))]), [], label);
      if (screens) await page.screenshot({path: join(screens, `${label}-${width}.png`), fullPage: true});
    }
    await page.setViewportSize({width: 1440, height: 900});
  };
  await page.goto(origin + '/app/settings/mail');
  await page.locator('a[href="/app/settings/mail/switch-on"]').click();
  await expect(page.getByText('Collision unknown').first()).toBeVisible();
  await expect(page.getByText('Orbit cannot tell who your old tool has already written to')).toBeVisible();
  await look('1-nothing-loaded');
  await page.getByLabel(/Export from your old tool/).setInputFiles({name: 'march-script.csv', mimeType: 'text/csv', buffer: Buffer.from(csv)});
  await expect(page.getByRole('heading', {name: '5 sends to 5 addresses, from 9 rows', exact: true})).toBeVisible();
  await look('2-preview');
  await page.getByRole('button', {name: 'Load 5 sends'}).click();
  await expect(page.getByText('Loaded 5 sends from march-script.csv.')).toBeVisible();
  await expect(page.getByText(/Already contacted 2\d days earlier/).first()).toBeVisible();
  await look('3-loaded');

  const loaded = await tool('orbit.switch_on.read', {}, 'prospects:read');
  assert.deepEqual(standings(loaded), {'ana@alder.example.test': 'contacted', 'cleo@dogwood.example.test': 'contacted', 'eli@elm.example.test': 'contacted',
    'ben@cedar.example.test': 'not_in_log', 'dana@birch.example.test': 'not_in_log', 'sam@stop.example.test': 'not_in_log'});
  assert.equal(loaded.people.find((person) => person.email === 'sam@stop.example.test').blocked, 'Marked do not contact');
  assert.equal(loaded.counts.logOnly, 2);
  assert.ok(!JSON.stringify(loaded).includes('"body"'));
  assert.equal((await tool('orbit.switch_on.read', {emails: ['finn@fir.example.test']}, 'prospects:read')).people[0].standing, 'contacted');
  await tool('orbit.switch_on.load_sends', {name: 'x', csv}, 'prospects:read', 403);

  // Approving a draft to someone the scripts wrote to says so beside the button.
  const second = ['to,sent', `ana@alder.example.test,${ago(18)}`, `dana@birch.example.test,${ago(3)}`].join('\n');
  assert.equal((await tool('orbit.switch_on.load_sends', {name: 'april-script.csv', csv: second, coveredTo: ago(1)})).sends, 2);
  assert.equal((await tool('orbit.switch_on.load_sends', {name: 'again.csv', csv: second, coveredTo: ago(1)})).alreadyLoaded, true);
  await page.goto(`${origin}/app/drafts/${draft.id}`);
  await expect(page.getByText(/already contacted outside Orbit/)).toBeVisible();
  await look('4-draft-approval');

  // The same month beside the log. Three rows could not be fully read, so its counts are what is known.
  const compared = await replay(...month);
  assert.deepEqual([compared.cases, measured(compared, 'People written to')], [5, ['5 known', '1', null]]);
  assert.ok(compared.measures.length <= 8 && compared.examples.length <= 12 && compared.not_compared.length <= 6);
  assert.ok(!/@|Ana|Cleo|Dana|Finn|Workshop|handovers|march-script/i.test(JSON.stringify([compared.headline, compared.measures, compared.examples, compared.not_compared])), 'Nobody is named');
  // Nobody was written to between these sends, and before the log begins nobody knows.
  assert.deepEqual(measured(await replay(ago(16), ago(10)), 'People written to'), ['0 known', null, null]);
  assert.deepEqual(measured(await replay(ago(60), ago(50)), 'People written to'), [null, null, null]);

  // Nothing outside this feature changed, and it all survives a restart.
  const after = await stored(rowCounts);
  const moved = Object.keys(after).filter((table) => after[table] !== before[table]);
  console.log('Tables that changed', moved);
  for (const table of ['contacts', 'opportunities', 'signals', 'signal_links', 'timeline_entries', 'drafts', 'outbound_messages', 'record_mail_drafts', 'record_mail_outbound_messages', 'workflow_enrollments', 'workflow_enrolments', 'outbound_delivery_budget'])
    if (table in after) assert.equal(after[table], before[table], table);
  assert.deepEqual((await tool('orbit.prospects.list', {}, 'prospects:read')).supply.total, supply);
  const kept = await request('GET', '/api/v1/switch-on');
  assert.deepEqual(kept.logs.map((log) => log.name), ['april-script.csv', 'march-script.csv']);

  // What Orbit and a connected mailbox sent sits in the same list, and an old address is the same person.
  await stored(async (db) => {
    const at = ago(6), source = 'switch-on-source';
    await db.batch([
      db.prepare("INSERT INTO signal_sources(id,name,type,enabled,created_at,updated_at) VALUES(?,'Mailbox','signed_webhook',1,?,?)").bind(source, at, at),
      ...[['sent-1', 'email.sent', 'Checking in'], ['reply-1', 'email.replied', 'Re: Checking in']].flatMap(([id, type, subject]) => [
        db.prepare("INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,payload_hash,confidence,linking_basis,created_at,payload_json) VALUES(?,?,?,?,?,?,?,'hash','observed','Address',?,'{}')").bind(id, source, id, type, subject, at, at, at),
        db.prepare("INSERT INTO signal_links(signal_id,record_type,record_id,linking_basis,linked_at) VALUES(?,'contact',?,'Address',?)").bind(id, ana, at)]),
      db.prepare("INSERT INTO record_aliases VALUES('contact','ana.old@alder.example.test',?,'switch-on-merge',?)").bind(ana, at),
      db.prepare("INSERT INTO record_mail_outbound_messages(id,draft_id,revision,opportunity_id,operator_id,contact_id,recipient_email,subject,body,state,created_at,updated_at,idempotency_key,message_id,approved_at) SELECT 'orbit-1',id,revision,opportunity_id,author_id,recipient_contact_id,recipient_email,subject,body,'accepted',?1,?1,'orbit-1','<orbit-1@orbit.test>',?1 FROM record_mail_drafts WHERE id=?2").bind(at, draft.id),
    ]);
  });
  const joined = await request('GET', '/api/v1/switch-on?email=ana@alder.example.test'), person = joined.people[0];
  assert.equal(joined.people.length, 1);
  assert.deepEqual(person.actual.map((send) => send.source).sort(), ['log', 'log', 'mailbox']);
  assert.equal(person.replies.length, 1);
  assert.deepEqual((await request('GET', '/api/v1/switch-on?email=dana@birch.example.test')).people[0].actual.map((send) => send.source).sort(), ['log', 'orbit']);
  await page.goto(origin + '/app/settings/mail/switch-on');
  await expect(page.getByText('Connected mailbox')).toBeVisible();
  await look('5-every-source');

  // Two addresses are one person. A stop recorded after the email is not one the scripts ignored, and the reply belongs to the later mailbox email.
  await tool('orbit.contacts.record_refusal', {email: 'finn@fir.example.test', source: 'Synthetic call'}, 'records:write');
  const later = await replay(...month);
  assert.deepEqual([later.cases, measured(later, 'People written to twice or more'), measured(later, 'Days from first')], [4, ['1 known', '0', null], ['12 (1 person)', null, null]]);
  // Finn may have said no before that email. The records hold no earlier date, so it is not counted as none.
  assert.deepEqual(measured(later, 'People who had said no'), ['0 known, 1 more not sure', '0', null]);
  assert.deepEqual(measured(later, 'People known to have replied'), ['0 known', null, null]);
  assert.equal(later.examples.find((item) => item.title.startsWith('Now marked not to contact')).better, null);
  await page.goto(later.url);
  await expect(page.getByRole('heading', {name: 'finn@fir.example.test'})).toBeVisible();
  await expect(page.getByText('Nothing planned.').first()).toBeVisible();
  await look('6-period');

  // The old tool sends for two more days. The owner ticks the box beside its last day, and the agent reads what waits and why.
  const lastDay = ago(-2).slice(0, 10), box = page.getByRole('checkbox', {name: 'No first emails until it has stopped'}), oldTool = async () => (await tool('orbit.switch_on.read', {}, 'prospects:read')).oldTool;
  assert.equal(await oldTool(), null);
  assert.equal((await tool('orbit.switch_on.load_sends', {name: 'still-sending.csv', csv: 'to,sent', coveredTo: new Date().toISOString(), sendsUntil: lastDay})).oldTool.firstEmailsHeld, null);
  await page.goto(origin + '/app/settings/mail/switch-on');
  await expect(box).not.toBeChecked();
  await box.click();
  await expect(box).toBeChecked();
  await look('7-first-emails-wait');
  assert.match((await oldTool()).firstEmailsHeld, new RegExp(`The owner decided .* Its last day is ${lastDay}`));
  // The next file carries the choice on. Without a file that names the last day there is nothing to wait for.
  const next = await tool('orbit.switch_on.load_sends', {name: 'next-day.csv', csv: 'to,sent', coveredTo: new Date().toISOString(), sendsUntil: ago(-3).slice(0, 10)});
  assert.match(next.oldTool.firstEmailsHeld, new RegExp(ago(-3).slice(0, 10)));
  await assert.rejects(tool('orbit.switch_on.load_sends', {name: 'sooner.csv', csv: 'to,sent', coveredTo: new Date().toISOString(), sendsUntil: lastDay}), /only the owner decides/);
  await page.reload();
  for (const name of ['next-day.csv', 'still-sending.csv']) {
    await expect(box).toBeChecked();
    await page.getByRole('button', {name: 'Remove ' + name}).click();
    await page.getByRole('button', {name: 'Remove file'}).click();
    await expect(page.getByText(name, {exact: true})).toHaveCount(0);
  }
  await expect(box).toHaveCount(0);
  assert.equal(await oldTool(), null);

  // Removing one file forgets only that file.
  await page.getByRole('button', {name: 'Remove march-script.csv'}).click();
  await page.getByRole('button', {name: 'Remove file'}).click();
  await expect(page.getByRole('button', {name: 'Remove march-script.csv'})).toHaveCount(0);
  assert.equal((await request('GET', '/api/v1/switch-on?email=cleo@dogwood.example.test')).people[0].standing, 'not_in_log');
  assert.equal((await request('GET', '/api/v1/switch-on?email=ana@alder.example.test')).people[0].standing, 'contacted');

  // An erased person leaves the plan and the logs, and a file cannot bring them back.
  await request('DELETE', '/api/v1/records/contact/' + ana, {confirmed: true});
  const gone = await request('GET', '/api/v1/switch-on');
  assert.ok(!JSON.stringify(gone).includes('ana@alder'));
  const refused = await tool('orbit.switch_on.load_sends', {name: 'march-script.csv', csv});
  assert.deepEqual(reported(refused)['refused: this person was erased from Orbit'], [2, 3]);
  assert.equal((await tool('orbit.switch_on.propose', {proposals: [proposal('ana@alder.example.test', 'First email', ago(-2), 'Again')]})).refused.length, 1);
  assert.ok(!JSON.stringify(await request('GET', '/api/v1/switch-on')).includes('ana@alder'));

  // Files that cannot be read at all say why and load nothing.
  await request('POST', '/api/v1/switch-on/logs', {name: 'x', csv: 'name,when\nAna,today'}, 400);
  await request('POST', '/api/v1/switch-on/logs', {name: 'x', csv: 'to,subject\na@x.example.test,"open\nb@x.example.test,two'}, 400);

  // A file can stop a person even when no email went out. Preview does neither.
  const held = 'held@logs.example.test', heldId = await contact('Held', held);
  const read = async email => (await tool('orbit.switch_on.read', {emails: [email]}, 'prospects:read')).people[0];
  const heldDeal = await request('POST', '/api/v1/records/opportunity', {title: 'Waiting', stage_id: settings.stages[0].id, value_cents: 0, contact_ids: [heldId], primary_contact_id: heldId}, 201);
  await tool('orbit.drafts.create', {kind: 'opportunity', id: heldDeal.id, contact_id: heldId, subject: 'Waiting', body: 'Draft for review.'}, 'drafts:write');
  const permission = async id => (await request('GET', '/api/v1/records/contact/' + id)).record.contactability;
  const stops = {name: 'held.csv', csv: `to,Email Status\n${held},Suppressed`};
  await page.goto(origin + '/app/settings/mail/switch-on');
  await page.getByLabel(/Export from your old tool/).setInputFiles({name: stops.name, mimeType: 'text/csv', buffer: Buffer.from(stops.csv)});
  await expect(page.getByText(/1 address marked to stop/)).toBeVisible();
  assert.equal(await permission(heldId), 'contactable');
  assert.equal((await read(held)).planned[0].needsReview, null);
  await page.getByRole('button', {name: 'Load 0 sends and 1 stop'}).click();
  await expect(page.getByText('Loaded 0 sends and 1 stop from held.csv.')).toBeVisible();
  assert.equal(await permission(heldId), 'do_not_contact');
  const stopped = await read(held);
  assert.ok(stopped.blocked && !stopped.actual.length && !stopped.replies.length);
  assert.equal(stopped.planned[0].needsReview, 'Recipient permission or address changed');
  assert.equal((await tool('orbit.switch_on.load_sends', stops)).alreadyLoaded, true);

  const load = (name, csv, preview = false) => tool('orbit.switch_on.load_sends', {name, csv, preview});
  const at = ago(45), old = 'old@logs.example.test', newAddress = 'new@logs.example.test', movedId = await contact('Moved', old);
  const outcomes = ['to,sent_at,Email Status', ...['sent', 'failed', 'Replied', 'No reply', 'Not yet replied', 'Unanswered', 'Auto-reply', 'No email reply', 'Reply: none', 'Waiting for reply']
    .map((status, i) => `${i}@logs.example.test,${at},${status}`), `${old},${at},sent`].join('\n');
  const reading = await load('outcomes.csv', outcomes);
  assert.deepEqual([reading.columns.status, reading.sends, reading.stopped, reading.replied], ['Email Status', 10, 0, 1]);
  assert.deepEqual(reported(reading)['not_sent: the file says "failed"'], [3]);
  await request('PATCH', '/api/v1/records/contact/' + movedId, {base: {email: old}, changes: {email: newAddress}});
  const mixed = ['to,sent_at,Status,Email Status,Event', `${old},${at},sent,valid,Unsubscribed`,
    `0@logs.example.test,${at},sent,Suppressed,`, `1@logs.example.test,${at},failed,Suppressed,`,
    `1@logs.example.test,${at},failed,valid,Do not contact`, `${held},${at},sent,valid,`].join('\n');
  const checked = await load('mixed.csv', mixed, true);
  assert.deepEqual([checked.sends, checked.stopped, checked.stopRows, checked.ignored], [3, 3, [2, 3, 4, 5], []]);
  assert.equal(await permission(movedId), 'contactable');
  const saved = await load('mixed.csv', mixed);
  assert.equal(await permission(movedId), 'do_not_contact');
  assert.deepEqual((await read(newAddress)).actual.map(send => send.status), ['Unsubscribed']);
  assert.deepEqual((await read('0@logs.example.test')).actual.map(send => send.status), ['Suppressed']);
  const failed = await read('1@logs.example.test');
  assert.ok(failed.blocked && !failed.actual.length && !failed.replies.length);
  assert.deepEqual((await read('2@logs.example.test')).replies, [], 'A status supplies no linked reply time');
  assert.equal(measured(await replay(ago(46), ago(44)), 'People known to have replied')[0], '1 known');
  await request('DELETE', '/api/v1/switch-on/logs/' + saved.id, {});
  assert.equal(await permission(movedId), 'do_not_contact');
  assert.equal(await permission(heldId), 'do_not_contact');
  assert.ok((await read('1@logs.example.test')).blocked);
  assert.equal((await load('again.csv', mixed)).stopped, 3);
  const validation = await load('check.csv', 'to,Email Status,Outcome\ncheck@logs.example.test,valid,failed', true);
  assert.deepEqual([validation.columns.status, validation.sends, validation.ignored], ['Outcome', 0, ['Email Status']]);
  const flags = await load('flags.csv', ['to,Sent,Event', 'x@logs.example.test,no,Unsubscribed', 'y@logs.example.test,yes,not suppressed',
    'z@logs.example.test,yes,soft bounce', 'ana@alder.example.test,no,suppressed'].join('\n'), true);
  assert.deepEqual([flags.sends, flags.stopped, flags.stopRows], [2, 1, [2]]);
  assert.deepEqual(reported(flags)['refused: this person was erased from Orbit'], [5]);

  // A column Orbit drops can hold a request to stop. The row and the person are named, never the note, and nobody is blocked for it.
  const juno = 'juno@notes.example.test', kit = 'kit@notes.example.test', calm = ['pim', 'tom', 'ida'].map(who => `${who}@notes.example.test`), words = 'please stop emailing me';
  const notes = ['To,Sent At,Outcome,Notes', `${juno},${at},sent,rang: ${words}`, `${kit},${at},skipped,"asked us to stop, by phone"`, `otto@notes.example.test,${at},Unsubscribed,wants no more emails`,
    `${calm[0]},${at},sent,bought already`, `${calm[1]},${at},sent,please do not stop writing`, `${calm[2]},${at},sent,stopped by the stand`, `,${at},sent,do not contact`].join('\n');
  const marks = (reading) => reading.mayAskToStop.map(({row, column, email}) => [row, column, email]);
  const noted = [[2, 'Notes', juno], [3, 'Notes', kit], [8, 'Notes', null]], card = who => page.getByRole('article').filter({has: page.getByRole('heading', {name: who, exact: true})});
  await tool('orbit.switch_on.propose', {proposals: [juno, kit, ...calm].map(who => proposal(who, 'Second note', ago(-2), 'Stools'))});
  assert.deepEqual(marks(await load('notes.csv', notes, true)), noted);
  await page.goto(origin + '/app/settings/mail/switch-on');
  await page.getByLabel(/Export from your old tool/).setInputFiles({name: 'notes.csv', mimeType: 'text/csv', buffer: Buffer.from(notes)});
  const shownFile = page.getByRole('region', {name: 'How the file was read'});
  for (const who of [juno, kit]) await expect(shownFile.getByText(`(${who})`).first()).toBeVisible();
  await look('11-notes-preview');
  await page.getByRole('button', {name: 'Load 5 sends and 1 stop'}).click();
  const file = page.getByRole('listitem').filter({has: page.getByText('notes.csv', {exact: true})});
  await expect(file.getByText('Not kept: Notes')).toBeVisible();
  for (const who of [juno, kit]) await expect(card(who).getByText(/May ask us to stop, in Notes/)).toBeVisible();
  for (const who of calm) await expect(card(who).getByText(/May ask/)).toHaveCount(0);
  await look('12-notes-loaded');
  const ownerPlan = () => request('GET', '/api/v1/switch-on'), agentPlan = () => tool('orbit.switch_on.read', {}, 'prospects:read');
  const asking = async (...people) => {
    const agent = await agentPlan(), owner = await ownerPlan();
    assert.ok(![agent, owner].some(plan => JSON.stringify(plan).includes(words)));
    assert.ok(agent.logs.every(log => !JSON.stringify(log).includes('@notes')), 'The door names a file row by its number');
    for (const plan of [agent, owner]) assert.deepEqual(people.map(who => plan.people.find(p => p.email === who)).map(p => [p.mayAskToStop.map(m => [m.row, m.column]), p.blocked]), people.map((_, n) => [[[n + 2, 'Notes']], null]));
    return owner;
  };
  assert.ok((await asking(juno, kit)).people.filter(p => calm.includes(p.email)).every(p => !p.mayAskToStop.length));
  assert.ok((await read('otto@notes.example.test')).blocked);
  // The mark moves with the person, sent to or not, like the stop it may be.
  const moves = [[juno, 'juno.new@notes.example.test'], [kit, 'kit.new@notes.example.test']], ids = [];
  for (const [from, to] of moves) { const id = await contact('Moving', from); ids.push(id); await request('PATCH', '/api/v1/records/contact/' + id, {base: {email: from}, changes: {email: to}}); }
  for (const [n, [, to]] of moves.entries()) assert.deepEqual((await read(to)).mayAskToStop, [{log: 'notes.csv', row: n + 2, column: 'Notes'}]);
  // A file loaded before this holds no mark. The same file again adds it, and every send and stop stays as it was.
  await stored(db => db.prepare("UPDATE outside_send_logs SET reading_json=json_remove(reading_json,'$.mayAskToStop') WHERE name='notes.csv'").run());
  assert.deepEqual((await read(juno)).mayAskToStop, []);
  await page.goto(origin + '/app/settings/mail/switch-on');
  await expect(file.getByText(/loaded before Orbit looked there/)).toBeVisible();
  const bare = (await ownerPlan()).logs.find(log => log.name === 'notes.csv');
  assert.deepEqual(marks(await load('notes.csv', notes)), noted);
  const {mayAskToStop, ...untouched} = (await ownerPlan()).logs.find(log => log.name === 'notes.csv').reading;
  assert.deepEqual([untouched, mayAskToStop.length], [bare.reading, 3]);
  await asking(juno, kit);
  // An erased person's mark goes with them. The others stay until their file is removed.
  await request('DELETE', '/api/v1/records/contact/' + ids[1], {confirmed: true});
  assert.ok(!JSON.stringify((await ownerPlan()).logs).includes(kit), 'Nor does their address stay beside a row');
  assert.deepEqual(marks((await ownerPlan()).logs.find(log => log.name === 'notes.csv').reading), [noted[0], noted[2]]);
  await request('DELETE', '/api/v1/switch-on/logs/' + bare.id, {});
  assert.deepEqual((await read(moves[0][1])).mayAskToStop, []);

  // One email in two files is one that is known and one that may be. Only what the files prove is counted as known.
  const then = ago(85).slice(0, 10), [bea, wyn, vic] = ['bea', 'wyn', 'vic'].map(who => `${who}@copies.example.test`), beside = async () => (await agentPlan()).people.find(p => p.email === bea);
  const planned = new Date(Date.parse(then) + 13 * 86_400_000 + 48_000_000).toISOString();
  await tool('orbit.switch_on.propose', {proposals: [bea, vic].map(who => proposal(who, 'Second note', planned, 'Stools'))});
  await load('bench.csv', ['To,Sent At,Subject,Step,Status', `${bea},${then}T14:20:10Z,Quotes,First note,sent`, `${wyn},${then}T09:00:00Z,Handles,First note,sent`, `${wyn},${then}T15:00:00Z,Oak,Second note,sent`].join('\n'));
  await load('night.csv', ['Recipient,Time,Subject,Step,Status', `${bea},${then} 00:00:00,Quotes,1,ok`, `${vic},${then} 00:00:00,Quotes,1,suppressed`].join('\n'));
  const copies = await replay(ago(87), ago(83));
  for (const label of ['People written to twice or more', 'People written to twice within a day']) assert.match(measured(copies, label)[0], /^1 known, 1 more/, label);
  assert.deepEqual((await beside()).actual.map(send => send.possibleOverlap), [true, true]);
  // A later file brings the answer. The badge, the count and the door say so. Twelve days and 23 hours are not 13 days.
  assert.equal((await beside()).replied, false);
  const answers = (await agentPlan()).counts.replied;
  await load('bench-late.csv', `To,Sent At,Subject,Step,Status\n${bea},${then}T14:20:10Z,Quotes,First note,Replied`);
  assert.deepEqual([(await beside()).replied, (await agentPlan()).counts.replied], [true, answers + 1]);
  // Two confirmed sends stay two when a reply fits both, and when a fuller copy of that reply follows. A plan for one name covers only that name.
  const desk = 'desk@copies.example.test', day = ago(65).slice(0, 10), rows = [`${desk},Fay,${day}T00:00:00Z,Offer,sent`, `${desk},Gil,${day}T15:40:00Z,Offer,sent`, `${desk},,${day},,replied`, `${desk},,${day},Offer,replied`];
  const headed = (...list) => ['To,Name,Sent At,Subject,Status', ...list].join('\n'), shared = async () => (await agentPlan()).people.find(p => p.email === desk);
  await tool('orbit.switch_on.propose', {proposals: [{...proposal(desk, 'Second note', planned, 'Stools'), name: 'Gil'}]});
  for (const [name, list, unresolved] of [['desk.csv', rows.slice(0, 2), false], ['desk-reply.csv', rows.slice(2, 3), true], ['desk-copy.csv', rows.slice(3), true]]) {
    await load(name, headed(...list));
    assert.deepEqual((await shared()).sentOutside, {known: 2, possible: 0, unresolved}, name);
    assert.match((await replay(ago(67), ago(63))).examples[0].old, /^2 emails/, name);
  }
  assert.deepEqual([(await load('desk-all.csv', headed(...rows), true)).unresolved, (await shared()).notPlanned], [2, 1]);
  // A stop names its person: beside the row on the page, by the row at the door, and never in the door's list of files.
  const heldBy = (await agentPlan()).people.find(p => p.email === vic);
  assert.deepEqual([Boolean(heldBy.blocked), heldBy.fileRows.filter(row => row.stops).map(({log, row}) => [log, row])], [true, [['night.csv', 3]]]);
  assert.ok(!JSON.stringify((await agentPlan()).logs).includes('@copies'));
  const stopList = await tool('orbit.stops.read', {}, 'stops:read');
  assert.deepEqual(stopList.send_log_holds.filter(hold => hold.email === vic), [{email: vic, file: 'night.csv', row: 3, undelivered: false}]);
  assert.ok(!stopList.stops.some(stop => stop.email === vic), 'A file gives no day on which they refused');
  await page.goto(origin + '/app/settings/mail/switch-on');
  await expect(card(bea).getByText(/replied.*12 days/i)).toBeVisible();
  const night = page.getByRole('listitem').filter({has: page.getByText('night.csv', {exact: true})});
  await night.getByText('Rows with stops').click();
  await expect(night.getByText(`(${vic})`).first()).toBeVisible();
  await look('13-copies-and-answers');

  // One mailbox, two intended recipients. Only the last eligible proposal for a step survives.
  const orders = 'orders@loom.example.test', subject = 'Winter samples', sent = '2026-12-27T09:15:00Z';
  const fern = {...proposal(orders, 'Follow-up', '2026-12-30T09:15:00Z', subject), name: 'Fern Vale'};
  const ivo = {...fern, name: 'Ivo Glen', sendAt: '2026-12-30T10:15:00Z'};
  const others = [1, 2, 3, 4, 5].map(n => ({...fern, email: `desk${n}@loom.example.test`, name: `Desk ${n}`}));
  const batch = await tool('orbit.switch_on.propose', {proposals: [fern, ivo, ...others]});
  assert.deepEqual([batch.saved, batch.refused, batch.superseded], [6, [], [{index: 0, byIndex: 1}]]);
  const loom = plan => plan.people.filter(p => p.email.endsWith('@loom.example.test'));
  const ordersEntry = plan => plan.people.find(p => p.email === orders);
  const first = await request('GET', '/api/v1/switch-on');
  assert.equal(loom(first).flatMap(p => p.planned).length, 6);
  assert.deepEqual(ordersEntry(first).planned.map(p => [p.name, p.sendAt]), [[ivo.name, '2026-12-30T10:15:00.000Z']]);
  const added = await tool('orbit.switch_on.propose', {proposals: [{...fern, step: 'Warp follow-up'}]});
  assert.deepEqual([added.saved, ordersEntry(added).identity], [1, 'ambiguous']);

  const history = ['To,Name,Sent At,Subject,Body,Step,Campaign,Status',
    `${orders},Fern Vale,${sent},${subject},Warp card,Warp one,Red,Sent`,
    `${orders},Ivo Glen,${sent},${subject},Weft card,Weft one,Blue,Sent`,
    ...others.slice(0, 2).map(p => `${p.email},,${sent},Other samples,Other card,One,Green,Sent`)].join('\n');
  for (const preview of [true, false]) assert.equal((await load('loom.csv', history, preview)).sends, 4);
  const owner = await ownerPlan(), agent = await agentPlan();
  for (const plan of [owner, agent]) {
    assert.equal(loom(plan).flatMap(p => p.actual).length, 4);
    assert.ok(loom(plan).every(p => !p.contactId && p.planned.every(s => s.kind === 'proposal') && p.actual.every(s => s.source === 'log')));
    const shared = ordersEntry(plan);
    assert.deepEqual([shared.name, shared.identity, shared.standing], [null, 'ambiguous', 'contacted']);
    assert.deepEqual(shared.planned.map(p => [p.name, p.step]), [[fern.name, 'Warp follow-up'], [ivo.name, 'Follow-up']]);
    assert.deepEqual(shared.actual.map(s => [s.step, s.campaign]), [['Warp one', 'Red'], ['Weft one', 'Blue']]);
  }
  assert.deepEqual(ordersEntry(owner).actual.map(s => [s.name, s.body]), [[fern.name, 'Warp card'], [ivo.name, 'Weft card']]);
  assert.ok([...ordersEntry(agent).planned, ...ordersEntry(agent).actual].every(s => !('body' in s)));
  assert.ok(ordersEntry(agent).actual.every(s => !('name' in s)));
  assert.deepEqual(loom(await ownerPlan()), loom(owner));
  assert.deepEqual(loom(await agentPlan()), loom(agent));
  await page.goto(origin + '/app/settings/mail/switch-on?email=' + orders);
  await expect(page.getByRole('heading', {name: '2 emails planned for 1 mailbox'})).toBeVisible();
  await expect(page.getByRole('heading', {name: orders})).toBeVisible();
  await expect(page.getByText('Names differ for this mailbox.')).toBeVisible();
  for (const person of [fern, ivo]) await expect(page.getByText('Proposed for ' + person.name)).toBeVisible();
  await look('8-shared-mailbox');
  const period = await replay('2026-12-27T09:00:00Z', '2026-12-27T10:00:00Z');
  assert.match(period.headline, /number of individuals is uncertain/);
  assert.ok(period.examples.some(item => item.title === 'Two entries for one mailbox within a day'));
  assert.doesNotMatch(JSON.stringify(period), /@|Fern|Ivo|Winter samples|Warp card|Weft card/);

  // A thinner export can identify one send or fit both. Never guess which one got the reply.
  await load('red.csv', `To,Sent At,Campaign,Status\n${orders},${sent},Red,Replied`);
  assert.deepEqual((await read(orders)).actual.map(s => [s.campaign, s.status]), [['Red', 'Replied'], ['Blue', 'Sent']]);
  await load('partial.csv', `To,Sent At,Subject\n${orders},${sent},${subject}`);
  assert.equal((await read(orders)).actual.filter(s => s.possibleOverlap).length, 1);
  const screened = await tool('orbit.switch_on.propose', {proposals: [
    {...fern, email: orders.toUpperCase()}, ivo, {...fern, body: 'ana@alder.example.test'}]});
  assert.deepEqual([screened.saved, screened.superseded, screened.refused.map(r => r.index)], [1, [{index: 0, byIndex: 1}], [2]]);
  assert.ok(ordersEntry(screened).possibleOverlap);

  // A date alone and an explicit midnight can be one send. Whichever file came first, the reply stays unattributed.
  const midnight = '2026-12-28T00:00:00Z', hubs = [], files = {
    times: hub => `To,Name,Sent At,Subject,Step,Status\n${hub},Unit-A,${midnight},Halo,One,sent\n${hub},Unit-B,${midnight},Halo,Two,sent`,
    dates: hub => `To,Name,Sent At,Subject,Step,Status\n${hub},Unit-A,2026-12-28,Halo,One,sent`,
    reply: hub => `To,Sent At,Subject,Status\n${hub},${midnight},Halo,replied`};
  const orderings = [['times', 'dates', 'reply'], ['times', 'reply', 'dates'], ['dates', 'times', 'reply'], ['dates', 'reply', 'times'], ['reply', 'times', 'dates'], ['reply', 'dates', 'times']];
  for (const [n, order] of orderings.entries()) {
    const hub = `hub${n}@loom.example.test`;
    hubs.push(hub);
    for (const file of order) assert.equal((await load(`${file}.csv`, files[file](hub))).inEarlierLogs, file === 'dates' && order.indexOf('times') < order.indexOf('dates')
      || file === 'times' && order.indexOf('dates') < order.indexOf('times') ? 1 : 0);
  }
  // One export names two people for the same send. It counts once, and both names stay whichever row came first.
  const pair = [['Fern Vale', 'Ivo Glen'], ['Ivo Glen', 'Fern Vale']], twins = ['twin0@loom.example.test', 'twin1@loom.example.test'];
  for (const [n, people] of pair.entries()) {
    const csv = ['To,Name,Sent At,Subject,Step,Status', ...people.map(who => `${twins[n]},${who},${sent},Halo,One,sent`)].join('\n');
    for (const preview of [true, false]) assert.deepEqual((({sends, reports}) => [sends, reports.flatMap(item => item.kind === 'repeated' ? item.rows : [])])(await load('twins.csv', csv, preview)), [1, [3]]);
    assert.equal((await load('twins-again.csv', csv + '\n')).inEarlierLogs, 1);
    await load('twins-reply.csv', `To,Sent At,Subject,Status\n${twins[n]},${sent},Halo,replied`);
  }
  assert.ok((await ownerPlan()).logs.filter(log => log.name.startsWith('twins')).every(log => log.sends === 1));
  // A report goes to a send only when nothing else on record fits what it says, whatever the hour. Otherwise it stays at the mailbox.
  const afternoon = '2026-12-28T15:40:00Z', east = `East,${midnight},,sent`, west = `West,${afternoon},,sent`, reply = ',2026-12-28,,replied', apart = [['East', 'sent', false], ['West', 'sent', false]];
  const reports = [
    [[east, west, reply], [apart[0], [null, 'replied', true], apart[1]]],
    [[[east, west, reply].join('\n')], [apart[0], [null, 'replied', true], apart[1]]],
    [[reply, `East,${midnight},One,sent`, `West,${midnight},Two,sent`, east], [...apart, [null, 'replied', true]]],
    [[east, west, ',,,Bounced'], [[null, 'Bounced', true], ...apart]],
    [[east, west, `,${afternoon},,replied`], [apart[0], ['West', 'replied', false]]],
    [[reply, west], [['West', 'replied', false]]],
  ], gates = reports.map((_, n) => `gate${n}@loom.example.test`);
  for (const [n, [files]] of reports.entries()) for (const [i, rows] of files.entries())
    await load(`gate${n}-${i}.csv`, 'To,Name,Sent At,Step,Status\n' + rows.split('\n').map(row => `${gates[n]},${row}`).join('\n'));
  const uncertain = async () => {
    const mailboxes = [...hubs, ...twins, ...gates], agent = await tool('orbit.switch_on.read', {emails: mailboxes}, 'prospects:read');
    const owner = await request('GET', '/api/v1/switch-on?from=2026-12-27T00:00:00Z&to=2026-12-29T00:00:00Z');
    return mailboxes.map(mailbox => {
      const [mine, theirs] = [owner, agent].map(plan => plan.people.find(p => p.email === mailbox));
      assert.deepEqual(theirs.actual, mine.actual.map(({body, name, names, ...send}) => send));
      assert.deepEqual([mine.identity, theirs.identity], Array(2).fill(mailbox === gates.at(-1) ? 'mailbox' : 'ambiguous'));
      assert.deepEqual([mine, theirs].map(p => Boolean(p.blocked)), Array(2).fill(mailbox === gates[3]));
      return mine.actual.map(({id, ...send}) => send);
    });
  };
  const evidence = await uncertain();
  for (const history of evidence.slice(0, 6)) {
    assert.deepEqual(history, evidence[0]);
    assert.deepEqual(history.map(s => [s.step, s.name, s.status, s.dayOnly, Boolean(s.possibleOverlap)]),
      [['One', 'Unit-A', 'sent', false, false], ['Two', 'Unit-B', 'sent', false, false], [null, null, 'replied', false, true]]);
  }
  for (const [n, [, entries]] of reports.entries()) assert.deepEqual(evidence[8 + n].map(s => [s.name, s.status, Boolean(s.possibleOverlap)]), entries, gates[n]);
  for (const history of evidence.slice(6, 8)) {
    assert.deepEqual(history, evidence[6]);
    assert.deepEqual(history.map(s => [s.name, s.names, s.status, Boolean(s.possibleOverlap)]), [[null, ['Fern Vale', 'Ivo Glen'], 'sent', false], [null, undefined, 'replied', true]]);
  }
  await page.goto(origin + '/app/settings/mail/switch-on?email=' + twins[0]);
  await expect(page.getByText('Names differ for this mailbox.')).toBeVisible();
  for (const who of pair[0]) await expect(page.getByText(who)).toBeVisible();
  await look('9-names-in-one-file');
  await page.goto(origin + '/app/settings/mail/switch-on?email=' + gates[0]);
  await expect(page.getByText('Recipient name unknown')).toBeVisible();
  await expect(page.getByText(/^Possible overlap/)).toHaveCount(1);
  await look('10-date-only-reply');
  await stored(async () => {});
  assert.deepEqual(await uncertain(), evidence);
  assert.equal(outbound, 0);
  assert.deepEqual(problems, []);
  console.log('Switch-on proof passed');
} catch (error) {
  if (page) console.log(page.url(), problems, (await page.locator('body').innerText().catch(() => '')).slice(0, 1500));
  if (page && screens) await page.screenshot({path: join(screens, 'failed.png')}).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  await runtime?.teardown();
  await fixture.dispose();
  rmSync(browserHome, {recursive: true, force: true});
}
