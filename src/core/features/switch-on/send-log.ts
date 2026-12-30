import {payloadHash} from '../../platform/source-security';
import {contactEmailKey} from '../records/identity';
import {isClock,sendTimes,type DateOrder} from './send-times';
import {stopNotes,type NotedStop} from './stop-notes';

/** One send found in a company's own export. A send whose time is unknown is still a send. */
export interface LoggedSend {
  row:number; email:string; name:string|null; sentAt:string|null; dayOnly:boolean;
  subject:string|null; body:string|null; step:string|null; campaign:string|null; status:string|null;
}
/** Rows that share a reason are reported together, by their row number in the file. */
export interface RowReport {kind:'refused'|'partial'|'not_sent'|'repeated';reason:string;rows:number[]}
export interface LogReading {
  rows:number; sends:LoggedSend[]; reports:RowReport[];
  stopped:Map<string,number[]>; replied:string[];
  /** Of the stopped, the addresses and rows where the file says only that mail could not be delivered. */
  undelivered:Set<string>; undeliveredRows:number[];
  columns:Partial<Record<Field,string>>; guessed:Field[]; ignored:string[];
  /** Rows whose dropped columns may hold a request to stop, for people whom the file does not stop itself. */
  mayAskToStop:NotedStop[];
  /** Who the reported rows and the rows with stops are about. A row that names nobody is not here. */
  rowAddresses:RowAddress[];
  dateOrder:DateOrder|'unclear'|null;
}
export interface RowAddress {row:number;email:string}
export type Field = 'recipient'|'copied'|'time'|'clock'|'name'|'subject'|'body'|'step'|'campaign'|'status';
export class SendLogError extends Error {}
export const nameKey = (name:string) => name.trim().replace(/\s+/g,' ').toLowerCase();

export const maxLogRows = 10_000, maxLogBytes = 2_000_000;

// The first name that fits wins, so an exact word comes before a loose one.
const names:Record<Exclude<Field,'clock'|'copied'>,string[]> = {
  recipient:['to','to email','to address','to addr','recipient','recipient email','recipient address','sent to','email to','email','email address','e mail','contact email','lead email','prospect email','person email','customer email','address','mailto','rcpt'],
  time:['sent at','sent time','sent on','sent date','date sent','time sent','send time','send date','sent timestamp','timestamp','datetime','date time','date','time','when','processed at','delivered at','email sent at','last contacted','last contacted at','timestamp last contact','created at','created','sent'],
  name:['to name','recipient name','contact name','lead name','full name','name','person','first name'],
  subject:['subject','subject line','email subject','title'],
  body:['body','email body','message body','body text','text','message','content'],
  step:['step','step name','step number','sequence step','touch','email number','follow up','template','template name'],
  campaign:['campaign','campaign name','sequence','sequence name','segment','list'],
  status:['status','send status','delivery status','email status','state','result','outcome','success','sent','email sent','is sent','was sent','ok','event','lead status'],
};
const notRecipient = /\b(from|sender|reply|cc|bcc|owner|operator|e?account|mailbox)\b/, vague = /^(e ?mail|email address|address)$/, copied = /^b?cc( (e ?mails?|address(es)?|recipients?))?$/;
const didNotSend = /^(failed|failure|fail|error|errored|skipped|skip|dry[\s_-]?run|not[\s_-]?(yet[\s_-]?)?(sent|contacted)|unsent|pending|queued|scheduled|draft|cancell?ed|suppressed|rejected)$/i;
// A bare no only means unsent under a column that asks whether it was sent. Under "outcome" it may be the person's answer.
const saysNo = /^(false|no|n|0)$/i, asksIfSent = /^(success|((email|is|was) )?sent|ok)$/;
// "No reply", "Not yet replied", "Unanswered", "Waiting for reply" and an automatic answer are not an answer from the person.
// One word may stand between, as in "no email reply". A dash with spaces around it starts a new thought: "No - replied".
const noReply = /(?:(?:\b(?:no|not|non|never|without|awaiting|waiting for|auto(?:matic|mated)?|out of office)|n['’]?t)(?:[\s_]|\b-\b)*(?:[a-z]+(?:[\s_]|\b-\b)+)?|\bun)(?:repl|answer)[a-z]*|\brepl(?:y|ies|ied)\s*:?\s*(?:none|no)\s*$/gi;
const replyWords = /\b(reply|replied|answered|unanswered)\b/i;
// What the person wants, and what says only that mail to them failed. Suppressed gives no reason, so it is not taken for a mere failure.
const wanted = "unsub(?:scribe[ds]?)?|opt(?:ed)? ?out|dnc|stop(?:ped)?|suppressed|spam(?: ?report)?|complaint|complained", told = "do(?:n['’]?t| not) (?:contact|e ?mail|mail|send)|(?:remove|take) (?:me|us)\\b";
const failed = 'bounce[ds]?|blocked|(?:block|black) ?list(?:ed)?|dropped|undeliverable';
const wishWords = new RegExp(`\\b(?:${wanted}|${told})\\b`,'i'), stopWords = new RegExp(`\\b(?:${wanted}|${told}|${failed})\\b`,'i');
// "Not yet unsubscribed" and "Bounced: false" are no stop. "No - unsubscribed" and "Unsubscribed: no longer interested" are.
const denied = new RegExp(`(?:\\b(?:no|not|never|without|soft|temporary|temporarily)|n['’]t) (?:(?:a|hard|been|yet|longer) )*(?:${wanted}|${failed})\\b`,'gi');
const answeredNo = new RegExp(`\\b(?:${wanted}|${told}|${failed})(?:\\s*[:=?(]+\\s*|\\s+)(?:no|none|not(?: yet)?|never|false|n/a|n|0)(?=\\s*(?:$|[,;|/.)]))`,'gi');
const affirmed = (status:string) => status.replace(/[_-]+/g,' ').replace(answeredNo,'').replace(denied,'');
export const saysStop = (status:string) => stopWords.test(affirmed(status));
const saysWish = (status:string) => wishWords.test(affirmed(status));
export const saysReplied = (status:string) => !saysStop(status) && replyWords.test(status.replaceAll('_',' ').replace(noReply,''));
/** Beyond saying that mail went, the row reports what came of it. */
export const reportsOutcome = (status:string|null) => Boolean(status) && (saysStop(status!) || saysReplied(status!));
/** Repeated exports may add the outcome to an otherwise identical send. */
export function combinedStatus(first:string|null, next:string|null) {
  if (!first || !next) return first || next;
  return saysWish(first) || (saysStop(first) && !saysWish(next)) ? first : saysStop(next) || saysReplied(next) ? next : first;
}
const saysSent = /^(sent|ok|success|delivered|bounced|opened|clicked|replied)$/i;
// An apostrophe belongs in a name such as o'brien. Quotes and separators around an address do not.
const address = /[^\s<>",;:()[\]@“”\u200b-\u200d\u2060]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu, wrapping = /^['‘’`/|]+/;
const looksLikeAddress = /@|\bat\s+[\w-]+\.[a-z]/gi;

const words = (header:string) => header.trim().replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const addresses = (cell:string) => !cell.includes('@') ? [] : [...new Set((cell.match(address)??[]).map(value=>{
  try { return contactEmailKey(value.replace(wrapping,'')); } catch { return null; }
}).filter((value):value is string=>Boolean(value)))];

/** Splits delimited text the way a person's script writes it: a stray quote inside a plain cell is just a character. */
function table(text:string, delimiter:string) {
  const rows:string[][] = [];
  const joined:number[] = [];
  let row:string[] = [], cell = '', quoted = false, opened = 0;
  for (let i = 0; i<text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char!=='"') cell += char;
      else if (text[i+1]==='"') { cell += '"'; i++; }
      else {
        quoted = false;
        // A quoted cell that runs over lines and then carries on was opened by a stray quote, and has taken those lines in.
        if (cell.includes('\n') && !/^\s*$/.test(text[i+1] ?? '') && text[i+1]!==delimiter) joined.push(rows.length+1);
      }
    } else if (char==='"' && !cell.trim()) { quoted = true; cell = ''; opened = rows.length+1; }
    else if (char===delimiter) { row.push(cell); cell = ''; }
    else if (char==='\n' || char==='\r') {
      if (char==='\r' && text[i+1]==='\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  if (quoted) throw new SendLogError(`A quote opened on row ${opened} never closes, so the rows after it cannot be told apart. Fix that row and load the file again. Nothing was loaded.`);
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return {rows,joined:new Set(joined)};
}

function delimiterOf(text:string) {
  const first = text.split(/\r?\n/).find(line=>line.trim()) ?? '';
  return [',','\t',';','|'].map(mark=>({mark,count:first.split(mark).length})).sort((a,b)=>b.count-a.count)[0]!.mark;
}

/** Reads an export of what a company's own scripts sent. Every row that is not kept whole is reported with its row number.
 * `complete` says that the export is known to reach a time, so one without rows says that nothing was sent. */
export function readSendLog(source:string, options:{timezone:string;dateOrder?:DateOrder;now:Date;complete?:boolean}):LogReading {
  const text = source.replace(/^\uFEFF/,'');
  if (new TextEncoder().encode(text).length>maxLogBytes) throw new SendLogError('This file is over 2 MB. Split it and load each part. Nothing was loaded.');
  const {rows:all,joined} = table(text,delimiterOf(text));
  // Excel's own first line, which only names the separator.
  if (/^sep=/i.test(all[0]?.[0] ?? '')) all[0] = [];
  const start = all.findIndex(row=>row.some(cell=>cell.trim()));
  if (start<0) throw new SendLogError('This file is empty.');
  const first = all[start]!;
  // Column names never hold an address. A log without them starts with its first send, whatever words that row uses.
  const headerless = first.some(cell=>addresses(cell).length);
  const headers = headerless ? first.map((_,index)=>`Column ${index+1}`) : first.map((cell,index)=>cell.trim() || `Column ${index+1}`);
  const rows = all.slice(headerless ? start : start+1).map((cells,index)=>({cells,number:index+start+(headerless ? 1 : 2)})).filter(row=>row.cells.some(cell=>cell.trim()));
  if (!rows.length) {
    const recipient = headers.find(header=>names.recipient.includes(words(header)));
    if (!options.complete || !recipient) throw new SendLogError('This file has column names but no rows. If nothing was sent, load it again with coveredTo as the moment it was exported.');
    return {rows:0,sends:[],stopped:new Map(),undelivered:new Set(),undeliveredRows:[],replied:[],reports:[],guessed:[],mayAskToStop:[],rowAddresses:[],dateOrder:null,columns:{recipient},ignored:[]};
  }
  if (rows.length>maxLogRows) throw new SendLogError(`This file has ${rows.length} rows. Load up to ${maxLogRows} at a time. Nothing was loaded.`);

  const labels = headers.map(words), taken = new Map<Field,number>(), guessed:Field[] = [];
  const cells = (column:number) => rows.map(row=>row.cells[column] ?? '');
  const filled = (column:number) => cells(column).filter(cell=>cell.trim());
  const free = (column:number) => ![...taken.values()].includes(column);
  const named = (field:keyof typeof names, fits:(column:number)=>boolean = ()=>true) => {
    for (const label of names[field]) {
      const column = labels.findIndex((item,index)=>item===label && free(index) && fits(index));
      if (column>=0) { taken.set(field,column); return true; }
    }
    return false;
  };
  const byContent = (field:Field, score:(column:number)=>number) => {
    const best = headers.map((_,column)=>({column,score:free(column) ? score(column) : 0})).sort((a,b)=>b.score-a.score)[0];
    if (!best?.score) return;
    taken.set(field,best.column); guessed.push(field);
  };
  const holdsAddresses = (column:number) => cells(column).filter(cell=>addresses(cell).length).length;
  const mailboxes = (column:number) => new Set(cells(column).flatMap(addresses)).size;
  // One address all the way down, beside a column that lists many, is the account that sent.
  const listsPeople = (column:number) => !notRecipient.test(labels[column]!) && ![...names.subject,...names.body].includes(labels[column]!) && holdsAddresses(column)===filled(column).length;
  const sender = (column:number) => holdsAddresses(column)>1 && mailboxes(column)===1 && headers.some((_,other)=>listsPeople(other) && mailboxes(other)>1);
  const copies = labels.flatMap((label,column)=>copied.test(label) && holdsAddresses(column) ? [column] : []);
  if (!named('recipient',column=>holdsAddresses(column)>0 && !(vague.test(labels[column]!) && sender(column)))) byContent('recipient',column=>notRecipient.test(labels[column]!) || sender(column) ? 0 : holdsAddresses(column));
  if (!taken.has('recipient') && copies.length) taken.set('recipient',copies[0]!);
  if (!taken.has('recipient')) throw new SendLogError(`No column holds the recipients' email addresses. Columns found: ${headers.join(', ')}. Nothing was loaded.`);

  // A column called "sent" can hold a time or a yes. Its own values decide.
  const holdsTimes = (column:number) => {
    const values = filled(column), sample = sendTimes(values,'UTC');
    return values.filter(value=>{const time = sample.read(value); return 'at' in time || time.problem.startsWith('the date could');}).length;
  };
  const mostlyTimes = (column:number) => { const count = holdsTimes(column); return count>0 && count*2>=filled(column).length; };
  if (!named('time',mostlyTimes)) byContent('time',column=>mostlyTimes(column) ? holdsTimes(column) : 0);
  const date = taken.get('time');
  const clock = date===undefined ? -1 : labels.findIndex((label,column)=>/\b(time|hour|clock)\b/.test(label) && free(column) && filled(column).length>0 && filled(column).every(isClock));
  if (clock>=0) taken.set('clock',clock);
  for (const field of ['name','subject','body','step','campaign'] as const) named(field);
  // Some tools use Email Status for address validation. Leave that column alone when it says nothing about mail.
  const outcome = (cell:string) => saysSent.test(cell.trim()) || didNotSend.test(cell.trim()) || saysStop(cell) || replyWords.test(cell.replaceAll('_',' '));
  named('status',column=>labels[column]!=='email status' || filled(column).some(outcome));
  if (headerless) byContent('status',column=>filled(column).every(outcome) ? filled(column).length : 0);
  const others = labels.flatMap((label,column)=>free(column) && names.status.includes(label) && (asksIfSent.test(label) || filled(column).some(outcome)) ? [column] : []);
  const main = taken.get('status');
  const statusColumns = main===undefined ? others : [main,...others];
  const asks = statusColumns.map(column=>asksIfSent.test(labels[column]!));

  const value = (row:{cells:string[]}, field:Field) => { const column = taken.get(field); return column===undefined ? '' : (row.cells[column] ?? '').trim(); };
  const when = (row:{cells:string[]}) => [value(row,'time'),value(row,'clock')].filter(Boolean).join(' ');
  const times = sendTimes(rows.map(when),options.timezone,options.dateOrder);
  const reports = new Map<string,RowReport>();
  const report = (kind:RowReport['kind'], reason:string, row:number) => {
    const key = `${kind}:${reason}`, entry = reports.get(key) ?? {kind,reason,rows:[]};
    if (entry.rows.at(-1)!==row) entry.rows.push(row);
    reports.set(key,entry);
  };
  // What Orbit does not keep can still say that somebody wants no more email. A comma in an unquoted note spills it past the last column.
  const used = new Set([...taken.values(),...copies,...others]), last = headers.length-1, short = (header:string) => header.slice(0,80);
  const dropped = headers.flatMap((header,column)=>used.has(column) ? [] : [{column,name:short(header),asks:stopNotes(labels[column]!)}]), spilled = stopNotes(labels[last]!), noted:NotedStop[] = [];
  const note = (row:{cells:string[];number:number}, people:string[]) => {
    const beyond = row.cells.slice(headers.length).join(',');
    const found = dropped.filter(({column,asks})=>asks(row.cells[column] ?? '') || (column===last && beyond && spilled(`${row.cells[last] ?? ''},${beyond}`))).map(({name})=>name);
    if (beyond && used.has(last) && spilled(beyond)) found.push(`the cells after ${short(headers[last]!)}`);
    for (const column of found) for (const email of people.length ? people : [null]) noted.push({row:row.number,column,email});
  };
  const latest = options.now.getTime()+86_400_000, sends:LoggedSend[] = [], seen = new Map<string,Set<string>>(), kept = new Map<string,LoggedSend>();
  const stopped = new Map<string,number[]>(), wishes = new Set<string>(), undeliveredRows:number[] = [], replied = new Set<string>(), listed:RowAddress[] = [];
  for (const row of rows) {
    const written = [value(row,'recipient'),...copies.map(column=>row.cells[column] ?? '')].join(' , ');
    let people = addresses(written);
    if (people.length && (written.match(looksLikeAddress)?.length ?? 0)>(written.match(address)?.length ?? 0)) report('partial','one of the recipients could not be read, so someone is missing',row.number);
    if (joined.has(row.number)) report('partial','a stray quote joined it to the lines after it, so anyone on those lines is missing',row.number);
    if (!people.length) {
      // A stray comma can push the address into the next cell. One address on the row is still that row's recipient.
      const elsewhere = row.cells.length===headers.length ? [] : [...new Set(row.cells.flatMap(addresses))];
      if (elsewhere.length!==1) {
        report('refused',value(row,'recipient') ? 'the recipient is not an email address' : 'there is no recipient',row.number);
        note(row,[]);
        continue;
      }
      people = elsewhere;
    }
    note(row,people);
    for (const email of people) listed.push({row:row.number,email});
    if (row.cells.length>headers.length && row.cells.slice(headers.length).some(cell=>cell.trim())) report('partial','there are more cells than columns, so check the subject and time',row.number);
    const outcomes = statusColumns.map(column=>(row.cells[column] ?? '').trim()), primary = outcomes[0] ?? '';
    // A stop survives a failed attempt, a duplicate send and even a file with no sends at all.
    const wish = outcomes.find(saysWish), stop = wish || outcomes.find(saysStop);
    if (stop) for (const email of people) {
      const numbers = stopped.get(email) ?? [];
      numbers.push(row.number); stopped.set(email,numbers);
      if (wish) wishes.add(email);
    }
    if (stop && !wish) undeliveredRows.push(row.number);
    // A separate stop does not erase an explicit send. Suppressed alone describes an attempt.
    const sent = saysSent.test(primary) || (asks[0] && /^(yes|true|y|1)$/i.test(primary));
    const unsent = !sent && outcomes.find((cell,index)=>didNotSend.test(cell) || (asks[index] && saysNo.test(cell)) || (/\bsuppressed\b/i.test(cell) && saysStop(cell)));
    if (unsent) { report('not_sent',`the file says "${unsent.toLowerCase()}"`,row.number); continue; }
    if (!primary && asks[0]) report('partial','it does not say whether it was sent, so it counts as sent',row.number);
    const status = stop || outcomes.find(saysReplied) || primary;
    if (!stop && saysReplied(status)) for (const email of people) replied.add(email);
    let sentAt:string|null = null, dayOnly = false;
    if (date===undefined) report('partial','the file has no time column',row.number);
    else {
      const time = times.read(when(row));
      if ('problem' in time) report('partial',time.problem,row.number);
      else if (Date.parse(time.at)>latest) report('partial','the time is in the future',row.number);
      else { sentAt = time.at; dayOnly = time.dayOnly; }
    }
    const text = (field:Field) => value(row,field) || null;
    for (const email of people) {
      const send:LoggedSend = {row:row.number,email,name:people.length===1 ? text('name') : null,sentAt,dayOnly,subject:text('subject'),body:text('body'),step:text('step'),campaign:text('campaign'),status:status || null};
      // One send, however often it is listed. A row that gives another name, another precision of time or a new outcome stays as evidence of its own.
      const same = JSON.stringify([sendIdentity(send),dayOnly]), person = send.name ? nameKey(send.name) : '', named = seen.get(same) ?? new Set<string>(), otherwise = JSON.stringify([sendIdentity(send),!dayOnly]);
      if (named.size || seen.has(otherwise)) report('repeated',!named.size ? person && seen.get(otherwise)?.size && !seen.get(otherwise)!.has(person) && !seen.get(otherwise)!.has('') ? 'an earlier row may be the same send, but it has another name, and only one of them gives a time of day'
        : 'the same send is on an earlier row, and only one of them gives a time of day'
        : person && !named.has(person) && !named.has('') ? 'the same send is on an earlier row under another name' : 'the same send is on an earlier row',row.number);
      seen.set(same,named.add(person));
      const key = JSON.stringify([same,person,reportsOutcome(send.status)]), copy = kept.get(key);
      if (copy) { copy.status = combinedStatus(copy.status,send.status); continue; }
      kept.set(key,send); sends.push(send);
    }
  }
  const told = new Set([...[...reports.values()].flatMap(item=>item.rows),...[...stopped.values()].flat()]);
  return {
    rows:rows.length,sends,rowAddresses:listed.filter(({row})=>told.has(row)),stopped,undelivered:new Set([...stopped.keys()].filter(email=>!wishes.has(email))),undeliveredRows,replied:[...replied].filter(email=>!stopped.has(email)),reports:[...reports.values()],guessed,dateOrder:times.order,
    columns:Object.fromEntries([...[...taken].map(([field,column])=>[field,headers[column]!]),...(copies.length ? [['copied',copies.map(column=>headers[column]!).join(', ')]] : [])]),
    ignored:headers.filter((_,column)=>!used.has(column)),mayAskToStop:noted.filter(({email})=>!email || !wishes.has(email)),
  };
}

/** Two rows are the same send when person, time and words agree, whichever file they came from. */
export const sendIdentity = (send:LoggedSend) => JSON.stringify([send.email,send.sentAt,send.subject,send.step,send.campaign,send.body]);
/** The first row for a send carries its plain fingerprint, as every row did through 0.4.75. Each further row kept for the same send in that file adds a number. */
export async function fingerprints(sends:LoggedSend[]) {
  const listed = new Map<string,number>();
  return (await Promise.all(sends.map(send=>payloadHash(sendIdentity(send))))).map(print=>{
    const times = (listed.get(print) ?? 0)+1;
    listed.set(print,times);
    return times>1 ? `${print}~${times}` : print;
  });
}
/** Which send a stored row reports. */
export const recordedSend = (fingerprint:string) => fingerprint.split('~',1)[0]!;
