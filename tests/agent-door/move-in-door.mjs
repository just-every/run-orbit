// The agent's side of the move-in week: calls through the door, and what it can count from them.
import assert from 'node:assert/strict';

export function agent(worker) {
  const refusals = [], tally = {};
  async function call(tool, args, scope) {
    const body = await (await worker.sendCall('orbit.' + tool, args, scope)).json();
    tally[tool] = (tally[tool] ?? 0) + 1;
    if (body.error || body.result?.isError) {
      const refused = body.result?.content?.[0]?.text ?? body.error.message;
      refusals.push({tool, refused});
      return {refused};
    }
    return body.result.structuredContent;
  }
  async function act(tool, args, scope) {
    const answer = await call(tool, args, scope);
    assert.ok(!answer.refused, tool + ': ' + answer.refused);
    return answer;
  }
  const attempt = (tool, args, scope) => call(tool, {...args, idempotency_key: crypto.randomUUID()}, scope);
  const write = (tool, args, scope) => act(tool, {...args, idempotency_key: crypto.randomUUID()}, scope);
  async function all(kind) {
    const items = [];
    for (let cursor; ;) {
      const page = await act('records.list', {kind, limit: 100, ...(cursor ? {cursor} : {})}, 'records:read');
      items.push(...page.items);
      if (!(cursor = page.nextCursor)) return items;
    }
  }
  async function tasks(args = {}) {
    const items = [];
    for (let offset = 0; offset !== null;) {
      const page = await act('tasks.list', {...args, offset}, 'records:read');
      items.push(...page.tasks);
      offset = page.next_offset;
    }
    return items;
  }
  const finish = (task, status = 'completed') => write('tasks.update', {id: task.id, status, expected_revision: task.revision}, 'records:write');
  return {act, attempt, write, all, tasks, finish, refusals, tally};
}

/** Everything a careful agent could do to write a first email to someone on an open deal. */
export async function firstEmail({act, attempt, write}, deal, contactId, sponsor, text) {
  const id = deal.ref.id, claim = {kind: 'external', url: 'https://hotel.example.test/contacto', version: '1', observedAt: new Date().toISOString(), basis: 'observed'};
  if (deal.fields.owner_id !== sponsor) {
    const {ref} = await act('records.read', {kind: 'opportunity', id}, 'records:read');
    await write('records.update', {kind: 'opportunity', id, fields: {owner_id: sponsor}, expected_revision: ref.revision}, 'records:write');
  }
  let chosen = await attempt('prospects.select', {companyId: deal.fields.company_id, contactId, opportunityId: id, expectedRevision: 0}, 'prospects:write'), evidence;
  for (const dimension of ['fit', 'email_eligibility']) {
    if (chosen.refused) return chosen;
    chosen = await attempt('prospects.record_claim', {companyId: deal.fields.company_id, expectedRevision: chosen.revision, dimension, value: dimension === 'fit' ? 'fit' : 'supports', source: claim,
      expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString()}, 'prospects:write');
    evidence = chosen.claimId;
  }
  if (chosen.refused) return chosen;
  const draft = await attempt('drafts.create', {kind: 'opportunity', id, contact_id: contactId, ...text}, 'drafts:write');
  if (draft.refused) return draft;
  const saved = await act('drafts.read', {id: draft.id}, 'drafts:read');
  return attempt('prospects.contact', {id: draft.id, revision: saved.draft.revision, evidence_id: evidence}, 'outreach:send');
}

/** The firm's old form, rebuilt and published by the agent under company policy. */
export async function openForm({act, write}, title) {
  const form = await write('forms.create', {form: {title, fields: [{id: 'name', label: 'Nombre', required: true}, {id: 'email', label: 'Correo', required: true}, {id: 'message', label: 'Mensaje', required: true}], consentWording: null, createOpportunity: true},
    landing: {title, heading: title, paragraphs: ['Cuéntenos qué necesita su hotel.']}}, 'forms:write');
  const capture = {maxRecords: null, expiresAt: null};
  const page = await write('forms.compile', {formId: form.id, revision: form.revision, reviewedHash: form.hash, slug: 'solicitar-visita', ...capture}, 'forms:write');
  const seen = await act('forms.inspect', {operationId: page.operationId}, 'forms:read');
  await write('forms.publish', {operationId: page.operationId, authorityId: seen.authorityId, state: seen.state, artifactHash: seen.hash, formRevision: seen.formRevision, capture}, 'forms:publish');
  return {id: form.id, operationId: page.operationId, revision: seen.formRevision, path: '/api/public/forms/solicitar-visita'};
}
/** The customer's part: fill in the page and send it. */
export async function enquire(worker, form, values) {
  const idempotencyKey = crypto.randomUUID(), challenge = await worker.request(form.path + '/challenge', {idempotencyKey});
  assert.equal(challenge.status, 200);
  const {token} = await challenge.json();
  await new Promise(done => setTimeout(done, 2100));
  const sent = await worker.request(form.path, {operationId: form.operationId, revision: form.revision, idempotencyKey, values, consent: false, fillToken: token});
  assert.equal(sent.status, 200, await sent.text());
}
