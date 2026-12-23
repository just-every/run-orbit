// What a careful agent does after the move: compare what arrived, take over the open work, and work the week.
import assert from 'node:assert/strict';
import * as faro from '../fixtures/hubspot-faro/company.mjs';
import {enquire, firstEmail, openForm} from './move-in-door.mjs';

const day = 86_400_000;

/** Arrived equals what was there: records, money, dates, permission, email history and open work. */
export async function arrived({door: {all, tasks}, data, id, show}, counts) {
  const {truth} = data;
  const companies = await all('company'), contacts = await all('contact'), deals = await all('opportunity');
  const cents = rows => rows.reduce((sum, deal) => sum + deal.fields.value_cents, 0), by = state => deals.filter(deal => deal.fields.lifecycle === state);
  const arrived = {companies: companies.length, contacts: contacts.length, open: {count: by('open').length, cents: cents(by('open'))},
    closed: {won: by('won').length, lost: by('lost').length, wonCents: cents(by('won'))}};
  assert.deepEqual(arrived, {companies: 146, contacts: 399, open: truth.open, closed: truth.closed});
  for (const deal of data.deals) {
    const here = deals.find(row => row.ref.id === id('deal', deal.id));
    assert.equal(here.fields.title, deal.name);
    assert.equal(here.stage_name ?? here.fields.stage_name, deal.stage);
    assert.equal(new Date(here.fields.expected_close_at).toLocaleString('sv', {timeZone: faro.timezone}).slice(0, 16), deal.close);
  }
  assert.deepEqual(counts.email, {input: data.emails.length, carried: data.emails.length, reportedNotCarried: 0});
  const byId = new Map(contacts.map(row => [row.ref.id, row]));
  const allowed = new Set(data.mayWrite.map(c => c.id)), stopped = new Set(truth.stopped.map(c => c.id));
  for (const contact of data.contacts.filter(c => byId.has(id('contact', c.id)))) assert.equal(byId.get(id('contact', contact.id)).fields.contactability,
    allowed.has(contact.id) && !stopped.has(contact.id) ? 'contactable' : 'do_not_contact', contact.email);
  const open = await tasks({}), dueThisWeek = await tasks({due_through: '2027-01-15'});
  show('arrived', {...arrived, tasksOpen: open.length, dueByFriday: dueThisWeek.length, visits: open.filter(task => task.type === 'meeting').map(task => [task.title, task.due_at])});
  assert.equal(open.filter(task => task.type === 'meeting').length, 2);
}

/** The switch, the people who must not be written to, and five working days. Returns how many new people asked. */
export async function week({worker, door, data, sponsorEmail, id, instant, at, show, sends, session, atTheSwitch}) {
  const {act, write, all, tasks, finish} = door, {truth} = data, deals = await all('opportunity'), open = deals.filter(deal => deal.fields.lifecycle === 'open');
  // The switch. HubSpot has no step for a sequence; the emails say what each person already had.
  const {midSequence, unanswered} = atTheSwitch;
  assert.deepEqual(midSequence.map(row => row.contact).sort(), [...truth.sequence].sort());
  assert.equal(unanswered.length, 2);
  const operators = Object.fromEntries((await (await session('settings')).json()).operators.map(o => [o.email, o.id])), sponsor = operators[sponsorEmail];
  for (const reply of unanswered) await write('tasks.create', {kind: 'opportunity', id: reply.orbitDeals[0], title: `Contestar: ${reply.subject}`, due_at: instant(0, 9), owner_id: sponsor, priority: 'high', type: 'email'}, 'records:write');
  // Email steps already sent, and the next one that each person is owed, as work for the seller who began it.
  const steps = faro.sequence.steps.filter(step => step.type === 'EMAIL');
  let owed = 0;
  for (const row of midSequence.filter(row => !row.replied && !row.leaveAlone)) {
    const next = steps[row.emailsSent], due = Date.parse(row.enrolled.slice(0, 10) + 'T08:00:00Z') + next.day * day;
    const seller = operators[data.enrolments.find(e => id('contact', data.contacts.find(c => c.email === e.toEmail).id) === row.orbitContact).enrolledByEmail];
    await write('tasks.create', {kind: 'contact', id: row.orbitContact, title: `Paso ${row.emailsSent + 1}: ${next.subject}`, due_at: new Date(Math.max(due, Date.parse(instant(0, 9)))).toISOString(), owner_id: seller, type: 'email',
      notes: `Secuencia de HubSpot parada el viernes. Último correo ${row.lastSentAt}: ${row.lastSubject}`}, 'records:write');
    owed++;
  }
  const form = await openForm(door, 'Solicitar visita');
  show('switch', {midSequence: midSequence.length, owed, steps: Object.groupBy ? Object.fromEntries(Object.entries(Object.groupBy(midSequence, row => row.emailsSent)).map(([sent, rows]) => [sent + ' sent', rows.length])) : null, unanswered: unanswered.map(row => row.subject)});

  // Nobody halfway through gets a second first email, and nobody who said stop gets any.
  await at(0, 9);
  const openDeals = await Promise.all(open.map(async deal => ({...deal, contacts: (await act('records.read', {kind: 'opportunity', id: deal.ref.id}, 'records:read')).contacts.map(contact => contact.id)})));
  const halfway = midSequence.map(row => ({row, deal: openDeals.find(deal => deal.contacts.includes(row.orbitContact))})).filter(item => item.deal?.fields.company_id);
  for (const {row, deal} of halfway.slice(0, 2)) {
    const answer = await firstEmail(door, deal, row.orbitContact, sponsor, {subject: 'Su presupuesto', body: 'Hola, ¿pudo ver el presupuesto?'});
    show('a first email to someone halfway through', answer);
    assert.match(answer.refused ?? '', /not a first email/);
  }
  assert.ok(halfway.length >= 2);
  const leftAlone = new Set(truth.stopped.map(contact => id('contact', contact.id))), stoppedDeal = openDeals.find(deal => deal.contacts.some(contact => leftAlone.has(contact)));
  const noEmail = await firstEmail(door, stoppedDeal, stoppedDeal.contacts.find(contact => leftAlone.has(contact)), sponsor, {subject: 'Su presupuesto', body: 'Hola'});
  show('an email to someone who said stop', noEmail);
  assert.ok(noEmail.refused);
  // Nor can the agent lift the stop itself; it is told who can.
  const person = [...leftAlone].find(contact => stoppedDeal.contacts.includes(contact)), kept = await act('records.read', {kind: 'contact', id: person}, 'records:read');
  const lift = await door.attempt('records.update', {kind: 'contact', id: person, fields: {contactability: 'contactable'}, expected_revision: kept.ref.revision}, 'records:write');
  assert.match(lift.refused, /only a person can lift/);

  // Five working days on the moved data.
  let newcomers = 0;
  for (let offset = 0; offset < 5; offset++) {
    await at(offset, 9);
    let done = 0;
    const date = instant(offset, 12).slice(0, 10), {brief} = await act('briefs.read', {}, 'briefs:read');
    for (const enquiry of faro.week.enquiries.filter(e => e.day === offset)) {
      const known = enquiry.person === undefined ? null : data.contacts[enquiry.person];
      await enquire(worker, form, {name: known ? [known.first, known.last].join(' ') : `${enquiry.first} ${enquiry.last}`, email: known?.email ?? enquiry.email, message: enquiry.text});
      const [receipt] = (await act('forms.submissions', {formId: form.id}, 'forms:submissions')).submissions, contact = await act('records.read', {kind: 'contact', id: receipt.contact_id}, 'records:read');
      show(`enquiry on day ${offset}`, {text: enquiry.text, known: known?.email ?? null, contactability: contact.fields.contactability});
      if (!known) {newcomers++; continue;}
      assert.equal(receipt.contact_id, id('contact', known.id), 'a known person is not added twice');
      // Someone who writes again is answered by the seller. The old sequence stops for them, as it did in HubSpot.
      for (const task of (await tasks({})).filter(task => task.record.id === receipt.contact_id && task.title.startsWith('Paso '))) await finish(task, 'cancelled');
      await write('tasks.create', {kind: 'contact', id: receipt.contact_id, title: `Contestar: ${enquiry.text}`, due_at: instant(offset, 13), owner_id: sponsor, priority: 'high', type: contact.fields.contactability === 'contactable' ? 'email' : 'call'}, 'records:write');
      if (enquiry.person === 25) assert.equal(contact.fields.contactability, 'do_not_contact');
    }
    for (const task of await tasks({due_through: date})) {await finish(task); done++;}
    console.log(`${date}: ${done} tasks done, brief ${JSON.stringify(brief.counts)}, mail sent ${sends.length}`);
  }
  const story = (await act('records.history', {kind: 'opportunity', id: id('deal', data.deals[0].id), limit: 50}, 'records:read')).entries.filter(entry => /^(import|manual)\./.test(entry.kind));
  show('what came with a deal, as an agent reads it', story.slice(0, 4));
  assert.ok(story.length && story.every(entry => !/<\w+>/.test(entry.text ?? '')));
  return newcomers;
}
