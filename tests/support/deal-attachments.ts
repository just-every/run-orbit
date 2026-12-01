import assert from 'node:assert/strict';
import { createId } from '../../src/core/shared/ids';
import type { DealAttachment } from '../../src/core/features/records/attachments';
import { createApp } from './app';
import { createDependencies } from './dependencies';

export async function dealAttachmentsProof(db: D1Database, bucket: R2Bucket, actor: string, stageId: string) {
  const { auth } = createDependencies(db);
  const session = await auth.createSession(actor);
  const app = createApp({ database: db, attachments: bucket, assets: { fetch: async () => new Response(null, { status: 404 }) } });
  const origin = 'https://orbit.test';
  const request = (path: string, init: RequestInit = {}, token: string | null = session.token) => app.request(origin + '/api/v1/records' + path, {
    ...init, headers: { origin, ...(token ? { Cookie: '__Host-orbit_session=' + token } : {}), ...init.headers },
  });
  async function json<T>(response: Response, status: number): Promise<T> {
    assert.equal(response.status, status, await response.clone().text());
    return response.json() as Promise<T>;
  }
  const post = (path: string, body: unknown) => request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const newCompany = async (name: string) => json<{ id: string }>(await post('/company', { name }), 201);
  const newDeal = async (title: string, company_id: string) =>
    json<{ id: string }>(await post('/opportunity', { title, stage_id: stageId, value_cents: 0, company_id }), 201);
  const customer = await newCompany('File versions customer'), unrelatedCustomer = await newCompany('Unrelated file customer');
  const deal = await newDeal('Deal with files', customer.id), other = await newDeal('Unrelated deal', unrelatedCustomer.id);
  const record = '/opportunity/' + deal.id, filesPath = record + '/files';
  const occurredAt = new Date(Date.now() - 1000).toISOString();
  const call = await json<{ id: string }>(await post(record + '/entries', { kind: 'call', text: 'Reviewed terms', durationMinutes: 10, occurredAt }), 200);
  const unrelated = await json<{ id: string }>(await post('/opportunity/' + other.id + '/entries', { kind: 'call', text: 'Other call', durationMinutes: 1, occurredAt }), 200);
  function upload(name: string, body: Uint8Array<ArrayBuffer>, options: { size?: number; call?: string } = {}) {
    const query = new URLSearchParams({ name, size: String(options.size ?? body.byteLength) });
    if (options.call) query.set('call', options.call);
    return request(filesPath + '?' + query, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body });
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
  await db.prepare("UPDATE sessions SET revoked_at=? WHERE id=?").bind(new Date().toISOString(), sellerSession.id).run();
  assert.equal((await request(filesPath + '/' + revised.id, {}, sellerSession.token)).status, 401);

  const collab = createId();
  await db.prepare('INSERT INTO access_collaborators VALUES(?,?)').bind(collab, occurredAt).run();
  await auth.ensureOperator({ id: collab, email: `${collab}@attachments.test`, displayName: 'Collaborator' });
  const collaborator = await auth.createSession(collab);
  assert.equal((await request(filesPath + '/' + revised.id, {}, collaborator.token)).status, 403);
  assert.equal((await request(filesPath, {}, collaborator.token)).status, 403);

  const rejectedType = await json<{ error: string }>(await upload('program.exe', encode('MZ')), 400);
  assert.match(rejectedType.error, /type/i);
  assert.match((await json<{ error: string }>(await upload('program.pdf', encode('MZ')), 400)).error, /type/i);
  assert.match((await json<{ error: string }>(await upload('too-big.pdf', first, { size: 150_000_000 }), 413)).error, /100 MB/);
  assert.equal((await upload('wrong-deal.txt', callFile, { call: unrelated.id })).status, 404);
  assert.equal((await upload('interrupted.pdf', second, { size: second.byteLength + 1 })).status, 400);
  const stored = await bucket.list({ prefix: `workspaces/workspace/deals/${deal.id}/` });
  assert.equal(stored.objects.length, 3, 'only completed, allowed files reached R2');
  assert.equal(await db.prepare("SELECT count(*) AS n FROM audit_entries WHERE action='file.downloaded' AND entity_id=?").bind(deal.id).first('n'), 4);
  await json(await request(record + '/entries/' + call.id, { method: 'DELETE' }), 200);
  assert.equal((await request(filesPath + '/' + callUpload.id)).status, 404);
  const remaining = await json<{ files: DealAttachment[] }>(await request(filesPath), 200);
  assert.equal(remaining.files.length, 2);
  assert.equal(await bucket.head(`workspaces/workspace/deals/${deal.id}/${callUpload.id}`), null);
  assert.ok(await bucket.head(`workspaces/workspace/deals/${deal.id}/${original.id}`), 'call deletion keeps the deal file');
  await json(await request(record, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirmed: true }) }), 200);
  assert.equal((await request(filesPath + '/' + revised.id)).status, 404);
  assert.deepEqual((await bucket.list({ prefix: `workspaces/workspace/deals/${deal.id}/` })).objects, []);
}
