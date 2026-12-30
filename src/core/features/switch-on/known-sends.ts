import type {ActualSend} from './model';
import type {LoggedEntry} from './log-history';
import {dayApart,entriesDiffer,plainRows,reportsLater,span,surelyWithinDay,type Span} from './possible-copies';
import {reportsOutcome,saysReplied} from './send-log';

/** One recorded send, whether it surely went in the period, and what shows it. */
export interface PeriodSend extends LoggedEntry {when:Span; sure:boolean}
/** What the records show of one person's emails. `known` never counts one email twice, nor one that may lie outside the period.
 * A reply, stop or bounce that fits several sends is no email of its own: it only makes `unresolved` true. */
export interface KnownSends {sends:PeriodSend[]; known:number; close:'known'|'possible'|null; unresolved:boolean; replied:'known'|'possible'|null}

// A shared mailbox can hold thousands of sends in a day. Past this many, the rest are only possible.
const mostCompared = 100;
const forever = {from:-Infinity,to:Infinity};

export function knownSends(actual:ActualSend[], entries:ReadonlyMap<ActualSend,LoggedEntry>, period?:{from:string;to:string}):KnownSends {
  const {from,to} = period ? {from:Date.parse(period.from),to:Date.parse(period.to)} : forever;
  const all = actual.flatMap(send=>{
    const entry = entries.get(send);
    if (!entry || (period && !send.at)) return [];
    // Every row of an entry is about one send, so the most exact of them says when it went.
    const when = plainRows(entry).map(span).reduce((best,next)=>next.to-next.from<best.to-best.from ? next : best), exact = when.from===when.to;
    return [{...entry,when,inside:when.from<to && (when.to>from || (exact && when.from===from)),sure:when.from>=from && (when.to<to || (when.to===to && !exact)),
      outcome:entry.unsettled && entry.rows.some(row=>reportsOutcome(row.status))}];
  });
  const reached = all.filter(entry=>entry.inside), answers = reached.filter(({send})=>saysReplied(send.status ?? ''));
  const plain = all.filter(({rows})=>!rows.every(reportsLater));
  // "Replied" on a row of its own, which may be about an email listed elsewhere, shows neither another email nor when one went.
  const word = (entry:LoggedEntry) => entry.rows.every(reportsLater) && plain.some(other=>!entriesDiffer(entry,other));
  const sends = reached.filter(entry=>!entry.outcome).map(({send,rows,unsettled,when,sure})=>({send,rows,unsettled,when,sure:sure && !word({send,rows,unsettled})})).sort((a,b)=>a.when.from-b.when.from);
  return {sends,known:apart(sends.filter(item=>item.sure)),close:closest(sends),unresolved:reached.some(entry=>entry.outcome),
    replied:answers.some(entry=>entry.sure) ? 'known' : answers.length ? 'possible' : null};
}

/** How many of these are surely different emails. */
function apart(sends:PeriodSend[]) {
  const pair = firstPair(sends);
  if (!pair) return Math.min(sends.length,1);
  for (const next of sends) if (pair.length<mostCompared && !pair.includes(next) && pair.every(item=>entriesDiffer(item,next))) pair.push(next);
  return pair.length;
}
function firstPair(sends:PeriodSend[]) {
  for (const [index,one] of sends.slice(0,mostCompared).entries()) for (const next of sends.slice(index+1)) if (entriesDiffer(one,next)) return [one,next];
  return null;
}
/** Whether two emails surely went within a day of each other, or may have. */
function closest(sends:PeriodSend[]):KnownSends['close'] {
  let close:KnownSends['close'] = null;
  for (const [index,one] of sends.entries()) for (const next of sends.slice(index+1,index+mostCompared)) {
    const within = surelyWithinDay(one.when,next.when);
    if (!within && dayApart(one.when,next.when)) continue;
    if (within && one.sure && next.sure && entriesDiffer(one,next)) return 'known';
    close = 'possible';
  }
  return close;
}

/** The first email, and the next one that is surely another and did not go within a day of it. */
export function nextAfterFirst({sends}:KnownSends) {
  const [first,...rest] = sends;
  const next = first?.sure ? rest.find(item=>item.sure && !surelyWithinDay(first.when,item.when) && entriesDiffer(first,item)) : undefined;
  return first?.send.at && next?.send.at ? [{at:first.send.at},{at:next.send.at}] : null;
}
