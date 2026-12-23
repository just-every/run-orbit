import {z} from 'zod';
import {createId} from '../../shared/ids';
import {stoppedAmong} from '../outreach/company-stop-list';
import {contactEmailKey} from '../records/identity';
import {suppressionHashes,suppressionStatements} from '../records/suppression';
import {contactStopStatements} from '../records/suppression-effects';
import {IngestionError} from './contracts';
import {companyTime} from './sales-facts';
import {companyZone} from './sales-ingest';
import {heard} from './sales-targets';

const address=z.string().trim().min(3).max(320);
const at=z.iso.datetime({offset:true}).transform(value=>new Date(value).toISOString());
/** RECORD-012. `stopped`: people who told that tool to stop. `emails`: people it is about to write to. An empty request checks the connection. */
export const stopExchange=z.object({stopped:z.array(z.object({email:address,at}).strict()).max(50).optional(),emails:z.array(address).max(50).optional()}).strict();

/** One address as Orbit compares it, or null when it is not an address at all: a tool's old list must not hold up the rest of it. */
const keyOf=(email:string)=>{try{const key=contactEmailKey(email);return key&&z.email().safeParse(key).success?key:null;}catch{return null;}};

/** A stop said in one tool counts in every tool before its next letter. Only stops travel: permission given in one tool is never passed to another,
 * and a stop a person has since lifted here does not come back with an older date. An address nobody here has is kept as a proof, not as an address. */
export async function exchangeStops(db:D1Database,source:string,body:unknown){
 const parsed=stopExchange.safeParse(body);
 if(!parsed.success){const issue=parsed.error.issues[0]!;throw new IngestionError(400,`Invalid stops request. ${issue.path.join('.')||'body'}: ${issue.message}`);}
 const now=new Date().toISOString(),told=new Map<string,string>();
 for(const item of parsed.data.stopped??[]){const key=keyOf(item.email);if(key)told.set(key,item.at>now?now:item.at);}
 const already=await stoppedAmong(db,[...told.keys()]),lifted=new Map<string,string>();
 let recorded=0;
 for(const [email,at] of told){
  if(already.has(email))continue;
  const tokens=await suppressionHashes(db,email);
  const cleared=await db.prepare("SELECT max(occurred_at) AS at FROM audit_entries WHERE action='contact.suppression_cleared' AND entity_id IN(SELECT value FROM json_each(?))").bind(JSON.stringify(tokens)).first<string>('at');
  if(cleared&&cleared>=at){lifted.set(email,cleared);continue;}
  const contact=await db.prepare("SELECT id FROM contacts WHERE email_key=?1 UNION SELECT survivor_id FROM record_aliases WHERE record_type='contact' AND identity_key=?1").bind(email).first<{id:string}>();
  await db.batch(contact?[...await contactStopStatements(db,contact.id,[email],'asked'),...await stopEntry(db,source,contact.id,at,now)]:await suppressionStatements(db,[email],'asked'));
  recorded++;
 }
 const asked=new Map((parsed.data.emails??[]).flatMap(email=>{const key=keyOf(email);return key?[[email,key] as const]:[];}));
 const known=await stoppedAmong(db,[...new Set(asked.values())]);
 return {recorded,known:already.size,lifted:lifted.size,stopped:[...asked].flatMap(([email,key])=>known.has(key)?[{email,since:known.get(key)??null}]:[])};
}

/** The contact keeps where the stop was said and when; company-stop-list.ts reads the same record. */
export async function stopEntry(db:D1Database,source:string,contactId:string,at:string,now:string){
 const id=createId(),zone=await companyZone(db);
 return [
  db.prepare("INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) VALUES(?,'contactability.stopped',?,?,'source',?,?,?)").bind(id,at,now,source,source,JSON.stringify({text:`Asked for no more email, said in another tool ${companyTime(at,zone)} (${zone})`})),
  db.prepare("INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) VALUES(?,'contact',?)").bind(id,contactId),
  db.prepare("INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at) VALUES(?,NULL,'contact.opted_out','contact',?,json_object('source',?),?)").bind(createId(),contactId,source,now),
  heard(db,`${id}:stop`,'contact.stopped',`orbit://records/contact/${contactId}`,now),
 ];
}
