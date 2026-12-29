import {formatDateTime,formatDay} from '../../operator/ui/formatters';
import type {ActualSend,PlannedPerson,PlannedSend,StopMark} from '../model';

export const count = (n:number, one:string, many = `${one}s`) => `${n.toLocaleString('en-AU')} ${n===1 ? one : many}`;
export const day = (at:string) => formatDay(at);
export const when = (send:{at:string|null;dayOnly:boolean}) => !send.at ? 'Time unknown' : send.dayOnly ? day(send.at) : formatDateTime(send.at);
export const plannedWhen = (send:PlannedSend) => send.sendAt ? `${Date.parse(send.sendAt)<Date.now() ? 'Would have gone ' : ''}${formatDateTime(send.sendAt)}`
  : send.kind==='draft' ? 'When someone approves it' : 'No time given';
export const sourceWords:Record<ActualSend['source'],string> = {log:'Your old tool',mailbox:'Connected mailbox',old_crm:'Your old CRM',by_hand:'Sent by hand',orbit:'Orbit'};

/** "May ask us to stop, in Notes. Row 4 of fair-list.csv." The note itself is only in the original file. */
export const mayAsk = (marks:StopMark[]) => ({where:`May ask us to stop, in ${[...new Set(marks.map(({column})=>column))].join(', ')}.`,
  rows:marks.map(({log,row})=>`row ${row} of ${log}`).filter((row,index,all)=>all.indexOf(row)===index).join(', ')});

/** How far the nearest earlier contact sits from the planned send, in words a person would use. */
export function collision(person:PlannedPerson, send:PlannedSend) {
  const outside = person.actual.filter(item=>item.source!=='orbit'), timed = outside.filter(item=>item.at);
  if (!timed.length) return 'Already contacted, time unknown';
  if (!send.sendAt) return `Already contacted ${day(timed.at(-1)!.at!)}`;
  const at = Date.parse(send.sendAt);
  const nearest = timed.reduce((best,item)=>Math.abs(Date.parse(item.at!)-at)<Math.abs(Date.parse(best.at!)-at) ? item : best);
  const gap = at-Date.parse(nearest.at!), days = Math.round(Math.abs(gap)/86_400_000);
  if (day(nearest.at!)===day(send.sendAt)) return 'Already contacted the same day';
  const distance = count(Math.max(days,1),'day');
  return gap>0 ? `Already contacted ${distance} earlier` : `Contacted again ${distance} later`;
}
