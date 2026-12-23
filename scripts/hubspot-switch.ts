import {sourceMoment} from '../src/core/features/imports/source-time';
import {mailDirection, type ActivityItem} from './hubspot-activities';
import type {Table} from './hubspot-tables';

const day = 86_400_000;
interface Mail {id:string; at:string; from:'customer'|'company'; arrived:boolean; subject:string; contacts:string[]; deals:string[]}
export const mailLine = (item:ActivityItem & {associations?:Record<string,{results:{id:string}[]}>}):Mail => ({
 id:item.id, at:item.properties.hs_timestamp ?? '', from:mailDirection(item)==='received' ? 'customer' : 'company',
 arrived:item.properties.hs_email_status?.toUpperCase()!=='BOUNCED', subject:item.properties.hs_email_subject ?? '',
 contacts:item.associations?.contacts?.results.map(link=>link.id) ?? [], deals:item.associations?.deals?.results.map(link=>link.id) ?? [],
});

/** The work open on the day HubSpot stops: who is halfway through a sequence and what they already received,
 * and who wrote and got no answer. HubSpot exports no sequence step, so the emails say it.
 * `leaveAlone` says why a person may not be written to, whichever mailbox the next message would leave from. */
export function openWork(contacts:Table, mails:Mail[], leaveAlone:Map<string,string>, now:number){
 const column = (name:string) => contacts.headers.findIndex(header=>header.trim().toLowerCase()===name);
 const record = column('record id'), current = column('currently in sequence'), sequence = column('last sequence enrolled'), enrolled = column('last sequence enrolled date');
 const history = mails.filter(mail=>mail.arrived).sort((a,b)=>a.at.localeCompare(b.at));
 const midSequence = current<0 ? [] : contacts.rows.filter(row=>row[current]?.trim().toLowerCase()==='true').map(row=>{
  const id = row[record].trim(), since = enrolled<0 ? '' : row[enrolled]?.trim() ?? '';
  // The export gives local time without an offset, so allow a day either side of the enrolment.
  const from = Date.parse(since.slice(0,10)), own = history.filter(mail=>mail.contacts.includes(id) && !(Date.parse(mail.at)<from-day));
  const sent = own.filter(mail=>mail.from==='company'), last = sent.at(-1);
  return {contact:id,leaveAlone:leaveAlone.get(id) ?? null,sequence:sequence<0 ? '' : row[sequence]?.trim() ?? '',enrolled:since,
   emailsSent:sent.length,lastSentAt:last?.at ?? null,lastSubject:last?.subject ?? null,replied:own.some(mail=>mail.from==='customer')};
 });
 // Any later email with the same person or on the same deal settles a message, or is the one to answer instead.
 const shares = (a:Mail,b:Mail) => a.contacts.some(id=>b.contacts.includes(id)) || a.deals.some(id=>b.deals.includes(id));
 const unanswered = history.filter((mail,index)=>mail.from==='customer' && Date.parse(mail.at)>now-30*day && !history.slice(index+1).some(later=>shares(mail,later)))
  .map(({id,at,subject,contacts,deals})=>({email:id,at,subject,contacts,deals,leaveAlone:contacts.map(contact=>leaveAlone.get(contact)).find(Boolean) ?? null}));
 // HubSpot logs no email for a form, so the contact's newest form is all there is to say that somebody asked.
 const form = column('recent conversion'), submitted = column('recent conversion date');
 const newest = new Map(history.flatMap(mail=>mail.contacts.map(contact=>[contact,mail.at] as const)));
 const enquiries = submitted<0 ? [] : contacts.rows.filter(row=>row[submitted]?.trim()).map(row=>{
  const contact = row[record].trim();
  return {contact,form:form<0 ? '' : row[form]?.trim() ?? '',submitted:row[submitted].trim(),newestMail:newest.get(contact) ?? null,leaveAlone:leaveAlone.get(contact) ?? null};
 });
 return {midSequence,unanswered,enquiries,since:new Date(now-30*day).toISOString()};
}
type OpenWork = ReturnType<typeof openWork>;

/** The same work with the records to open in Orbit; null when a record did not come. The export gives the time of a form on the
 * workspace's clock. Any later email with the person answers it, or stands under `unanswered` itself. */
export const inOrbit = ({midSequence,unanswered,enquiries,since}:OpenWork, timezone:string, find:(kind:'contact'|'deal',id:string)=>string|null) => ({
 midSequence:midSequence.map(row=>({...row,orbitContact:find('contact',row.contact)})),
 unanswered:unanswered.map(row=>({...row,orbitContacts:row.contacts.map(id=>find('contact',id)),orbitDeals:row.deals.map(id=>find('deal',id))})),
 unansweredForms:enquiries.flatMap(({submitted,newestMail,...row})=>{
  const at = sourceMoment(submitted,timezone);
  if(!at) throw new Error(`Orbit cannot read the Recent Conversion Date “${submitted}” of contact ${row.contact}.`);
  return at<since || newestMail && Date.parse(newestMail)>Date.parse(at) ? [] : [{...row,at,orbitContact:find('contact',row.contact)}];
 }),
});

/** One line for each reason, with a few of its rows. The receipt file keeps every row. */
export function byReason(rows:{kind:string;id:string;reason:string}[]){
 const groups = new Map<string,{kind:string;reason:string;rows:number;ids:string[]}>();
 for(const {kind,id,reason} of rows){
  const key = `${kind}\n${reason}`, group = groups.get(key) ?? {kind,reason,rows:0,ids:[]};
  group.rows++;
  if(group.ids.length<5 && !group.ids.includes(id)) group.ids.push(id);
  groups.set(key,group);
 }
 return [...groups.values()].sort((a,b)=>b.rows-a.rows);
}
