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
 return {midSequence,unanswered};
}
type OpenWork = ReturnType<typeof openWork>;

/** The same work with the records to open in Orbit; null when a record did not come. */
export const inOrbit = ({midSequence,unanswered}:OpenWork, find:(kind:'contact'|'deal',id:string)=>string|null) => ({
 midSequence:midSequence.map(row=>({...row,orbitContact:find('contact',row.contact)})),
 unanswered:unanswered.map(row=>({...row,orbitContacts:row.contacts.map(id=>find('contact',id)),orbitDeals:row.deals.map(id=>find('deal',id))})),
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
