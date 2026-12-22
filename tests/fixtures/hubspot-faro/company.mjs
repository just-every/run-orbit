// The script of one invented company the day it leaves HubSpot. Everything is made up.
//   node tests/fixtures/hubspot-faro/company.mjs DIR 2027-01-11
// writes the files HubSpot would give it, as exported on the Friday before that Monday.
//
// Faro Clima, Madrid, six people. It keeps hotel air systems clean on a yearly contract.
// Which file rests on which HubSpot page is in README.md beside this script.
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const labels = JSON.parse(await readFile(new URL('property-labels.json', import.meta.url), 'utf8'));
export const timezone = 'Europe/Madrid', currency = 'EUR', portal = '48201177';
export const stages = ['Solicitud recibida', 'Visita técnica', 'Propuesta enviada', 'Negociación', 'Cierre ganado', 'Cierre perdido'];
export const team = [
  {user: '11001', owner: '7001', first: 'Nuria', last: 'Faro', email: 'nuria@faroclima.example.test', role: 'Super Admin'},
  {user: '11002', owner: '7002', first: 'Iñaki', last: 'Etxeberria', email: 'inaki@faroclima.example.test', role: 'Sales rep'},
  {user: '11003', owner: '7003', first: 'Zoë', last: 'Lindqvist', email: 'zoe@faroclima.example.test', role: 'Sales rep'},
  {user: '11004', owner: '7004', first: 'Tomás', last: 'Peña', email: 'tomas@faroclima.example.test', role: 'Sales rep'},
  {user: '11005', owner: '7005', first: 'Małgorzata', last: 'Król', email: 'gosia@faroclima.example.test', role: 'Operations'},
  {user: '11006', owner: '7006', first: 'Ben', last: 'O’Dowd', email: 'ben@faroclima.example.test', role: 'Service'},
];
/** Left in October. HubSpot still shows this name on her records. */
export const leaver = {user: '11007', owner: '7007', first: 'Lucía', last: 'Ferrer', email: 'lucia@faroclima.example.test', role: 'Sales rep'};
const sellers = [team[1], team[2], team[3]], name = person => `${person.first} ${person.last}`;
/** Five steps, four of them emails. HubSpot has no export for who is at which step. */
export const sequence = {id: '76853632', name: 'Presupuesto sin respuesta', steps: [
  {day: 0, type: 'EMAIL', subject: 'Su presupuesto de limpieza de conductos'},
  {day: 3, type: 'TASK', subject: 'Llamar si no ha contestado'},
  {day: 7, type: 'EMAIL', subject: '¿Pudo ver el presupuesto?'},
  {day: 14, type: 'EMAIL', subject: 'Un hotel como el suyo ahorró un 18 %'},
  {day: 21, type: 'EMAIL', subject: '¿Cierro su expediente?'},
]};
const people = 'Álvaro,Begoña,Carles,Dolors,Émile,François,Gonçalo,Héctor,Íñigo,Jürgen,Karolína,Łukasz,María José,Núria,Óscar,Piotr,Raúl,Søren,Uxía,Valentín,Xènia,Yağmur,Zuriñe,Andrés'.split(',');
const families = 'Muñoz,García-Peña,Llorenç,Ibáñez,Åberg,Çelik,D’Angelo,Sørensen,Nováková,Wójcik,de la Peña,Gutiérrez,Ferreira,Œuvrard,Etxebarria,Sánchez,Küçük,Bălan,Vázquez,Pérez y Pérez'.split(',');
const places = 'Mirador,Costa Azul,Las Encinas,Sant Jordi,Puerta del Sol,La Concha,El Molino,Bahía,Sierra Nevada,Los Álamos,Río Miño,Montaña Blanca,Cala Ratjada,Plaza Mayor,El Faro'.split(',');
const cities = 'Madrid,Málaga,A Coruña,Palma,Bilbao,Lisboa,Perpignan'.split(',');

const quote = value => /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
const csv = (headers, rows) => '\ufeff' + [headers, ...rows.map(row => headers.map(h => row[h] ?? ''))].map(r => r.map(v => quote(String(v))).join(',')).join('\r\n') + '\r\n';
const html = text => `<div style="" dir="auto" data-top-level="true">${text.split('\n').map(line => `<p style="margin:0;">${line.replaceAll('&', '&amp;')}</p>`).join('')}</div>`;

/** The whole account in memory: what HubSpot exports, and `truth`, which only a check reads. */
export function company(monday) {
  const start = Date.parse(monday + 'T00:00:00Z'), day = 86_400_000;
  // Winter: Madrid is one hour ahead of UTC. Summer dates below stay in winter time on purpose only for instants.
  const instant = (offset, hour, minute = 0) => new Date(start + offset * day + ((hour - 1) * 60 + minute) * 60_000).toISOString();
  const local = (offset, hour = 9, minute = 0) => new Date(start + offset * day + (hour * 60 + minute) * 60_000).toISOString().slice(0, 16).replace('T', ' ');
  const pick = (list, i) => list[i % list.length];
  const companies = [], contacts = [], deals = [], notes = [], calls = [], meetings = [], tasks = [], emails = [], enrolments = [];
  const ownerOf = i => i % 11 === 5 ? leaver : pick(sellers, i);

  for (let i = 0; i < 150; i++) companies.push({id: String(18_400_000_000 + i * 37), name: `Hotel ${pick(places, i)}${i < 15 ? '' : ' ' + pick(cities, Math.floor(i / 15))}${i >= 105 ? ' ' + (i - 104) : ''}`,
    domain: `hotel-${i}.example.test`, owner: ownerOf(i), created: local(-900 + i * 5, 10, i % 60), rooms: 40 + i * 3 % 260});
  Object.assign(companies[0], {name: 'Hotel Mirador, S.A. “El Mirador”', notes: 'Entrada por la calle de atrás, preguntar por "Pepe".\nNo llamar antes de las 10.'});
  // HubSpot joins companies by domain on forms, not when a list or the API adds them, so pairs exist.
  for (const [copy, first] of [[90, 4], [91, 7], [92, 11], [93, 30]]) Object.assign(companies[copy], {domain: companies[first].domain, name: companies[first].name.toUpperCase()});
  for (const i of [60, 61, 62, 63, 64]) companies[i].domain = '';
  companies[65].domain = 'www.hotel-65.example.test';
  companies[66].name = ''; // made from an email domain, never named

  const contact = (i, more) => {
    const first = pick(people, i), last = pick(families, i * 7 + Math.floor(i / 24)), at = i % 150;
    return {id: String(301_000_000_000 + i * 53), first, last, email: `persona${i}@hotel-${at}.example.test`, phone: i % 3 ? `+34 600 ${String(100 + i).padStart(3, '0')} ${String(i * 7 % 1000).padStart(3, '0')}` : '',
      job: pick(['Directora', 'Jefe de mantenimiento', 'Compras', 'Recepción', ''], i), companies: [companies[at].id], owner: ownerOf(i), created: local(-800 + i, 11, i % 60),
      out: false, oneToOne: '', marketing: '', bounce: '', quarantined: false, promised: '', enrolled: false, ...more};
  };
  for (let i = 0; i < 400; i++) contacts.push(contact(i));
  for (const i of [150, 201, 252, 303, 354, 399]) contacts[i].email = ''; // phone only
  Object.assign(contacts[205], {first: '', last: ''}); // email only
  Object.assign(contacts[206], {first: '', last: '', email: ''}); // a number somebody saved from a call
  for (const i of [210, 211, 212, 213, 214, 215, 216, 217]) contacts[i].companies = []; // nobody linked them
  // Work for two hotels. The first is the primary company.
  for (const i of [5, 18, 40, 77, 120, 160, 230, 310]) contacts[i].companies = [contacts[i].companies[0], companies[(i + 33) % 150].id].sort().reverse(), contacts[i].primary = companies[i % 150].id;
  // One person, two records, because each has another address.
  Object.assign(contacts[260], {first: contacts[20].first, last: contacts[20].last, email: 'personal.persona20@example.test'});
  // People who said stop, in each of the ways HubSpot keeps it.
  for (const i of [2, 25, 48, 71, 94, 117, 140, 163, 186, 219, 242, 265, 288, 311]) contacts[i].out = true;
  for (const i of [9, 58, 107, 156, 225, 274, 323]) contacts[i].oneToOne = 'Yes';
  for (const i of [12, 99, 180]) contacts[i].marketing = 'Yes';
  for (const [n, i] of [13, 59, 105, 151, 197, 243, 289].entries()) contacts[i].bounce = pick(['UNKNOWN_USER', 'MAILBOX_FULL', 'POLICY'], n);
  for (const i of [33, 88]) contacts[i].quarantined = true;
  for (const i of [28, 101, 175, 251]) contacts[i].promised = 'Sí'; // a promise made by phone, in the firm's own property

  const stopped = c => c.out || c.oneToOne || c.bounce || c.quarantined || c.promised || c.marketing;
  for (let i = 0; i < 95; i++) {
    const open = i < 35, stage = open ? pick(stages.slice(0, 4), i) : i % 3 ? stages[4] : stages[5], at = open ? i : 35 + (i * 2) % 110;
    deals.push({id: String(25_100_000_000 + i * 41), name: `${companies[at].name || companies[at].domain} – contrato ${open ? 2027 : 2024 + i % 3}`, stage, amount: open ? String(1800 + i * 215) + (i % 4 ? '' : '.50') : String(1500 + i * 130),
      owner: ownerOf(i), companies: [companies[at].id], contacts: [contacts[at].id, ...(i % 5 === 1 ? [contacts[150 + at].id] : [])],
      created: open ? local(-60 + i, 12, i) : local(-700 + i * 5, 9, i % 60), close: open ? local(10 + i * 2, 17, 30) : local(-600 + i * 5, 23, 40), won: stage === stages[4], lost: stage === stages[5],
      reason: stage === stages[5] ? pick(['Precio', 'Sin presupuesto', 'Otro proveedor'], i) : '', next: open && i % 3 === 0 ? 'Enviar fotos de los filtros' : ''});
  }
  for (const i of [3, 16, 29]) deals[i].amount = ''; // nobody has priced them yet
  deals[8].amount = '0';
  for (const i of [6, 19]) deals[i].close = local(-40 + i, 17, 30); // expected close long gone
  deals[22].contacts = [];
  deals[23].companies = [];
  deals[4].companies = [companies[90].id]; // on the second record of a doubled hotel
  deals[10].companies = [companies[10].id, companies[70].id]; deals[10].primary = companies[10].id;

  const base = (id, properties, links, at = instant(-10, 9)) => ({id: String(id), properties: {hs_createdate: at, hs_lastmodifieddate: at, hs_object_id: String(id), ...properties}, createdAt: at, updatedAt: at, archived: false,
    associations: Object.fromEntries(Object.entries(links).filter(([, ids]) => ids.length).map(([key, ids]) => [key, {results: ids.map(id => ({id, type: 'link_to_' + key}))}]))});
  const linksOf = d => ({contacts: d.contacts, companies: d.companies.slice(0, 1), deals: [d.id]});
  for (let i = 0; i < 180; i++) {
    const d = deals[i % 95], at = instant(-3 - i % 90, 9 + i % 8, i % 60);
    notes.push(base(61_000_000_000 + i, {hs_timestamp: at, hubspot_owner_id: ownerOf(i).owner, hs_note_body: html(i === 0 ? 'Quiere la visita un martes, nunca lunes.\nPrecio máximo 2.000 € & sin permanencia.' : `Hablé con ${contacts[i % 150].first}: revisar el presupuesto ${i}.`), hs_attachment_ids: i === 7 ? '88120034' : ''}, linksOf(d), at));
  }
  for (let i = 0; i < 20; i++) calls.push(base(62_000_000_000 + i, {hs_timestamp: instant(-4 - i, 10, i), hubspot_owner_id: ownerOf(i).owner, hs_call_title: 'Llamada de seguimiento', hs_call_body: i % 2 ? html('No contesta, probar por la tarde.') : '', hs_call_duration: String(60_000 * (i % 7) + 25_000)}, linksOf(deals[i])));
  // Six held, and two booked for the coming week.
  for (let i = 0; i < 8; i++) {
    const offset = i < 6 ? -20 + i : i === 6 ? 1 : 3;
    meetings.push(base(63_000_000_000 + i, {hs_timestamp: instant(offset, 11), hubspot_owner_id: sellers[i % 3].owner, hs_meeting_title: `Visita técnica ${companies[i + 1].name}`, hs_meeting_body: i % 2 ? '' : html('Llevar cámara térmica.'), hs_meeting_start_time: instant(offset, 11), hs_meeting_end_time: instant(offset, 12)}, linksOf(deals[i + 1])));
  }
  for (let i = 0; i < 30; i++) {
    const links = i === 11 ? {contacts: [], companies: [], deals: []} : linksOf(deals[i]);
    tasks.push(base(64_000_000_000 + i, {hs_timestamp: i < 5 ? instant(-6 + i % 3, 9) : instant(i % 5, 9 + i % 7), hubspot_owner_id: i === 14 ? '' : ownerOf(i).owner, hs_task_subject: i === 11 ? 'Renovar el seguro de la furgoneta' : pick(['Llamar para cerrar la visita', 'Mandar presupuesto corregido', 'Pedir planos'], i) + ` – ${i}`,
      hs_task_body: i % 4 ? '' : html('Preguntar por los horarios de cocina.'), hs_task_priority: pick(['NONE', 'HIGH', 'MEDIUM', 'LOW'], i), hs_task_status: i > 24 ? 'COMPLETED' : i === 9 ? 'WAITING' : 'NOT_STARTED', hs_task_type: pick(['CALL', 'EMAIL', 'TODO'], i)}, links));
  }
  const mail = (c, d, at, subject, text, owner, incoming = false) => emails.push(base(65_000_000_000 + emails.length, {hs_timestamp: at, hubspot_owner_id: owner.owner, hs_email_direction: incoming ? 'INCOMING_EMAIL' : 'EMAIL', hs_email_status: 'SENT', hs_email_subject: subject, hs_email_text: text,
    hs_email_headers: JSON.stringify(incoming ? {from: {email: c.email}, to: [{email: owner.email}], cc: [], bcc: []} : {from: {email: owner.email}, to: [{email: c.email}], cc: [], bcc: []})}, {contacts: [c.id], companies: c.companies.slice(0, 1), deals: d ? [d.id] : []}, at));
  // Forty people halfway through. Ten of them are on open deals.
  const eligible = contacts.map((c, i) => [c, i]).filter(([c, i]) => c.email && !stopped(c) && i !== 260 && !(i > 9 && i < 35)).map(([c]) => c).slice(0, 40);
  for (const [n, c] of eligible.entries()) {
    const owner = pick(sellers, n), began = -4 - n % 9, at = instant(began, 9, n), d = deals.slice(0, 35).find(deal => deal.contacts.includes(c.id));
    c.enrolled = true; c.lastEnrolled = local(began, 9, n);
    if (c.owner === leaver) c.owner = owner;
    mail(c, d, at, sequence.steps[0].subject, `Hola ${c.first}, le envié el presupuesto. ¿Lo vemos esta semana?`, owner);
    if (began + 7 < -2) mail(c, d, instant(began + 7, 9, n), sequence.steps[2].subject, `Hola ${c.first}, ¿pudo verlo?`, owner);
    enrolments.push({id: String(2_435_404_604 + n), toEmail: c.email, enrolledAt: at, updatedAt: at, sequenceId: sequence.id, sequenceName: sequence.name, enrolledBy: owner.user, enrolledByEmail: owner.email});
  }
  // Ordinary mail on the other open deals, and two answers nobody has dealt with.
  for (const d of deals.slice(10, 35)) { const c = contacts.find(c => c.id === d.contacts[0]); if (c?.email && !stopped(c)) mail(c, d, instant(-15, 12, 5), 'Propuesta de contrato', `Hola ${c.first}, adjunto la propuesta.`, sellers[0]); }
  for (const i of [15, 21]) mail(contacts[i], deals[i], instant(-3, 16, i), 'RE: Propuesta de contrato', i === 15 ? 'De acuerdo, adelante. ¿Cuándo empiezan?' : '¿Incluye las cocinas?', sellers[0], true);

  // The segment the owner keeps of people the firm may write to one to one: customers and people who asked for a price.
  const mayWrite = contacts.filter((c, i) => c.email && !c.out && !c.oneToOne && (i < 220 || c.enrolled) && i !== 205);
  const truth = {
    stopped: contacts.filter(c => stopped(c)).map(c => ({id: c.id, email: c.email})), sequence: eligible.map(c => c.id),
    open: {count: 35, cents: deals.slice(0, 35).reduce((sum, d) => sum + Math.round(Number(d.amount || 0) * 100), 0)},
    closed: {won: deals.filter(d => d.won).length, lost: deals.filter(d => d.lost).length, wonCents: deals.filter(d => d.won).reduce((sum, d) => sum + Number(d.amount) * 100, 0)},
  };
  return {companies, contacts, deals, notes, calls, meetings, tasks, emails, enrolments, mayWrite, truth, local, instant};
}

/** What arrives on the firm's old form and in its mailbox in the week after the move. */
export const week = {
  enquiries: [
    {day: 0, first: 'Aïcha', last: 'Benali', email: 'aicha@hostal-nuevo.example.test', company: 'Hostal Nuevo', text: 'Tenemos 22 habitaciones y huele a humedad. ¿Precio?'},
    {day: 1, person: 25, text: 'Me di de baja, pero ahora quiero un presupuesto.'}, // said stop before
    {day: 2, person: 3, text: '¿Pueden venir el jueves?'}, // halfway through the sequence
    {day: 3, first: 'SEO', last: 'Boost', email: 'rank@seo-boost.example.test', company: '', text: 'Primera página en Google garantizada.'},
  ],
};

export async function writeCompany(directory, monday) {
  const data = company(monday);
  const names = new Map(data.companies.map(c => [c.id, c.name]));
  const people = new Map(data.contacts.map(c => [c.id, [c.first, c.last].filter(Boolean).join(' ') || c.email]));
  const wide = (kind, own) => ['Record ID', ...[...new Set([...labels[kind].filter(l => l !== 'Record ID' && !own.some(o => o.toLowerCase() === l.toLowerCase())), ...own])].sort((a, b) => a.localeCompare(b, 'en'))];
  const sheets = {
    'hubspot-crm-exports-all-companies.csv': csv([...wide('company', ['Company name', 'Company Domain Name', 'Company owner', 'Create Date', 'Description', 'Habitaciones', 'City', 'Number of Associated Contacts']), 'Associated Contact IDs', 'Associated Contact'],
      data.companies.map((c, i) => { const linked = data.contacts.filter(p => p.companies.includes(c.id)); return {'Record ID': c.id, 'Company name': c.name, 'Company Domain Name': c.domain, 'Company owner': name(c.owner), 'Create Date': c.created, Description: c.notes ?? '', Habitaciones: c.rooms, City: cities[i % 7],
        'Number of Associated Contacts': linked.length, 'Associated Contact IDs': linked.map(p => p.id).join(';'), 'Associated Contact': linked.map(p => people.get(p.id)).join(';')}; })),
    'hubspot-crm-exports-all-contacts.csv': csv([...wide('contact', ['First Name', 'Last Name', 'Email', 'Phone Number', 'Job Title', 'Company name', 'Contact owner', 'Create Date', 'Lifecycle Stage', 'Unsubscribed from all email', 'Email hard bounce reason', 'Email address quarantined',
      'Opted out of email: One to One', 'Opted out of email: Marketing Information', 'Currently in Sequence', 'Last sequence enrolled', 'Last sequence enrolled date', 'Prometido no contactar', 'Primary Associated Company ID']), 'Associated Company IDs', 'Associated Company'],
      data.contacts.map(c => ({'Record ID': c.id, 'First Name': c.first, 'Last Name': c.last, Email: c.email, 'Phone Number': c.phone, 'Job Title': c.job, 'Contact owner': name(c.owner), 'Create Date': c.created, 'Lifecycle Stage': 'Lead',
        'Unsubscribed from all email': c.out ? 'true' : '', 'Email hard bounce reason': c.bounce, 'Email address quarantined': c.quarantined ? 'true' : '', 'Opted out of email: One to One': c.oneToOne, 'Opted out of email: Marketing Information': c.marketing,
        'Currently in Sequence': c.enrolled ? 'true' : '', 'Last sequence enrolled': c.enrolled ? sequence.id : '', 'Last sequence enrolled date': c.lastEnrolled ?? '', 'Prometido no contactar': c.promised, 'Primary Associated Company ID': c.primary ?? c.companies[0] ?? '',
        'Associated Company IDs': c.companies.join(';'), 'Associated Company': c.companies.map(id => names.get(id)).join(';')}))),
    'hubspot-crm-exports-all-deals.csv': csv([...wide('deal', ['Deal Name', 'Deal Stage', 'Pipeline', 'Deal owner', 'Amount', 'Close Date', 'Create Date', 'Is Closed Won', 'Is closed lost', 'Closed Lost Reason', 'Next step', 'Primary Associated Company']), 'Associated Company IDs', 'Associated Company', 'Associated Contact IDs', 'Associated Contact'],
      data.deals.map(d => ({'Record ID': d.id, 'Deal Name': d.name, 'Deal Stage': d.stage, Pipeline: 'Contratos', 'Deal owner': name(d.owner), Amount: d.amount, 'Close Date': d.close, 'Create Date': d.created, 'Is Closed Won': String(d.won), 'Is closed lost': String(d.lost), 'Closed Lost Reason': d.reason, 'Next step': d.next,
        'Primary Associated Company': d.primary ?? d.companies[0] ?? '', 'Associated Company IDs': d.companies.join(';'), 'Associated Company': d.companies.map(id => names.get(id)).join(';'), 'Associated Contact IDs': d.contacts.join(';'), 'Associated Contact': d.contacts.map(id => people.get(id)).join(';')}))),
    'segment-podemos-escribir.csv': csv(['Record ID', 'First Name', 'Last Name', 'Email'], data.mayWrite.map(c => ({'Record ID': c.id, 'First Name': c.first, 'Last Name': c.last, Email: c.email}))),
    'users-active.csv': csv(['User ID', 'First name', 'Last name', 'Email address', 'Assigned role'], team.map(p => ({'User ID': p.user, 'First name': p.first, 'Last name': p.last, 'Email address': p.email, 'Assigned role': p.role}))),
    'users-inactive.csv': csv(['User ID', 'First name', 'Last name', 'Email address', 'Assigned role'], [{'User ID': leaver.user, 'First name': leaver.first, 'Last name': leaver.last, 'Email address': leaver.email, 'Assigned role': leaver.role}]),
    // The form's own export: Madrid time, one row for each submission.
    'form-solicitar-visita-submissions.csv': csv(['Conversion Date', 'Conversion Page', 'First Name', 'Last Name', 'Email', 'Mensaje'], [2, 5, 9].map(d => { const c = data.contacts[d + 80]; return {'Conversion Date': data.local(-d, 13, 12), 'Conversion Page': 'https://faroclima.example.test/visita', 'First Name': c.first, 'Last Name': c.last, Email: c.email, Mensaje: 'Quiero una visita.'}; })),
  };
  await mkdir(directory, {recursive: true});
  const save = (file, text) => writeFile(join(directory, file), text);
  for (const [file, text] of Object.entries(sheets)) await save(file, text);
  const files = {};
  for (const [kind, plural] of [['note', 'notes'], ['call', 'calls'], ['meeting', 'meetings'], ['task', 'tasks'], ['email', 'emails']]) {
    files[kind] = [];
    for (let at = 0; at < data[plural].length; at += 100) {
      const results = data[plural].slice(at, at + 100), more = at + 100 < data[plural].length, file = `${plural}-${at / 100 + 1}.json`;
      await save(file, JSON.stringify({results, ...(more ? {paging: {next: {after: results.at(-1).id, link: `https://api.hubapi.com/crm/v3/objects/${plural}?after=${results.at(-1).id}`}}} : {})}, null, 1));
      files[kind].push(file);
    }
  }
  await save('sequence-enrollments.json', JSON.stringify(data.enrolments, null, 1));
  await save('settings.json', JSON.stringify({portal, timezone, currency, pipeline: {label: 'Contratos', stages}, owners: [...team, leaver].map(p => ({id: p.owner, email: p.email, firstName: p.first, lastName: p.last, userId: Number(p.user), archived: p === leaver})), sequence,
    form: {name: 'Solicitar visita', page: 'https://faroclima.example.test/visita', fields: ['First Name', 'Last Name', 'Email', 'Mensaje']}}, null, 1));
  return {...data, files};
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [directory, monday] = process.argv.slice(2);
  if (!directory || !/^\d{4}-\d{2}-\d{2}$/.test(monday ?? '')) throw new Error('Usage: node company.mjs DIRECTORY MONDAY (YYYY-MM-DD)');
  const {truth} = await writeCompany(directory, monday);
  console.log(JSON.stringify({...truth, stopped: truth.stopped.length, sequence: truth.sequence.length}));
}
