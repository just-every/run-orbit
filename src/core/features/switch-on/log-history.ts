import type {ActualSend} from './model';
import {combinedStatus,nameKey,recordedSend,reportsOutcome} from './send-log';

export interface LoggedRow {
  id:string; contact_id:string|null; email:string; name:string|null; at:string|null; day_only:number;
  subject:string|null; body:string|null; step:string|null; campaign:string|null; status:string|null;
  log:string; log_id:string; fingerprint:string;
  /** The clock its file was read on, and the name of its time column. */
  zone:string|null; time_column:string|null;
}
/** One entry of the history, and the rows it rests on. `unsettled`: its rows fit more than one of the other sends. */
export interface LoggedEntry {send:ActualSend; rows:LoggedRow[]; unsettled:boolean}

const details = ['subject','body','step','campaign'] as const, dayMs = 86_400_000, ever = 8.64e15;
/** What one row says by itself. A blank stays blank until it is known which send the row is about. */
interface Report {from:number; to:number; print:string; person:string|null; outcome:boolean; files:Set<string>; rows:LoggedRow[]; send:ActualSend; about:Report[]; unsettled:boolean}

/** Everything a report depends on, without the order or the moment of loading. A blank comes after the words it could stand for. */
const content = ['at','step','campaign','subject','body','name','status','log','day_only','fingerprint'] as const;
function byContent(a:LoggedRow, b:LoggedRow) {
  for (const field of content) {
    const left = a[field], right = b[field];
    if (left===right) continue;
    if (left===null || right===null) return left===null ? 1 : -1;
    return left<right ? -1 : 1;
  }
  return 0;
}

/** Nothing the two say disagrees. A date meets every moment in its day, and no time at all meets any. */
const agree = (a:Report, b:Report) => a.from<b.to && b.from<a.to && !(a.person && b.person && a.person!==b.person)
  && details.every(field=>!a.send[field] || !b.send[field] || a.send[field]===b.send[field]);
const saysNoMore = (a:Report, b:Report) => a.from<=b.from && a.to>=b.to && (!a.person || Boolean(b.person)) && details.every(field=>!a.send[field] || b.send[field]);
/** One file lists its sends on separate rows. Only a reply or a stop there can be about the send on another row. */
const listedApart = (a:Report, b:Report) => a.print!==b.print && [...a.files].some(file=>b.files.has(file))
  && !(a.outcome && saysNoMore(a,b)) && !(b.outcome && saysNoMore(b,a));
const oneSend = (a:Report, b:Report) => agree(a,b) && !listedApart(a,b);

/** The rows of all files, each statement once. */
function reportsIn(rows:LoggedRow[]) {
  const reports = new Map<string,Report>(), people = new Map<string,Set<string>>();
  for (const row of rows) {
    const {id,name,subject,body,step,campaign,status,log} = row, at = row.at ? new Date(row.at).toISOString() : null;
    const print = `${recordedSend(row.fingerprint)}:${row.day_only}`, person = name ? nameKey(name) : null, outcome = reportsOutcome(status);
    const key = JSON.stringify([print,person,outcome]), known = reports.get(key);
    if (person) people.set(print,(people.get(print) ?? new Set()).add(person));
    if (known) {
      known.files.add(row.log_id);
      known.rows.push(row);
      known.send.status = combinedStatus(known.send.status,status);
      continue;
    }
    const from = at ? Date.parse(at) : -ever, to = !at ? ever : from+(row.day_only ? dayMs : 1);
    reports.set(key,{from,to,print:recordedSend(row.fingerprint),person,outcome,files:new Set([row.log_id]),rows:[row],about:[],unsettled:false,
      send:{source:'log',id,at,dayOnly:Boolean(row.day_only),name,subject,body,step,campaign,status,log}});
  }
  // Beside two names for one send, a copy without a name or an outcome adds nothing.
  return [...reports.values()].filter(({print,person,outcome,send})=>person || outcome || (people.get(`${print}:${Number(send.dayOnly)}`)?.size ?? 0)<2);
}

/** One entry from reports of one send. The most exact time leads, and the others fill in what it leaves blank. */
function entryOf(group:Report[]):LoggedEntry {
  const [first,...others] = [...group].sort((a,b)=>(a.to-a.from)-(b.to-b.from)) as [Report,...Report[]], send = {...first.send};
  for (const {send:next} of others) {
    for (const field of ['name',...details] as const) send[field] ??= next[field];
    send.status = combinedStatus(send.status,next.status);
  }
  return {send:first.unsettled ? {...send,possibleOverlap:true} : send,rows:group.flatMap(report=>report.rows),unsettled:first.unsettled};
}

/** The other reports whose time could meet this one's, without comparing a busy mailbox row by row. */
function nearby(reports:Report[]) {
  const days = new Map<number,Report[]>(), untimed = reports.filter(report=>!report.send.at);
  const span = ({from,to}:Report) => [...new Set([Math.floor(from/dayMs),Math.floor((to-1)/dayMs)])];
  for (const report of reports) if (report.send.at) for (const day of span(report)) {
    const list = days.get(day);
    if (list) list.push(report); else days.set(day,[report]);
  }
  return (report:Report) => (report.send.at ? [...new Set(span(report).flatMap(day=>days.get(day)!)),...untimed] : reports).filter(other=>other!==report);
}

function mailboxHistory(rows:LoggedRow[]) {
  const reports = reportsIn(rows), others = nearby(reports);
  for (const report of reports) {
    // Without a name, a reply or stop could be about any send that nothing in it rules out, even one listed apart from it.
    const nameless = report.outcome && !report.person;
    const about = report.about = others(report).filter(other=>agree(report,other) && (nameless || !listedApart(report,other) || saysNoMore(report,other)));
    // Credit it only if everything it could be about is one send. Check that before any report is combined.
    report.unsettled = (nameless || about.some(other=>!listedApart(report,other))) && about.some((one,index)=>about.some((other,later)=>later>index && !oneSend(one,other)));
  }
  const groups = new Map<Report,Report[]>(), open = new Map<string,Report[]>();
  for (const report of reports) {
    // An unsettled report joins only its own repeats.
    const repeats = report.unsettled ? JSON.stringify([report.print,report.to,report.person]) : '';
    const group = (report.unsettled ? open.get(repeats) : groups.get(report.about.find(other=>groups.has(other) && !other.unsettled && oneSend(other,report))!)) ?? [];
    group.push(report);
    groups.set(report,group);
    if (report.unsettled) open.set(repeats,group);
  }
  // The same moment and words under different names are one send, and nobody can tell whose.
  const sends = new Map<string,LoggedEntry>();
  for (const {send:entry,rows,unsettled} of [...new Set(groups.values())].map(entryOf)) {
    const key = JSON.stringify([entry.at,entry.dayOnly,...details.map(field=>entry[field]),entry.possibleOverlap ? entry.id : null]), twin = sends.get(key), other = twin?.send;
    if (!twin || !other) { sends.set(key,{send:entry,rows,unsettled}); continue; }
    twin.rows.push(...rows);
    const names = [...other.names ?? [other.name],entry.name].filter(name=>name!==null).sort();
    Object.assign(other,names.length>1 ? {name:null,names} : {name:names[0] ?? null},{status:combinedStatus(other.status,entry.status)});
  }
  return [...sends.values()];
}

/** Reconcile copies for this comparison only. A contact can have several different mailboxes.
 * The same rows give the same history whichever file was loaded first. */
export function logHistory(rows:LoggedRow[]) {
  const mailboxes = new Map<string,LoggedRow[]>();
  for (const row of [...rows].sort(byContent)) {
    const mailbox = mailboxes.get(row.email);
    if (mailbox) mailbox.push(row); else mailboxes.set(row.email,[row]);
  }
  return [...mailboxes.values()].flatMap(mailboxHistory);
}
