import {formatDateTime,formatDay,workspaceLocalInput} from '../../operator/ui/formatters';
import type {ActualSend,FileRow,PlannedPerson,PlannedSend,StopMark} from '../model';

export const count = (n:number, one:string, many = `${one}s`) => `${n.toLocaleString('en-AU')} ${n===1 ? one : many}`;
export const day = (at:string) => formatDay(at);
export const when = (send:{at:string|null;dayOnly:boolean}) => !send.at ? 'Time unknown' : send.dayOnly ? day(send.at) : formatDateTime(send.at);
export const plannedWhen = (send:PlannedSend) => send.sendAt ? `${Date.parse(send.sendAt)<Date.now() ? 'Would have gone ' : ''}${formatDateTime(send.sendAt)}`
  : send.kind==='draft' ? 'When someone approves it' : 'No time given';
export const sourceWords:Record<ActualSend['source'],string> = {log:'Your old tool',mailbox:'Connected mailbox',old_crm:'Your old CRM',by_hand:'Sent by hand',orbit:'Orbit'};

/** "May ask us to stop, in Notes. Row 4 of fair-list.csv." The note itself is only in the original file. */
export const mayAsk = (marks:StopMark[]) => ({where:`May ask us to stop, in ${[...new Set(marks.map(({column})=>column))].join(', ')}.`,
  rows:marks.map(({log,row})=>`row ${row} of ${log}`).filter((row,index,all)=>all.indexOf(row)===index).join(', ')});

/** "Row 6 of night-export.csv: wants no more email, or no reason given." */
export const rowSays = ({log,row,why}:FileRow) => `Row ${row} of ${log}: ${why}.`;

/** The step of a send in words. A bare number is no name. */
const stepOf = ({step}:ActualSend) => !step ? '' : /^\d+$/.test(step) ? `, step ${step}` : `, ${step}`;
const wallTime = (at:string) => Date.parse(`${workspaceLocalInput(at)}Z`), dayMs = 86_400_000, dateOf = (wall:number) => Math.floor(wall/dayMs);
/** The time between a send and the planned one on the workspace clock, so a clock change adds or takes nothing. Only days that passed in full count:
 * six and a half days is 6. A send known by its date alone counts by date, and says so. */
function distance(send:ActualSend, planned:string) {
  const from = wallTime(send.at!), to = wallTime(planned), dates = Math.abs(dateOf(to)-dateOf(from));
  if (!dates) return null;
  if (send.dayOnly) return {apart:count(dates,'day'),basis:' by date'};
  const full = Math.floor(Math.abs(to-from)/dayMs);
  return {apart:full ? count(full,'day') : 'less than a day',basis:''};
}

/** How far the nearest earlier contact sits from the planned send, in words a person would use. */
export function collision(person:PlannedPerson, send:PlannedSend) {
  const outside = person.actual.filter(item=>item.source!=='orbit'), timed = outside.filter(item=>item.at);
  if (!timed.length) return 'Already contacted, time unknown';
  const more = timed.length<outside.length ? '. Another time is unknown' : '';
  if (!send.sendAt) return `Already contacted ${day(timed.at(-1)!.at!)}${stepOf(timed.at(-1)!)}${more}`;
  const at = Date.parse(send.sendAt);
  const nearest = timed.reduce((best,item)=>Math.abs(Date.parse(item.at!)-at)<Math.abs(Date.parse(best.at!)-at) ? item : best);
  const gap = distance(nearest,send.sendAt);
  const said = !gap ? 'Already contacted the same day' : at>Date.parse(nearest.at!) ? `Already contacted ${gap.apart} earlier${gap.basis}` : `Contacted again ${gap.apart} later${gap.basis}`;
  return said+stepOf(nearest)+more;
}
/** "1 earlier email known, 1 more possible." Beside a send of Orbit's own it says that these are the others. */
export function sentOutside({actual,sentOutside:{known,possible,unresolved}}:PlannedPerson) {
  if (!known && !possible && !unresolved) return null;
  const others = actual.some(({source})=>source==='orbit') ? 'Outside Orbit: ' : '';
  return `${others}${count(known,'earlier email')}${possible ? ` known, ${possible} more possible` : ''}.${unresolved ? ' A reply, stop or bounce fits more than one of them. It is no email of its own.' : ''}`;
}
/** An answer comes first: it matters more than when the email went. */
export const answered = (person:PlannedPerson) => !person.replied ? '' : person.identity==='contact' ? 'Replied · ' : 'This mailbox replied · ';
