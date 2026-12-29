import {companyStopStatements} from '../records/company-stops';
import {createId} from '../../shared/ids';
import {activeSuppressionTokens,keptStops,privacyMatcher} from '../records/suppression';
import {nativeMailDatabase} from './record-mail-storage';
import {websiteEnquiryBasis} from '../ingestion/source-authority';

/** The Do not contact list Orbit already kept, sorted for the company's mail relay. An opt-out there cannot be taken back, so the relay is
 * given only the people Orbit has a record of stopping. Orbit used to keep "no permission given" the same way as "asked to stop": the rest
 * are listed for a person to decide on. Nobody on either side is written to meanwhile. */
type Matcher=Awaited<ReturnType<typeof privacyMatcher>>;
/** What Orbit knows of how somebody without a recorded stop came to be Do not contact. */
export type UndecidedReason='marked'|'workflow'|'bounced'|'import'|'form'|'event'|'unknown';
export interface UndecidedPerson{email:string;name:string|null;contactId:string|null;why:UndecidedReason;said:string}
const said:Record<UndecidedReason,string>={
 marked:'Somebody here marked them Do not contact, and did not say why.',
 workflow:'A workflow marked them Do not contact.',
 bounced:'Email to them bounced.',
 import:'An import set them to Do not contact, without saying whether they had asked.',
 form:'They sent a form or an enquiry without agreeing to marketing.',
 event:'Made from a captured event, which is not permission to email.',
 unknown:'Orbit kept no reason.',
};
const lines=(values:readonly string[])=>JSON.stringify(values);

/** Whose stop the relay already has from Orbit, with when they said it if Orbit kept that. `earlier`: only given under another relay key, so it counts as a stop but not as passed on. */
export async function toldAmong(db:D1Database,match:Matcher,emails:readonly string[],earlier=false){
 const tokens=await Promise.all(emails.map(match)),told=new Map<string,string|null>();
 for(let from=0;from<emails.length;from+=1000)for(const row of (await db.prepare(`SELECT person,said_at FROM company_mail_told WHERE told_at IS ${earlier?'':'NOT '}NULL AND person IN(SELECT value FROM json_each(?))`)
  .bind(lines(tokens.slice(from,from+1000).flat())).all<{person:string;said_at:string|null}>()).results)told.set(row.person,row.said_at);
 return new Map(emails.flatMap((email,index)=>{const own=tokens[index]!.filter(token=>told.has(token));return own.length?[[email,own.map(token=>told.get(token)!).find(Boolean)??null] as const]:[];}));
}

export const relaySaid='The company’s mail relay';
const survivor=(id:string)=>`COALESCE((SELECT survivor_id FROM record_merge_claims WHERE record_type='contact' AND retired_id=${id}),${id})`;
/** Every record of a person telling the company to stop: which contact, which address, when it was recorded, when Orbit heard it, and where they
 * said it. The time heard is NULL where the record came later than the stop: a list, the relay's own word, or a person sorting out older ones. */
const stopRecords=[
 `SELECT NULL,lower(trim(json_extract(payload_json,'$.email'))),received_at,received_at,'Orbit, an unsubscribe on record' FROM signals
  WHERE type='email.unsubscribed' AND json_valid(payload_json) AND json_extract(payload_json,'$.email') IS NOT NULL`,
 `SELECT ${survivor('l.record_id')},NULL,s.received_at,s.received_at,'Orbit, an unsubscribe on record' FROM signals s JOIN signal_links l ON l.signal_id=s.id AND l.record_type='contact'
  WHERE s.type='email.unsubscribed' AND (s.payload_json IS NULL OR json_valid(s.payload_json) AND json_extract(s.payload_json,'$.email') IS NULL)`,
 `SELECT ${survivor('entity_id')},NULL,occurred_at,CASE WHEN action='contact.opted_out' AND json_extract(details_json,'$.source') IN('mail relay','mail relay list') THEN NULL ELSE occurred_at END,
   CASE WHEN action='contact.refusal_recorded' THEN 'Orbit, recorded by an agent: '||COALESCE(json_extract(details_json,'$.source'),'no place given')
    ELSE CASE json_extract(details_json,'$.source') WHEN 'mail relay' THEN '${relaySaid}' WHEN 'mail relay list' THEN 'Orbit, a person here says that they asked' ELSE 'Orbit, the stop link in a message' END END
  FROM audit_entries WHERE entity_type='contact' AND action IN('contact.opted_out','contact.refusal_recorded')`,
 `SELECT ${survivor('m.contact_id')},lower(trim(m.recipient_email)),t.recorded_at,t.recorded_at,CASE t.kind WHEN 'provider.spamreport' THEN 'Orbit, a message reported as spam' ELSE 'Orbit, the unsubscribe link in a message' END FROM timeline_entries t
  JOIN (SELECT id,contact_id,recipient_email FROM outbound_messages UNION ALL SELECT id,contact_id,recipient_email FROM record_mail_outbound_messages) m ON m.id=json_extract(t.payload_json,'$.messageId')
  WHERE t.kind IN('provider.unsubscribe','provider.group_unsubscribe','provider.spamreport')`,
 `SELECT ${survivor('r.record_id')},NULL,t.recorded_at,t.recorded_at,'Orbit, a call or meeting' FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id AND r.record_type='contact'
  WHERE t.kind='prospect.reserved.reported' AND json_extract(t.payload_json,'$.outcome')='stop'`,
 `SELECT ${survivor('p.record_id')},NULL,p.decided_at,p.decided_at,'Orbit, a reply that a person here read as a stop' FROM capture_proposals p JOIN signals s ON s.id=p.signal_id
  WHERE p.kind='do_not_contact' AND p.status='accepted' AND s.type<>'email.bounced'`,
 `SELECT NULL,lower(trim(r.mailbox)),json_extract(s.value_json,'$.at'),NULL,'Orbit, an imported list' FROM crm_import_references r JOIN crm_import_stops s ON s.id=r.record_id WHERE r.record_kind='suppression' AND r.mailbox IS NOT NULL
  AND json_type(s.value_json,'$.asked') IS NULL`,
 `SELECT NULL,lower(trim(item.value)),json_extract(s.value_json,'$.at'),NULL,'Orbit, an imported list' FROM crm_import_stops s,json_each(s.value_json,'$.asked') item`
];

const linkedEntry=(test:string)=>`EXISTS(SELECT 1 FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id WHERE r.record_type='contact' AND r.record_id=c.id AND (${test}))`;
const reason=`CASE WHEN ${linkedEntry("t.kind='workflow.record_changed' AND json_extract(t.payload_json,'$.field')='contactability'")} THEN 'workflow'
 WHEN ${linkedEntry("t.kind='record.updated' AND json_extract(t.payload_json,'$.text') LIKE '%Contactability%'")} THEN 'marked'
 WHEN ${linkedEntry("t.kind='provider.bounce' OR (t.kind='message.returned' AND json_extract(t.payload_json,'$.status') LIKE '5.%')")} OR EXISTS(SELECT 1 FROM signal_links l JOIN signals s ON s.id=l.signal_id WHERE l.record_type='contact' AND l.record_id=c.id AND s.type='email.bounced') THEN 'bounced'
 WHEN EXISTS(SELECT 1 FROM marketing_form_submissions f WHERE f.contact_id=c.id) OR EXISTS(SELECT 1 FROM signal_links l JOIN signals s ON s.id=l.signal_id
  WHERE l.record_type='contact' AND l.record_id=c.id AND s.linking_basis='${websiteEnquiryBasis}') THEN 'form'
 WHEN ${linkedEntry("t.kind IN('contactability.started','capture.contact_created')")} THEN 'event' ELSE 'unknown' END`;

/** `origin` for an address known only outside contacts, or from an import: `old-import` did not keep whether they had asked. */
interface Stopped{email:string;contactId:string|null;origin:'bounce'|'import'|'old-import'|null}
/** Everybody Orbit holds back whose address it still has, with the keyed tokens of each. */
async function heldPeople(db:D1Database){
 const active=await activeSuppressionTokens(db),match=await privacyMatcher(db,active.size?undefined:[]),tokens=new Map<string,string[]>();
 const rows=active.size?(await db.prepare(`SELECT email,max(contact_id) AS contactId,max(origin) AS origin FROM (
    SELECT lower(trim(email)) AS email,id AS contact_id,NULL AS origin FROM contacts WHERE contactability='do_not_contact' AND email IS NOT NULL
    UNION ALL SELECT lower(trim(a.identity_key)),c.id,NULL FROM record_aliases a JOIN contacts c ON c.id=a.survivor_id WHERE a.record_type='contact' AND c.contactability='do_not_contact'
    UNION ALL SELECT lower(trim(json_extract(payload_json,'$.email'))),NULL,CASE type WHEN 'email.bounced' THEN 'bounce' END FROM signals WHERE type IN('email.unsubscribed','email.bounced') AND json_valid(payload_json)
    UNION ALL SELECT lower(trim(item.value)),NULL,CASE WHEN json_type(s.value_json,'$.asked') IS NULL OR item.value IN(SELECT value FROM json_each(s.value_json,'$.unsure')) THEN 'old-import' ELSE 'import' END FROM crm_import_stops s,json_each(s.value_json,'$.emails') item) WHERE email<>'' GROUP BY email`).all<Stopped>()).results:[];
 for(const {email} of rows){const own=await match(email);if(own.some(token=>active.has(token)))tokens.set(email,own);}
 return {active,match,rows,tokens};
}
/** Of the people Orbit holds back, everybody it knows to have asked, with when and where, as far as anybody kept that. */
export async function knownStops(db:D1Database){
 const {active,match,rows,tokens}=await heldPeople(db),open=rows.filter(row=>tokens.has(row.email)),emails=[...tokens.keys()];
 const cleared=await clearedAt(db),told=new Map([...await toldAmong(db,match,emails,true),...await toldAmong(db,match,emails)]
  .filter(([email,said])=>said&&tokens.get(email)!.every(token=>said>(cleared.get(token)??''))));
 return {active,tokens,asked:await askedAmong(db,rows,open,tokens,told)};
}
/** Everybody Orbit holds back whom the relay has not been given: queue the recorded stops, and list the others. After the first time only what
 * somebody still has to explain is added to that list; a form, an event, a bounce or an import read since says by itself that nobody asked. */
export async function queueList(db:D1Database,first:boolean){
 const {match,rows,tokens}=await heldPeople(db),at=new Date().toISOString(),statements:D1PreparedStatement[]=[];
 if(tokens.size){
  const told=await toldAmong(db,match,[...tokens.keys()]),open=rows.filter(row=>tokens.has(row.email)&&!told.has(row.email));
  if(open.length){
   const asked=await askedAmong(db,rows,open,tokens,await toldAmong(db,match,open.map(row=>row.email),true)),stops=open.filter(row=>asked.has(row)),rest=open.filter(row=>!asked.has(row));
   for(let from=0;from<stops.length;from+=5000)statements.push(db.prepare("INSERT INTO company_mail_stops(email_key,recorded_at,said_at) SELECT json_extract(value,'$.email'),json_extract(value,'$.at'),json_extract(value,'$.said') FROM json_each(?) WHERE true ON CONFLICT(email_key) DO NOTHING")
    .bind(JSON.stringify(stops.slice(from,from+5000).map(row=>({email:row.email,at:asked.get(row)!.at??at,said:asked.get(row)!.said})))));
   const reasons=await reasonsFor(db,rest),listed=rest.map(row=>({email:row.email,why:reasons(row)})).filter(({why},index)=>first||why==='marked'||why==='workflow'||rest[index]!.origin==='old-import');
   for(let from=0;from<listed.length;from+=5000)statements.push(db.prepare("INSERT INTO company_mail_undecided(email_key,why,listed_at) SELECT json_extract(value,'$.email'),json_extract(value,'$.why'),? FROM json_each(?) WHERE true ON CONFLICT(email_key) DO NOTHING")
    .bind(at,JSON.stringify(listed.slice(from,from+5000))));
  }
 }
 await db.batch([...statements,db.prepare(`DELETE FROM company_mail_undecided WHERE NOT (${stillOpen})`),db.prepare('UPDATE company_mail_connection SET list_queued_at=? WHERE singleton=1').bind(at)]);
}

export const clearedAt=async(db:D1Database)=>new Map((await db.prepare("SELECT entity_id,max(occurred_at) AS at FROM audit_entries WHERE action='contact.suppression_cleared' GROUP BY entity_id").all<{entity_id:string;at:string}>()).results.map(row=>[row.entity_id,row.at]));
interface Said{when:string;where:string}
/** Who asked, when that was recorded, and when Orbit heard it, each null where nobody kept it, and where. A stop covers all the addresses of the person who gave it. One from before
 * somebody here cleared the person does not count. `told`: whose stop the relay was given, which is a record of it too. `again`: when Orbit last heard
 * it by its own records alone, to compare with a stop it already lists. */
async function askedAmong(db:D1Database,rows:Stopped[],open:Stopped[],tokens:Map<string,string[]>,told:Map<string,string|null>){
 const at=new Map<string,Said>(),heard=new Map<string,Said>(),latest=(map:Map<string,Said>,key:string|null,when:string|null|undefined,where:string|undefined)=>{if(key&&when&&when>(map.get(key)?.when??''))map.set(key,{when,where:where!});};
 for(const {results} of await db.batch<{contact_id:string|null;email:string|null;at:string|null;said:string|null;place:string}>(stopRecords.map(query=>db.prepare(`WITH stops(contact_id,email,at,said,place) AS (${query}) SELECT * FROM stops`))))for(const row of results)for(const key of [row.contact_id,row.email]){latest(at,key,row.at,row.place);latest(heard,key,row.said,row.place);}
 const kept=await keptStops(db);
 for(const {email} of open)for(const token of tokens.get(email)!){const stop=kept.get(token);if(stop?.asked)for(const map of [at,heard])latest(map,email,stop.at,stop.said_to);}
 for(const row of rows)if(row.contactId)for(const map of [at,heard]){const own=map.get(row.email);latest(map,row.contactId,own?.when,own?.where);}
 const cleared=await clearedAt(db),asked=new Map<Stopped,{at:string|null;said:string|null;again:string|null;said_to:string}>();
 for(const row of open){
  const since=tokens.get(row.email)!.reduce((latest,token)=>{const when=cleared.get(token)??'';return when>latest?when:latest;},'');
  const newest=(map:Map<string,Said>)=>[map.get(row.email),row.contactId?map.get(row.contactId):undefined].filter((said):said is Said=>Boolean(said&&said.when>since)).sort((a,b)=>a.when<b.when?-1:1).at(-1);
  const iso=(when:string|null|undefined)=>{const time=Date.parse(when??'');return Number.isNaN(time)?null:new Date(time).toISOString();},recorded=newest(at),said=newest(heard);
  if(told.has(row.email)||recorded)asked.set(row,{at:iso(recorded?.when),said:iso([said?.when,told.get(row.email)].filter(when=>when).sort().at(-1)),again:iso(said?.when),said_to:(said??recorded)?.where??'Orbit, its Do not contact list'});
 }
 return asked;
}
/** RECORD-012: which of these addresses belong to somebody who told the company to stop, with when Orbit recorded it if it kept that. Somebody who is
 * only not cleared for mail (no permission given, a bounce) is not among them: their own booking or offer may still be answered. An address
 * held back before it had a contact here was stopped as an address, so it counts. */
export async function stoppedAmong(db:D1Database,emails:readonly string[]):Promise<Map<string,string|null>>{
 const stopped=new Map<string,string|null>(),active=emails.length?await activeSuppressionTokens(db):new Set<string>();
 if(!active.size)return stopped;
 const match=await privacyMatcher(db),tokens=new Map<string,string[]>();
 for(const email of emails){const own=await match(email);if(own.some(token=>active.has(token)))tokens.set(email,own);}
 if(!tokens.size)return stopped;
 const people=new Map((await db.prepare(`SELECT lower(trim(email)) AS email,id,created_at FROM contacts WHERE lower(trim(email)) IN(SELECT value FROM json_each(?1))
  UNION SELECT lower(trim(a.identity_key)),c.id,c.created_at FROM record_aliases a JOIN contacts c ON c.id=a.survivor_id WHERE a.record_type='contact' AND lower(trim(a.identity_key)) IN(SELECT value FROM json_each(?1))`)
  .bind(lines([...tokens.keys()])).all<{email:string;id:string;created_at:string}>()).results.map(row=>[row.email,row]));
 const rows=[...tokens.keys()].map((email):Stopped=>({email,contactId:people.get(email)?.id??null,origin:null}));
 const [asked,why,bounced,first]=await Promise.all([askedAmong(db,rows,rows,tokens,await toldAmong(db,match,[...tokens.keys()],true)),reasonsFor(db,rows),
  db.prepare("SELECT DISTINCT lower(trim(json_extract(payload_json,'$.email'))) AS email FROM signals WHERE type='email.bounced' AND json_valid(payload_json) AND lower(trim(json_extract(payload_json,'$.email'))) IN(SELECT value FROM json_each(?))").bind(lines([...tokens.keys()])).all<{email:string}>().then(found=>new Set(found.results.map(row=>row.email))),
  db.prepare("SELECT entity_id,min(occurred_at) AS at FROM audit_entries WHERE action='contact.suppressed' AND entity_id IN(SELECT value FROM json_each(?)) GROUP BY entity_id").bind(lines([...tokens.values()].flat())).all<{entity_id:string;at:string}>().then(found=>new Map(found.results.map(row=>[row.entity_id,row.at])))]);
 for(const row of rows){
  const said=asked.get(row),recorded=tokens.get(row.email)!.flatMap(token=>first.get(token)??[]).sort()[0]??null,person=people.get(row.email);
  if(said)stopped.set(row.email,said.at??recorded);
  else if(why(row)==='marked'||!bounced.has(row.email)&&(!person||recorded!==null&&recorded<person.created_at))stopped.set(row.email,recorded);
 }
 return stopped;
}
async function reasonsFor(db:D1Database,rows:Stopped[]){
 const ids=[...new Set(rows.flatMap(row=>row.contactId??[]))],known=new Map<string,UndecidedReason>();
 for(let from=0;from<ids.length;from+=1000)for(const row of (await db.prepare(`SELECT c.id,${reason} AS why FROM contacts c WHERE c.id IN(SELECT value FROM json_each(?))`).bind(lines(ids.slice(from,from+1000))).all<{id:string;why:UndecidedReason}>()).results)known.set(row.id,row.why);
 return (row:Stopped):UndecidedReason=>{const why=row.contactId?known.get(row.contactId)??'unknown':'unknown';return why==='unknown'&&row.origin?row.origin==='bounce'?'bounced':'import':why;};
}

/** Not listed any more once the person is contactable again, or their stop is on its way to the relay. */
const stillOpen=`email_key NOT IN(SELECT lower(trim(email)) FROM contacts WHERE contactability='contactable' AND email IS NOT NULL) AND email_key NOT IN(SELECT email_key FROM company_mail_stops)`;
const openPeople=`(SELECT email_key AS email,why FROM company_mail_undecided WHERE kept_at IS NULL AND ${stillOpen})`;
export const undecidedCount=async(db:D1Database)=>(await db.prepare(`SELECT count(*) AS n FROM ${openPeople}`).first<number>('n'))!;
export async function undecidedPeople(database:D1Database):Promise<UndecidedPerson[]>{
 return (await nativeMailDatabase(database).prepare(`SELECT p.email,p.why,c.id AS contactId,c.name FROM (SELECT * FROM ${openPeople} ORDER BY why,email LIMIT 1000) p LEFT JOIN contacts c ON c.email=p.email ORDER BY p.why,p.email`)
  .all<Omit<UndecidedPerson,'said'>>()).results.map(row=>({...row,said:said[row.why]}));
}
/** A person's answer. Asked to stop: the relay is told, once, and the contact keeps the record. Did not ask: nobody is told and Orbit does not
 * ask again. Either way they stay Do not contact here. */
export async function decideUndecided(database:D1Database,actor:string,emails:readonly string[],asked:boolean){
 const db=nativeMailDatabase(database),at=new Date().toISOString();
 const people=(await db.prepare(`SELECT p.email,c.id FROM ${openPeople} p LEFT JOIN contacts c ON c.email=p.email WHERE p.email IN(SELECT value FROM json_each(?))`)
  .bind(lines(emails.map(email=>email.trim().toLowerCase()))).all<{email:string;id:string|null}>()).results,chosen=people.map(row=>row.email);
 await db.batch([
  ...(asked?companyStopStatements(db,chosen,'known',at):[db.prepare('UPDATE company_mail_undecided SET kept_at=? WHERE email_key IN(SELECT value FROM json_each(?))').bind(at,lines(chosen))]),
  db.prepare("INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at) SELECT json_extract(value,'$[0]'),?,?,'contact',json_extract(value,'$[1]'),'{\"source\":\"mail relay list\"}',? FROM json_each(?)")
   .bind(actor,asked?'contact.opted_out':'contact.stop_not_asked',at,JSON.stringify(people.flatMap(row=>row.id?[[createId(),row.id]]:[]))),
 ]);
 return {decided:people.length};
}
