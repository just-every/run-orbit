import {isolateBrowserTemp} from '../support/browser-temp.mjs';
isolateBrowserTemp();
import assert from 'node:assert/strict';
import { appendFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from '@playwright/test';
import { freePort, freshCheckout, listening } from './checkout.mjs';
import {privateFiles,assertPrivateRoutes,setupWithProbes} from './private-routes.mjs';
import {devKey,localOwnerSignIn,openLink} from './sign-in.mjs';
import {assertArchiveCarries,assertRestored,captureMail,readEvidence,readPeople,seedSlack,withdrawConsent} from './archive-evidence.mjs';
import { companySetup } from './company-setup.mjs';

// The README's "Run it on your computer" journey through the public rer
// commands in a fresh checkout: setup, one-click sign-in, /setup, reset and
// a complete local export/import/export round trip.
let checkout, browser;
before(async () => { checkout = await freshCheckout(); browser = await chromium.launch({headless:true,args:['--use-mock-keychain','--password-store=basic']}); });
after(async () => { await browser?.close(); await checkout?.stop('dev'); await checkout?.stop('preview'); await checkout?.close(); });

const owner = 'owner@example.test';
const exitOf = async (result, code, label) => { assert.equal(result.code, code, `${label}\n${result.output.slice(-1500)}`); return result.output; };
const hostRequest = (port, path, host) => new Promise((done, fail) => get({ host: '127.0.0.1', port, path, headers: { Host: host } }, (response) => {
  let body = ''; response.on('data', (chunk) => { body += chunk; }); response.on('end', () => done({ status: response.statusCode, body }));
}).on('error', fail));
const contentHash = (output) => JSON.parse(output.trim().split('\n').find((line) => line.includes('"event":"result"'))).contentHash;

// The platform's signed Business settings, from a test issuer whose public key the checkout is told to trust.
async function signedBusiness(origin) {
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const issuer = 'https://business.example.test', subject = 'orbit-journey';
  const trust = JSON.stringify({ v: 1, issuer, audience: origin, subject, keys: { test: await crypto.subtle.exportKey('jwk', keys.publicKey) } });
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return { trust, async apply(values) {
    const now = Math.floor(Date.now() / 1000), body = `${encode({ alg: 'ES256', typ: 'rer-business-settings+jwt', kid: 'test' })}.${encode({
      v: 1, iss: issuer, aud: origin, sub: subject, business: 'journey-business', email: owner, jti: crypto.randomUUID(), iat: now, exp: now + 300, rev: 1, values, logo: null, team: null })}`;
    const settings = `${body}.${Buffer.from(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, new TextEncoder().encode(body))).toString('base64url')}`;
    return fetch(`${origin}/api/rer/business-settings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings }) });
  } };
}

async function openOwner(origin, context) {
  const page = await context.newPage();
  await localOwnerSignIn(page, origin, checkout.root);
  return {page};
}

test('setup refuses legacy preview state under dist and leaves it untouched', { timeout: 10 * 60_000 }, async () => {
  const legacy = join(checkout.root, 'dist/server/.wrangler/state/v3/d1'), sentinel = join(legacy, 'retained.sqlite');
  await mkdir(legacy, { recursive: true });
  await writeFile(sentinel, 'do not erase');
  const refused = await checkout.rer(['setup', '--owner-email', owner, '--port', String(await freePort()), '--non-interactive']);
  assert.equal(refused.code, 4, refused.output.slice(-1500));
  assert.match(refused.output, /Preserve legacy state and recover it explicitly/);
  assert.equal(await readFile(sentinel, 'utf8'), 'do not erase');
  await assert.rejects(stat(join(checkout.root, '.dev.vars')));
  await rm(join(checkout.root, 'dist'), { recursive: true });
});

test('README local journey: setup, dev sign-in, /setup, reset and complete data round trip', { timeout: 30 * 60_000 }, async () => {
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const privatePaths=await privateFiles(checkout.root);
  await exitOf(await checkout.rer(['check', '--profile', 'first-party']), 0, 'structural check before configuration');
  await exitOf(await checkout.rer(['setup', '--non-interactive', '--port', String(port)]), 3, 'non-interactive setup without an owner email');

  const brandName = 'Ashgrove Commercial Joinery & Design';
  const answersPath = join(checkout.root, '.rer-setup-answers.json');
  await writeFile(answersPath, JSON.stringify({ APP_NAME: brandName }), { mode: 0o600 });
  const setup = await exitOf(await setupWithProbes(checkout,['setup', '--owner-email', owner, '--port', String(port), '--answers', '.rer-setup-answers.json', '--non-interactive'],origin,privatePaths).finally(() => rm(answersPath, { force: true })), 0, 'setup');
  assert.match(setup, new RegExp(`^RER_SETUP_READY ${origin}$`, 'm'));
  assert.match(setup, /(?:rer|rer\.mjs) dev opens .* signed in as the owner/);
  assert.equal(await listening(port), false, 'setup leaves no app running');
  const settings = join(checkout.root, '.dev.vars'), bytes = await readFile(settings);
  assert.equal((await stat(settings)).mode & 0o777, 0o600);
  await exitOf(await checkout.rer(['setup', '--port', String(port), '--non-interactive']), 0, 'repeat setup keeps the owner');
  assert.ok((await readFile(settings)).equals(bytes), 'repeat setup keeps exact private settings');
  await exitOf(await checkout.rer(['setup', '--owner-email', 'other@example.test', '--port', String(port), '--non-interactive']), 4, 'conflicting owner');

  const business = await signedBusiness(origin);
  await appendFile(join(checkout.root, '.dev.vars'), `\nRER_BUSINESS_TRUST='${business.trust}'\n`);
  const dev = await checkout.serve(['dev']);
  const ready = await dev.ready, key = await devKey(checkout.root);
  assert.match(ready, new RegExp(`^RER_READY ${origin}$`, 'm'));
  assert.match(ready, new RegExp(`^RER_SIGNED_IN ${owner}$`, 'm'));
  // rer dev opens signed in: RER_OPEN trades the checkout key for a cookie and enters as the owner.
  const opened = await (await browser.newContext()).newPage();
  await opened.goto(openLink(ready));
  await opened.waitForURL((url) => url.pathname === '/setup');
  await opened.close();
  assert.equal((await fetch(`${origin}/health`)).status, 200);
  await assertPrivateRoutes(origin,privatePaths);
  // The removed outbox and unauthenticated dev identity routes do not exist.
  assert.equal((await fetch(`${origin}/__dev/outbox`, {headers:{'x-rer-dev-key':key}})).status,404);
  for (const path of ['/auth/dev/enter?as=owner', '/__dev/personas']) assert.equal((await hostRequest(port, path, `127.0.0.1:${port}`)).status,404);
  await exitOf(await checkout.rer(['reset', '--yes']), 4, 'reset refuses while dev owns the state');

  // Before hydration: no JavaScript at all, at both supported widths.
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await localOwnerSignIn(page, origin, checkout.root);
  assert.equal(new URL(page.url()).pathname, '/setup', 'the email-link sign-in reaches first-run setup');
  await page.getByRole('heading', { name: 'Set up your workspace.' }).waitFor();
  await page.screenshot({ path: join(process.env.ORBIT_EVIDENCE_DIR ?? checkout.root, 'setup-1440.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'no horizontal scroll at 390');
  await page.screenshot({ path: join(process.env.ORBIT_EVIDENCE_DIR ?? checkout.root, 'setup-390.png'), fullPage: true });
  await page.goto(`${origin}/app/opportunities`);
  assert.equal(new URL(page.url()).pathname, '/setup', 'unfinished setup holds every app route');
  // Nothing signed yet: the first screen starts as it always did, with the stand-ins hidden and the default zone.
  const fields = () => page.evaluate(() => ({ owner: document.querySelector('#setup-owner-name').value, name: document.querySelector('#setup-name').value, timezone: document.querySelector('#setup-timezone').value }));
  assert.deepEqual(await fields(), { owner: '', name: '', timezone: 'UTC' }, 'unsigned Business starts the form empty');
  // The platform signs the Business name, owner and time zone: the stranger's first screen does not ask for them again.
  const signed = { display_name: 'Harbor Revenue', owner_name: 'Harper Lane', timezone: 'Australia/Brisbane' };
  assert.equal((await business.apply(signed)).status, 200, 'signed Business settings apply');
  await page.goto(`${origin}/setup`);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    assert.deepEqual(await fields(), { owner: 'Harper Lane', name: 'Harbor Revenue', timezone: 'Australia/Brisbane' }, `signed Business prefills the form at ${width}`);
  }
  await page.fill('#setup-currency', 'aud');
  await page.fill('#setup-stages', 'New\nQualified\nProposal\nWon');
  await page.getByRole('button', { name: 'Finish setup' }).click();
  assert.equal(new URL(page.url()).pathname, '/app');
  const saved = await (await context.request.get(`${origin}/api/v1/settings`)).json();
  assert.deepEqual([saved.workspace.name, saved.workspace.timezone, saved.operators.find((operator) => operator.setup_owner === 1).display_name], ['Harbor Revenue', 'Australia/Brisbane', 'Harper Lane'], 'the prefilled values are what setup stores');
  await page.goto(`${origin}/setup`);
  assert.equal(new URL(page.url()).pathname, '/app', 'finished setup continues into the app');

  // The CLI's own request is proven by the checkout, so it never spends the owner's sign-in allowance.
  const operator = (await openOwner(origin, await browser.newContext({ viewport: { width: 1440, height: 900 } }))).page;
  await operator.goto(`${origin}/app`);
  await operator.locator('.operator-mark [data-rer-name]').waitFor();
  const appBrand = await operator.locator('.operator-mark [data-rer-name]').textContent();
  if (process.env.ORBIT_BRAND_SHOTS) {
    await operator.evaluate(() => document.fonts.ready);
    await operator.screenshot({ path: join(process.env.ORBIT_BRAND_SHOTS, 'orbit-1440.png') });
  }
  await operator.setViewportSize({ width: 390, height: 844 });
  assert.ok(await operator.evaluate(() => document.documentElement.scrollWidth <= 390), 'branded signed-in shell fits 390 px without horizontal scroll');
  if (process.env.ORBIT_BRAND_SHOTS) {
    await operator.screenshot({ path: join(process.env.ORBIT_BRAND_SHOTS, 'orbit-390.png') });
  }
  await operator.goto(`${origin}/delegation/settings`);
  const nativeBrand = await operator.locator('.operator-mark [data-rer-name]').textContent();
  const nativeTitle = await operator.title();
  assert.deepEqual([appBrand, nativeBrand], [brandName, brandName], 'signed-in shells carry the setup name');
  assert.ok(nativeTitle.includes(brandName) && !nativeTitle.includes('Orbit'), `signed-in title carries the setup name, not Orbit: ${nativeTitle}`);
  await operator.setViewportSize({ width: 1440, height: 900 });
  await operator.goto(`${origin}/app`);
  const api = (path, data) => operator.evaluate(async ([path, data]) => (await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })).status, [path, data]);
  assert.equal(await api('/api/v1/records/company', { name: 'Northwind Freight', primary_domain: 'northwind.example' }), 201);
  assert.equal(await api('/api/v1/records/contact', { name: 'Ada Lovelace', email: 'ada@northwind.example' }), 201);
  await captureMail(operator, origin);
  await exitOf(await checkout.stop('dev'), 143, 'dev stop');
  assert.equal((await dev.exited).code, 143);
  assert.equal(await listening(port), false, 'dev stop closes the port');

  const preview=await checkout.serve(['preview']);await preview.ready;
  await assertPrivateRoutes(origin,privatePaths.filter(p=>!p.endsWith('.rer')));
  await exitOf(await checkout.stop('preview'),143,'preview stop');
  assert.equal((await preview.exited).code,143);assert.equal(await listening(port),false);

  assert.match(await exitOf(await checkout.rer(['import', '--input', 'exports/missing.rer']), 3, 'missing import input'), /Missing input file: exports\/missing\.rer/);
  // The archived installation holds captured evidence and Slack data, with bot and action authority that never travels.
  await seedSlack(checkout.root);
  const archived = await readEvidence(checkout.root);
  const exported = await exitOf(await checkout.rer(['export', '--output', 'exports/first.rer', '--json']), 0, 'export');
  const first = contentHash(exported);
  const occupied = await exitOf(await checkout.rer(['import', '--input', 'exports/first.rer']), 4, 'import refuses a populated installation');
  assert.match(occupied, /already contains people or data/);
  assert.deepEqual(await readEvidence(checkout.root), archived, 'refused import leaves records and credential custody intact');
  assertArchiveCarries(JSON.parse(exported.trim().split('\n').find((line) => line.includes('"event":"result"'))), await readFile(join(checkout.root, 'exports/first.rer'), 'utf8'), archived);
  assert.equal((await stat(join(checkout.root, 'exports/first.rer'))).mode & 0o777, 0o600);
  await exitOf(await checkout.rer(['export', '--output', 'exports/first.rer']), 4, 'export refuses an existing archive');
  // A build refuses output holding an installation archive, renamed or not, and builds again once it is moved out.
  await mkdir(join(checkout.root, 'public'), { recursive: true });
  for (const planted of ['public/planted.rer', 'public/planted.json']) {
    await writeFile(join(checkout.root, planted), await readFile(join(checkout.root, 'exports/first.rer')), { mode: 0o600 });
    assert.match(await exitOf(await checkout.rer(['build']), 1, `build with ${planted}`), /contains an installation archive/);
    await rm(join(checkout.root, planted));
  }
  await exitOf(await checkout.rer(['build']), 0, 'build after the archive moved out');
  await writeFile(join(checkout.root, 'exports/corrupt.rer'), (await readFile(join(checkout.root, 'exports/first.rer'), 'utf8')).replace('Ada Lovelace', 'Ada Byron'), { mode: 0o600 });

  const reset = await exitOf(await checkout.rer(['reset', '--yes']), 0, 'reset');
  assert.match(reset, /reset inventory: .*\.wrangler\/state.*\.dev\.vars/);
  assert.match(await exitOf(await checkout.rer(['reset', '--yes']), 0, 'second reset'), /reset inventory: \(empty\)/);
  await stat(join(checkout.root, 'exports/first.rer'));
  assert.match(await exitOf(await checkout.rer(['import', '--input', 'exports/corrupt.rer']), 1, 'a corrupt archive is refused'), /part_checksum/);
  assert.equal(contentHash(await exitOf(await checkout.rer(['import', '--input', 'exports/first.rer', '--json']), 0, 'import')), first);
  assertRestored(archived, await readEvidence(checkout.root));
  assert.equal(contentHash(await exitOf(await checkout.rer(['export', '--output', 'exports/second.rer', '--json']), 0, 'second export')), first, 'export/import/export is equivalent');

  // The restored owner signs in again through setup, with search rebuilt.
  await exitOf(await checkout.rer(['setup', '--owner-email', owner, '--port', String(port), '--non-interactive']), 0, 'setup after import');
  const restored = await checkout.serve(['dev']);
  await restored.ready;
  const again = await openOwner(origin, await browser.newContext({ javaScriptEnabled: false }));
  assert.equal(new URL(again.page.url()).pathname, '/app', 'restored first-run completion opens the app');
  const searcher = (await openOwner(origin, await browser.newContext())).page;
  const found = await searcher.evaluate(async () => (await fetch('/api/v1/records/contact?q=Lovelace')).text());
  assert.match(found, /Ada Lovelace/, 'restored contacts are searchable');
  // After this backup one person is erased and another says stop: only the later backup alone may come back.
  const change = (method, path, data) => searcher.evaluate(async ([method, path, data]) => { const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); if (!response.ok) throw Error(`${method} ${path} answered ${response.status}`); return response.json(); }, [method, path, data]);
  const ada = JSON.parse(found).records.find((contact) => contact.name === 'Ada Lovelace');
  await change('POST', '/api/v1/records/contact', { name: 'Grace Hopper', email: 'grace@northwind.example', contactability: 'do_not_contact' });
  await change('DELETE', `/api/v1/records/contact/${ada.id}`, { confirmed: true });
  await exitOf(await checkout.stop('dev'), 143, 'dev stop');
  await restored.exited;

  await exitOf(await checkout.rer(['export', '--output', 'exports/later.rer']), 0, 'export after the erasure and the stop');
  await exitOf(await checkout.rer(['reset', '--yes']), 0, 'reset before the older backup');
  assert.match(await exitOf(await checkout.rer(['import', '--input', 'exports/first.rer', '--journal', 'exports/later.rer', '--yes']), 4, 'an older backup is refused once somebody was erased'), /erasure_epoch.*Nothing was changed\. Restore the latest backup alone/);
  await exitOf(await checkout.rer(['import', '--input', 'exports/later.rer', '--yes']), 0, 'the latest backup alone');
  assert.deepEqual(await readPeople(checkout.root), [{ name: 'Grace Hopper', contactability: 'do_not_contact' }], 'the erased person stays away and the stop holds');
  await withdrawConsent(checkout.root);
  await exitOf(await checkout.rer(['export', '--output', 'exports/last.rer']), 0, 'export after a withdrawal');
  assert.match(await exitOf(await checkout.rer(['import', '--input', 'exports/later.rer', '--journal', 'exports/last.rer', '--yes']), 4, 'an older backup is refused once somebody withdrew their consent'), /later_stop.*Nothing was changed\. Restore the latest backup alone/);

  await exitOf(await checkout.rer(['reset', '--yes']), 0, 'reset before fresh setup');
  await companySetup(checkout, browser);
});
