import {readableText} from '../src/core/features/imports/readable-text';
import {sourceInstant} from '../src/core/features/imports/source-time';
import {find, type Choices, type Finding, type Row, type Table} from './pipedrive-tables';

export interface Links {company_ids:string; contact_ids:string; deal_ids:string}
export interface Entry {kind:'note'|'call'|'meeting'|'task'; origin:Omit<Finding,'reason'>; cells:Record<string,string>}
interface Clock {now:number; timezone:string}
const linked = (links:Links) => !!(links.company_ids || links.contact_ids || links.deal_ids);

/**
 * Work already done becomes history. Work still to do, planned or overdue, becomes a task for the same person at the same hour.
 * A task in Orbit is on one record, the deal when there is one, so its notes name the person to call or visit.
 */
export function activities(table:Table, choices:Choices, links:(row:Row)=>Links, personName:(id:string)=>string, {now,timezone}:Clock){
 const column = (...names:string[]) => find(table.headers,...names), at = (row:Row,name:string|undefined) => name ? row.values[name] : '';
 const [title,type,date,time,done,doneAt,length,who,words,place] = [column('subject'),column('type'),column('due date'),column('due time'),column('done'),column('marked as done time'),column('duration'),column('assigned to user','user'),column('note'),column('location')];
 if(!title || !type || !date || !done) throw new Error(`${table.file} needs the columns Subject, Type, Due date and Done, or nobody can tell planned work from history.`);
 const entries:Entry[] = [], rejected:Finding[] = [], warnings:Finding[] = [];
 for(const row of table.rows){
  const origin = {kind:'activity', file:table.file, row:row.line, id:row.id}, own = links(row), subject = at(row,title) || at(row,type), kind = at(row,type), clock = at(row,time);
  const when = [at(row,date),clock].filter(Boolean).join(' '), finished = /^(done|yes|true|1)$/i.test(at(row,done)), note = readableText(at(row,words)), minutes = /^(\d+):(\d{2})/.exec(at(row,length));
  const refuse = (reason:string) => rejected.push({...origin,reason});
  const what = `“${subject}”${when ? ` on ${when}` : ''}${at(row,who) ? `, ${at(row,who)}` : ''}`;
  if(!linked(own)) {refuse(`${what} belongs to no person, organization or deal. Orbit keeps work on a record, so put it on one in Pipedrive or in somebody’s calendar.`); continue;}
  const visit = choices.visits.includes(kind), call = kind.toLowerCase()==='call';
  if(finished){
   const due = when ? sourceInstant(when,timezone) : '', marked = at(row,doneAt) ? sourceInstant(at(row,doneAt),timezone) : '';
   const occurred = due && clock && Date.parse(due)<=now ? due : marked || due;
   if(!occurred || Date.parse(occurred)>now) {refuse(`${what} is marked done, but the export gives no moment in the past for it.`); continue;}
   // A call or visit in Orbit has a length. One Pipedrive kept no length for stays a note, so nobody reads it as zero minutes.
   const history = minutes && (call || visit) ? call ? 'call' : 'meeting' : 'note';
   const kept = [at(row,place) ? `Location: ${at(row,place)}` : '',history==='note' && minutes ? `Length ${at(row,length)}` : ''].filter(Boolean).join('. ');
   entries.push({kind:history, origin, cells:{id:`activity-${row.id}`,text:[history==='note' || visit && kind!=='Meeting' ? `${kind}: ${subject}` : subject,kept,note].filter(Boolean).join('\n'),occurred_at:occurred,
    ...history==='note' ? {} : {duration:String(Number(minutes![1])*60+Number(minutes![2]))},owner:at(row,who),...own}});
   continue;
  }
  if(!at(row,date)) {refuse(`${what} has no due date. Give it one in Pipedrive.`); continue;}
  if(!clock) warnings.push({...origin,reason:'Pipedrive has a day but no time for this. Orbit needs one, so it stands at 09:00 and its notes say so.'});
  const details = [kind,own.deal_ids && own.contact_ids ? `With ${personName(own.contact_ids)}` : '',at(row,place),minutes ? `Planned length ${at(row,length)}` : '',clock ? '' : 'No time was set in Pipedrive.'].filter(Boolean).join('. ');
  entries.push({kind:'task', origin, cells:{id:row.id,title:subject,text:[details,note].filter(Boolean).join('\n\n'),due_at:sourceInstant(`${at(row,date)} ${clock || '09:00'}`,timezone),
   status:'NOT_STARTED',task_type:call ? 'CALL' : visit ? 'MEETING' : /^e-?mail$/i.test(kind) ? 'EMAIL' : 'OTHER',owner:at(row,who),...own}});
 }
 return {entries, rejected, warnings};
}

export function notes(table:Table, links:(row:Row)=>Links, {timezone}:Clock){
 const text = table.column('text'), date = table.column('occurred_at'), who = table.column('owner');
 if(!text || !date) throw new Error(`${table.file} needs the columns Content and Add time.`);
 const entries:Entry[] = [], rejected:Finding[] = [];
 for(const row of table.rows){
  const origin = {kind:'note', file:table.file, row:row.line, id:row.id}, own = links(row);
  if(!linked(own)) rejected.push({...origin,reason:'This note belongs to no person, organization or deal in the export.'});
  else entries.push({kind:'note', origin, cells:{id:row.id,text:row.values[text],occurred_at:sourceInstant(row.values[date],timezone),owner:who ? row.values[who] : '',...own}});
 }
 return {entries, rejected};
}
