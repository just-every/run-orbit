// People write to a company on a Saturday, the company holds the agent's answers for a
// person, and the person decides a month later. The emitted Worker, its own store and a
// movable calendar; only the company's mail relay is synthetic.
// After the Orbit build: pnpm exec tsx tests/agent-door/held-answer-month.mjs
import assert from 'node:assert/strict';
import {createHmac, generateKeyPairSync} from 'node:crypto';
import {autonomousPolicy, heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {formsWorker} from '../support/forms-worker.ts';
import {weekClock} from './week-clock.mjs';

// The policy has to be current on D1's own clock, too.
const day = 86_400_000, nextSaturday = new Date();
nextSaturday.setUTCDate(nextSaturday.getUTCDate() + 6 - nextSaturday.getUTCDay() + 7);
nextSaturday.setUTCHours(10, 0, 0, 0);
const saturday = nextSaturday.toISOString();
const later = ms => new Date(Date.parse(saturday) + ms).toISOString();

// The company's relay: outside mail is on, a list of people who left, and no message key accepted twice.
const url = 'https://relay.example.test/api/managed-mail/send', left = new Set(), mail = new Map(), posts = [];
let lost = 0;
const ending = item => ({messageId: item.id, outcome: 'handed_on'});
const relay = {url, key: crypto.randomUUID(), answer: async request => {
  assert.equal(request.headers.get('authorization'), 'Bearer ' + relay.key);
  const path = new URL(request.url).pathname.replace('/api/managed-mail/', ''), body = await request.json();
  if (path === 'outside/opt-outs') {
    const told = [...(body.opt_outs ?? []).map(stop => stop.email), ...(body.emails ?? [])];
    for (const email of told) left.add(email);
    return Response.json({recorded: told.length, invalid: []});
  }
  if (path === 'outside/status') return Response.json({outside: 'on', opted_out: (body.emails ?? []).filter(email => left.has(email)), invalid: [],
    sends: [...mail.values()].filter(item => body.messageIds?.includes(item.id)).map(ending),
    ...(body.messageKeys ? {messageKeys: body.messageKeys.map(({to, messageKey}) => {
      const item = mail.get(messageKey);
      return {to, messageKey, ...(item?.to === to ? ending(item) : {outcome: 'not_found'})};
    })} : {})});
  assert.equal(path, 'send');
  posts.push(body);
  if (left.has(body.to)) return Response.json({code: 'business_mail_recipient_opted_out'}, {status: 403});
  assert.ok(!mail.has(body.messageKey), 'No message is given to the relay twice');
  mail.set(body.messageKey, {...body, id: `<${crypto.randomUUID()}@company.example.test>`});
  if (lost-- > 0) throw Error('The answer is lost');
  return Response.json({accepted: true, queued: true, messageId: mail.get(body.messageKey).id}, {status: 202});
}};
const delivered = email => [...mail.values()].filter(item => item.to === email).length;
const asked = email => posts.filter(post => post.to === email).length;

const clock = await weekClock(saturday);
const parseKey = generateKeyPairSync('ec', {namedCurve: 'prime256v1'}).publicKey.export({type: 'spki', format: 'der'}).toString('base64');
const worker = await formsWorker({parseKey, sends: [], relay, config: clock.config});
const scope = 'drafts:write drafts:read outreach:send signals:read records:read';
const api = async (path, body, status = 200, method) => {
  const response = await worker.native(path, body, method), value = await response.json();
  assert.equal(response.status, status, path + ' ' + JSON.stringify(value));
  return value;
};
const done = async (tool, args, claims) => {
  const answer = await worker.call('orbit.' + tool, args, scope, undefined, claims);
  assert.ok(answer.data, tool + ' ' + answer.status + ' ' + answer.code);
  return answer.data;
};
// The held policy asks a person and gives them the company's 30 days.
const monthly = heldPolicy();
monthly.rules = [{...monthly.rules[0], wait: 'P30D'}, ...monthly.rules.slice(1)];
const at = async ms => {
  await clock.set(later(ms), worker.request);
  await worker.refresh(monthly);
  await worker.tick();
};

try {
  // The owner stays signed in for the month under test.
  await worker.restart(async db => { await db.prepare("UPDATE sessions SET expires_at='2999-01-01T00:00:00.000Z'").run(); });
  await worker.adopt(autonomousPolicy());
  const {secret} = await api('/api/v1/sources/website', {name: 'Company website', enabled: true, websiteEnquiries: true}, 200, 'PUT');
  const names = ['Yes', 'Lost', 'Marked', 'Left', 'Declined', 'Retired', 'Late'], people = {};
  for (const name of names) {
    const email = name.toLowerCase() + '@customer.example.test', now = new Date().toISOString(), time = String(Math.floor(Date.now() / 1000));
    const body = {eventId: 'enquiry-' + name, type: 'form.submitted', subject: 'Website enquiry', occurredAt: now, email,
      data: {name, message: 'Do you mend chairs?', consent: {at: now, text: 'Reply to this enquiry, not marketing: Please reply to me by email about this enquiry.'}}};
    const response = await worker.request('/api/v1/signals/website', body,
      {'X-Orbit-Timestamp': time, 'X-Orbit-Signature': createHmac('sha256', secret).update(time + '.' + JSON.stringify(body)).digest('hex')});
    assert.equal(response.status, 201, await response.clone().text());
    people[name] = {name, email};
  }
  assert.equal(new Date().getUTCDay(), 6, 'the enquiries arrive on a Saturday');
  const {waiting} = await done('waiting.list', {limit: 50});
  for (const item of waiting) {
    assert.equal(item.can_answer, true, item.why_not);
    const person = people[item.name];
    const {id} = await done('drafts.create', {kind: 'opportunity', id: item.answer_with.opportunity_id, contact_id: item.answer_with.contact_id,
      subject: 'Your question', body: 'Yes, we do.', idempotency_key: crypto.randomUUID()});
    const {draft} = await done('drafts.read', {id});
    person.contactId = item.answer_with.contact_id;
    person.args = {id, revision: draft.revision, evidence_id: item.id, idempotency_key: crypto.randomUUID()};
  }
  assert.equal(waiting.length, names.length);

  // The agent asks to send each one. Nothing goes; a person has 30 days.
  await worker.adopt(monthly);
  const retired = {jti: crypto.randomUUID(), exp: Math.floor(Date.now() / 1000) + 300};
  for (const person of Object.values(people)) {
    const claims = person.name === 'Retired' ? retired : undefined;
    const held = await worker.call('orbit.prospects.contact', person.args, scope, undefined, claims);
    person.approval = held.meta?.['com.runeditrun/approval']?.id;
    assert.ok(person.approval, person.name + ' ' + held.status + ' ' + held.code);
    const {approval} = await api('/agents/api/approvals/' + person.approval);
    assert.ok(Date.parse(approval.expires_at) - Date.now() > 29.9 * day, 'the request waits 30 days: ' + approval.expires_at);
    const decide = async action => {
      const response = await worker.native('/agents/api/approvals/' + person.approval + action,
        {revision: approval.revision, summary_sha256: approval.summary_sha256});
      const value = await response.json();
      return {status: response.status, ...(value.approval ?? value)};
    };
    person.yes = () => decide('/approve');
    person.no = () => decide('/reject');
    person.state = async () => (await api('/agents/api/approvals/' + person.approval)).approval;
  }
  assert.equal(posts.length, 0);
  const {Yes, Lost, Marked, Left, Declined, Retired, Late} = people;
  // Read storage before anyone revisits the request. A door read also sweeps old calls.
  const idle = waiting => worker.restart(async db => {
    const {saved} = await db.prepare('SELECT saved FROM agent_door_approvals WHERE id=?').bind(Late.approval).first();
    const {args,reads,summary} = JSON.parse(saved);
    if (waiting) {
      assert.equal(args.id, Late.args.id);
      assert.ok(reads && summary.text.includes('Yes, we do.') && summary.recipients.includes(Late.email));
    } else {
      assert.equal(args, undefined);
      assert.equal(reads, undefined);
      assert.ok(!saved.includes(Late.email) && !saved.includes('Yes, we do.'));
    }
  });
  const report = (name, value) => console.log(name + ': ' + JSON.stringify(value));

  // No ends it at once.
  assert.equal((await Declined.no()).state, 'rejected');
  assert.equal((await Declined.yes()).state, 'rejected');
  // So does retiring the key that asked, long before the person answers.
  await worker.retireKey(retired.jti, retired.exp);
  const afterRetiring = await Retired.state();
  report('retired key, before any answer', {state: afterRetiring.state, code: afterRetiring.code});
  const refusedRetired = await Retired.yes();
  assert.equal(refusedRetired.code, 'approval_authority_lost', JSON.stringify(refusedRetired));

  // While the others wait, one person is marked do-not-contact here and one leaves at the relay.
  await at(14 * day);
  const {record} = await api('/api/v1/records/contact/' + Marked.contactId);
  await api('/api/v1/records/contact/' + Marked.contactId,
    {base: {contactability: record.contactability}, changes: {contactability: 'do_not_contact'}}, 200, 'PATCH');
  left.add(Left.email);

  // 29 days later, a Sunday: the yes sends once, however often it is given.
  await at(29 * day);
  await idle(true);
  assert.equal(new Date().getUTCDay(), 0);
  const together = await Promise.all([Yes.yes(), Yes.yes()]);
  assert.ok(together.some(answer => answer.status === 200), JSON.stringify(together));
  for (const answer of together) if (answer.status !== 200) assert.deepEqual([answer.status, answer.code], [409, 'approval_conflict']);
  assert.equal((await Yes.yes()).state, 'executed');
  const sent = await done('prospects.contact', Yes.args);
  assert.deepEqual([sent.state, delivered(Yes.email), asked(Yes.email)], ['accepted', 1, 1], JSON.stringify(sent));

  // The relay takes the mail and its first answer is lost.
  lost = 1;
  const first = await Lost.yes();
  report('lost answer, first yes', {status: first.status, state: first.state, code: first.code});
  await Lost.yes();
  await worker.tick();
  await at(29 * day + 10 * 60_000);
  await Lost.yes();
  const settled = await done('prospects.contact', Lost.args);
  report('lost answer, what the agent reads', {state: settled.state});
  assert.deepEqual([settled.state, delivered(Lost.email), asked(Lost.email)], ['accepted', 1, 1], JSON.stringify(settled));

  // A stop that arrived while the request waited means no mail.
  for (const person of [Marked, Left]) {
    const answer = await person.yes();
    report(person.name + ' stop, yes afterwards', {status: answer.status, state: answer.state, code: answer.code});
    await person.yes();
    await worker.tick();
    assert.equal(asked(person.email), 0, person.name);
    assert.notEqual((await person.state()).state, 'pending', person.name);
  }
  for (const person of [Declined, Retired]) assert.equal(delivered(person.email), 0, person.name);

  // After the 30 days a yes does nothing.
  await at(31 * day);
  await idle(false);
  const tooLate = await Late.yes();
  assert.equal(tooLate.code, 'approval_expired', JSON.stringify(tooLate));
  assert.equal(delivered(Late.email), 0);
  assert.equal(mail.size, 2);
  console.log('held-answer-month: passed');
} finally {
  await worker.dispose();
  await clock.dispose();
}
