import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../../src/core/app/app';
import {createDependencies} from './dependencies';
import {operatorFromRequest} from '../../src/core/features/identity';
import {ownerClaimStatus} from '../../src/core/features/identity/owner-claim-status';
import {defaultMapping} from '../../src/core/features/imports/contracts';
import {ImportRepository} from '../../src/core/features/imports/repository';
import {suppressionHashes, suppressionPredicate} from '../../src/core/features/records/suppression';
import {createId} from '../../src/core/shared/ids';
import {turnImports} from '../../src/owner-claim/import-switch.mjs';
import {autonomousPolicy, type heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import type {PlatformBindings} from '../../src/core/platform/assets';
import {undoCsvMove} from '../../scripts/move-csv';
import {applyReview} from '../../scripts/move-hubspot';
import {agentConnection} from '../../scripts/orbit-connection';
import {undoMove} from '../../scripts/pipedrive-undo';
import {finish, json} from './crm-import-flow';

type Policy = ReturnType<typeof heldPolicy>;

/** In a linked Orbit the owner closes and opens every step that brings records in; undo and progress stay open. An agent
 * runs the same moves with its own key, and a stop, a pause or a removed person ends them between and inside its steps. */
export async function importSwitchProof({bindings, cookie, sign, door, adopt, keyFor, held}: {bindings: PlatformBindings; cookie: string;
  sign: (typ: string, claims: object) => Promise<string>; door: {handle(request: Request): Promise<Response | null>};
  adopt: (policy: Policy, flags?: object) => Promise<void>; keyFor: (claims: object) => Promise<string>; held: Policy}) {
  const origin = bindings.AUTH_ORIGIN!, headers = {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json'}, db = bindings.DB;
  const {workspace} = createDependencies(db);
  await workspace.ensureWorkspace({name: 'Switch checks', timezone: 'UTC', currency: 'USD', workingHours: {}, staleIntervalDays: 14, awaitingResponseWorkingDays: 5, freeMailDomains: []});
  const app = (setting?: string, linked = true) => createApp({database: db, assets: {fetch: async () => new Response(null, {status: 404})}, captureOrigin: origin, importDoor: linked ? {setting} : undefined,
    authenticate: request => operatorFromRequest(request, bindings), stepUp: async () => null});
  const ask = async (path: string, method = 'GET', body?: unknown, setting?: string) => app(setting).request(`${origin}/api/v1/${path}`, {method, headers, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
  const session = {request: ask}, folder = await mkdtemp(join(tmpdir(), 'orbit-key-'));
  const send = async (url: string, init: RequestInit) => (await door.handle(new Request(url, init)))!;
  const scope = {scope: 'imports:read imports:write records:read records:write prospects:write'};
  const agent = async () => agentConnection(origin, await keyFor(scope), join(folder, 'key.waiting'), send);
  const enabled = async () => {
    const iat = Math.floor(Date.now() / 1000), grant = await sign('rer-import-grant+jwt', {v: 1, iss: bindings.RER_OWNER_CLAIM_ISSUER, aud: origin,
      installationId: bindings.RER_OWNER_CLAIM_INSTALLATION_ID, email: bindings.OWNER_EMAIL, jti: crypto.randomUUID(), iat, exp: iat + 300, action: 'owner-claim-status'});
    const answer = await ownerClaimStatus(new Request(origin + '/api/rer/owner-claim-status', {method: 'POST', headers: {Authorization: `Bearer ${grant}`}, body: '{}'}), bindings);
    return (await json(answer)).importDoor.enabled;
  };
  const here = () => db.prepare("SELECT count(*) n FROM contacts WHERE email LIKE '%@import.example.test'").first<number>('n');
  try {
    assert.equal(await enabled(), true, 'the signed link opens imports');
    const columns = ['email', 'name'], csv = [columns.join(','), ...Array.from({length: 250}, (_, i) => `switch-${i}@import.example.test,Switch ${i}`)].join('\n');
    const source = {vendor: 'csv', account: 'Switch file', files: [{kind: 'contact', name: 'people.csv', csv, mapping: defaultMapping('csv', 'contact', columns)}], stages: {}, contactability: 'mapped_permission'};

    // Where the company's rules ask, the command says where the owner answers, and the same command goes on after the yes.
    const approve = async (waits: Error, about = /Switch file/) => {
      const url = /The owner answers at (\S+)\. /.exec(waits.message)![1]!.replace('/agents/', '/agents/api/');
      const {approval} = await json((await door.handle(new Request(url, {headers})))!);
      assert.match(JSON.stringify(approval.summary), about);
      const done = await json((await door.handle(new Request(url + '/approve', {method: 'POST', headers, body: JSON.stringify({revision: approval.revision, summary_sha256: approval.summary_sha256})})))!);
      assert.equal(done.approval.state, 'executed', JSON.stringify(done));
    };
    const waits = (call: Promise<unknown>) => call.then(() => assert.fail('the rules ask first'), (error: Error) => error);
    // Rules that ask for everything ask for a look too. One yes to it lasts until the command has ended well.
    await adopt(held);
    const look = async (path: string) => json(await (await agent())(path));
    await approve(await waits(look('settings')), /./);
    assert.deepEqual((await look('settings')).operators.map((seller: {id: string}) => seller.id), (await look('imports/owners')).owners.map((seller: {id: string}) => seller.id));
    const plan = async (account = source.account) => json(await (await agent())('imports/dry-run', 'POST', {...source, account}));
    await approve(await waits(plan()));
    const run = await agent(), review = await json(await run('imports/dry-run', 'POST', source)), confirm = {fingerprint: review.fingerprint, confirmed: true};
    // What an earlier import brought is told once, in the answer to the dry run, and not kept with the review.
    const {next_offset: _next, _notice, secondLoading, ...same} = review, {job, undo: _undo, ...saved} = await json(await ask(`imports/${review.id}`));
    assert.deepEqual(secondLoading, {changed: [], gone: [], stopped: [], stoppedIds: []}, 'nothing came in before');
    assert.deepEqual(same, saved, 'the person’s own session reads the same review'); assert.equal(job, null); assert.equal(review.rows.length, 250);
    const step = async () => json(await (await agent())(`imports/${review.id}/apply`, 'POST', confirm));
    await approve(await waits(applyReview(run, review)), new RegExp(review.id));
    await approve(await waits(applyReview(await agent(), review)), /New people who may not be emailed: 250/);
    // The owner says yes to deals with their worth in front of them.
    const stage = createId(), dealColumns = ['id', 'title', 'stage', 'amount'];
    await workspace.ensurePipelineStage({id: stage, name: 'Priced', position: 90});
    const priced = await json(await ask('imports/dry-run', 'POST', {...source, account: 'Priced deals', stages: {Lead: stage}, files: [{kind: 'deal', name: 'deals.csv',
      csv: dealColumns.join(',') + '\n1,Foyer,Lead,1500.50\n2,Attic,Lead,20', mapping: defaultMapping('csv', 'deal', dealColumns)}]}));
    await approve(await waits(applyReview(await agent(), priced)), new RegExp(priced.id));
    await approve(await waits(applyReview(await agent(), priced)), /open deals: 2, worth 1520\.50 USD/);
    await finish({request: ask}, priced, 'undo');
    await adopt(autonomousPolicy());
    const checkpoint = async () => (await json(await ask(`imports/${review.id}`))).job.checkpoint as number;
    const begun = await checkpoint();
    assert.ok(begun > 1 && begun < 251, 'one yes brought one part in');

    // In the middle of this import: paused, the person removed, then stopped inside the write itself.
    const refusedNow = async (words: RegExp) => {await assert.rejects(step(), words); assert.equal(await checkpoint(), begun);};
    await adopt(autonomousPolicy(), {paused: true});
    await refusedNow(/paused/i);
    await adopt(autonomousPolicy());
    const person = (await db.prepare('SELECT id FROM operators WHERE setup_owner=1').first<string>('id'))!;
    await db.prepare("UPDATE access_memberships SET status='removed' WHERE operator_id=?").bind(person).run();
    const gone = await waits(step());
    await db.prepare("UPDATE access_memberships SET status='active' WHERE operator_id=?").bind(person).run();
    assert.ok(gone.message.length > 10); assert.equal(await checkpoint(), begun);
    const during = (before: string, after: string) => {
      const racing = new Proxy(db, {get(target, key) {
        if (key === 'batch') return async (statements: D1PreparedStatement[]) => {await db.prepare(before).run(); return target.batch(statements);};
        const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value;
      }});
      const repository = new ImportRepository(racing, {operatorId: person, agent: {id: 'stop-agent', consent: 'stop-consent'}});
      return assert.rejects(repository.apply(review.id, review.fingerprint)).finally(() => db.prepare(after).run()).then(async () => assert.equal(await checkpoint(), begun, before));
    };
    await during("UPDATE agent_door_agents SET revoked=1 WHERE id='stop-agent'", "UPDATE agent_door_agents SET revoked=0 WHERE id='stop-agent'");
    await during('UPDATE agent_door_state SET local_paused=1', 'UPDATE agent_door_state SET local_paused=0');
    await during("UPDATE operators SET status='removed' WHERE setup_owner=1", "UPDATE operators SET status='active' WHERE setup_owner=1");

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
      ['imports/pipedrive/pulls/p/advance', {}], ['imports/pipedrive/pulls/p/preview', {}], ['switch-on/logs', {name: 'Log', csv}], ['capture/imports', {}]] as const) await closed(await ask(path, 'POST', body));
    const form = await app().request(origin + '/api/v1/capture/imports', {method: 'POST', headers: {Cookie: cookie, Origin: origin, Accept: 'text/html'}, body: new FormData()});
    assert.equal(form.status, 303); assert.match(new URL(form.headers.get('Location')!, origin).searchParams.get('error')!, words, 'a mail or calendar file sent without scripts reads the same words');
    const unlinked = await app(undefined, false).request(origin + '/api/v1/imports/dry-run', {method: 'POST', headers, body: JSON.stringify({...source, account: 'Unlinked file'})});
    assert.ok(unlinked.ok, 'an Orbit deployed without a link keeps its own rule');
    await refusedNow(words); await assert.rejects(plan('Late file'), words);
    await assert.rejects(applyReview(ask, review), words, 'the command shows the same words to a session');
    const call = async (name: string, args: object) => (await json(await send(origin + '/mcp', {method: 'POST', headers: {Authorization: 'Bearer ' + await keyFor(scope), 'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2026-07-28', 'MCP-Method': 'tools/call', 'MCP-Name': name}, body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: {name, arguments: {...args, idempotency_key: crypto.randomUUID()}, _meta: {'io.modelcontextprotocol/protocolVersion': '2026-07-28'}}})}))).result;
    for (const [name, args] of [['orbit.prospects.add', {source: {name: 'Export', asOf: '2026-01-01T00:00:00Z'}, leads: [{person: {name: 'Late', email: 'late@import.example.test'}, fit: {value: 'unknown'}}]}],
      ['orbit.switch_on.load_sends', {name: 'Log', csv: 'to\nlate@import.example.test'}]] as const) assert.equal((await call(name, args))._meta['com.runeditrun/error']?.code, 'imports_closed', name);
    assert.equal((await json(await (await agent())(`imports/${review.id}`))).job.checkpoint, begun, 'progress stays readable');
    await json(await ask('imports')); await json(await ask('imports/owners'));
    await json(await ask('imports/hubspot/disconnect', 'POST', {})); await json(await ask('imports/pipedrive/connection', 'DELETE'));
    // The undo works while imports are off. Its first step is the decision, and the steps after it carry it out.
    const classes = [];
    for (let state = ''; state !== 'rolled_back';) {
      const undone = await call('orbit.imports.undo', {id: review.id});
      classes.push(undone._meta['com.runeditrun/decision'].classes[0].class); state = undone.structuredContent.job.state;
      assert.ok(classes.length < 9);
    }
    assert.equal(classes[0], 'destructive'); assert.ok(classes.slice(1).every(item => item === 'standard')); assert.equal(await here(), 0);

    await turnImports(db, true);
    assert.equal(await enabled(), true);
    await closed(await ask('imports/dry-run', 'POST', source, 'off'), /^RER_IMPORT_DOOR=off is set where Orbit is deployed/);
    // A session import runs as before, and the key and the session take turns on one import of the same person.
    const again = await json(await ask('imports/dry-run', 'POST', source));
    await json(await ask(`imports/${again.id}/apply`, 'POST', {fingerprint: again.fingerprint, confirmed: true}));
    assert.equal((await applyReview(await agent(), {id: again.id, fingerprint: again.fingerprint})).state, 'completed');
    assert.equal(await here(), 250);
    assert.deepEqual(await undoCsvMove(await agent(), again), {state: 'undone', takenBack: (await json(await ask(`imports/${again.id}`))).undo.dispositions.length, kept: []});
    const fresh = await plan();
    assert.notEqual(fresh.id, review.id, 'the same files planned again are a new review, not the one taken back');
    await finish(session, fresh);
    // A part never begun goes out at once, and the one before it waits for a yes. The same command then goes on with that one.
    let left = [fresh, await plan('Late part')].map(({id, fingerprint}, batch) => ({batch, id, fingerprint, completed: !batch}));
    const back = async () => undoMove(await agent(), left, () => {}, async rest => {left = rest;});
    await adopt({...held, rules: [...held.rules, {id: 'standard', class: 'standard', do: 'autonomous'}]} as Policy);
    await approve(await waits(back()));
    assert.deepEqual(await back(), []); assert.deepEqual(left, []);
    await adopt(autonomousPolicy());
    const last = await plan('Last file');
    await finish(session, last);
    // Somebody this file holds back also says it themselves. That stays when the file is taken back.
    const said = 'switch-0@import.example.test', refused = suppressionPredicate(await suppressionHashes(db, said));
    assert.equal((await call('orbit.contacts.record_refusal', {email: said, source: 'Phone'})).structuredContent.refused, true);
    await finish(session, last, 'undo');
    assert.equal(await db.prepare(`SELECT ${refused} AS held`).first('held'), 1, 'a person who said “do not write” is still refused after the undo');
    assert.equal(await here(), 0);
    const over = await call('orbit.imports.apply', {id: last.id, fingerprint: last.fingerprint});
    assert.equal(over._meta['com.runeditrun/error']?.code, 'import_stopped', 'an import that was taken back does not say that it is in Orbit');
  } finally { await rm(folder, {recursive: true, force: true}); }
}
