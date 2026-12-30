import {RecordError} from '../records/shared';
import {knownSends,nextAfterFirst} from './known-sends';
import type {LoggedEntry} from './log-history';
import type {ActualSend,PlannedPerson,SwitchOnPlan} from './model';
import {nameKey,saysReplied} from './send-log';

/** Which way did better. Null unless the records themselves show it. */
export type Better = 'old'|'new'|'same'|null;
export interface ReplayMeasure {label:string;old:string|null;new:string|null;better:Better}
export interface ReplayExample {at:string;title:string;old:string|null;new:string|null;better:Better;note?:string;url?:string}
export interface Replay {
  basis:'replay'; period:{from:string;to:string}; ran_at:string; cases:number; headline:string;
  measures:ReplayMeasure[]; examples:ReplayExample[]; not_compared:string[]; url:string;
}
interface Period {from:string;to:string}
interface Email {at:string}

const dayMs = 86_400_000, mostExamples = 12;
const count = (n:number, one:string, many = `${one}s`) => `${n.toLocaleString('en-AU')} ${n===1 ? one : many}`;
const people = (n:number) => count(n,'person','people'), emails = (n:number) => count(n,'email');
const day = (at:string) => new Intl.DateTimeFormat('en-AU',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'}).format(new Date(at));
const days = (from:string, to:string) => (Date.parse(to)-Date.parse(from))/dayMs;
const withinDay = (first:Email, next:Email) => days(first.at,next.at)<=1;
const twiceInADay = (sends:Email[]) => sends.some((send,index)=>index>0 && withinDay(sends[index-1]!,send));

/** One person in the period: what went, and which of the planned emails Orbit would have let go. */
function look(person:PlannedPerson, evidence:Map<ActualSend,LoggedEntry>, {from,to}:Period) {
  const inside = (at:string|null):at is string => at!==null && at>=from && at<to;
  const {actual,blocked,blockedSince,customerSince} = person;
  const theirs = knownSends(actual.filter(send=>send.source==='log'),evidence,{from,to}), dated = theirs.sends.map(item=>({...item,send:{...item.send,at:item.send.at!}}));
  const old = dated.map(({send})=>send), sure = dated.flatMap(item=>item.sure ? [item.send] : []);
  const planned = person.planned.flatMap(send=>inside(send.sendAt) ? [{at:send.sendAt}] : []).sort((a,b)=>a.at.localeCompare(b.at));
  // Orbit could not have refused for a stop it recorded only after the email's time.
  const allowed = planned.filter(send=>!blocked || (blockedSince!==null && blockedSince>send.at));
  // Orbit takes over at the start of the period, so what the scripts sent before then, or at an unknown time, holds a planned email back.
  const before = (send:Email) => actual.some(item=>item.source==='log' ? !item.at || item.at<from : item.source!=='orbit' && (!item.at || item.at<send.at));
  const mine = allowed.filter(send=>!before(send)), newcomer = !actual.some(send=>send.source==='log' && (!send.at || send.at<from));
  const afterwards = (sends:Email[], since:string|null) => since ? sends.filter(send=>send.at>=since) : [];
  // A reply counts for the last email that went before it.
  const replied = theirs.replied==='known' || person.replies.some(at=>{
    const last = actual.filter(send=>send.at && send.at<=at).at(-1);
    return sure.some(send=>send.id===last?.id);
  });
  return {person,theirs,old,sure,planned,mine,newcomer,replied,held:allowed.length>0 && !mine.length,refused:planned.length>0 && !allowed.length,
    stoppedOld:afterwards(sure,blocked && blockedSince),customerOld:afterwards(sure,customerSince),customerMaybe:Boolean(customerSince) && theirs.sends.some(({when})=>when.to>=Date.parse(customerSince!)),customerNew:afterwards(mine,customerSince)};
}
type Look = ReturnType<typeof look>;

/** The middle number of days between a first email and the next one at least a day later. */
function followUpDays(runs:(Email[]|null)[]) {
  const gaps = runs.flatMap(run=>run ? [days(run[0]!.at,run[1]!.at)] : []).sort((a,b)=>a-b);
  if (!gaps.length) return null;
  const middle = (gaps[(gaps.length-1)>>1]!+gaps[gaps.length>>1]!)/2;
  // Never rounded up: six and a half days is not seven.
  return `${Math.floor(middle*10)/10} (${people(gaps.length)})`;
}

/** Someone answered whom no planned email names, or nobody can tell who did. */
function answeredUnplanned({person,theirs,planned}:Look) {
  if (person.identity!=='ambiguous') return false;
  const wanted = new Set(person.planned.flatMap(({name,sendAt})=>name && planned.some(send=>send.at===sendAt) ? [nameKey(name)] : []));
  return theirs.unresolved || theirs.sends.some(({send})=>saysReplied(send.status ?? '') && (send.names || !send.name || !wanted.has(nameKey(send.name))));
}

/** Whether the loaded logs reach over the whole period, some of it or none of it. */
function reach(logs:SwitchOnPlan['logs'], {from,to}:Period) {
  const spans = logs.flatMap(log=>log.coveredFrom && log.coveredTo ? [{from:log.coveredFrom,to:log.coveredTo}] : []).sort((a,b)=>a.from.localeCompare(b.from));
  let reached = from;
  for (const span of spans) if (span.from<=reached && span.to>reached) reached = span.to;
  return reached>=to ? 'all' : spans.some(span=>span.from<to && span.to>=from) ? 'part' : 'none';
}

/** The switch-on comparison over a past period, in the form every Run uses to say what it would have done.
 * It reads the plan alone. Nobody is named in it, and nothing a person or a file wrote is repeated. */
export function replay({plan,evidence}:{plan:SwitchOnPlan;evidence:Map<ActualSend,LoggedEntry>}, period:Period, links:{page:string;contact:(id:string)=>string}):Replay {
  if (plan.counts.shown<plan.counts.sends) throw new RecordError(400,'Too many planned emails touch this period to compare them all. Name a shorter period.');
  const cases = plan.people.map(person=>look(person,evidence,period)).filter(item=>item.old.length || item.theirs.unresolved || item.planned.length);
  const shared = cases.some(item=>item.person.identity==='ambiguous');
  const overlap = cases.some(item=>item.theirs.unresolved || item.old.some(send=>send.possibleOverlap));
  const covered = reach(plan.logs,period), logged = covered!=='none', hasPlan = cases.some(item=>item.planned.length);
  const unread = plan.logs.reduce((sum,log)=>sum+new Set(log.reading.reports.flatMap(report=>['refused','partial'].includes(report.kind) ? report.rows : [])).size,0);
  // Only then is a count of what the scripts did a total. Otherwise it is what is known.
  const whole = covered==='all' && !unread;
  const total = (test:(item:Look)=>unknown) => cases.filter(test).length;
  // Who was a customer and who had said no is written on the people Orbit holds. Nobody can be counted before they are brought in.
  const outside = total(item=>!item.person.contactId), recorded = whole && !outside;
  // What may be one email in two files, or may lie outside the dates, is never in the known number.
  const known = (n:number, sure = whole, more = 0) => logged ? `${n}${more ? ` known, ${more} more possible` : sure ? '' : ' known'}` : null, would = (n:number, sure = true) => hasPlan ? `${n}${sure ? '' : ' known'}` : null;
  /** Fewer is better. More on Orbit's side proves nothing while some of what the scripts sent may be missing. */
  const fewer = (before:number, after:number, sure = whole):Better => !logged || !hasPlan ? null : after<before ? 'new' : !sure ? null : after>before ? 'old' : 'same';
  const compared = (label:string, before:(item:Look)=>unknown, perhaps:(item:Look)=>unknown, after:(item:Look)=>unknown):ReplayMeasure => {
    const more = total(item=>!before(item) && perhaps(item));
    return {label,old:known(total(before),whole,more),new:would(total(after)),better:fewer(total(before),total(after),whole && !more)};
  };

  const stopped = total(item=>item.stoppedOld.length), undated = total(item=>item.person.blocked && item.old.length && !item.stoppedOld.length), replies = total(item=>item.replied), repliesMaybe = total(item=>!item.replied && item.theirs.replied==='possible'), held = total(item=>item.held);
  // Someone who now wants no email may have replied to say so.
  const missed = (item:Look) => hasPlan && item.replied && !item.planned.length && !item.person.blocked;
  // At a shared mailbox a plan for one name says nothing of the other who may have answered.
  const maybeMissed = (item:Look) => hasPlan && !item.person.blocked && !missed(item) && (item.planned.length ? item.replied && answeredUnplanned(item) : item.theirs.replied==='possible');
  const customers = total(item=>item.customerOld.length), customersMaybe = total(item=>!item.customerOld.length && item.customerMaybe), customersNew = total(item=>item.customerNew.length);
  const wrote = total(item=>item.sure.length), wroteMaybe = total(item=>item.old.length)-wrote, wouldWrite = total(item=>item.mine.length);
  const measures:ReplayMeasure[] = [
    {...compared('People written to',item=>item.sure.length,item=>item.old.length,item=>item.mine.length),better:null},
    // A second email can be a follow-up, so the number alone favours neither.
    {...compared('People written to twice or more',item=>item.theirs.known>1,item=>item.old.length>1,item=>item.mine.length>1),better:null},
    compared('People written to twice within a day',item=>item.theirs.close==='known',item=>item.theirs.close,item=>twiceInADay(item.mine)),
    // Orbit refuses these whatever is planned. A stop it holds without an earlier date may have been one already.
    {label:'People who had said no (opted out, bounced or marked do not contact)',old:!logged ? null : undated ? `${stopped} known, ${undated} more not sure` : known(stopped,recorded),new:'0',better:stopped ? 'new' : recorded && !undated ? 'same' : null},
    {label:'People who were customers already (they or their company had a won deal)',old:known(customers,recorded,customersMaybe),new:would(customersNew,!outside),better:fewer(customers,customersNew,recorded && !customersMaybe)},
    {label:'Days from first email to follow-up (middle value)',old:followUpDays(cases.flatMap(item=>item.newcomer ? [nextAfterFirst(item.theirs)] : [])),new:followUpDays(cases.map(({mine:[first,...rest]})=>{ const next = first && rest.find(send=>!withinDay(first,send)); return first && next ? [first,next] : null; })),better:null},
    {label:'People known to have replied from file reports or linked mail',old:logged ? `${replies} known${repliesMaybe ? `, ${repliesMaybe} more possible` : ''}` : null,new:null,better:null},
    {label:'People who replied and whom Orbit had no plan to write to',old:logged && hasPlan ? `${total(missed)} known${total(maybeMissed) ? `, ${total(maybeMissed)} more possible` : ''}` : null,new:would(0),better:total(missed) ? 'old' : null},
  ];

  // The end is not included, so a period up to midnight ends on the day before.
  const span = `From ${day(period.from)} to ${day(new Date(Date.parse(period.to)-1).toISOString())} (UTC)`, mark = (condition:number|boolean, words:string) => condition ? words : '';
  const saved = cases.flatMap(item=>item.person.planned.flatMap(send=>send.sendAt && send.sendAt>=period.from && send.sendAt<period.to ? [send.savedAt] : [])).sort().at(-1);
  const recipients = (n:number) => shared ? count(n,'mailbox or linked contact','mailboxes or linked contacts') : people(n);
  const theirs = wrote || wroteMaybe ? `your scripts wrote to ${whole && !wroteMaybe ? '' : 'at least '}${recipients(wrote)}${mark(stopped,`, ${stopped} already marked not to contact`)}` : `${whole ? 'your log shows' : 'what could be read of your log shows'} nobody written to`;
  const ours = `Orbit would have written to ${recipients(wouldWrite)}${mark(held,` and held ${held} back for you to decide`)}`;
  const headline = logged && hasPlan ? `${span}, ${theirs}, while ${ours}${mark(total(missed),`. Orbit had no plan for ${recipients(total(missed))} with a recorded reply`)}.`
    : logged ? `${span}, ${theirs}, but what Orbit would have sent is unknown because no emails are planned for those dates.`
    : hasPlan ? `${span}, ${ours}, but no log of what your scripts sent covers those dates, so who had already been written to is unknown.`
    : `${span}, Orbit has no log of what your scripts sent and no planned emails, so there is nothing to compare yet.`;

  return {
    basis:'replay',period:{from:period.from,to:period.to},ran_at:plan.asOf,cases:cases.length,measures,
    headline:headline + mark(shared,' Names differ for at least one mailbox. The number of individuals is uncertain.')
      + mark(overlap,' Some reports may overlap. Check the original files before counting separate sends.'),
    examples:choose(cases.map(item=>example(item,{from:period.from,logged,whole,hasPlan,missed:missed(item),fewer,contact:links.contact}))),
    not_compared:[
      !logged ? 'No log of what your scripts sent covers these dates, so who was already written to is unknown, not clear.'
        : !whole && `Your scripts may have sent more than is counted, because ${[
          covered==='part' && `your logs do not cover all of these dates (they run from ${day(plan.coverage!.from!)} to ${day(plan.coverage!.to!)})`,
          unread>0 && `${count(unread,'row')} in your logs could not be fully read`].filter(Boolean).join(' and ')}.`,
      saved ? `Orbit's side is a plan last saved on ${day(saved)}, ${saved>period.from ? 'so it may draw on what had already happened' : 'before these dates'}. It assumes your scripts stopped and Orbit started on ${day(period.from)}, so anyone written to before then is held back for you. Had Orbit been in use earlier, it might have written to some of them. It does not replay sending hours, daily limits, permission checks or your own yes.`
        : 'No planned email has a time in this period, so what Orbit would have sent is unknown.',
      'An email that was never sent cannot show whether it would have brought a reply.',
      `Orbit knows customers only from won deals. Replies include unverified reports in the logs as well as linked mail${mark(outside,`, and ${outside} of these ${people(cases.length)} ${outside===1 ? 'is' : 'are'} not in Orbit. Bring them and their deals over and run this again to count them`)}.`,
      `Orbit's 0 for people who had said no is its rule, not a count: it refuses everyone it holds a stop for, and cannot know of a no that never reached it.${undated ? ` ${people(undated)} your scripts wrote to ${undated===1 ? 'is' : 'are'} marked not to contact now, but Orbit recorded that later or without a date, so whether they had already said no is unknown.` : ''}`,
      'Emails sent by hand, from a connected mailbox or by Orbit itself are not counted as your scripts\' emails.',
    ].filter(sentence=>typeof sentence==='string'),
    url:links.page,
  };
}

interface Facts {from:string;logged:boolean;whole:boolean;hasPlan:boolean;missed:boolean;fewer:(before:number,after:number)=>Better;contact:(id:string)=>string}
interface Ranked {rank:number;example:ReplayExample}

/** The one thing most worth saying about a person, worst first. */
function example(item:Look, {from,logged,whole,hasPlan,missed,fewer,contact}:Facts):Ranked {
  const {person,theirs,old,planned,mine,held,refused,stoppedOld,customerOld,customerNew} = item, first = old[0] ?? planned[0] ?? {at:from};
  const known = theirs.known, more = old.length-known;
  const base = {at:first.at,old:!logged ? null : old.length ? more ? `${known ? `${emails(known)} known` : 'No known email'}, ${more} more possible` : emails(known) : whole && !theirs.unresolved ? 'No email' : 'No known email',
    new:!hasPlan ? null : mine.length ? emails(mine.length) : refused ? 'No email: Orbit refuses it' : held ? 'Held back for you to decide' : 'No email planned',
    better:null,...(person.contactId ? {url:contact(person.contactId)} : {})};
  // An answer, stop or bounce that fits several emails is said beside their number, never added to it.
  const say = (rank:number, title:string, more:Partial<ReplayExample> = {}):Ranked => {
    const example:ReplayExample = {...base,title,...more};
    return {rank,example:theirs.unresolved && example.old ? {...example,old:`${example.old}. A reply, stop or bounce fits more than one`} : example};
  };
  const twice = theirs.close==='known', twiceNew = twiceInADay(mine);
  if (stoppedOld.length) return say(0,'Written to after they opted out, bounced or were marked do not contact',{at:stoppedOld[0]!.at,old:emails(stoppedOld.length),new:'No email: Orbit refuses it',better:'new',
    note:`Orbit had recorded the stop on ${day(person.blockedSince!)}.`});
  if (customerOld.length || customerNew.length) return say(1,'Written to when already a customer',{at:(customerOld[0] ?? customerNew[0])!.at,better:fewer(customerOld.length ? 1 : 0,customerNew.length ? 1 : 0),
    note:`Their first won deal closed on ${day(person.customerSince!)}.${customerNew.length ? ' Orbit does not hold an email back for this by itself.' : ''}`});
  const spaced = (side:string|null, sends:Email[], close:boolean) => sends.length>1 ? `${side}, ${close ? 'two within a day' : 'more than a day apart'}` : side;
  if (twice || twiceNew) return say(2,person.contactId ? 'Two entries for one linked contact within a day' : 'Two entries for one mailbox within a day',
    {old:more && !twice ? base.old : spaced(base.old,old,twice),new:spaced(base.new,mine,twiceNew),better:fewer(twice ? 1 : 0,twiceNew ? 1 : 0)});
  if (theirs.close) return say(2.5,'Entries within a day that may be one email or two',{note:'Check the original files before counting them.'});
  if (missed) return say(3,'Replied to your email, and Orbit had no plan to write',{better:'old',note:'A reported or linked reply does not tell us whether the answer was yes or whether they would have replied to Orbit.'});
  if (person.blocked) return say(old.length || mine.length ? 4 : 6,old.length || mine.length ? 'Now marked not to contact, but not known at the time' : 'Planned, but marked not to contact',
    {note:person.blockedSince ? `Orbit recorded the stop on ${day(person.blockedSince)}.` : 'Orbit holds no date for this.'});
  if (held) return say(5,'Already written to before the email Orbit had planned',{note:'Orbit does not send an agent\'s first email to someone already written to unless you approve it.'});
  const note = item.replied ? {note:'A file or linked mail reports a reply. Whether they would have replied to Orbit is unknown.'} : {};
  return old.length && mine.length ? say(7,'Written to either way',note) : old.length ? say(8,'Only your scripts wrote',note)
    : say(9,logged ? 'Only Orbit would have written' : 'Orbit would have written; whether your scripts already had is unknown');
}

/** The worst come first, and one common kind cannot crowd out the others. */
function choose(all:Ranked[]):ReplayExample[] {
  const seen = new Map<number,number>(), order = (a:Ranked, b:Ranked) => a.rank-b.rank || a.example.at.localeCompare(b.example.at);
  return all.sort(order).map(item=>{ const turn = seen.get(item.rank) ?? 0; seen.set(item.rank,turn+1); return {item,turn}; })
    .sort((a,b)=>a.turn-b.turn || a.item.rank-b.item.rank).slice(0,mostExamples).map(({item})=>item).sort(order).map(item=>item.example);
}
