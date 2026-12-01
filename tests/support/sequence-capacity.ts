import assert from 'node:assert/strict';
import {createId} from '../../src/core/shared/ids';
import type {Approval, ApprovalInput, ApprovalSummary, Review, SequenceVersion} from '../../src/core/features/sequences/contracts';
import {createApp} from './app';
import {createDependencies} from './dependencies';

export async function approveAtCapacity(db: D1Database, actor: string, existing: string) {
  const contacts = Array.from({length: 100}, (_, index) => ({
    id: createId(), name: `Sequence contact ${index}`, email: `${createId()}@sequence.test`,
  }));
  const now = new Date().toISOString();
  await db.prepare(`
    INSERT INTO contacts(id,name,email,email_key,contactability,created_at,updated_at)
    SELECT json_extract(value,'$.id'),json_extract(value,'$.name'),json_extract(value,'$.email'),
      json_extract(value,'$.email'),'contactable',?1,?1 FROM json_each(?2)
  `).bind(now, JSON.stringify(contacts)).run();

  const {auth} = createDependencies(db);
  const {token} = await auth.createSession(actor);
  const app = createApp({database: db, assets: {fetch: async () => new Response(null, {status: 404})}});
  async function api<T>(path: string, status: number, data?: unknown, method = data ? 'POST' : 'GET') {
    const response = await app.request(`https://orbit.test/api/v1/sequences${path}`, {
      method,
      headers: {Cookie: `__Host-orbit_session=${token}`, Origin: 'https://orbit.test', 'Content-Type': 'application/json'},
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const result = await response.json() as T & {error?: string};
    assert.equal(response.status, status, result.error);
    return result;
  }

  const definition = {
    name: 'Quarterly check-in',
    steps: Array.from({length: 4}, (_, index) => ({
      subject: `Step ${index + 1} for {{contact.name}}`,
      body: 'Hello {{contact.name}}. ' + '語'.repeat(6000),
    })),
  };
  const firstVersion = await api<SequenceVersion>('', 201, definition);
  const input = {sequenceId: firstVersion.id, version: firstVersion.version, contactIds: contacts.map(contact => contact.id)};
  await api('/reviews', 400, {...input, contactIds: [...input.contactIds, existing]});
  const prior = await api<Review>('/reviews', 200, input);
  const approve = (review: Review, changes: Partial<ApprovalInput> = {}) => ({
    ...input, id: review.id, version: review.sequence.version, reviewHash: review.hash, edits: [], removed: [], ...changes,
  });
  const version = await api<SequenceVersion>(`/${firstVersion.id}`, 200, {...definition, version: firstVersion.version}, 'PUT');
  await api('/approvals', 409, approve(prior));
  const review = await api<Review>('/reviews', 200, {...input, version: version.version});
  assert.deepEqual(review.recipients.map(item => item.contactId), input.contactIds);
  assert.equal(review.excluded.length, 0);
  const saved = await api<ApprovalSummary>('/approvals', 201, approve(review));
  assert.deepEqual(await api('/approvals', 201, approve(review)), saved, 'Retries keep the original approval');
  await api('/approvals', 409, approve(review, {removed: [contacts[0]!.id]}));
  const read = await api<Approval>(`/approvals/${saved.id}`, 200);
  assert.equal(read.recipients.length, 100);
  assert.deepEqual(read.recipients[99]!.messages.map(({hash, ...message}) => {
    assert.match(hash, /^[0-9a-f]{64}$/);
    return message;
  }), review.recipients[99]!.messages);
  const duplicate = await api<Review>('/reviews', 200, {...input, version: version.version, contactIds: [contacts[0]!.id]});
  assert.equal(duplicate.excluded[0]?.reason, 'Already approved for this version');

  // A contact on a different approval can be erased without preserving its mailbox in approved copy.
  const erasure = await api<Review>('/reviews', 200, {...input, contactIds: [existing], version: version.version});
  assert.match(erasure.recipients[0]!.messages[0]!.subject, /Mail history contact/);
  const erasureApproval = await api<ApprovalSummary>('/approvals', 201, approve(erasure, {contactIds: [existing]}));
  return async () => {
    await api(`/approvals/${erasureApproval.id}`, 404);
    const preserved = await api<Approval>(`/approvals/${saved.id}`, 200);
    assert.equal(preserved.recipients.length, 100);
  };
}
