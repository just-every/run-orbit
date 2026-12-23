import assert from 'node:assert/strict';
import {createHmac, randomBytes} from 'node:crypto';
import type {MailSender} from '@runeditrun/rer/modules/operator-auth';
import {mailOwnerEnquiries} from '../../src/core/features/notifications/owner-enquiry-mail';
import {createSourceSecurity} from '../../src/core/platform/source-security';
import {createApp, TEST_SESSION_SECRET} from './app';
import {submitProspectInquiry} from './prospect-inquiry-fixture';

type Message = Parameters<MailSender['send']>[0];
type Outcome = Awaited<ReturnType<MailSender['send']>>['status'];
const origin = 'https://orbit.test';

/** FORM-004: the owner, and only the owner, gets one email for each accepted enquiry, once they ask for it. */
export async function ownerEnquiryMailProof(db: D1Database, cookie: string, owner: string) {
  const sent: Message[] = [];
  let outcome: Outcome | 'crash' = 'accepted';
  const sender: MailSender = {async send(message) {
    if (outcome !== 'rate_limited') sent.push(message);
    if (outcome === 'crash') throw new Error('The run ended before the provider answered');
    return {status: outcome, provider: 'test', providerMessageId: null};
  }};
  const bindings = {AUTH_ORIGIN: origin, MAIL_FROM: 'orbit@example.test'};
  const run = (now = new Date()) => mailOwnerEnquiries(db, bindings, now, {sender});
  const app = createApp({database: db, assets: {fetch: async () => new Response(null, {status: 404})}, formAbuse: {secret: TEST_SESSION_SECRET},
    sourceSecurity: createSourceSecurity({ORBIT_ENCRYPTION_KEY: randomBytes(32).toString('hex')})});
  const request = (path: string, method = 'GET', body?: unknown, env: Record<string, string> = {}) => app.request(origin + '/api/v1/' + path,
    {method, headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json'}, ...(body ? {body: JSON.stringify(body)} : {})}, env);
  const read = async (env?: Record<string, string>) => (await request('settings/enquiry-mail', 'GET', undefined, env)).json() as Promise<any>;
  const choose = async (on: boolean) => assert.equal((await request('settings/enquiry-mail', 'PUT', {on})).status, 200);

  const setupOwner = (yes: boolean) => db.prepare('UPDATE operators SET setup_owner=? WHERE id=?').bind(yes ? 1 : 0, owner).run();
  await setupOwner(true);
  const created = await request('sources/owner-mail', 'PUT', {name: 'Company website', enabled: true, websiteEnquiries: true});
  assert.equal(created.status, 200, await created.clone().text());
  const {secret} = await created.json() as {secret: string};
  const ask = async (email?: string) => {
    const time = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({eventId: crypto.randomUUID(), type: 'form.submitted', subject: 'Private subject words', occurredAt: new Date().toISOString(),
      email, data: {name: 'Private Name', message: 'Private message words'}});
    const deliver = () => app.request(origin + '/api/v1/signals/owner-mail', {method: 'POST', body, headers: {
      'X-Orbit-Timestamp': time, 'X-Orbit-Signature': createHmac('sha256', secret).update(time + '.' + body).digest('hex')}});
    const first = await deliver();
    assert.equal(first.status, 201, await first.clone().text());
    assert.equal((await (await deliver()).json() as {replayed: boolean}).replayed, true);
  };

  // Off until the owner turns it on, and an earlier enquiry is never mailed afterwards.
  assert.deepEqual([(await read()).on, (await read()).editable], [false, true]);
  await ask('before@enquiry.example.test');
  await run();
  await setupOwner(false);
  assert.equal((await request('settings/enquiry-mail', 'PUT', {on: true})).status, 403);
  await setupOwner(true);
  await new Promise(resolve => setTimeout(resolve, 5));
  await choose(true);
  await run();
  assert.equal(sent.length, 0);

  // Settings says plainly when nothing can go: no sender, half a sender, a demo.
  assert.match((await read()).unavailable, /No mail sender is set up/);
  assert.match((await read({AUTH_ORIGIN: origin, MAIL_FROM: 'orbit@example.test'})).unavailable, /only partly set up/);
  const complete = {AUTH_ORIGIN: origin, MAIL_FROM: 'orbit@example.test', SENDGRID_API_KEY: ['synthetic', 'owner-mail'].join('-')};
  assert.equal((await read(complete)).unavailable, null);
  assert.match((await read({...complete, RER_DEMO: '1'})).unavailable, /demo/);

  // Two runs at once and a later one send a single email, with no customer words and only to the owner.
  await ask('asks@enquiry.example.test');
  await mailOwnerEnquiries(db, {...complete, RER_DEMO: '1'});
  await Promise.all([run(), run()]);
  await run();
  assert.equal(sent.length, 1);
  const to = await db.prepare('SELECT email FROM operators WHERE id=?').bind(owner).first<string>('email');
  const contact = await db.prepare("SELECT id FROM contacts WHERE email='asks@enquiry.example.test'").first<string>('id');
  assert.deepEqual(sent[0]!.to, [to]);
  assert.ok(sent[0]!.text.includes('Company website') && sent[0]!.text.includes(`${origin}/app/contacts/${contact}\n`), sent[0]!.text);
  assert.doesNotMatch(JSON.stringify(sent[0]), /Private|asks@/);

  // One of the company's own forms counts too; an enquiry nobody can be matched to links to Review.
  await submitProspectInquiry(app, db, origin, cookie, owner, ms => new Promise(resolve => setTimeout(resolve, ms)));
  await ask();
  await run();
  assert.equal(sent.length, 3);
  assert.match(sent[1]!.text, /through Sales enquiry\./);
  assert.match(sent[2]!.text, /\/app\/review/);

  // "Later" is tried again; an answer that never came is not.
  await ask('later@enquiry.example.test');
  outcome = 'rate_limited';
  await run();
  assert.equal((await read()).last.state, 'waiting');
  outcome = 'crash';
  await run();
  outcome = 'accepted';
  await run();
  assert.equal(sent.length, 4);
  assert.equal((await read()).last.state, 'uncertain');

  // A sender that comes back after more than a day works off no backlog, and off means off.
  await ask('stale@enquiry.example.test');
  await run(new Date(Date.now() + 25 * 3_600_000));
  await choose(false);
  await run();
  assert.equal(sent.length, 4);
  await setupOwner(false);
}
