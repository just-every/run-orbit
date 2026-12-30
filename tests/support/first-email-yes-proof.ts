import assert from 'node:assert/strict';
import {autonomousPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {approvedEmails} from '../../src/core/features/agent-door/prospect-contact';
import {answerRequest, requestShown} from './approve-request';
import {prospectFixtureSender} from './prospect-first-contact-proof';
import type {ResearchTouchContext} from './prospect-research-touch-proof';

const minute = 60_000;

/** PROSPECT-003: under a policy that lets everything run, the owner says yes to the first email the company starts.
 * That yes covers the later ones until they take it back, and never sends more than the email it answered. */
export async function firstEmailYesProof({tick, bindings, door, cookie, adopt, call, read, done, sends}: ResearchTouchContext) {
  const db = bindings.DB, origin = bindings.AUTH_ORIGIN!, start = sends.length;
  const error = (answer: any) => answer.body.result?._meta?.['com.runeditrun/error'];
  const did = (answer: any): string[] => answer.body.result.content.filter((part: any) => part.type === 'text').map((part: any) => part.text);
  const request = (answer: any): string => {
    assert.equal(error(answer)?.code ?? 'approval_required', 'approval_required', JSON.stringify(answer.body));
    return answer.body.result._meta['com.runeditrun/approval'].id;
  };
  const shown = (id: string) => requestShown(door, origin, cookie, id);
  const answer = (id: string, review: any, action?: 'approve' | 'reject') => answerRequest(door, origin, cookie, id, review, action);
  const standing = async () => (await (await door.handle(new Request(origin + '/agents/api/standing', {headers: {Cookie: cookie}})))!.json() as any).standing;
  const takeBack = async () => {
    const [row] = await standing();
    assert.equal(row.revoked_at, null);
    const response = await door.handle(new Request(origin + '/agents/api/standing/' + row.id + '/take-back', {method: 'POST', headers: {Cookie: cookie, Origin: origin}}));
    assert.equal(response!.status, 200, await response!.clone().text());
  };
  const permission = async () => done(await read('orbit.start.read', {}, 'records:read')).first_email.state;
  let made = 0;
  const lead = async () => {
    const name = 'yes-' + ++made, domain = name + '.example.test';
    const {results: [person]} = done(await call('orbit.prospects.add', {source: {name: 'First email yes', asOf: new Date().toISOString()}, idempotency_key: name,
      leads: [{company: {name, domain}, person: {name: 'Reader', email: ['reader', domain].join('@')}, fit: {value: 'fit', reason: 'Runs field crews.'},
        eligibility: {value: 'supports', basis: 'Published business address.'}}]}));
    return person;
  };
  const draft = async (person: any, subject: string) => {
    const {id} = done(await call('orbit.drafts.create', {kind: 'opportunity', id: person.opportunityId, contact_id: person.contactId, subject, body: 'Would a route view help?', idempotency_key: crypto.randomUUID()}));
    return {id, revision: done(await call('orbit.drafts.read', {id})).draft.revision};
  };
  const first = async (person: any) => {
    const args = {...await draft(person, 'Routes'), evidence_id: person.firstEmailEvidenceId, idempotency_key: crypto.randomUUID()};
    return {send: () => call('orbit.prospects.contact', args)};
  };
  const secondTouch = async (person: any, message: string) => {
    tick(1000); // The clock is frozen, and a second touch is written after the first email went.
    return call('orbit.prospects.continue', {...await draft(person, 'Routes again'), opportunity_id: person.opportunityId,
      contact_id: person.contactId, message_id: message, evidence_id: person.firstEmailEvidenceId, reply_signal_id: null, idempotency_key: crypto.randomUUID()}, 'outreach:continue');
  };

  await adopt(autonomousPolicy());
  if ((await standing())[0]?.revoked_at === null) await takeBack();
  assert.equal(await permission(), 'first_asks');

  // No: nothing is sent and nothing stands.
  const declined = await first(await lead()), no = request(await declined.send());
  assert.equal((await answer(no, await shown(no), 'reject')).status, 200);
  assert.equal(error(await declined.send()).code, 'approval_rejected');
  assert.deepEqual([sends.length, await permission()], [start, 'first_asks']);

  // Yes, twice at once: one email and one standing approval. Another waiting request keeps its own answer.
  const approvedLead = await lead(), approved = await first(approvedLead), waiting = await first(await lead());
  const yes = request(await approved.send()), other = request(await waiting.send()), review = await shown(yes);
  assert.deepEqual([review.approvers, review.yes], [['person:business-owner'], 'standing']);
  assert.match(review.standing.words, /^First emails to people who have not written to your company, and one follow-up to each\./);
  assert.equal(sends.length, start);
  const answers = await Promise.all([answer(yes, review), answer(yes, review)]);
  assert.ok(answers.some(item => item.status === 200), JSON.stringify(answers.map(item => item.status)));
  const handed = await approved.send(), approvedMail = done(handed);
  assert.equal(approvedMail.state, 'accepted');
  assert.ok(did(handed).includes('Handed to the mail provider.'));
  assert.equal(sends.length, start + 1);
  assert.equal((await standing()).filter((row: any) => !row.revoked_at).length, 1);
  assert.equal(await permission(), 'allowed');
  assert.equal((await waiting.send()).body.result._meta['com.runeditrun/approval'].id, other);

  // The next first email goes without asking, on that yes.
  const later = await lead(), ran = await (await first(later)).send();
  assert.equal(done(ran).state, 'accepted');
  assert.equal(ran.body.result._meta['com.runeditrun/receipt'].standing_approval, (await standing())[0].id);
  assert.equal(sends.length, start + 2);

  // Taken back: the next one asks again, and so does the second touch no person began. The one they approved continues.
  await takeBack();
  assert.equal(await permission(), 'first_asks');
  request(await (await first(await lead())).send());
  request(await secondTouch(later, done(ran).id));
  assert.equal(sends.length, start + 2);
  // The old tool wrote to them after Orbit's first email: a second touch would be the third letter, so it is not sent.
  const reader = await db.prepare('SELECT email FROM contacts WHERE id=?').bind(approvedLead.contactId).first<string>('email');
  const logged = (days: number, status: string) => call('orbit.switch_on.load_sends', {name: 'old-tool.csv', idempotency_key: crypto.randomUUID(),
    csv: `to,sent_at,status\n${reader},${new Date(Date.now() - days * 86_400_000).toISOString()},${status}`});
  // A file loaded by an older version kept a stop only as the word beside the send. It still holds the second touch back.
  for (const [days, status] of [[0, 'sent'], [30, 'unsubscribed']] as const) {
    tick(1000);
    done(await logged(days, 'sent'));
    await db.prepare('UPDATE outside_sends SET status=?').bind(status).run();
    const doubled = await secondTouch(approvedLead, approvedMail.id);
    assert.equal(error(doubled)?.code, 'already_contacted', JSON.stringify(doubled.body));
    assert.equal(error(doubled).reason, 'second_touch');
    assert.equal(error(doubled).stopped, status === 'unsubscribed');
    assert.equal(sends.length, start + 2);
    const messages = await db.prepare(`SELECT id,state FROM outbound_messages WHERE contact_id=?1
      UNION ALL SELECT id,state FROM record_mail_outbound_messages WHERE contact_id=?1`).bind(approvedLead.contactId).all();
    assert.deepEqual(messages.results, [{id: approvedMail.id, state: 'accepted'}], 'only the first email exists after refusal');
    await db.prepare('DELETE FROM outside_send_logs').run();
  }
  done(await logged(30, 'sent'));
  assert.equal(done(await secondTouch(approvedLead, approvedMail.id)).state, 'accepted', 'an earlier email of the old tool does not stop it');
  await db.prepare('DELETE FROM outside_send_logs').run();
  assert.equal(sends.length, start + 3);

  // A yes given after hours counts. Nothing goes then, and the email goes once when the hours open, without another call.
  const hours = new Date().setUTCHours(17, 58, 0, 0) - Date.now();
  assert.ok(hours > 0);
  tick(hours);
  await adopt(autonomousPolicy());
  const lateLead = await lead(), late = await first(lateLead), evening = request(await late.send()), asked = await shown(evening);
  tick(3 * minute);
  assert.equal((await answer(evening, asked)).status, 200);
  const waits = await late.send(), kept = done(waits);
  assert.ok(did(waits).some((text: string) => text.startsWith('Waits to go out on ')), JSON.stringify(did(waits)));
  const leaves = () => approvedEmails({...bindings, ...prospectFixtureSender}, true);
  assert.equal(kept.state, 'scheduled');
  await leaves();
  assert.equal(sends.length, start + 3);
  // An old tool still sends. In the morning the approved email waits until that tool's evening is loaded, and then goes by itself.
  const oldTool = (coveredTo: string) => call('orbit.switch_on.load_sends', {name: 'old-tool.csv', idempotency_key: crypto.randomUUID(), csv: 'to,sent_at', coveredTo,
    sendsUntil: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10)});
  assert.equal(done(await oldTool(new Date().toISOString())).oldTool.outOfDate, false);
  tick(Date.parse(kept.leaves_at) + minute - Date.now());
  await adopt(autonomousPolicy());
  await leaves();
  assert.equal(sends.length, start + 3);
  assert.equal(done(await oldTool(new Date().toISOString())).oldTool.outOfDate, false);
  tick(61 * minute);
  await adopt(autonomousPolicy());
  await Promise.all([leaves(), leaves()]);
  assert.equal(sends.length, start + 4);
  await db.prepare('DELETE FROM outside_send_logs').run();
  assert.equal(await db.prepare(`SELECT state FROM (SELECT id,state FROM outbound_messages UNION ALL SELECT id,state FROM record_mail_outbound_messages) WHERE id=?`)
    .bind(kept.id).first('state'), 'accepted');
  await takeBack();
  assert.equal(await db.prepare('SELECT count(*) n FROM agent_door_standing_approvals WHERE revoked_at IS NULL').first('n'), 0);

  // A column Orbit dropped may hold a request to stop. The person who says yes is told, also when they were asked before the file came. It holds nothing back.
  const doubtful = await lead(), early = await first(doubtful), unaware = request(await early.send()), before = await shown(unaware);
  const address = await db.prepare('SELECT email FROM contacts WHERE id=?').bind(doubtful.contactId).first<string>('email');
  done(await call('orbit.switch_on.load_sends', {name: 'notes.csv', idempotency_key: crypto.randomUUID(), csv: `to,status,notes\n${address},skipped,rang: please stop emailing me\nother@notes.example.test,sent,`}));
  await answer(unaware, before);
  assert.equal(error(await early.send()).code, 'approval_evidence_changed');
  const again = await first(doubtful), aware = request(await again.send()), told = await shown(aware);
  assert.deepEqual([before, told].map(card => card.summary.items.filter((item: string) => /stop/.test(item) && item.includes('notes')).length), [0, 1]);
  assert.ok(!JSON.stringify(told).includes('rang'));
  assert.equal((await answer(aware, told)).status, 200);
  assert.equal(done(await again.send()).state, 'accepted');
  assert.equal(sends.length, start + 5);
  await db.prepare('DELETE FROM outside_send_logs').run();
  console.log(JSON.stringify({proof: 'PROSPECT-003.first-email-yes', declined: 0, sent: sends.length - start}));
}
