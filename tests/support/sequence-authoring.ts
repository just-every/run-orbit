import assert from 'node:assert/strict';
import type { SequenceDetail, SequenceInput, SequenceSummary } from '../../src/core/features/sequences/model';
import { createApp } from './app';

export async function proveSequenceAuthoring(db: D1Database, ownerToken: string, sellerToken: string, collaboratorToken: string) {
  const background: Promise<unknown>[] = [];
  let sends = 0;
  const start = () => createApp({
    database: db,
    assets: { fetch: async () => new Response(null, { status: 404 }) },
    hosted: true,
    outboundMail: { send: async () => { sends++; return { providerMessageId: null }; } },
  });
  let app = start();
  const request = (token: string, path = '', method = 'GET', data?: unknown) => app.request(
    'https://orbit.test/api/v1/sequences' + path,
    {
      method,
      headers: { Cookie: `__Host-orbit_session=${token}`, Origin: 'https://orbit.test', 'Content-Type': 'application/json' },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    },
    undefined,
    { waitUntil(promise: Promise<unknown>) { background.push(promise); }, passThroughOnException() {} } as ExecutionContext,
  );
  async function success<T>(response: Response, status = 200) {
    assert.equal(response.status, status, await response.clone().text());
    return response.json() as Promise<T>;
  }
  const inventory = async () => (await db.batch([
    'drafts', 'outbound_messages', 'record_mail_drafts', 'record_mail_outbound_messages',
    'call_dial_attempts', 'sales_tasks', 'follow_up_work', 'workflow_runs',
  ].map(table => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`)))).map(table => table.results);

  const before = await inventory();
  const input: SequenceInput = {
    name: 'Discovery follow-up',
    visibility: 'private',
    steps: [
      { kind: 'email', delayBusinessDays: 0, subject: 'Next steps', body: 'Thanks for the call.' },
      { kind: 'wait', delayBusinessDays: 2 },
      { kind: 'call', delayBusinessDays: 1, instructions: 'Ask who should join.' },
      { kind: 'meeting', delayBusinessDays: 3, instructions: 'Review the rollout plan.' },
      { kind: 'linkedin', delayBusinessDays: 0, instructions: 'Send an individual follow-up.' },
    ],
  };
  assert.equal((await request('')).status, 401);
  assert.equal((await request(collaboratorToken, '', 'POST', input)).status, 403);
  assert.equal((await request(sellerToken, '', 'POST', { ...input, steps: [{ kind: 'wait', delayBusinessDays: -1 }] })).status, 400);
  const saved = await success<SequenceDetail>(await request(sellerToken, '', 'POST', input), 201);
  const path = '/' + saved.current.id;
  assert.deepEqual(saved.current.steps, input.steps);
  assert.equal((await request(ownerToken, path)).status, 404);
  assert.ok(!(await success<{ sequences: SequenceSummary[] }>(await request(ownerToken))).sequences.some(row => row.id === saved.current.id));

  const shared = { ...input, visibility: 'workspace', revision: 1, steps: [
    input.steps[0], input.steps[1], input.steps[4], input.steps[2], input.steps[3],
  ] };
  const conflicts = await Promise.all([
    request(sellerToken, path, 'PUT', shared),
    request(sellerToken, path, 'PUT', shared),
  ]);
  assert.deepEqual(conflicts.map(response => response.status).sort(), [200, 409]);
  app = start();
  const reloaded = await success<SequenceDetail>(await request(sellerToken, path));
  assert.deepEqual(reloaded.current.steps, shared.steps);
  assert.deepEqual(reloaded.revisions, [2, 1]);
  assert.deepEqual((await success<SequenceDetail>(await request(ownerToken, path))).revisions, [2]);
  assert.equal((await request(ownerToken, path + '/revisions/1')).status, 404);
  assert.equal((await request(collaboratorToken, path)).status, 403);
  assert.equal((await request(ownerToken, path, 'PUT', { ...shared, revision: 2 })).status, 403);
  assert.equal((await request(ownerToken, path + '/copy', 'POST', { revision: 1 })).status, 409);

  const copy = await success<SequenceDetail>(await request(ownerToken, path + '/copy', 'POST', { revision: 2 }), 201);
  assert.notEqual(copy.current.id, saved.current.id);
  assert.equal(copy.current.visibility, 'private');
  assert.deepEqual(copy.current.steps, shared.steps);
  await success(await request(ownerToken, '/' + copy.current.id, 'PUT', {
    ...input, name: 'My follow-up', steps: [{ kind: 'wait', delayBusinessDays: 5 }], revision: 1,
  }));
  assert.deepEqual(await success(await request(sellerToken, path)), reloaded);
  assert.equal((await request(sellerToken, '/' + copy.current.id)).status, 404);

  await success(await request(sellerToken, path, 'PUT', { ...input, revision: 2 }));
  assert.equal((await request(ownerToken, path + '/revisions/2')).status, 404);
  assert.equal((await request(ownerToken, path + '/copy', 'POST', { revision: 3 })).status, 404);
  assert.deepEqual(await inventory(), before, 'Sequence authoring leaves outbound work and task tables untouched');
  assert.equal(background.length, 0, 'Opening revisions does not start request timers');
  assert.equal(sends, 0);
}
