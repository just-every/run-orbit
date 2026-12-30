import {logHistory,type LoggedEntry,type LoggedRow} from './log-history';
import type {ActualSend} from './model';
import {nameKey,recordedSend} from './send-log';

const dayMs = 86_400_000, ever = 8.64e15;

const clocks = new Map<string,Intl.DateTimeFormat>();
/** Whether a time is midnight on the clock its file was read on, or in UTC. Many tools write that where they mean only the date. */
function isMidnight(at:number, zone:string|null) {
  if (at%dayMs===0) return true;
  if (!zone || at%900_000) return false;
  let clock = clocks.get(zone);
  if (!clock) clocks.set(zone,clock = new Intl.DateTimeFormat('en-GB',{timeZone:zone,hourCycle:'h23',hour:'2-digit',minute:'2-digit'}));
  return clock.format(at)==='00:00';
}

/** What a row says of when its email went: the moment, or some time in the day where it gives only a date. */
export interface Span {from:number; to:number}
const spans = new WeakMap<LoggedRow,Span>(), titles = new WeakMap<LoggedRow,string>();
export function span(row:LoggedRow):Span {
  let known = spans.get(row);
  if (!known) {
    const at = row.at ? Date.parse(row.at) : null;
    known = at===null ? {from:-ever,to:ever} : {from:at,to:row.day_only || isMidnight(at,row.zone) ? at+dayMs : at};
    spans.set(row,known);
  }
  return known;
}
/** The letters and digits of a subject. Tools differ in punctuation, and some cut a long subject short, drop the "Re:" or leave {{name}} unfilled. */
function title(row:LoggedRow) {
  let known = titles.get(row);
  if (known===undefined) titles.set(row,known = /[{}]|<<|%\w+%|\[\w+\]/.test(row.subject ?? '') ? '' : (row.subject ?? '').normalize('NFKC').toLowerCase().replace(/^(?:\s*(?:re|fwd?|aw|wg|sv|antw)\s*:)+/,'').replace(/[^\p{L}\p{N}]+/gu,''));
  return known;
}

/** Whether two spans leave a full day between them at their closest, and whether they are within a day at their furthest. */
export const dayApart = (a:Span, b:Span) => Math.max(b.from-a.to,a.from-b.to)>=dayMs;
export const surelyWithinDay = (a:Span, b:Span) => Math.max(b.to-a.from,a.to-b.from)<=dayMs;

/** "Opened", "Replied" or "Bounced" may be a later word on an email listed elsewhere, with its own time. Not where the column says when mail was sent. */
const onlySent = (status:string|null) => !status || /^(?:sent|ok|success|yes|true|y|1)$/i.test(status), delivered = (status:string|null) => /^delivered$/i.test(status ?? '');
export const reportsLater = (row:LoggedRow) => !onlySent(row.status) && !/\bsen[dt]\b/i.test(row.time_column ?? '');
const laterWord = (a:LoggedRow, b:LoggedRow) => reportsLater(a) && !(delivered(a.status) && delivered(b.status)) && span(a).to>span(b).from;
const bothSay = (a:string|null, b:string|null) => Boolean(a && b && a!==b);
/** One file listing two sends on two rows shows that there were two, unless one row can be about the other. */
function listedTwice(a:LoggedRow, b:LoggedRow) {
  if (a.log_id!==b.log_id || recordedSend(a.fingerprint)===recordedSend(b.fingerprint)) return false;
  return onlySent(a.status) && onlySent(b.status) || delivered(a.status) && delivered(b.status) || bothSay(a.step,b.step) || bothSay(a.campaign,b.campaign)
    || !a.day_only && !b.day_only && bothSay(a.at,b.at) && !laterWord(a,b) && !laterWord(b,a);
}
function subjectsDiffer(a:LoggedRow, b:LoggedRow) {
  const one = title(a), other = title(b);
  return one!=='' && other!=='' && !one.startsWith(other) && !other.startsWith(one);
}
/** The files show two emails: to two addresses, with other subjects, a day or more apart, or on two rows of one file. Another step,
 * campaign, name or hour proves nothing between two files, because each tool words those its own way. Only a send from a file names its address. */
const twoEmails = (a:LoggedRow, b:LoggedRow) => bothSay(a.email,b.email) || subjectsDiffer(a,b) || listedTwice(a,b) || dayApart(span(a),span(b)) && !laterWord(a,b) && !laterWord(b,a);

/** The rows that say an email went. A later word joined to one of them proves nothing more about it. */
export function plainRows({rows}:Pick<LoggedEntry,'rows'>) { const plain = rows.filter(row=>!reportsLater(row)); return plain.length ? plain : rows; }
export const entriesDiffer = (a:Pick<LoggedEntry,'rows'>, b:Pick<LoggedEntry,'rows'>) => rowsDiffer(plainRows(a),plainRows(b));
function rowsDiffer(these:LoggedRow[], others:LoggedRow[]) { for (const one of these) for (const other of others) if (twoEmails(one,other)) return true; return false; }
const namesDiffer = (a:LoggedEntry, b:LoggedEntry) => { const names = [a,b].map(({send})=>send.name && nameKey(send.name)); return bothSay(names[0]!,names[1]!) || Boolean(a.send.names || b.send.names); };

/** Marks the entries of one mailbox that may be one email in two files. Nothing is joined: only the original files can settle it. */
function markPossibleCopies(entries:LoggedEntry[]) {
  // A reply, stop or bounce that fits several sends carries its warning already. It casts no doubt on them.
  const settled = entries.filter(({unsettled})=>!unsettled).map(entry=>({entry,plain:plainRows(entry),from:Math.min(...entry.rows.map(row=>span(row).from)),later:entry.rows.every(reportsLater)}));
  const marked = new Set<LoggedEntry>();
  const compare = (a:typeof settled[number], b:typeof settled[number]) => {
    if (rowsDiffer(a.plain,b.plain) || namesDiffer(a.entry,b.entry)) return;
    // A plain send stays certain beside a later word that may be about it.
    if (a.later || !b.later) marked.add(a.entry);
    if (b.later || !a.later) marked.add(b.entry);
  };
  // No row spans more than a day, so from two days on every pair of plain sends is a day apart.
  const plain = settled.filter(({from,later})=>from>-ever && !later).sort((a,b)=>a.from-b.from), open = settled.filter(({from,later})=>from===-ever || later);
  for (const [index,one] of plain.entries()) for (let next = index+1; next<plain.length && plain[next]!.from-one.from<2*dayMs; next++) compare(one,plain[next]!);
  for (const [index,one] of open.entries()) {
    for (const other of plain) compare(one,other);
    for (let next = index+1; next<open.length; next++) compare(one,open[next]!);
  }
  for (const {send} of marked) send.possibleOverlap = true;
}

/** The history of these rows, with a warning on whatever may be listed twice. */
export function loggedHistory(rows:LoggedRow[]) {
  const entries = logHistory(rows), mailboxes = new Map<string,LoggedEntry[]>();
  for (const entry of entries) { const email = entry.rows[0]!.email, list = mailboxes.get(email); if (list) list.push(entry); else mailboxes.set(email,[entry]); }
  for (const list of mailboxes.values()) markPossibleCopies(list);
  return entries;
}

/** A send that a mailbox, the old CRM or a person recorded, to compare with those in the files. */
export const recordedEntry = (send:ActualSend):LoggedEntry => ({send,unsettled:false,rows:[{id:send.id,contact_id:null,email:'',name:null,at:send.at,day_only:0,subject:send.subject,
  body:null,step:null,campaign:null,status:null,log:'',log_id:send.source,fingerprint:send.id,zone:null,time_column:null}]});
