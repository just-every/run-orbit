// One working week of an invented sales agent, on the emitted Worker and its own store.
// After the Orbit build: pnpm exec tsx tests/agent-door/sales-week.mjs
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {formsWorker} from '../support/forms-worker.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {inbound} from './form-reply.mjs';
import {weekClock} from './week-clock.mjs';
import * as script from './week-script.mjs';

const day = 86_400_000, monday = new Date(Math.ceil(Date.now() / day) * day + 17 * day);
while (monday.getUTCDay() !== 1) monday.setUTCDate(monday.getUTCDate() + 1);
// Chicago winter time.
const instant = (offset, hour) => new Date(monday.getTime() + offset * day + (hour + 6) * 3_600_000).toISOString();
const clock = await weekClock(instant(-17, 9));
const provider = mailTransportKeys(), sends = [];
const worker = await formsWorker({sends, parseKey: provider.bindings.SENDGRID_PARSE_PUBLIC_KEY,
  timezone: script.timezone, config: clock.config, setup: script.company});
const key = () => crypto.randomUUID();
const at = async (offset, hour) => { await clock.set(instant(offset, hour), worker.request); await worker.adopt(); };

const tally = {}, refusals = [];
/** One call by the agent through the door. A refusal comes back as `refused`. */
async function call(tool, args, scope) {
  const response = await worker.sendCall('orbit.' + tool, args, scope), body = await response.json();
  tally[tool] = (tally[tool] ?? 0) + 1;
  if (body.error || body.result?.isError) {
    const refused = body.result?.content?.[0]?.text ?? body.error.message;
    refusals.push({at: new Date().toISOString(), tool, refused});
    return {refused};
  }
  const request = body.result._meta?.['com.runeditrun/approval'];
  return request ? {request: request.id} : body.result.structuredContent;
}
async function act(tool, args, scope) {
  const answer = await call(tool, args, scope);
  assert.ok(!answer.refused, tool + ': ' + answer.refused);
  return answer;
}
const write = (tool, args, scope) => act(tool, {...args, idempotency_key: key()}, scope);
const read = (kind, id) => act('records.read', {kind, id}, 'records:read');
async function edit(kind, id, fields) {
  const {ref} = await read(kind, id);
  return write('records.update', {kind, id, fields, expected_revision: ref.revision}, 'records:write');
}
const show = (title, value) => console.log('\n== ' + title + '\n' + JSON.stringify(value, null, 1));

let owner;
const unclosed = [];
const book = {}; // what the agent remembers, by the script's key
async function add(source, leads) {
  const rows = leads.map(l => ({company: {name: l.company, domain: l.domain},
    ...(l.person ? {person: {name: l.person, email: l.email, jobTitle: l.title}} : {}),
    fit: {value: l.notFit ? 'not_fit' : 'fit', reason: l.notFit ?? 'Runs care homes or clinics with staff on shifts.'},
    ...(l.email ? {eligibility: {value: l.notFit ? 'raises_concern' : 'supports', basis: source.basis}} : {}),
    ...(l.sites ? {dealTitle: `${l.company}: ${l.sites} site${l.sites > 1 ? 's' : ''}`} : {})}));
  const answer = await write('prospects.add', {source: {name: source.name, kind: source.kind, asOf: new Date().toISOString()}, leads: rows}, 'prospects:write');
  answer.results.forEach((row, i) => { book[leads[i].key] = {...leads[i], ...row}; });
  return answer;
}
let asked = 0;
/** The owner's part: read the request and say yes. */
async function ownerApproves(id) {
  const path = '/agents/api/approvals/' + id, {approval} = await (await worker.native(path)).json();
  assert.equal(approval.yes, 'standing');
  assert.equal((await worker.native(path + '/approve', {revision: approval.revision, summary_sha256: approval.summary_sha256, yes: approval.yes})).status, 200);
  asked++;
}
/** Prepare the exact text, then submit it under company policy. The mail edge is a local fake. */
async function firstEmail(k, subject, body) {
  const d = book[k];
  const {id} = await write('drafts.create', {kind: 'opportunity', id: d.opportunityId, contact_id: d.contactId, subject, body}, 'drafts:write');
  const {draft} = await act('drafts.read', {id}, 'drafts:read');
  const args = {id, revision: draft.revision, evidence_id: d.firstEmailEvidenceId, idempotency_key: key()};
  let sent = await act('prospects.contact', args, 'outreach:send');
  if (sent.request) {
    await ownerApproves(sent.request);
    sent = await act('prospects.contact', args, 'outreach:send');
  }
  assert.equal(sent.state, 'accepted');
  Object.assign(d, {message: sent.id, reference: sends.at(-1).headers['Message-ID']});
}
/** Second touch on an unanswered email, or an answer to a clear question. See the agent guide for the digest. */
async function follow(k, subject, body, reply) {
  const d = book[k], pair = {opportunity_id: d.opportunityId, contact_id: d.contactId};
  const {id} = await write('drafts.create', {kind: 'opportunity', id: d.opportunityId, contact_id: d.contactId, subject, body}, 'drafts:write');
  const {draft} = await act('drafts.read', {id}, 'drafts:read');
  const args = {id, revision: draft.revision, ...pair, evidence_id: d.firstEmailEvidenceId, message_id: d.message, reply_signal_id: reply?.signal.id ?? null};
  if (reply) {
    const asOf = new Date().toISOString(), {messages} = await act('drafts.read', {...pair, asOf}, 'drafts:read'), sent = [];
    for (const row of messages.toSorted((a, b) => b.approved_at.localeCompare(a.approved_at)))
      sent.push((await act('drafts.read', {...pair, asOf, message_id: row.id}, 'drafts:read')).message);
    args.clear_request_sha256 = createHash('sha256').update(JSON.stringify(['clear-request-v1', d.contactId, d.opportunityId, d.firstEmailEvidenceId, d.message, reply.signal.id,
      sent.map(m => [m.id, m.subject, m.body]), [[reply.signal.id, reply.signal.source_event_id, reply.signal.subject, reply.reply.body]],
      [draft.id, draft.revision, draft.recipientEmail, draft.subject, draft.body]])).digest('hex');
  }
  const answer = await write('prospects.continue', args, 'outreach:continue outreach:answer signals:read drafts:read');
  assert.equal(answer.state, 'accepted');
  Object.assign(d, {message: answer.id, reference: sends.at(-1).headers['Message-ID']});
}
/** Ask the owner, or set a dated next step, as a handoff that cites the evidence. */
async function handOff(k, name, title, description, dueAt, evidence) {
  const target = `opportunities/${book[k].opportunityId}/handoffs/${k}-${name}`;
  const saved = await act('handoffs.read', {target}, 'handoffs:read');
  return write('handoffs.upsert', {target, source_revision: saved.revision, audience_revision: saved.audienceRevision,
    content: {title, description, assigneeId: owner, dueAt, status: 'open', evidence}}, 'handoffs:write');
}
const close = async (k, state, reason) => {
  const {ref} = await read('opportunity', book[k].opportunityId);
  const answer = await call('opp.lifecycle', {id: ref.id, state, reason, expected_revision: ref.revision, idempotency_key: key()}, 'records:write');
  if (answer.refused) unclosed.push([book[k].company, state, reason]);
};
/** The customer's part: a signed email arrives. */
async function customerWrites(k, text) {
  const post = await inbound(worker, provider, book[k].email, book[k].reference, '<' + key() + '@customer.example.test>', text);
  assert.equal((await post()).status, 200);
}

const deals = async () => {
  const items = [];
  for (let cursor; ;) {
    const page = await act('records.list', {kind: 'opportunity', limit: 100, ...(cursor ? {cursor} : {})}, 'records:read');
    items.push(...page.items);
    if (!(cursor = page.nextCursor)) return items;
  }
};
/** What to do first and why, from the tools alone: replies, then what is overdue, then new work. */
async function morning(name) {
  const {brief} = await act('briefs.read', {}, 'briefs:read');
  const open = (await deals()).filter(d => d.fields.lifecycle === 'open');
  const due = d => d.fields.next_due_at && d.fields.next_due_at < brief.generatedAt;
  const rank = d => d.fields.queue_state === 'now' ? 0 : due(d) ? 1 : 2;
  const list = open.filter(d => rank(d) < 2).sort((a, b) => rank(a) - rank(b) || b.fields.value_cents - a.fields.value_cents);
  console.log(`\n== ${name}: ${open.length} open deals, ${list.length} need work; brief ${JSON.stringify(brief.counts)}`);
  for (const d of list) console.log(`  ${rank(d) ? 'overdue' : 'now'} | ${d.fields.title} | $${d.fields.value_cents / 100} | ${d.fields.queue_reason}${due(d) ? ', due ' + d.fields.next_due_at.slice(0, 10) : ''}`);
  return list;
}
/** Handle the newest reply on a deal: read it, then act on what it says. */
async function handleReply({from: k, kind, text, reason, question, until}) {
  const {signals} = await act('signals.list', {opportunity_id: book[k].opportunityId}, 'signals:read');
  const reply = await act('signals.read', {id: signals.find(s => s.type === 'email.replied').id, reply_opportunity_id: book[k].opportunityId}, 'signals:read');
  assert.equal(reply.reply.body, text);
  const evidence = [reply.signal.id];
  if (kind === 'yes') await close(k, 'won', reason);
  if (kind === 'no') await close(k, 'lost', reason);
  if (kind === 'stop') {
    await edit('contact', book[k].contactId, {contactability: 'do_not_contact'});
    await close(k, 'lost', 'Asked us to stop emailing');
  }
  if (kind === 'later') await handOff(k, 'return', 'Contact again when the budget opens', text, `${monday.getUTCFullYear()}-${until}T14:00:00.000Z`, evidence);
  if (kind === 'owner') await handOff(k, 'owner-question', question, text, instant(4, 12), evidence);
  if (kind === 'question') await follow(k, 'How shift swaps work', 'Staff ask for a swap in the app, a colleague accepts, and the manager approves it.', reply);
}

try {
  await worker.adopt();
  const {pipelines: [{stages}]} = await act('pipelines.list', {}, 'records:read');
  const stage = Object.fromEntries(stages.map(s => [s.name, s.id]));
  await add({name: 'Earlier pipeline', kind: 'crm', basis: 'Asked for a quote by email'}, script.openDeals.map(d => ({...d, email: d.person.split(' ')[0].toLowerCase() + '@' + d.domain})));
  owner = (await read('opportunity', book.maple.opportunityId)).fields.owner_id;
  for (const d of script.openDeals) {
    await edit('opportunity', book[d.key].opportunityId, {stage_id: stage[d.stage], value_cents: script.yearly(d.sites)});
    await firstEmail(d.key, `Rotaline for ${d.company}`, `Hello ${d.person.split(' ')[0]}, the price for ${d.sites} sites is $${script.yearly(d.sites) / 100} for the year. Shall we go ahead?`);
  }

  for (const [offset, name] of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].entries()) {
    await at(offset, 8);
    await morning(name);
    if (offset === 0) for (const d of script.openDeals) await follow(d.key, `Rotaline for ${d.company}`, `Hello ${d.person.split(' ')[0]}, is there anything you need from us to decide on the ${d.sites} sites?`);
    // The owner's part: hand over the morning's website enquiries and any list that came in.
    const web = script.enquiries.filter(e => e.day === offset).map(e => ({...e, company: e.email.split('@')[1].split('.')[0], domain: e.email.split('@')[1], person: e.name, title: 'Website enquiry',
      notFit: e.competitor ?? (e.junk ? 'Spam or a test, not a prospect.' : undefined)}));
    const batches = [[{name: script.website, kind: 'form', basis: 'Asked us to reply on the website form'}, web], ...script.lists.filter(l => l.day === offset).map(l => [l, l.leads])];
    for (const [source, leads] of batches) {
      const known = Object.fromEntries(leads.filter(l => book[l.key]).map(l => [l.key, book[l.key]]));
      assert.deepEqual(known, {});
      const {counts, results} = await add(source, leads);
      console.log(`  ${source.name}: ${JSON.stringify(counts)}`, results.filter(r => r.outcome !== 'added' || r.selected === false).map(r => `${leads[r.index].company}: ${r.outcome} ${r.reason}`));
      for (const l of leads) {
        const d = book[l.key];
        if (d.outcome !== 'added' || !d.opportunityId) continue;
        await edit('opportunity', d.opportunityId, {value_cents: script.yearly(l.sites)});
        if (l.ownerOnly) {
          const {signals} = await act('signals.list', {opportunity_id: d.opportunityId}, 'signals:read');
          await handOff(l.key, 'owner-question', l.ownerOnly, l.message, instant(4, 12), [signals[0].id]);
        }
        await firstEmail(l.key, 'Your staff rotas', `Hello ${l.person.split(' ')[0]}, Rotaline builds staff rotas for $180 a site a month. Would a short call next week help?`);
      }
    }
    for (const reply of script.replies.filter(r => r.day === offset)) {
      await at(offset, reply.hour);
      await customerWrites(reply.from, reply.text);
      await handleReply(reply);
    }
  }

  await at(4, 16);
  await morning('Friday close');
  const {supply} = await act('prospects.list', {supplyFrom: instant(0, 0), supplyTo: instant(4, 16), limit: 1}, 'prospects:read');
  const all = await deals(), {brief} = await act('briefs.read', {}, 'briefs:read');
  const by = state => all.filter(d => d.fields.lifecycle === state);
  console.log('\n== Friday report');
  for (const state of ['won', 'lost']) {
    console.log(`${state}: ${by(state).length}, $${by(state).reduce((sum, d) => sum + d.fields.value_cents, 0) / 100}`);
    for (const d of by(state)) console.log(`  ${d.fields.title} | $${d.fields.value_cents / 100} | ${d.fields.close_reason}`);
  }
  for (const r of supply.bySource) console.log(`source ${r.source}: ${r.added} added, ${r.contacted} contacted, ${r.replied} replied, ${r.won} won, ${r.lost} lost, ${r.open} open`);
  for (const account of brief.accounts) for (const line of account.lines)
    if (line.group === 'proposal') console.log(`stuck: ${account.name} | ${line.title} | due ${line.dueAt?.slice(0, 10)}`);
  show('not closed', unclosed);
  show('refusals', refusals);
  show('calls', tally);
  assert.equal(asked, 1, 'one yes covers every first email of the week');
  assert.deepEqual(unclosed, []);
  assert.deepEqual(by('won').map(d => [d.fields.title, d.fields.value_cents]), [['Maple Court Care: 6 sites', script.yearly(6)]]);
  const lost = Object.fromEntries(by('lost').map(d => [d.fields.id, d.fields.close_reason]));
  assert.equal(lost[book.brightwater.opportunityId], script.replies.find(r => r.kind === 'no').reason);
  assert.equal(lost[book.rowan.opportunityId], 'Asked us to stop emailing');
  // Leads marked not a fit never opened a deal, so only real sales are lost.
  assert.equal(by('lost').length, 2);
  // The Earlier pipeline came in before the week, so its lost deal is not in the week's sources.
  assert.equal(supply.bySource.reduce((sum, r) => sum + r.lost, 0), 1);
} finally {
  await worker.dispose();
  await clock.dispose();
}
