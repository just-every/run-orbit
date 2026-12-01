import assert from 'node:assert/strict';
import { createId } from '../../src/core/shared/ids';
import { DealAttachmentsRepository, type DealAttachment } from '../../src/core/features/records/attachments';
import { createApp } from './app';
import { createDependencies } from './dependencies';

export async function dealAttachmentsProof(db: D1Database, bucket: R2Bucket, actor: string, stageId: string) {
  const { auth } = createDependencies(db);
  const session = await auth.createSession(actor);
  let failDeletion = false;
  const storage = new Proxy(bucket, {
    get(target, key) {
      if (key === 'delete') return async (keys: string | string[]) => {
        if (failDeletion) throw new Error('Simulated R2 delete outage');
        await target.delete(keys);
      };
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const app = createApp({ database: db, attachments: storage, assets: { fetch: async () => new Response(null, { status: 404 }) } });
  const origin = 'https://orbit.test';
  const withoutStorage = createApp({ database: db, assets: { fetch: async () => new Response(null, { status: 404 }) } });
  const request = (path: string, init: RequestInit = {}, token: string | null = session.token, runtime = app) => runtime.request(origin + '/api/v1/records' + path, {
    ...init, headers: { origin, ...(token ? { Cookie: '__Host-orbit_session=' + token } : {}), ...init.headers },
  });
  async function json<T>(response: Response, status: number): Promise<T> {
    assert.equal(response.status, status, await response.clone().text());
    return response.json() as Promise<T>;
  }
  const post = (path: string, body: unknown) => request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const remove = (path: string, token?: string | null) => request(path, { method: 'DELETE' }, token);
  const newDeal = async (title: string) => {
    const company = await json<{ id: string }>(await post('/company', { name: title + ' company' }), 201);
    return json<{ id: string }>(await post('/opportunity', { title, company_id: company.id, stage_id: stageId, value_cents: 0 }), 201);
  };
  const deal = await newDeal('Deal with files'), other = await newDeal('Unrelated deal');
  const record = '/opportunity/' + deal.id, filesPath = record + '/files';
  const occurredAt = new Date(Date.now() - 1000).toISOString();
  const call = await json<{ id: string }>(await post(record + '/entries', { kind: 'call', text: 'Reviewed terms', durationMinutes: 10, occurredAt }), 200);
  const unrelated = await json<{ id: string }>(await post('/opportunity/' + other.id + '/entries', { kind: 'call', text: 'Other call', durationMinutes: 1, occurredAt }), 200);
  function upload(name: string, body: Uint8Array<ArrayBuffer>, options: { size?: number; call?: string; path?: string } = {}) {
    const query = new URLSearchParams({ name, size: String(options.size ?? body.byteLength) });
    if (options.call) query.set('call', options.call);
    return request((options.path ?? filesPath) + '?' + query, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body });
  }

  const encode = (value: string) => new TextEncoder().encode(value);
  const first = encode('%PDF-1.7\n%Original terms\n%%EOF');
  const second = new Uint8Array(9 * 1024 * 1024).fill(255);
  second.set(encode('%PDF-1.7\n%Revised terms\n'));
  const callFile = encode('Reviewed renewal terms.');
  const original = await json<{ id: string }>(await upload('Terms é.pdf', first), 201);
  const callUpload = await json<{ id: string }>(await upload('Summary.txt', callFile, { call: call.id }), 201);
  const revised = await json<{ id: string }>(await upload('Terms é.pdf', second), 201);
  assert.notEqual(original.id, revised.id);

  const { files } = await json<{ files: DealAttachment[] }>(await request(filesPath), 200);
  assert.equal(files.length, 3);
  for (const [saved, name, bytes, type, target] of [
    [original, 'Terms é.pdf', first, 'application/pdf', null],
    [revised, 'Terms é.pdf', second, 'application/pdf', null],
    [callUpload, 'Summary.txt', callFile, 'text/plain', { id: call.id, occurredAt }],
  ] as const) {
    const file = files.find(file => file.id === saved.id);
    assert.ok(file?.uploadedAt && Number.isFinite(Date.parse(file.uploadedAt)));
    assert.deepEqual({ ...file, uploadedAt: undefined }, {
      id: saved.id, name, type, size: bytes.byteLength, call: target, uploader: 'Records operator', uploadedAt: undefined,
    });
    const response = await request(filesPath + '/' + saved.id);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), type);
    assert.equal(response.headers.get('Content-Disposition'), "attachment; filename*=UTF-8''" + encodeURIComponent(name));
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
  }

  assert.equal((await request('/opportunity/' + other.id + '/files/' + revised.id)).status, 404);
  assert.equal((await request(filesPath + '/' + revised.id, {}, null)).status, 401);
  const seller = createId();
  await auth.ensureOperator({ id: seller, email: `${seller}@attachments.test`, displayName: 'Restricted seller' });
  const sellerSession = await auth.createSession(seller);
  assert.equal((await request(filesPath + '/' + revised.id, {}, sellerSession.token)).status, 200);
  await db.prepare("UPDATE access_memberships SET role='seller' WHERE operator_id=?").bind(seller).run();
  assert.equal((await request(filesPath + '/' + revised.id, {}, sellerSession.token)).status, 403);
  assert.equal((await remove(filesPath + '/' + revised.id, sellerSession.token)).status, 403);
  assert.equal((await remove(record + '/entries/' + call.id, sellerSession.token)).status, 403);
  await db.prepare("UPDATE sessions SET revoked_at=? WHERE id=?").bind(new Date().toISOString(), sellerSession.id).run();
  assert.equal((await request(filesPath + '/' + revised.id, {}, sellerSession.token)).status, 401);

  const collab = createId();
  await db.prepare('INSERT INTO access_collaborators VALUES(?,?)').bind(collab, occurredAt).run();
  await auth.ensureOperator({ id: collab, email: `${collab}@attachments.test`, displayName: 'Collaborator' });
  const collaborator = await auth.createSession(collab);
  assert.equal((await request(filesPath + '/' + revised.id, {}, collaborator.token)).status, 403);
  assert.equal((await request(filesPath, {}, collaborator.token)).status, 403);
  assert.equal((await remove(filesPath + '/' + revised.id + '/all', collaborator.token)).status, 403);

  const rejectedType = await json<{ error: string }>(await upload('program.exe', encode('MZ')), 400);
  assert.match(rejectedType.error, /type/i);
  assert.match((await json<{ error: string }>(await upload('program.pdf', encode('MZ')), 400)).error, /type/i);
  assert.match((await json<{ error: string }>(await upload('too-big.pdf', first, { size: 150_000_000 }), 413)).error, /100 MB/);
  assert.equal((await upload('wrong-deal.txt', callFile, { call: unrelated.id })).status, 404);
  const providerCall = await json<{ id: string }>(await post(record + '/entries', {
    kind: 'call', text: 'Provider receipt fixture', durationMinutes: 1, occurredAt,
  }), 200);
  await db.prepare("UPDATE timeline_entries SET source='twilio' WHERE id=?").bind(providerCall.id).run();
  assert.equal((await upload('provider.txt', callFile, { call: providerCall.id })).status, 404);
  assert.equal((await remove(record + '/entries/' + providerCall.id)).status, 409);
  assert.equal((await upload('interrupted.pdf', second, { size: second.byteLength + 1 })).status, 400);
  const prefix = `workspaces/workspace/deals/${deal.id}/`;
  const stored = await bucket.list({ prefix });
  assert.equal(stored.objects.length, 3, 'only completed, allowed files reached R2');
  assert.equal(await db.prepare("SELECT count(*) AS n FROM audit_entries WHERE action='file.downloaded' AND entity_id=?").bind(deal.id).first('n'), 4);

  const otherFiles = '/opportunity/' + other.id + '/files';
  const sameNameOnCall = await json<{ id: string }>(await upload('Terms é.pdf', first, { call: call.id }), 201);
  const sameNameOnOther = await json<{ id: string }>(await upload('Terms é.pdf', first, { path: otherFiles }), 201);
  const sameNameOnUnrelatedCall = await json<{ id: string }>(await upload('Summary.txt', callFile, { path: otherFiles, call: unrelated.id }), 201);
  const callRevision = await json<{ id: string }>(await upload('Summary.txt', encode('Revised call summary.'), { call: call.id }), 201);
  const secondDealVersion = await json<{ id: string }>(await upload('Terms é.pdf', first), 201);
  assert.equal((await remove(otherFiles + '/' + revised.id + '/all')).status, 404);
  assert.equal((await remove(filesPath + '/' + revised.id, null)).status, 401);
  assert.equal((await remove(filesPath + '/bad-id')).status, 400);

  async function assertGone(id: string) {
    assert.equal((await request(filesPath + '/' + id)).status, 404, 'old download URL fails');
    assert.equal(await bucket.head(prefix + id), null, 'R2 no longer holds the object');
  }
  async function assertAvailable(path: string, bytes: Uint8Array<ArrayBuffer>) {
    const response = await request(path);
    assert.equal(response.status, 200);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
  }

  const started = Date.now();
  const attempts = await Promise.all([remove(filesPath + '/' + revised.id), remove(filesPath + '/' + revised.id)]);
  assert.deepEqual(attempts.map(response => response.status).sort(), [200, 404]);
  await assertGone(revised.id);
  await assertAvailable(filesPath + '/' + original.id, first);

  await json(await remove(filesPath + '/' + original.id + '/all'), 200);
  await assertGone(original.id);
  await assertGone(secondDealVersion.id);
  await assertAvailable(filesPath + '/' + sameNameOnCall.id, first);
  await assertAvailable(otherFiles + '/' + sameNameOnOther.id, first);

  const survivor = await json<{ id: string }>(await upload('Deal only.txt', callFile), 201);
  const reclassify = await request(record + '/entries/' + call.id, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'note', text: 'Reviewed terms', occurredAt }),
  });
  assert.equal(reclassify.status, 409);
  await assertAvailable(filesPath + '/' + callUpload.id, callFile);
  assert.deepEqual(await json(await remove(record + '/entries/' + call.id), 200), { id: call.id, fileCleanupPending: false });
  for (const { id } of [callUpload, callRevision, sameNameOnCall]) await assertGone(id);
  await assertAvailable(filesPath + '/' + survivor.id, callFile);
  await assertAvailable(otherFiles + '/' + sameNameOnUnrelatedCall.id, callFile);
  const remaining = await json<{ files: DealAttachment[] }>(await request(filesPath), 200);
  assert.deepEqual(remaining.files.map(file => file.id), [survivor.id]);

  const detail = await json<{ timeline: { kind: string; actor_id: string; occurred_at: string; payload_json: string }[] }>(await request(record), 200);
  const deleted = detail.timeline.filter(entry => entry.kind === 'file.deleted');
  for (const entry of deleted) {
    assert.equal(entry.actor_id, actor);
    assert.ok(Date.parse(entry.occurred_at) >= started && Date.parse(entry.occurred_at) <= Date.now());
  }
  assert.deepEqual(deleted.map(entry => JSON.parse(entry.payload_json)).sort((a, b) => a.scope.localeCompare(b.scope) || a.name.localeCompare(b.name)), [
    { name: 'Summary.txt', callId: call.id, scope: 'call', versions: 2 },
    { name: 'Terms é.pdf', callId: call.id, scope: 'call', versions: 1 },
    { name: 'Terms é.pdf', callId: null, scope: 'file', versions: 2 },
    { name: 'Terms é.pdf', callId: null, scope: 'version', versions: 1 },
  ]);
  assert.equal(await db.prepare("SELECT count(*) FROM audit_entries WHERE action='file.deleted' AND entity_id=? AND actor_id=?")
    .bind(deal.id, actor).first('count(*)'), 4);

  const retry = await json<{ id: string }>(await upload('Retry.txt', callFile), 201);
  failDeletion = true;
  const pending = await json(await remove(filesPath + '/' + retry.id), 202);
  assert.deepEqual(pending, { id: retry.id, fileCleanupPending: true });
  assert.ok(await bucket.head(prefix + retry.id), 'the simulated outage interrupted physical removal');
  assert.equal((await request(filesPath + '/' + retry.id)).status, 404, 'accepted deletion withdraws the link during an outage');
  const replacement = await json<{ id: string }>(await upload('Retry.txt', callFile), 201);
  assert.equal((await remove(filesPath + '/' + retry.id + '/all')).status, 404, 'a withdrawn version cannot erase a replacement');
  const delayedCall = await json<{ id: string }>(await post(record + '/entries', { kind: 'call', text: 'Next call', durationMinutes: 5, occurredAt }), 200);
  const delayed = await json<{ id: string }>(await upload('Delayed call.txt', callFile, { call: delayedCall.id }), 201);
  assert.deepEqual(await json(await request(record + '/entries/' + delayedCall.id, { method: 'DELETE' }, session.token, withoutStorage), 200),
    { id: delayedCall.id, fileCleanupPending: true });
  assert.equal((await request(filesPath + '/' + delayed.id)).status, 404);
  assert.ok(await bucket.head(prefix + delayed.id), 'the missing binding left a durable cleanup job');
  failDeletion = false;
  const cleanup = new DealAttachmentsRepository(db, bucket);
  await cleanup.retryCleanup();
  await assertGone(retry.id);
  await assertGone(delayed.id);
  await assertAvailable(filesPath + '/' + replacement.id, callFile);
  assert.equal(await db.prepare("SELECT count(*) FROM audit_entries WHERE action='file.deleted' AND entity_id=? AND actor_id=?")
    .bind(deal.id, actor).first('count(*)'), 6, 'cleanup retries retain one attributed event per deletion');

  const contact = await json<{ id: string }>(await post('/contact', { name: 'Call participant', email: 'call-attachment-erase@attachments.test' }), 201);
  const erasedCall = await json<{ id: string }>(await post(record + '/entries', {
    kind: 'call', text: 'Contact erasure removes this call', durationMinutes: 5, occurredAt, contactIds: [contact.id],
  }), 200);
  const erased = await json<{ id: string }>(await upload('Private customer file.txt', callFile, { call: erasedCall.id }), 201);
  const eraseRecord = (target: string) => request(target, {
    method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirmed: true }),
  });
  await json(await eraseRecord('/contact/' + contact.id), 200);
  await cleanup.retryCleanup();
  await assertGone(erased.id);
  const afterErasure = await json<unknown>(await request(record), 200);
  assert.ok(!JSON.stringify(afterErasure).includes('Private customer file.txt'), 'privacy cleanup does not reintroduce an erased filename');

  await json(await eraseRecord(record), 200);
  await cleanup.retryCleanup();
  assert.equal((await bucket.list({ prefix })).objects.length, 0, 'erasing the deal clears its remaining files');
  await assertAvailable(otherFiles + '/' + sameNameOnOther.id, first);
  await assertAvailable(otherFiles + '/' + sameNameOnUnrelatedCall.id, callFile);
}
