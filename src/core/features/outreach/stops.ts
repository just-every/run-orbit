import {createId} from '../../shared/ids';
import type {CompanyRelay} from '../../platform/company-relay';
import {heard} from '../ingestion/sales-targets';
import {websiteEnquiryBasis} from '../ingestion/source-authority';
import {websiteMarketingSql,websiteReplySql} from '../ingestion/website-consent';
import {carriedStopStatement} from '../records/company-stops';
import {formerOwnersSql} from '../records/former-addresses';
import {activeProof,erasedMailboxAction,keptStops,placeWords,privacyMatcher,stopProofs,suppressionContextFence,suppressionProof,type StopProof} from '../records/suppression';
import {clearedAt,knownStops,toldAmong} from './company-stop-list';
import {readStops,STOPS_AT_ONCE,type Stop} from './company-stops';
import {stopContactFollowUps} from './contact-follow-up-stop';
import {doNotContactReason,staleDraftReason,stopNotice} from './stop-reason';
import {loggedHolds} from '../switch-on/logged-stops';

/** The stops Orbit holds, for the calls that carry them between the company's tools: RECORD-012 and OUT-033. A stop is a suppression proof that
 * also says when and where. Orbit keeps no address for it, so only somebody whose address it still has for another reason can be named. */

const best=<T extends {at:string}>(kept:Map<string,T>,tokens:readonly string[])=>tokens.flatMap(token=>kept.get(token)??[]).sort((a,b)=>a.at<b.at?-1:1).at(-1);

/** What Orbit records of a stop in its own places (a link, a reply, an agent, an import, the relay) gets its proof here, before the list is read or
 * added to. The proof's place in the audit trail is the order in which Orbit learned of it. Somebody who says stop again gets one more, so the later
 * time comes after every mark given out. */
export async function rememberStops(db:D1Database){
 const {active,tokens,asked}=await knownStops(db),kept=await keptStops(db);
 const missing=[...asked].flatMap(([{email},{at,said,again,said_to}])=>{
  const own=tokens.get(email)!,standing=best(kept,own),heard=standing?again:said??at;
  return heard&&!(standing&&standing.at>=heard)?own.map(token=>({token,at:heard,said_to})):[];
 });
 if(missing.length)await db.batch(stopProofs(db,missing));
 return {active,tokens};
}

export interface HeardStops{stops:Stop[];mark:string;more:boolean;address_unknown:number}
/** Stops in the order Orbit recorded them, after `since`. A mark names one proof, so a mark from before a restore starts again from the first.
 * `given`: what the caller just gave, with its time. Only a later stop of the same person is news to them. */
export async function readHeard(db:D1Database,since='',given:ReadonlyMap<string,string>=new Map()):Promise<HeardStops>{
 const {active,tokens}=await rememberStops(db),names=new Map([...tokens].flatMap(([email,own])=>own.map(token=>[token,email] as const)));
 // A row of a loaded send log can name whom it holds, though it is no refusal with a day.
 for(const [email,own] of (await loggedHolds(db,active)).tokens)for(const token of own)if(!names.has(token))names.set(token,email);
 const [row,id]=since.split('.'),from=/^\d{1,15}$/.test(row!)&&id&&await db.prepare("SELECT 1 FROM audit_entries WHERE rowid=? AND id=? AND action='contact.suppressed'").bind(Number(row),id).first()?Number(row):0;
 const rows=(await db.prepare(`SELECT proof.rowid AS place,proof.id,proof.entity_id AS token,json_extract(proof.details_json,'$.at') AS at,json_extract(proof.details_json,'$.said_to') AS said_to
  FROM audit_entries proof WHERE ${activeProof} AND json_extract(proof.details_json,'$.at') IS NOT NULL AND proof.rowid>? ORDER BY proof.rowid LIMIT ?`)
  .bind(from,STOPS_AT_ONCE+1).all<{place:number;id:string;token:string;at:string;said_to:string}>()).results;
 const page=rows.slice(0,STOPS_AT_ONCE),last=page.at(-1),stops=new Map<string,Stop>();
 for(const {token,at,said_to} of page){const email=names.get(token);if(email&&!(given.get(email)!>=at)&&!stops.has(email+at))stops.set(email+at,{email,at,said_to});}
 // An address can have one proof for each matching key, so the key with the most of them counts the people.
 const unknown=new Map<string,number>();for(const token of active.keys())if(!names.has(token)){const key=token.slice(0,32);unknown.set(key,(unknown.get(key)??0)+1);}
 return {stops:[...stops.values()],mark:last?`${last.place}.${last.id}`:from?since:'0',more:rows.length>page.length,address_unknown:Math.max(0,...unknown.values())};
}

/** When and where somebody said stop, for the words of a refusal. Null where Orbit holds them back without knowing that they asked. */
export async function heardStop(db:D1Database,email:string):Promise<{at:string;said_to:string}|null>{
 const key=email.trim().toLowerCase(),kept=best(await keptStops(db),await (await privacyMatcher(db,[]))(key));
 if(kept)return kept;
 const known=[...(await knownStops(db)).asked].find(([row])=>row.email===key)?.[1],at=known&&(known.said??known.at);
 return at?{at,said_to:known.said_to}:null;
}

/** For a person whose approval of this draft was refused: the stop, where its proof says when and where. Empty otherwise. */
export async function draftStopWords(db:D1Database,draftId:string){
 const email=await db.prepare("SELECT c.email FROM drafts d JOIN contacts c ON c.id=d.recipient_contact_id WHERE d.id=? AND c.contactability='do_not_contact'").bind(draftId).first<string>('email');
 const stop=email&&best(await keptStops(db),await (await privacyMatcher(db,[]))(email));
 return stop?' '+stopNotice(stop):'';
}

/** What people did or signed themselves that says Orbit may write to them, and somebody here lifting their stop on review. */
const yeses=`SELECT entity_id AS contact_id,occurred_at AS at FROM audit_entries WHERE entity_type='contact' AND action='marketing.consent-recorded'
 UNION ALL SELECT contact_id,occurred_at FROM consent_events
 UNION ALL SELECT l.record_id,json_extract(s.payload_json,'$.contactBasis.occurredAt') FROM signals s JOIN signal_links l ON l.signal_id=s.id AND l.record_type='contact'
  WHERE s.type='form.submitted' AND substr(s.source_id,1,5)='form:' AND json_extract(s.payload_json,'$.contactBasis.kind')='inquiry' AND json_extract(s.payload_json,'$.contactBasis.accepted')=1
 UNION ALL SELECT l.record_id,s.occurred_at FROM signals s JOIN signal_links l ON l.signal_id=s.id AND l.record_type='contact'
  WHERE s.type='form.submitted' AND s.linking_basis='${websiteEnquiryBasis}' AND (${websiteReplySql} OR ${websiteMarketingSql})`;
/** `former`: an address they had before. `theirs`: somebody else has it now, and a yes from there is not this person's. */
interface Person{id:string;email:string;contactability:string;former:number;theirs:number}
/** Contacts who have or had these addresses, one row for each address they have and for each of these they had. */
const peopleAt=async(db:D1Database,emails:readonly string[])=>(await db.prepare(`WITH addresses(id,email) AS (SELECT id,lower(trim(email)) FROM contacts WHERE email IS NOT NULL
  UNION SELECT survivor_id,lower(trim(identity_key)) FROM record_aliases WHERE record_type='contact'),
 had(id,email) AS (SELECT id,address FROM (${formerOwnersSql('?1')}) EXCEPT SELECT id,email FROM addresses)
 SELECT a.id,a.email,c.contactability,0 AS former,0 AS theirs FROM addresses a JOIN contacts c ON c.id=a.id WHERE a.id IN(SELECT id FROM addresses WHERE email IN(SELECT value FROM json_each(?1)) UNION SELECT id FROM had)
 UNION ALL SELECT had.id,had.email,c.contactability,1,EXISTS(SELECT 1 FROM addresses now WHERE now.email=had.email) FROM had JOIN contacts c ON c.id=had.id`)
 .bind(JSON.stringify(emails)).all<Person>()).results;
async function yesTimes(db:D1Database,people:readonly Person[]){
 const latest=new Map<string,string>(),cleared=await clearedAt(db);
 for(const row of (await db.prepare(`SELECT yes.contact_id AS id,yes.at,(SELECT max(occurred_at) FROM audit_entries no WHERE no.entity_type='contact' AND no.entity_id=yes.contact_id AND no.action='marketing.consent-withdrawn') AS withdrawn
  FROM (${yeses}) yes WHERE yes.contact_id IN(SELECT value FROM json_each(?))`).bind(JSON.stringify([...new Set(people.map(person=>person.id))])).all<{id:string;at:string|null;withdrawn:string|null}>()).results){
  const time=Date.parse(row.at??'');if(Number.isNaN(time))continue;
  const at=new Date(time).toISOString();if(at>(row.withdrawn??'')&&at>(latest.get(row.id)??''))latest.set(row.id,at);
 }
 return (email:string,tokens:readonly string[])=>[...tokens.flatMap(token=>cleared.get(token)??[]),...people.filter(person=>person.email===email&&!person.theirs).flatMap(person=>latest.get(person.id)??[])].sort().at(-1)??null;
}
/** The person's yes to this company's Orbit, if they gave one after that moment: a stop from before it does not undo it. */
export async function laterYes(db:D1Database,email:string,at:string){
 const key=email.trim().toLowerCase(),yes=(await yesTimes(db,await peopleAt(db,[key])))(key,await (await privacyMatcher(db,[]))(key));
 return yes&&yes>at?yes:null;
}

/** `ahead`: the time as it was given, where that had not come yet. */
type Carried=Stop&{ahead?:string};
/** Whether this stop with a time ahead is one Orbit already took. */
async function aheadStops(db:D1Database,stops:readonly Carried[]){
 const id=(token:string,ahead:string,said_to:string)=>JSON.stringify([token,ahead,said_to]),taken=new Set(stops.some(stop=>stop.ahead)?(await db.prepare(`SELECT proof.entity_id AS token,json_extract(proof.details_json,'$.ahead') AS ahead,json_extract(proof.details_json,'$.said_to') AS said_to
  FROM audit_entries proof WHERE ${activeProof} AND json_extract(proof.details_json,'$.ahead') IS NOT NULL`).all<{token:string;ahead:string;said_to:string}>()).results.map(row=>id(row.token,row.ahead,row.said_to)):[]);
 return ({ahead,said_to}:Carried,tokens:readonly string[])=>Boolean(ahead)&&tokens.some(token=>taken.has(id(token,ahead!,placeWords(said_to))));
}
/** Who brought the stops: a person's agent, or a connected tool by itself. */
export interface StopBearer{type:'operator'|'source';id:string}
/** Take stops said to another tool, or to a person. `write` commits as the agent that carried them, which keeps its name on each. Only ever adds: of
 * two stops of one person the later time is kept, so a yes they gave another tool in between does not outlast it. */
export async function takeStops(db:D1Database,write:D1Database,bearer:StopBearer,rows:readonly unknown[],since:string|undefined,relay:CompanyRelay|undefined){
 const now=Date.now(),{stops:read,unreadable}=readStops(rows,now);
 // A day that is not over, or a time ahead, counts as now. Its proof keeps the time as given, so the same row an hour later is no later stop.
 const written=new Map(readStops(rows,Infinity).stops.map(stop=>[stop.email,stop.at])),stops=read.map((stop):Carried=>written.get(stop.email)!>stop.at?{...stop,ahead:written.get(stop.email)!}:stop);
 const {active}=await rememberStops(db);
 const people=await peopleAt(db,stops.map(stop=>stop.email)),yes=await yesTimes(db,people),kept=await keptStops(db),repeated=await aheadStops(db,stops);
 const statements:D1PreparedStatement[]=[],match=await privacyMatcher(write,statements),newer_yes:{email:string;yes_at:string}[]=[],taken:Carried[]=[],already:Stop[]=[];
 // Of somebody whose record was erased only the bare proof is kept, also when the stop comes later.
 const erasedTokens=new Set((await db.prepare('SELECT DISTINCT entity_id FROM audit_entries WHERE action=?').bind(erasedMailboxAction).all<{entity_id:string}>()).results.map(row=>row.entity_id));
 const erased=(email:string,tokens:readonly string[])=>!people.some(person=>person.email===email)&&tokens.some(token=>erasedTokens.has(token));
 for(const stop of stops){
  // Whoever is stopped here stays so: a yes counts only for somebody Orbit may write to, or has no stop of.
  const tokens=await match(stop.email),standing=best(kept,tokens),open=people.some(person=>person.email===stop.email&&!person.theirs&&person.contactability==='contactable'),yes_at=standing&&!open?null:yes(stop.email,tokens);
  // A stop Orbit took before it knew whose address this once was has not reached them yet.
  const missed=people.some(person=>person.email===stop.email&&person.former&&person.contactability==='contactable')&&!(yes_at&&yes_at>stop.at);
  if(standing&&!missed&&(standing.at>=stop.at||repeated(stop,tokens)))already.push({...stop,at:standing.at});else if(erased(stop.email,tokens)&&tokens.some(token=>active.has(token)))already.push(stop);else if(yes_at&&yes_at>stop.at)newer_yes.push({email:stop.email,yes_at});else taken.push(stop);
 }
 // One person's stop holds for every address Orbit knows of them.
 const given=new Map(taken.map(stop=>[stop.email,stop])),stopped=new Map<string,Carried>(),held=[...taken];
 for(const {id,email} of people){const stop=given.get(email);if(stop&&!(stopped.get(id)?.at!>=stop.at))stopped.set(id,stop);}
 for(const {id,email} of people){const stop=stopped.get(id);if(stop&&!given.has(email))held.push({...stop,email});}
 const proofs:StopProof[]=[],bare:string[]=[];
 for(const {email,at,said_to,ahead} of held){const tokens=await match(email);if(erased(email,tokens))bare.push(...tokens);else proofs.push(...tokens.map(token=>({token,at,said_to,asked:true as const,...(ahead?{ahead}:{})})));}
 // An erased person is told to the relay here and now: their address is not written down again, not even until the relay has it.
 const tell:{email:string;at:string;again?:boolean}[]=[],atOnce:Stop[]=[];
 if(relay){
  const told=await toldAmong(db,match,already.map(stop=>stop.email)),known=new Set(already);
  for(const stop of [...held,...already]){
   // Orbit keeps no time for an erased person, but knows the one it gave the relay: a later one is given too.
   const gone=erased(stop.email,await match(stop.email));
   if(known.has(stop)&&told.has(stop.email)&&!(gone&&(told.get(stop.email)??'')<stop.at))continue;
   if(gone)atOnce.push(stop);
   else tell.push({email:stop.email,at:stop.at,...(known.has(stop)?{again:true}:{})});
  }
 }
 if(held.length)statements.push(...suppressionContextFence(write,[...bare,...proofs.map(proof=>proof.token)]),...stopProofs(write,proofs),...bare.map(token=>suppressionProof(write,token)),...contactStops(write,bearer,held,people,stopped));
 if(tell.length)statements.push(carriedStopStatement(write,tell));
 if(statements.length)await write.batch(statements);
 if(atOnce.length)await relay!.optOuts(atOnce.map(({email,at})=>({email,at})));
 return {taken:taken.length,already:already.length,newer_yes,unreadable,...(since===undefined?{}:await readHeard(db,since,new Map(stops.map(stop=>[stop.email,stop.at]))))};
}

/** Whoever is a contact becomes Do not contact and everything prepared for them stops, with the words for its page: when, where, not sent. */
function contactStops(db:D1Database,bearer:StopBearer,held:readonly Stop[],people:readonly Person[],stopped:ReadonlyMap<string,Stop>){
 const at=new Date().toISOString(),emails=JSON.stringify(held.map(stop=>stop.email));
 const recipients=`SELECT id FROM contacts WHERE lower(trim(email)) IN(SELECT value FROM json_each(?)) OR id IN(SELECT survivor_id FROM record_aliases WHERE record_type='contact' AND lower(trim(identity_key)) IN(SELECT value FROM json_each(?))) OR id IN(SELECT value FROM json_each(?))`,reached=[emails,emails,JSON.stringify([...stopped.keys()])];
 const words=JSON.stringify([...stopped].map(([id,stop])=>({id,words:stopNotice(stop)}))),said="(SELECT json_extract(value,'$.words') FROM json_each(?) WHERE json_extract(value,'$.id')=";
 const entries=[...stopped].filter(([id])=>people.some(person=>person.id===id&&person.contactability==='contactable')).map(([id,stop])=>({entry:createId(),id,source:stop.said_to,at:stop.at}));
 return [
  ...stopContactFollowUps(db,recipients,reached,at,doNotContactReason),
  db.prepare(`UPDATE contacts SET contactability='do_not_contact',updated_at=? WHERE contactability<>'do_not_contact' AND id IN(${recipients})`).bind(at,...reached),
  ...(stopped.size?['outbound_messages','record_mail_outbound_messages'].map(table=>db.prepare(`UPDATE ${table} SET failure=COALESCE(${said}${table}.contact_id),failure) WHERE state='cancelled' AND failure=? AND updated_at=?`)
   .bind(words,doNotContactReason,at)):[]),
  ...(stopped.size?['drafts','record_mail_drafts'].map(table=>db.prepare(`UPDATE ${table} SET stale_reason=COALESCE(${said}${table}.recipient_contact_id),stale_reason) WHERE is_stale=1 AND stale_reason=? AND updated_at=?`)
   .bind(words,staleDraftReason(doNotContactReason),at)):[]),
  ...(entries.length?[
   db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) SELECT json_extract(value,'$.entry'),'contactability.stopped',?,?,?,?,?,
    json_object('source',json_extract(value,'$.source'),'saidAt',json_extract(value,'$.at'),'text','Asked for no more email on '||substr(json_extract(value,'$.at'),1,10)||' ('||json_extract(value,'$.source')||').') FROM json_each(?)`)
    .bind(at,at,bearer.type,bearer.id,bearer.type==='source'?bearer.id:'records',JSON.stringify(entries)),
   db.prepare("INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) SELECT json_extract(value,'$.entry'),'contact',json_extract(value,'$.id') FROM json_each(?)").bind(JSON.stringify(entries)),
   // An agent knows what it carried itself; a tool that tells Orbit by itself is news to it.
   ...(bearer.type==='source'?entries.map(({entry,id})=>heard(db,entry+':stop','contact.stopped','orbit://records/contact/'+id,at)):[]),
  ]:[]),
 ];
}
