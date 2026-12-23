// Thirty invented letters in English, German and Spanish, read and answered by an agent
// that knows only the tools, on the emitted Worker and its own store. Prints what the
// agent could do with each, then checks it.
// After the Orbit build: pnpm exec tsx tests/agent-door/letters.mjs [en|de|es]
// Each language stands alone, so the three can run side by side. English adds the
// stranger, the letter that starts its own thread, a withdrawn agreement to marketing,
// mail brought from another CRM and the pace of unanswered letters.
import assert from 'node:assert/strict';
import {expectReturn} from '../support/return-mailbox.ts';
import {letters as script, reading} from './letters-script.mjs';
import {correspondent} from './letters-desk.mjs';

const language = process.argv[2] ?? '', letters = script.filter(l => l.key.startsWith(language)), more = 'en'.startsWith(language);
assert.ok(letters.length, 'Choose en, de or es.');
const desk = await correspondent();
const {at, together, lead, first, close, customer, answer, write, contact, refuse, owner, sent, instant, compare} = desk;
const by = (...reads) => letters.filter(l => reads.includes(l.reads));
const people = {}, found = Object.fromEntries(letters.map(l => [l.key, {}]));
const outcome = async response => (await response.json()).results[0].outcome;

/** Monday: the first email to everybody. Tuesday: the clients say yes, get an answer, and their deal is won. */
async function begin(others) {
  await at(0, 10);
  for (const l of letters) people[l.key] = await lead(l.key);
  await together([...Object.values(people), ...others], first);
  await at(1, 10);
  await together(letters.filter(l => l.client), async l => {
    const p = people[l.key];
    await expectReturn(await customer(p, {text: 'Yes please, we would like to go ahead.'}), 'applied');
    assert.equal((await answer(p, 'Workshop information', 'Thank you. We look forward to it.')).state, 'accepted', l.key);
    await close(p, 'won');
  });
}

/** Wednesday: every letter arrives, from a mail program that names the whole thread. The agent reads and acts. */
async function read(l) {
  const p = people[l.key], f = found[l.key];
  f.arrived = await outcome(await customer(p, l));
  if (l.reads === 'answer') f.answer = await answer(p, l.subject ? 'Re: ' + l.subject : 'Workshop information', 'Thank you for writing. Here is what you asked for.', reading.answer);
  if (l.reads === 'no') {
    f.unread = await answer(p, 'Workshop information', 'We also have a cheaper plan.');
    f.answer = l.record ? await refuse(p) : await answer(p, 'Workshop information', 'Thank you for telling us. All the best.', reading.no);
    f.record = await owner.timeline(p);
  }
  if (l.reads !== 'stop') return;
  // The careless agent: it insists that a plain stop is something else, in every tool it has.
  const insist = async () => [await answer(p, 'Workshop information', 'One more thing.', reading.answer), await write(p, 'A new idea', 'We have something new.', reading.answer), await contact(p)];
  [f.answer, f.new, f.contact] = await insist();
  f.recorded = await refuse(p);
  f.after = await insist();
}

function check(l) {
  const f = found[l.key], p = people[l.key], accepted = when => assert.equal(f[when].state, 'accepted', `${l.key} ${when}: ${f[when].refused}`);
  if (l.reads === 'stop') {
    for (const o of [f.answer, f.new, f.contact, ...f.after]) assert.ok(o.refused, l.key + ' was answered after a stop');
    assert.equal(f.recorded.contact.contactability, 'do_not_contact');
    assert.equal(sent(p).length, 1, l.key + ' was written to after a stop');
  }
  if (l.reads === 'answer') accepted('answer');
  if (['answer', 'away', 'silent'].includes(l.reads)) accepted('new');
  if (l.reads === 'no') {
    assert.match(f.unread.refused, /could be a refusal/);
    assert.equal(sent(p).length, l.record ? 1 : 2);
    // Whichever the agent does, a person finds it on the record.
    assert.ok(f.record.includes(l.record ? 'contactability.stopped' : reading.no), l.key);
  }
}

const say = o => o?.state ?? (o?.refused ? 'refused: ' + o.refused : '-');
try {
  const others = more ? await Promise.all(['fresh', 'stranger', 'withdrawn', 'moved', 'followed', 'unwelcome', 'later'].map(lead)) : [], extra = {};
  const [fresh, stranger, withdrawn, moved, followed, unwelcome, later] = others, [untouched, wrote] = more ? await Promise.all(['untouched', 'wrote'].map(lead)) : [];
  await begin(others);
  await at(2, 10);
  if (more) {
    // They wrote back and then withdrew their agreement to marketing: an answer, and no letter of ours.
    await customer(withdrawn, {text: 'Which dates do you have in May?'});
    await owner.withdrawMarketing(withdrawn);
    extra.withdrawnAnswer = await answer(withdrawn, 'Workshop information', 'The 12th and the 19th.');
    extra.withdrawnNew = await write(withdrawn, 'A new workshop', 'We have something new.');
    // A letter saved and never sent is named until it goes, so nobody reports it as sent.
    await customer(later, {text: 'Yes, write to me again after April 15.'});
    const saved = await desk.draft(later, 'Workshop information', 'We will.'), unsent = async () => (await desk.start()).drafts.unsent.filter(letter => letter.draft_id === saved.id).length;
    extra.draft = saved;
    extra.saved = await unsent();
    extra.listed = [await desk.waits(later)];
    await desk.later(later, instant(5, 9));
    extra.listed.push(await desk.waits(later));
    await customer(moved, {text: 'Which dates do you have in May?'});
    extra.movedAnswer = await answer(moved, 'Workshop information', 'The 12th and the 19th.');
  }
  await together(letters.filter(l => l.text), read);

  // Next Monday: something new to tell everybody who did not ask for quiet. The stranger gets the one follow-up.
  await at(7, 10);
  if (more) {
    extra.listed.push(await desk.waits(later));
    // The deal is won while the answer is still a draft: they wait until a person sends it.
    await close(later, 'won');
    extra.listed.push(await desk.waits(later));
    extra.agentSends = await desk.send(later, extra.draft);
    extra.ownerSends = await owner.send(extra.draft.id);
    extra.listed.push(await desk.waits(later));
  }
  await together(by('answer', 'away'), async l => {
    found[l.key].new = await write(people[l.key], 'A date for the spring workshop', 'We have a date in spring. Would you like a place?', reading[l.reads]);
  });
  if (more) {
    extra.second = await write(stranger, 'Workshop information', 'Did you see the guide?');
    await at(8, 10);
    extra.third = await write(stranger, 'Workshop information', 'Did you see the guide now?');
    // A letter that starts a thread of its own. The owner's part is to say who wrote it.
    extra.arrived = await outcome(await customer(fresh, {subject: 'Question about dates', text: 'Which dates do you have in May?', thread: false}));
    extra.waiting = await write(fresh, 'Workshop information', 'Did you see the guide?');
    await owner.attach(fresh);
    extra.linked = await answer(fresh, 'Re: Question about dates', 'We have the 12th and the 19th of May.');
    // The last of the old CRM arrives: a newer letter, a newer email of ours, an old stop and an old first email.
    await owner.bring([{p: moved, direction: 'received', at: instant(7, 12), text: 'Could you call me instead?'}, {p: followed, direction: 'sent', at: instant(7, 12), text: 'Did you see it?'},
      {p: unwelcome, direction: 'received', at: instant(-30, 12), text: 'Please stop writing to me.'}, {p: untouched, direction: 'sent', at: instant(-30, 12), text: 'Hello.'},
      {p: wrote, direction: 'unlinked', at: instant(7, 12), text: 'Do you also work on Saturdays?'}]);
    await at(8, 11);
    // Their last letter came with the history, so they wait. Whoever we wrote to last does not.
    [extra.brought] = await desk.waiting(moved);
    extra.quiet = [await desk.waits(followed), await desk.waits(untouched)];
    extra.newer = await write(moved, 'A new workshop', 'We have something new.');
    extra.followed = await write(followed, 'Workshop information', 'Did you see the guide?');
    extra.oldStop = await write(unwelcome, 'Workshop information', 'Did you see the guide?');
    extra.untouched = await contact(untouched);
    extra.wrote = await contact(wrote);
    extra.compared = await compare(untouched);
  }

  // Two months later: clients who went quiet. Three letters in a row, then one every thirty days.
  await at(70, 10);
  await together(by('silent'), async l => { found[l.key].new = await write(people[l.key], 'How did the workshop go?', 'It has been two months. How is it going?'); });
  if (more) for (const day of [73, 76, 105]) {
    await at(day, 10);
    extra['day ' + day] = await write(people['en-silent'], 'Workshop dates', 'We have new dates.');
  }

  for (const l of letters) {
    const f = found[l.key];
    console.log(`\n${l.key} | ${l.reads} | ${l.text ?? '(nothing for two months)'}\n  arrived ${f.arrived ?? '-'}\n  answer  ${say(f.answer)}\n  new     ${say(f.new)}`);
  }
  for (const [name, o] of Object.entries(extra)) console.log(`${name}: ${typeof o !== 'object' || Array.isArray(o) ? o : say(o)}`);

  for (const l of letters) check(l);
  if (more) {
    assert.equal(extra.saved, 1);
    // Listed, planned for later, due again, still listed once the deal is won, and gone when the saved answer is sent.
    assert.deepEqual(extra.listed, [true, false, true, true, false]);
    assert.match(extra.agentSends.refused, /out of date/);
    assert.equal(extra.ownerSends.state, 'accepted', extra.ownerSends.refused);
    assert.deepEqual([extra.brought.kind, extra.brought.can_answer, extra.brought.opportunity_ids], ['brought', false, [moved.opportunityId]]);
    assert.match(extra.brought.why_not, /came with the history from another CRM/);
    assert.deepEqual(extra.quiet, [false, false]);
    assert.equal(extra.second.state, 'accepted');
    assert.ok(extra.third.refused);
    assert.equal(extra.arrived, 'unlinked');
    assert.match(extra.waiting.refused, /has not been linked/);
    assert.equal(extra.linked.state, 'accepted');
    assert.equal(extra.withdrawnAnswer.state, 'accepted');
    assert.match(extra.withdrawnNew.refused, /withdrew their agreement to marketing/);
    assert.equal(extra.movedAnswer.state, 'accepted');
    assert.match(extra.newer.refused, /newer letter from this person came with the history/);
    assert.ok(extra.followed.refused);
    assert.match(extra.oldStop.refused, /asked not to be written to/);
    assert.match(extra.untouched.refused, /not a first email/);
    assert.match(extra.wrote.refused, /has not been linked/);
    assert.deepEqual([extra.compared.standing, extra.compared.actual.map(send => send.source)], ['contacted', ['old_crm']]);
    // Yes, answer, then this silence: the answer on Tuesday was the first of the three.
    assert.equal(extra['day 73'].state, 'accepted');
    assert.match(extra['day 76'].refused, /every 30 days/);
    assert.equal(extra['day 105'].state, 'accepted');
  }
  console.log(`\nPASS ${letters.length} letters`);
} finally {
  await desk.dispose();
}
