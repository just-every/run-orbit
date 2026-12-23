import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import type {createApp} from '../../src/core/app/app';
import {autonomousPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import type {ResearchTouchContext} from './prospect-research-touch-proof';

const day = 86_400_000;

/** SIGNAL-009, PROSPECT-003, OUT-008: somebody who writes to a company twice, the second time at the weekend, is found
 * by the agent and answered once each time. What the company starts still waits for Monday. */
export async function enquiryAnswersProof({app, tick, bindings, cookie, adopt, call, done, sends}:
  Pick<ResearchTouchContext, 'tick'|'bindings'|'cookie'|'adopt'|'call'|'done'|'sends'> & {app: ReturnType<typeof createApp>}) {
  const origin = bindings.AUTH_ORIGIN!, email = 'robin@second-question.example.test';
  const created = await app.request(origin + '/api/v1/sources/second-question', {method: 'PUT',
    headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json'},
    body: JSON.stringify({name: 'Company website', enabled: true, websiteEnquiries: true})});
  assert.equal(created.status, 200, await created.clone().text());
  const {secret} = await created.json() as {secret: string};
  const asks = async (eventId: string, message: string) => {
    const at = new Date().toISOString(), time = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({eventId, type: 'form.submitted', subject: 'Website enquiry', occurredAt: at, email, data: {name: 'Robin', message,
      consent: {at, text: 'Reply to this enquiry, not marketing: Please reply to me by email about this enquiry.'}}});
    const response = await app.request(origin + '/api/v1/signals/second-question', {method: 'POST', body, headers: {'Content-Type': 'application/json',
      'X-Orbit-Timestamp': time, 'X-Orbit-Signature': createHmac('sha256', secret).update(time + '.' + body).digest('hex')}});
    assert.equal(response.status, 201, await response.clone().text());
  };
  const waiting = async () => done(await call('orbit.waiting.list', {limit: 50}, 'signals:read'));
  const robin = async () => (await waiting()).waiting.filter((item: any) => item.name === 'Robin');
  const code = (answer: any) => answer.body.result?._meta?.['com.runeditrun/error']?.code;
  const write = async (item: {opportunity_id: string; contact_id: string}, body: string) => {
    const {id} = done(await call('orbit.drafts.create', {kind: 'opportunity', id: item.opportunity_id, contact_id: item.contact_id, subject: 'Your question', body, idempotency_key: crypto.randomUUID()}));
    return {id, revision: done(await call('orbit.drafts.read', {id})).draft.revision};
  };
  const send = (draft: object, evidence_id: string) => call('orbit.prospects.contact', {...draft, evidence_id, idempotency_key: crypto.randomUUID()});

  await adopt(autonomousPolicy());
  await asks('first-question', 'Do you mend chairs?');
  const [first] = await robin();
  assert.equal(first.can_answer, true, first.why_not);
  const start = sends.length;
  assert.equal(done(await send(await write(first.answer_with, 'Yes, we do.'), first.id)).state, 'accepted');
  assert.deepEqual(await robin(), []);

  while (new Date().getUTCDay() !== 6) tick(day);
  await asks('second-question', 'And tables?');
  tick(2 * 3_600_000);
  await adopt(autonomousPolicy());
  const [second, ...others] = await robin();
  assert.deepEqual([others.length, second.kind, second.waited_hours, second.can_answer], [0, 'enquiry', 2, true], second.why_not);
  const {next, waiting: count} = done(await call('orbit.start.read', {}, 'records:read'));
  assert.ok(count.total >= 1);
  assert.equal(next[0].tool, 'orbit.waiting.list');
  assert.ok(next[0].do.startsWith(String(count.total)));

  const drafts = [await write(second.answer_with, 'Tables too.'), await write(second.answer_with, 'Tables as well.')];
  const answers = await Promise.all(drafts.map(draft => send(draft, second.id)));
  assert.deepEqual(answers.map(answer => answer.body.result?.isError).sort(), [false, true], 'one enquiry permits one answer');
  assert.equal(sends.length, start + 2);
  assert.equal(code(await send(await write(first.answer_with, 'Again.'), first.id)), 'resource_unavailable', 'the first stays closed');
  assert.deepEqual(await robin(), []);

  const {results: [lead]} = done(await call('orbit.prospects.add', {idempotency_key: 'weekend-lead', source: {name: 'Weekend list', asOf: new Date().toISOString()}, leads: [{
    company: {name: 'Weekend Joinery', domain: 'weekend-joinery.example.test'}, person: {name: 'Kim Vale', email: 'kim@weekend-joinery.example.test'},
    fit: {value: 'fit', reason: 'Synthetic'}, eligibility: {value: 'supports', basis: 'Synthetic directory'}}]}));
  // Company policy names customer sends here, so only the hours hold this one.
  const open = autonomousPolicy();
  await adopt({...open, rules: [...open.rules, {id: 'sends', class: 'external', do: 'autonomous'}]});
  const started = await write({opportunity_id: lead.opportunityId, contact_id: lead.contactId}, 'A first email.');
  assert.equal(code(await send(started, lead.firstEmailEvidenceId)), 'outside_sending_hours', 'the company starts on weekdays');
  assert.equal(sends.length, start + 2);
}
