import assert from 'node:assert/strict';
import {createApp} from '../../src/core/app/app';
import {createDependencies} from './dependencies';
import {operatorFromRequest} from '../../src/core/features/identity';
import {ownerClaimStatus} from '../../src/core/features/identity/owner-claim-status';
import {defaultMapping} from '../../src/core/features/imports/contracts';
import {turnImports} from '../../src/owner-claim/import-switch.mjs';
import type {PlatformBindings} from '../../src/core/platform/assets';
import {applyReview} from '../../scripts/move-hubspot';
import {finish, json} from './crm-import-flow';

/** In a linked Orbit the owner closes and opens every step that brings records in; undo and progress stay open. */
export async function importSwitchProof({bindings, cookie, sign, door, mcp}: {bindings: PlatformBindings; cookie: string;
  sign: (typ: string, claims: object) => Promise<string>; door: {handle(request: Request): Promise<Response | null>};
  mcp: (name: string, args: Record<string, unknown>, claims: object) => Promise<{body: any}>}) {
  const origin = bindings.AUTH_ORIGIN!, headers = {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json'}, db = bindings.DB;
  const {workspace} = createDependencies(db);
  await workspace.ensureWorkspace({name: 'Switch checks', timezone: 'UTC', currency: 'USD', workingHours: {}, staleIntervalDays: 14, awaitingResponseWorkingDays: 5, freeMailDomains: []});
  const app = (setting?: string, linked = true) => createApp({database: db, assets: {fetch: async () => new Response(null, {status: 404})}, captureOrigin: origin, importDoor: linked ? {setting} : undefined,
    authenticate: request => operatorFromRequest(request, bindings), stepUp: async () => null});
  const ask = async (path: string, method = 'GET', body?: unknown, setting?: string) => app(setting).request(`${origin}/api/v1/${path}`, {method, headers, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
  const session = {request: ask};
  const enabled = async () => {
    const iat = Math.floor(Date.now() / 1000), grant = await sign('rer-import-grant+jwt', {v: 1, iss: bindings.RER_OWNER_CLAIM_ISSUER, aud: origin,
      installationId: bindings.RER_OWNER_CLAIM_INSTALLATION_ID, email: bindings.OWNER_EMAIL, jti: crypto.randomUUID(), iat, exp: iat + 300, action: 'owner-claim-status'});
    const answer = await ownerClaimStatus(new Request(origin + '/api/rer/owner-claim-status', {method: 'POST', headers: {Authorization: `Bearer ${grant}`}, body: '{}'}), bindings);
    return (await json(answer)).importDoor.enabled;
  };
  const here = () => db.prepare("SELECT count(*) n FROM contacts WHERE email LIKE '%@import.example.test'").first<number>('n');
  assert.equal(await enabled(), true, 'the signed link opens imports');

  const columns = ['email', 'name'], csv = [columns.join(','), ...Array.from({length: 250}, (_, i) => `switch-${i}@import.example.test,Switch ${i}`)].join('\n');
  const source = {vendor: 'csv', account: 'Switch file', files: [{kind: 'contact', name: 'people.csv', csv, mapping: defaultMapping('csv', 'contact', columns)}], stages: {}, contactability: 'mapped_permission'};
  const review = await json(await ask('imports/dry-run', 'POST', source)), confirm = {fingerprint: review.fingerprint, confirmed: true};
  const {job} = await json(await ask(`imports/${review.id}/apply`, 'POST', confirm));
  assert.equal(job.state, 'applying', 'the owner turns imports off in the middle of this one');

  const off = await door.handle(new Request(origin + '/agents/api/imports/off', {method: 'POST', headers, body: '{}'}));
  assert.deepEqual(await json(off!), {imports: 'off'});
  assert.equal(await enabled(), false);
  const words = /The owner turned imports off in Orbit\. Only the owner can turn them on again, at https:\/\/orbit\.example\.test\/agents/;
  const closed = async (response: Response, said = words) => {
    const body = await response.json() as {error: string; code: string; next: string};
    assert.equal(response.status, 403, JSON.stringify(body)); assert.equal(body.code, 'imports_closed'); assert.match(body.error, said); assert.ok(body.next);
  };
  for (const [path, body] of [['imports/dry-run', source], [`imports/${review.id}/apply`, confirm], ['imports/hubspot/connection', {token: 'x'}], ['imports/hubspot/pulls', {}],
    ['imports/hubspot/pulls/p/next', {}], ['imports/hubspot/pulls/p/review', {}], ['imports/pipedrive/connection', {token: 'x'}], ['imports/pipedrive/pulls', {}],
    ['imports/pipedrive/pulls/p/advance', {}], ['imports/pipedrive/pulls/p/preview', {}], ['switch-on/logs', {name: 'Log', csv}]] as const) await closed(await ask(path, 'POST', body));
  await closed(await ask('capture/imports', 'POST', {}));
  const form = await app().request(origin + '/api/v1/capture/imports', {method: 'POST', headers: {Cookie: cookie, Origin: origin, Accept: 'text/html'}, body: new FormData()});
  assert.equal(form.status, 303); assert.match(new URL(form.headers.get('Location')!, origin).searchParams.get('error')!, words, 'a mail or calendar file sent without scripts reads the same words');
  const unlinked = await app(undefined, false).request(origin + '/api/v1/imports/dry-run', {method: 'POST', headers, body: JSON.stringify({...source, account: 'Unlinked file'})});
  assert.ok(unlinked.ok, 'an Orbit deployed without a link keeps its own rule');
  await assert.rejects(applyReview(ask, {id: review.id, fingerprint: review.fingerprint}), words, 'the move command shows the same words');
  for (const [name, args] of [['orbit.prospects.add', {source: {name: 'Export', asOf: '2026-01-01T00:00:00Z'}, leads: [{person: {name: 'Late', email: 'late@import.example.test'}, fit: {value: 'unknown'}}]}],
    ['orbit.switch_on.load_sends', {name: 'Log', csv: 'to\nlate@import.example.test'}]] as const) {
    const {body} = await mcp(name, {...args, idempotency_key: name}, {scope: 'prospects:write'});
    assert.equal(body.result?._meta?.['com.runeditrun/error']?.code, 'imports_closed', JSON.stringify(body));
  }
  assert.equal((await json(await ask(`imports/${review.id}`))).job.checkpoint, job.checkpoint, 'progress stays readable');
  await json(await ask('imports')); await json(await ask('imports/owners'));
  await json(await ask('imports/hubspot/disconnect', 'POST', {})); await json(await ask('imports/pipedrive/connection', 'DELETE'));
  await finish(session, review, 'undo');
  assert.equal(await here(), 0, 'the undo works while imports are off');

  await turnImports(db, true);
  assert.equal(await enabled(), true);
  await closed(await ask('imports/dry-run', 'POST', source, 'off'), /^RER_IMPORT_DOOR=off is set where Orbit is deployed/);
  const again = await json(await ask('imports/dry-run', 'POST', source));
  await finish(session, again); assert.equal(await here(), 250);
  await finish(session, again, 'undo'); assert.equal(await here(), 0);
}
