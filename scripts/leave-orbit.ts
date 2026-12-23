import {createReadStream} from 'node:fs';
import {mkdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

type Row = Record<string, string | number | null>;
type Json = Record<string, unknown>;
type Line = Record<string, unknown>;

/** Reads every row of an archive written by `rer export`, and refuses one that is cut short. */
async function readArchive(path: string) {
 const tables = new Map<string, Row[]>();
 let parts = 0;
 let expected = -1;
 let closed = false;
 let known = false;
 for await (const text of createInterface({input: createReadStream(path, 'utf8'), crlfDelay: Infinity})) {
  if (!text) continue;
  const line = JSON.parse(text) as {format?: string; kind?: string; partCount?: number; items?: {kind: string; table: string; row: Row}[]};
  if (!known) {
   if (line.format !== 'runeditrun-portability' || line.kind !== 'manifest') throw new Error('This is not a local Orbit archive. Make one with: rer export --output exports/FILE');
   known = true;
   expected = line.partCount ?? -1;
  } else if (line.kind === 'part') {
   parts++;
   for (const item of line.items ?? []) {
    if (item.kind !== 'row') throw new Error(`The archive holds a ${item.kind} this command cannot read. Nothing was written.`);
    const rows = tables.get(item.table);
    if (rows) rows.push(item.row);
    else tables.set(item.table, [item.row]);
   }
  } else closed = true;
 }
 if (!closed || parts !== expected) throw new Error('The archive is incomplete. Nothing was written. Export it again.');
 return tables;
}

const object = (value: unknown): Json => typeof value === 'string' && value ? JSON.parse(value) as Json : {};
const plain = (value: unknown): string => value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value as string | number | boolean);

/** A cell a spreadsheet would run as a formula gets a leading apostrophe; phone numbers and amounts stay as they are. */
function cell(value: unknown) {
 const text = plain(value);
 const safe = /^[=@\t\r]/.test(text) || (/^[+-]/.test(text) && !/^[+-][\d\s().,/-]*$/.test(text)) ? `'${text}` : text;
 return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function csv(lines: Line[], first: string[]) {
 const columns = [...new Set([...first, ...lines.flatMap(line => Object.keys(line))])];
 return [columns, ...lines.map(line => columns.map(column => line[column]))].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** Turns the archive into one plain file per kind of record, tied together by ID. */
export function leavingFiles(tables: Map<string, Row[]>) {
 const used = new Set<string>();
 const all = (table: string) => { used.add(table); return tables.get(table) ?? []; };
 const settings = all('workspace_settings')[0];
 if (!settings) throw new Error('The archive has no workspace settings. Nothing was written.');
 const currency = String(settings.currency);
 const digits = (code: string) => new Intl.NumberFormat('en', {style: 'currency', currency: code}).resolvedOptions().maximumFractionDigits ?? 2;
 const money = (minor: number, code: string) => (minor / 10 ** digits(code)).toFixed(digits(code));
 const localDay = (time: string) => new Intl.DateTimeFormat('sv-SE', {timeZone: String(settings.timezone), dateStyle: 'short'}).format(new Date(time));

 const operators = all('operators');
 const team = new Map(operators.map(person => [person.id, person.display_name]));
 const owners = new Map(all('record_ownership').map(row => [`${row.record_type}:${row.record_id}`, team.get(row.owner_id)]));
 const names = (table: string) => new Map((tables.get(table) ?? []).map(row => [row.id, row.name ?? row.title]));
 const companies = names('companies');
 const deals = names('opportunities');
 const fields = (row: Row) => {
  const {import_source: source, ...own} = object(row.custom_fields_json);
  const from = object(source);
  return {
   head: {old_system: from.vendor, old_id: from.sourceId, old_owner: from.owner},
   rest: {description: from.description, ...Object.fromEntries(Object.entries(own).map(([name, value]) => [`field: ${name}`, value]))},
  };
 };

 const files = new Map<string, {columns: string[]; lines: Line[]}>();
 const add = (name: string, columns: string[], lines: Line[]) => files.set(name, {columns, lines});

 add('companies.csv', ['company_id', 'name'], all('companies').map(row => ({
  company_id: row.id, name: row.name, domain: row.primary_domain, owner: owners.get(`company:${row.id}`), created: row.created_at,
  ...fields(row).head, ...fields(row).rest,
 })));
 // The newest entry decides, as in Orbit. A refused newsletter does not always stop personal mail, so it needs its own column.
 const newsletter = new Map<unknown, {state: string; at: string}>();
 for (const entry of tables.get('audit_entries') ?? []) {
  const state = entry.action === 'marketing.consent-recorded' ? 'agreed' : entry.action === 'marketing.consent-withdrawn' ? 'refused' : null;
  const at = String(entry.occurred_at);
  if (state && at >= (newsletter.get(entry.entity_id)?.at ?? '')) newsletter.set(entry.entity_id, {state, at});
 }
 add('people.csv', ['person_id', 'name', 'email'], all('contacts').map(row => ({
  person_id: row.id, name: row.name, email: row.email, phone: row.phone, job_title: row.job_title,
  may_be_mailed: row.contactability === 'contactable' ? 'yes' : 'no', mail_status: row.contactability, newsletter: newsletter.get(row.id)?.state,
  company_id: row.company_id, company: companies.get(row.company_id), owner: owners.get(`contact:${row.id}`), created: row.created_at,
  ...fields(row).head, ...fields(row).rest,
 })));

 const pipelines = new Map(all('pipelines').map(row => [row.id, row.name]));
 const rules = new Map(all('pipeline_stage_rules').map(row => [row.stage_id, row]));
 const stages = new Map(all('pipeline_stages').map(row => [row.id, {pipeline: pipelines.get(rules.get(row.id)?.pipeline_id ?? null), stage: row.name, position: row.position}]));
 const people = all('opportunity_contacts');
 const payments: Line[] = [];
 const requests: Line[] = [];
 const linked = new Map<unknown, Record<string, unknown[]>>();
 for (const link of all('signal_links')) {
  const found = linked.get(link.signal_id) ?? {};
  (found[String(link.record_type)] ??= []).push(link.record_id);
  linked.set(link.signal_id, found);
 }
 for (const signal of all('signals')) {
  const {payment, ...payload} = object(signal.payload_json) as {payment?: {source: string; reference: string; amount_minor: number; currency: string; bill?: string; paid_at: string}};
  const links = linked.get(signal.id) ?? {};
  const deal = links.opportunity?.[0];
  if (payment) payments.push({
   paid_on: localDay(payment.paid_at), amount: money(payment.amount_minor, payment.currency), currency: payment.currency,
   source: payment.source, reference: payment.reference, bill: payment.bill, deal_id: deal, deal: deals.get(deal as string),
  });
  else requests.push({
   when: signal.occurred_at, type: signal.type, subject: signal.subject, company_ids: links.company?.join(';'), person_ids: links.contact?.join(';'),
   deal_ids: links.opportunity?.join(';'), details: payload,
  });
 }
 add('deals.csv', ['deal_id', 'title', 'state', 'pipeline', 'stage', 'value', 'currency'], all('opportunities').map(row => {
  const stage = stages.get(row.stage_id);
  return {
   deal_id: row.id, title: row.title, state: row.lifecycle, pipeline: stage?.pipeline, stage: stage?.stage,
   // Orbit keeps a deal without a price as zero and shows it as unknown, so it leaves as unknown.
   value: row.value_cents ? money(Number(row.value_cents), currency) : '', currency, owner: team.get(row.owner_id),
   company_id: row.company_id, company: companies.get(row.company_id), expected_close: row.expected_close_at, created: row.created_at,
   closed: row.closed_at, close_reason: row.close_reason, ...fields(row).head, ...fields(row).rest,
  };
 }));
 add('deal-people.csv', ['deal_id', 'person_id', 'main_person'], people.map(row => ({deal_id: row.opportunity_id, person_id: row.contact_id, main_person: row.is_primary ? 'yes' : 'no'})));
 add('stages.csv', ['pipeline', 'position', 'stage'], [...stages.values()].map(({pipeline, position, stage}) => ({pipeline, position, stage})));

 const about = new Map<unknown, Record<string, unknown[]>>();
 for (const link of all('timeline_entry_records')) {
  const found = about.get(link.timeline_entry_id) ?? {};
  (found[String(link.record_type)] ??= []).push(link.record_id);
  about.set(link.timeline_entry_id, found);
 }
 const kinds: Record<string, string> = {'import.note': 'notes.csv', 'manual.note': 'notes.csv', 'manual.call': 'calls.csv', 'manual.meeting': 'meetings.csv', 'import.email': 'emails.csv'};
 const talk: Record<string, Line[]> = {'notes.csv': [], 'calls.csv': [], 'meetings.csv': [], 'emails.csv': [], 'other-history.csv': []};
 const oldTasks = new Map<unknown, unknown>();
 for (const entry of [...all('timeline_entries')].sort((a, b) => String(a.occurred_at).localeCompare(String(b.occurred_at)))) {
  const payload = object(entry.payload_json);
  const from = (payload.importSource ?? {}) as Json;
  if (entry.kind === 'task.created' && from.sourceId) oldTasks.set(payload.taskId, from.sourceId);
  const links = about.get(entry.id) ?? {};
  const base = {
   when: entry.occurred_at, company_ids: links.company?.join(';'), person_ids: links.contact?.join(';'), deal_ids: links.opportunity?.join(';'),
   by: team.get(entry.actor_id), old_system: from.vendor, old_id: from.sourceId, old_owner: from.owner,
  };
  const file = kinds[String(entry.kind)];
  // Accepted mail is written from the mail record below, with its text and recipient.
  if (entry.kind === 'message.accepted') continue;
  if (file) talk[file]!.push({...base, ...(file === 'emails.csv' ? {direction: payload.direction, subject: payload.subject} : {}), minutes: payload.durationMinutes, text: payload.text});
  else talk['other-history.csv']!.push({...base, kind: entry.kind, details: payload});
 }
 for (const mail of all('record_mail_outbound_messages')) talk['emails.csv']!.push({
  when: mail.updated_at, person_ids: mail.contact_id, deal_ids: mail.opportunity_id, by: team.get(mail.operator_id), direction: 'sent from Orbit',
  mail_state: mail.state, to: mail.recipient_email, subject: mail.subject, text: mail.body,
 });
 for (const [name, lines] of Object.entries(talk)) add(name, ['when'], lines);

 add('tasks.csv', ['task_id', 'title', 'status', 'due'], all('sales_tasks').map(row => ({
  task_id: row.id, title: row.title, status: row.status, due: row.due_at, created: row.created_at, priority: row.priority, type: row.task_type, owner: team.get(row.owner_id),
  notes: row.notes, recurrence: row.recurrence, company_id: row.company_id, person_id: row.contact_id, deal_id: row.opportunity_id, old_id: oldTasks.get(row.id),
 })));
 add('payments.csv', ['paid_on', 'amount', 'currency'], payments);
 add('requests.csv', ['when', 'type', 'subject'], requests);
 add('form-answers.csv', ['when', 'form_id', 'person_id'], all('marketing_form_submissions').map(row => ({
  when: row.created_at, form_id: row.form_id, person_id: row.contact_id,
  ...Object.fromEntries(Object.entries(object(row.values_json)).map(([name, value]) => [`answer: ${name}`, value])),
 })));
 add('team.csv', ['name', 'email', 'status'], operators.map(row => ({name: row.display_name, email: row.email, status: row.status})));
 return {files, notWritten: [...tables].filter(([name, rows]) => rows.length && !used.has(name)).map(([name, rows]) => ({table: name, rows: rows.length}))};
}

export async function leaveOrbit(archive: string, folder: string) {
 const {files, notWritten} = leavingFiles(await readArchive(resolve(archive)));
 const target = resolve(folder);
 // A new private folder only: an earlier way out is never overwritten or mixed with this one.
 await mkdir(target, {mode: 0o700});
 const written: Record<string, number> = {};
 for (const [name, {columns, lines}] of files) {
  await writeFile(join(target, name), csv(lines, columns), {mode: 0o600, flag: 'wx'});
  written[name] = lines.length;
 }
 return {folder: target, written, notWritten};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
 const [archive, folder, ...rest] = process.argv.slice(2);
 if (!archive || !folder || rest.length) {
  console.error('Usage: pnpm exec tsx scripts/leave-orbit.ts exports/FILE NEW-FOLDER');
  process.exitCode = 1;
 } else leaveOrbit(archive, folder).then(
  result => console.log(JSON.stringify(result, null, 2)),
  (error: Error) => { console.error(error.message); process.exitCode = 1; },
 );
}
