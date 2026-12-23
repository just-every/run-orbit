// The desk behind letters.mjs: an agent with nothing but the tools, invented customers with
// ordinary mail programs, and the few things only the owner can do.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nextMailDate} from '../support/return-mailbox.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {formsWorker} from '../support/forms-worker.ts';
import {autonomousPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {weekClock} from './week-clock.mjs';

// The company's own rule names customer sends, so the first emails here need no yes.
const open = autonomousPolicy(), policy = {...open, rules: [...open.rules, {id: 'sends', class: 'external', do: 'autonomous'}]};

const day = 86_400_000, key = () => crypto.randomUUID();
const monday = new Date(Math.ceil(Date.now() / day) * day + 3 * day);
while (monday.getUTCDay() !== 1) monday.setUTCDate(monday.getUTCDate() + 1);
const instant = (offset, hour) => new Date(monday.getTime() + offset * day + hour * 3_600_000).toISOString();
const answering = 'outreach:continue outreach:answer signals:read drafts:read';

export async function correspondent() {
  const clock = await weekClock(instant(-1, 9)), provider = mailTransportKeys(), sends = [];
  const worker = await formsWorker({sends, parseKey: provider.bindings.SENDGRID_PARSE_PUBLIC_KEY, timezone: 'UTC', config: clock.config});
  await worker.adopt(policy);

  /** One call through the door. A refusal comes back in the words the agent sees. */
  async function call(tool, args, scope) {
    const body = await (await worker.sendCall('orbit.' + tool, args, scope)).json();
    const {content, isError, structuredContent, _meta} = body.result ?? {};
    if (!body.error && !isError) return structuredContent;
    const text = content?.[0]?.text;
    return {refused: text?.startsWith('{') ? JSON.parse(text).message : text ?? body.error.message, code: _meta?.['com.runeditrun/error']?.code};
  }
  async function act(tool, args, scope) {
    const result = await call(tool, args, scope);
    assert.ok(!result.refused, tool + ': ' + result.refused);
    return result;
  }
  const change = (tool, args, scope) => call(tool, {...args, idempotency_key: key()}, scope);
  const tools = await worker.discover(answering), schema = name => tools.find(t => t.name === 'orbit.' + name).inputSchema;
  const optionalEvidence = [schema('prospects.continue').properties.evidence_id.type].flat().includes('null');
  const personalMail = schema('drafts.read').oneOf.some(form => form.required.join() === 'contact_id');

  const sent = p => sends.filter(wire => wire.personalizations[0].to[0].email === p.email);
  async function lead(name) {
    const email = name + '@' + name + '.example.test';
    const {results: [row]} = await act('prospects.add', {idempotency_key: key(), source: {name: 'Letters', asOf: new Date().toISOString()},
      leads: [{company: {name: 'Synthetic ' + name, domain: name + '.example.test'}, person: {name, email},
        fit: {value: 'fit', reason: 'Synthetic project'}, eligibility: {value: 'supports', basis: 'Test directory'}}]}, 'prospects:write');
    return {...row, email, thread: []};
  }
  async function draft(p, subject, body) {
    const saved = await change('drafts.create', {kind: 'opportunity', id: p.opportunityId, contact_id: p.contactId, subject, body,
      // Once it is won, the agent names the deal outright.
      ...(p.won ? {opportunity_id: p.opportunityId} : {})}, 'drafts:write');
    return saved.refused ? saved : (await act('drafts.read', {id: saved.id}, 'drafts:read')).draft;
  }
  const delivered = p => p.thread.push(...sent(p).slice(p.thread.filter(m => m.ours).length).map(wire => ({ours: true, id: wire.headers['Message-ID'], references: wire.headers.References ?? ''})));
  async function contact(p, subject = 'Workshop information', body = 'The workshop guide covers reporting.') {
    const saved = await draft(p, subject, body);
    if (saved.refused) return saved;
    const result = await change('prospects.contact', {id: saved.id, revision: saved.revision, evidence_id: p.firstEmailEvidenceId}, 'outreach:send');
    delivered(p);
    return result;
  }
  async function first(p) { assert.equal((await contact(p)).state, 'accepted'); }

  /** Everything the tools show of the correspondence, newest first. */
  async function read(p) {
    const pair = {opportunity_id: p.opportunityId, contact_id: p.contactId};
    const {signals} = await act('signals.list', {opportunity_id: p.opportunityId}, 'signals:read'), replies = [], messages = [];
    for (const s of signals.filter(s => s.type === 'email.replied').sort((a, b) => b.received_at.localeCompare(a.received_at))) {
      const {reply} = await act('signals.read', {id: s.id, reply_opportunity_id: p.opportunityId}, 'signals:read');
      replies.push([s.id, s.source_event_id, s.subject, reply?.body]);
    }
    // Their mail on the deal, then what names no deal.
    const views = [pair, ...(personalMail ? [{contact_id: p.contactId}] : [])], found = [];
    for (const view of views) for (const m of (await act('drafts.read', view, 'drafts:read')).messages) found.push({...m, view});
    for (const m of found.filter(m => ['accepted', 'delivered'].includes(m.state)).sort((a, b) => b.approved_at.localeCompare(a.approved_at))) {
      const {message} = await act('drafts.read', {...m.view, message_id: m.id}, 'drafts:read');
      messages.push([message.id, message.subject, message.body]);
    }
    return {replies, messages};
  }
  async function submit(p, subject, body, how, answers, before) {
    const {replies, messages} = await read(p), reply = answers ? replies[0] : null;
    if (answers && !reply) return {refused: 'The tools show no letter from this person.'};
    const saved = before ?? await draft(p, subject, body);
    if (saved.refused) return saved;
    const evidence = optionalEvidence ? null : p.firstEmailEvidenceId;
    const args = {id: saved.id, revision: saved.revision, opportunity_id: p.opportunityId, contact_id: p.contactId,
      evidence_id: replies.length || !optionalEvidence || p.won ? evidence : p.firstEmailEvidenceId, message_id: messages[0][0], reply_signal_id: reply?.[0] ?? null};
    if (reply) args.clear_request_sha256 = createHash('sha256').update(JSON.stringify(['clear-request-v1', p.contactId, p.opportunityId, args.evidence_id, args.message_id, reply[0],
      messages, replies, [saved.id, saved.revision, saved.recipientEmail, saved.subject, saved.body]])).digest('hex');
    let result = await change('prospects.continue', args, answering);
    // The door says when it wants to know how a letter was read, and only then does the agent say it.
    if (how && result.refused?.includes('could be a refusal')) result = await change('prospects.continue', {...args, reading: how}, answering);
    delivered(p);
    // Told that a letter is still waiting, the agent answers that one.
    return !answers && result.refused?.includes('still unanswered') ? submit(p, subject, body, how, true) : result;
  }

  /** The customer's part: their mail program names the letter it answers and the whole thread before it. */
  async function customer(p, {text, subject = 'Re: Workshop information', automatic, thread = true}) {
    const id = '<' + key() + '@customer.example.test>', parent = p.thread.at(-1), form = new FormData();
    const route = worker.returnRoutes.get(parent.id), references = [...new Set(p.thread.map(m => m.id))].join(' ');
    form.set('from', p.email); form.set('to', route); form.set('envelope', JSON.stringify({from: p.email, to: [route]}));
    form.set('subject', subject); form.set('text', text);
    form.set('headers', [`Message-ID: ${id}`, `Date: ${await nextMailDate()}`, ...(thread ? [`In-Reply-To: ${parent.id}`, `References: ${references}`] : []),
      ...(automatic ? ['Auto-Submitted: auto-replied'] : [])].join('\r\n'));
    const request = new Request('https://orbit.example.test/', {method: 'POST', body: form}), raw = new Uint8Array(await request.arrayBuffer());
    if (thread) p.thread.push({id});
    return worker.inbound(raw, {'Content-Type': request.headers.get('content-type'), ...await provider.headers('reply', raw, '192.0.2.29')});
  }
  const native = async (path, body) => {
    const response = await worker.native('/api/v1/' + path, body);
    assert.ok(response.ok, path + ' HTTP ' + response.status);
    return response;
  };

  return {
    lead, first, contact, customer, sent, instant, draft,
    start: () => act('start.read', {}, 'records:read'),
    waits: async p => (await act('waiting.list', {limit: 50}, 'signals:read')).waiting.some(item => item.contact_id === p.contactId),
    waiting: async p => (await act('waiting.list', {limit: 50}, 'signals:read')).waiting.filter(item => item.contact_id === p.contactId),
    /** The agent sends an answer it saved before. */
    send: (p, saved) => submit(p, saved.subject, saved.body, undefined, true, saved),
    /** Their latest letter needs no email now: come back to it on that date. */
    async later(p, dueAt) {
      const target = `opportunities/${p.opportunityId}/handoffs/${key()}`, {replies: [[letter]]} = await read(p);
      const {revision, audienceRevision} = await act('handoffs.read', {target}, 'handoffs:read');
      const saved = await change('handoffs.upsert', {target, source_revision: revision, audience_revision: audienceRevision,
        content: {title: 'Write again', description: 'They asked for it.', assigneeId: null, dueAt, status: 'open', evidence: [letter]}}, 'handoffs:write');
      assert.ok(!saved.refused, saved.refused);
    },
    compare: async p => (await act('switch_on.read', {emails: [p.email]}, 'prospects:read')).people[0],
    at: async (offset, hour) => { await clock.set(instant(offset, hour), worker.request); await worker.adopt(policy); },
    together: async (list, run) => { const queue = [...list]; await Promise.all(Array.from({length: 4}, async () => { while (queue.length) await run(queue.shift()); })); },
    answer: (p, subject, body, how) => submit(p, subject, body, how, true),
    write: (p, subject, body, how) => submit(p, subject, body, how, false),
    refuse: async p => ({state: 'recorded the refusal', contact: (await change('contacts.record_refusal', {email: p.email, source: 'reply email'}, 'records:write')).contact}),
    async close(p, state) {
      const {ref} = await act('records.read', {kind: 'opportunity', id: p.opportunityId}, 'records:read');
      const result = await change('opp.lifecycle', {id: ref.id, state, reason: 'Said yes', expected_revision: ref.revision}, 'records:write');
      assert.ok(!result.refused, result.refused);
      p.won = state === 'won';
    },
    // What only a person can do or see, in Orbit itself.
    owner: {
      async attach(p) {
        const {replies} = await (await native('assistance/record-mail/replies?contactId=' + p.contactId)).json();
        assert.equal(replies.length, 1);
        await native('assistance/record-mail/replies/' + replies[0].id + '/resolve', {contactId: p.contactId, decision: 'attach'});
      },
      withdrawMarketing: async p => { await native('marketing/mailchimp/consents/' + p.contactId + '/withdraw', {confirmed: true}); },
      /** Email that came with the history from the company's old CRM, as the import writes it, or a letter nobody has linked. */
      bring: rows => worker.restart(db => db.batch(rows.flatMap(({p, direction, text, at}) => {
        const id = key();
        if (direction === 'unlinked') return [db.prepare("INSERT INTO unlinked_replies(id,provider_event_id,sender,subject,body,occurred_at) VALUES(?,?,?,'A question',?,?)").bind(id, id, p.email, text, at)];
        return [db.prepare("INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) VALUES(?,'import.email',?,?,'import','synthetic','hubspot',?)")
          .bind(id, at, at, JSON.stringify({subject: 'From the old CRM', direction, text})),
        db.prepare("INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) VALUES(?,'contact',?)").bind(id, p.contactId)];
      }))),
      /** The owner reads a saved email again on its own page, confirms it and sends it. */
      async send(id) {
        const page = async () => (await (await native('drafts/' + id)).json()).draft, {revision, updatedAt, recipientContactId, recipientEmail, subject, body} = await page();
        const reviewed = await worker.native(`/api/v1/workbench/drafts/${id}/review`, {revision, reviewedUpdatedAt: updatedAt, recipientContactId, recipientEmail, subject, body});
        if (!reviewed.ok) return {refused: (await reviewed.json()).error};
        const now = await page(), {reviewHash} = await (await native(`library/drafts/${id}/render`)).json();
        await native(`library/drafts/${id}/render`, {revision: now.revision, reviewHash});
        const {localTime} = await (await native(`workbench/drafts/${id}/approval-preview`)).json();
        const answer = await worker.native(`/api/v1/workbench/drafts/${id}/approve`, {revision: now.revision, quietHoursConfirmation: localTime}), result = await answer.json();
        return answer.ok ? result : {refused: result.error};
      },
      timeline: async p => (await native('records/contact/' + p.contactId)).text(),
    },
    dispose: async () => { await worker.dispose(); await clock.dispose(); },
  };
}
