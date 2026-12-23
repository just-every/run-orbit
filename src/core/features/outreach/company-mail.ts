import {relayBatch,type CompanyRelay,type RelayProblem,type RelayStatus} from '../../platform/company-relay';
import {archiveImportActive} from '../../platform/archive-maintenance';
import {privacyMatcher} from '../records/suppression';
import {queueList,toldAmong,undecidedCount} from './company-stop-list';
import {nativeMailDatabase} from './record-mail-storage';

/** Whether this company may mail people outside it now, and the list of people who asked to stop. The relay is given that list
 * before the first send and each new stop as it happens, with the time Orbit heard it: a repeat then changes nothing there, and a list the
 * person has since confirmed again goes on. Nobody whose stop it has not been given is written to. Whose stop is one: company-stop-list.ts. */
export type HoldKind='off'|'unsigned'|'key'|'reply_address'|'wait'|'unreachable'|'stops'|'refused';
export interface Hold{kind:HoldKind;failure:string;retryAt:string|null}
/** One reading for a batch. `hold` is set as soon as an answer inside the batch applies to all of it. `read`: the relay said who of these
 * recipients left, so `optedOut` is complete for them even when something else holds its own mail. */
export interface CompanyGate{relay:CompanyRelay;optedOut:RelayStatus['optedOut'];read:boolean;at:number;hold:Hold|null}
interface Connection{fingerprint:string;outside:'on'|'off';checked_at:string;list_queued_at:string|null;list_passed_at:string|null;problem:string|null;paused_until:string|null;reply_refused:string|null}

export const switchPlace='Settings > Domain, “Mail to customers and prospects”, in Run Edit Run';
const words:Record<HoldKind,string>={
 off:`Mail to customers and prospects is off. The company’s owner turns it on in ${switchPlace}. Until then approved email stays a draft.`,
 unsigned:'The company’s domain is not set up to send mail yet. The company’s owner finishes it in Settings > Domain in Run Edit Run. Until then approved email stays a draft.',
 key:'The mail relay refused Orbit’s key: it was replaced or revoked, or the company was stopped. Resume the company, or give Orbit a new MAIL_API_KEY. Until then approved email stays a draft.',
 reply_address:'The mail relay refused Orbit’s reply address, because it is not one of the company’s own. The company’s owner saves it as the support email in the company’s details in Run Edit Run, or MAIL_REPLY_TO becomes an address on the company’s domain. Nothing was sent, and approved email stays a draft until it is sent again.',
 wait:'The mail relay’s limit is reached: 3 a day to one person, 200 an hour and 1,000 a day for the company. Nothing was sent; approved email waits.',
 unreachable:'The mail relay did not answer. Nothing was sent.',
 refused:'The mail relay refused this email for a reason Orbit does not know. Nothing was sent, and it stays a draft.',
 stops:'Orbit has not yet been able to tell the mail relay who asked to stop, so nothing is sent.',
};
/** Waiting changes nothing here: the owner, or whoever set Orbit up, has to act first. */
export const needsPerson=(kind:string|null|undefined)=>['off','unsigned','key','reply_address','refused'].includes(kind??'');
export const hold=(kind:HoldKind,seconds=60):Hold=>({kind,failure:words[kind],
 retryAt:needsPerson(kind)?null:new Date(Date.now()+seconds*1000).toISOString()});
const holdFor=(answer:RelayProblem)=>answer.problem==='absent'?hold('unreachable'):hold(answer.problem,answer.seconds);
export const mailbox=(email:string)=>email.trim().toLowerCase();

const connection=(db:D1Database)=>db.prepare('SELECT * FROM company_mail_connection WHERE singleton=1').first<Connection>();
/** What the last answer said is wrong for the whole company, for Settings and agents. */
export async function noteProblem(db:D1Database,kind:HoldKind|null){
 await nativeMailDatabase(db).prepare("UPDATE company_mail_connection SET problem=?1,outside=CASE WHEN ?1='off' THEN 'off' ELSE outside END,checked_at=?2 WHERE singleton=1")
  .bind(kind,new Date().toISOString()).run();
}

/** Null where the relay has no such calls, or the key belongs to no company: Orbit then sends exactly as it did before. */
async function connect(db:D1Database,relay:CompanyRelay):Promise<Connection|Hold|null>{
 const fingerprint=await relay.fingerprint(),known=await connection(db);
 if(known?.fingerprint===fingerprint)return known;
 const read=await relay.status({});
 if('problem' in read){
  if(!known&&(read.problem==='absent'||read.problem==='key'))return null;
  if(known&&read.problem==='key')await noteProblem(db,'key');
  return holdFor(read);
 }
 // The new key may belong to another company, so the relay itself is asked whom it has. The stops given before are still stops.
 await db.batch([db.prepare('UPDATE company_mail_told SET told_at=NULL'),db.prepare(`INSERT INTO company_mail_connection(singleton,fingerprint,outside,checked_at) VALUES(1,?,?,?)
  ON CONFLICT(singleton) DO UPDATE SET fingerprint=excluded.fingerprint,outside=excluded.outside,checked_at=excluded.checked_at,
  list_queued_at=NULL,list_passed_at=NULL,problem=NULL,paused_until=NULL,reply_refused=NULL`).bind(fingerprint,read.outside,new Date().toISOString())]);
 return (await connection(db))!;
}

interface WaitingStop{email_key:string;recorded_at:string;said_at:string|null}
/** The relay has these now: remember who, and drop the address. A stop repeated while the call ran has a newer time and stays. */
async function rememberTold(db:D1Database,match:Awaited<ReturnType<typeof privacyMatcher>>,rows:WaitingStop[]){
 const people=(await Promise.all(rows.map(async row=>(await match(row.email_key)).map(person=>({person,said:row.said_at}))))).flat();
 await db.batch([
  db.prepare(`INSERT INTO company_mail_told(person,told_at,said_at) SELECT json_extract(value,'$.person'),?,json_extract(value,'$.said') FROM json_each(?) WHERE true
   ON CONFLICT(person) DO UPDATE SET told_at=excluded.told_at,said_at=COALESCE(excluded.said_at,said_at)`).bind(new Date().toISOString(),JSON.stringify(people)),
  db.prepare('DELETE FROM company_mail_undecided WHERE email_key IN(SELECT value FROM json_each(?))').bind(JSON.stringify(rows.map(row=>row.email_key))),
  db.prepare("DELETE FROM company_mail_stops WHERE unreadable=0 AND (email_key,recorded_at) IN(SELECT json_extract(value,'$.email_key'),json_extract(value,'$.recorded_at') FROM json_each(?))").bind(JSON.stringify(rows)),
 ]);
}

/** Take a batch for this request alone: requests overlap. */
async function claimStops(db:D1Database){
 const now=new Date().toISOString(),free='unreadable=0 AND (claimed_until IS NULL OR claimed_until<?1)';
 return (await db.prepare(`UPDATE company_mail_stops SET claimed_until=?2 WHERE email_key IN(SELECT email_key FROM company_mail_stops
  WHERE ${free} AND (said_at IS NULL)=(SELECT min(said_at IS NULL) FROM company_mail_stops WHERE ${free}) ORDER BY recorded_at LIMIT ?3) RETURNING email_key,recorded_at,said_at`)
  .bind(now,new Date(Date.now()+45_000).toISOString(),relayBatch.emails).all<WaitingStop>()).results;
}

/** Hand over every waiting stop. A failure keeps them, says why, and is tried again each minute. */
async function passStops(db:D1Database,relay:CompanyRelay):Promise<RelayProblem|null>{
 const failed=async(problem:RelayProblem,rows:WaitingStop[])=>{
  await db.prepare('UPDATE company_mail_stops SET attempts=attempts+1,failure=?,claimed_until=NULL WHERE email_key IN(SELECT value FROM json_each(?))').bind(problem.problem==='key'?'The relay refused Orbit’s key.':problem.problem==='wait'?'The relay’s limit is reached.':'The relay did not answer.',JSON.stringify(rows.map(row=>row.email_key))).run();
  if(problem.problem==='key')await noteProblem(db,'key');
  return problem;
 };
 for(let call=0;call<20;call++){
  let rows=await claimStops(db);
  if(!rows.length){
   // Another request is handing over the rest: its answer decides.
   if(await db.prepare('SELECT 1 FROM company_mail_stops WHERE unreadable=0').first()){await new Promise(done=>setTimeout(done,250));continue;}
   await db.prepare(`UPDATE company_mail_connection SET list_passed_at=? WHERE singleton=1 AND list_passed_at IS NULL AND list_queued_at IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM company_mail_stops WHERE unreadable=0)`).bind(new Date().toISOString()).run();
   return null;
  }
  const match=await privacyMatcher(db);
  if(!rows[0]!.said_at){
   // Known only from a record made later than the stop: leave out whoever the relay has, by Orbit's own record or, after a new key or a restore,
   // by the relay's. The others are given with the time of that record.
   const has=await toldAmong(db,match,rows.map(row=>row.email_key)),unsure=rows.filter(row=>!has.has(row.email_key));
   if(unsure.length){
    const read=await relay.status({emails:unsure.map(row=>row.email_key)});
    if('problem' in read)return failed(read,rows);
    for(const email of read.optedOut.keys())has.set(email,null);
   }
   if(has.size)await rememberTold(db,match,rows.filter(row=>has.has(row.email_key)));
   rows=rows.filter(row=>!has.has(row.email_key)).map(row=>({...row,said_at:row.recorded_at}));
   if(!rows.length)continue;
  }
  const answer=await relay.optOuts(rows.map(row=>({email:row.email_key,at:row.said_at!})));
  if('problem' in answer)return failed(answer,rows);
  const unread=new Set(answer.invalid);
  if(unread.size)await db.prepare("UPDATE company_mail_stops SET unreadable=1,attempts=attempts+1,failure='The mail relay cannot read this address' WHERE email_key IN(SELECT value FROM json_each(?))").bind(JSON.stringify([...unread])).run();
  await rememberTold(db,match,rows.filter(row=>!unread.has(row.email_key)));
 }
 return {problem:'wait',seconds:60};
}
export const stopWaiting=async(db:D1Database,email:string)=>Boolean(await nativeMailDatabase(db).prepare('SELECT 1 FROM company_mail_stops WHERE email_key=?').bind(mailbox(email)).first());

/** Right after a stop, and each minute while one waits. Once a day Orbit compares its own list with whom it has given the relay, so a stop
 * recorded while an older version ran still reaches it. Nobody is given twice by this. `first`: the timer does not wait for a first email before
 * it connects and passes on whoever asked to stop until now. */
export async function flushStops(database:D1Database,relay:CompanyRelay|undefined,first=false){
 const db=nativeMailDatabase(database);
 const dayAgo=new Date(Date.now()-86_400_000).toISOString();
 if(!relay||!await db.prepare(`SELECT 1 WHERE EXISTS(SELECT 1 FROM company_mail_stops WHERE unreadable=0) OR EXISTS(SELECT 1 FROM company_mail_connection WHERE list_passed_at IS NULL OR list_queued_at<?)
  ${first?'OR NOT EXISTS(SELECT 1 FROM company_mail_connection)':''}`).bind(dayAgo).first())return;
 // Records still being restored may be put back: an opt-out given to the relay cannot be.
 if(await archiveImportActive(db))return;
 const connected=await connect(db,relay);
 if(!connected||'kind' in connected)return;
 if(!connected.list_queued_at||connected.list_queued_at<dayAgo)await queueList(db,!connected.list_queued_at);
 await passStops(db,relay);
}

/** Read before a batch: who left, whether the switch is on, and that every stop was handed over. Null where no such relay is in use. */
export async function openCompanyMail(database:D1Database,relay:CompanyRelay,recipients:string[]):Promise<CompanyGate|null>{
 const db=nativeMailDatabase(database),connected=await connect(db,relay);
 if(!connected)return null;
 const gate:CompanyGate={relay,optedOut:new Map(),read:false,at:Date.now(),hold:null},closed=(reason:Hold)=>({...gate,hold:reason});
 if('kind' in connected)return closed(connected);
 if(!connected.list_queued_at)await queueList(db,true);
 const failed=await passStops(db,relay);
 const emails=[...new Set(recipients.map(mailbox))];
 let outside:'on'|'off'='off';
 for(let from=0;from===0||from<emails.length;from+=relayBatch.emails){
  const read=await relay.status({emails:emails.slice(from,from+relayBatch.emails)});
  if('problem' in read){if(read.problem==='key')await noteProblem(db,'key');return closed(holdFor(read));}
  outside=read.outside;for(const [email,at] of read.optedOut)gate.optedOut.set(mailbox(email),at);
 }
 gate.read=true;
 // Only a send shows that the domain is unsigned, so that problem stands until one is accepted.
 await db.prepare("UPDATE company_mail_connection SET outside=?,checked_at=?,problem=CASE WHEN problem='unsigned' THEN problem END WHERE singleton=1").bind(outside,new Date().toISOString()).run();
 if(!(await connection(db))?.list_passed_at)return closed(hold('stops',failed?.seconds));
 if(outside==='off')return closed(hold('off'));
 return connected.paused_until&&Date.parse(connected.paused_until)>Date.now()?closed({...hold('wait'),retryAt:connected.paused_until}):gate;
}

/** A limit that is not one person's own holds everything until it passes. */
export async function noteLimit(db:D1Database,seconds:number):Promise<Hold>{
 const paused=hold('wait',Math.min(seconds,3600));
 await nativeMailDatabase(db).prepare('UPDATE company_mail_connection SET paused_until=? WHERE singleton=1').bind(paused.retryAt).run();
 return paused;
}
/** Kept as the address itself, so the note ends when Orbit is given another one. */
export const noteReplyRefused=(db:D1Database,address:string|undefined)=>nativeMailDatabase(db).prepare('UPDATE company_mail_connection SET reply_refused=? WHERE singleton=1').bind(address??null).run();
export const noteAccepted=(db:D1Database)=>nativeMailDatabase(db).prepare("UPDATE company_mail_connection SET outside='on',problem=NULL,paused_until=NULL,reply_refused=NULL WHERE singleton=1");

/** Without the relay no stop is kept for it; connecting again passes on whoever the relay lacks. */
export const disconnectCompanyMail=(db:D1Database)=>db.prepare('DELETE FROM company_mail_connection').run();

export interface CompanyMailState{outside:'on'|'off';checkedAt:string;problem:string|null;pausedUntil:string|null;
 /** Where replies go. Null: to the company’s support email or its owner, and Orbit does not see them. */
 replyTo:string|null;stops:{waiting:number;unreadable:number;listPassed:boolean;failure:string|null};
 /** Do not contact in Orbit with no record that they asked: a person says which of them did. */
 undecided:number;unsettled:number;held:number}
/** For Settings and agents. Null where Orbit does not send through a company's relay. */
export async function companyMailState(database:D1Database,replyAddress?:string):Promise<CompanyMailState|null>{
 const db=nativeMailDatabase(database),row=await connection(db);if(!row)return null;
 const stops=(await db.prepare('SELECT count(*) FILTER(WHERE unreadable=0) AS waiting,count(*) FILTER(WHERE unreadable=1) AS unreadable,max(failure) FILTER(WHERE unreadable=0) AS failure FROM company_mail_stops').first<{waiting:number;unreadable:number;failure:string|null}>())!;
 const sends=(await db.prepare(`SELECT count(*) FILTER(WHERE s.outcome IN('submitted','accepted','unconfirmed') AND m.state IN('reconciling','delivery-unknown')) AS unsettled,count(*) FILTER(WHERE s.outcome='held' AND m.state IN('draft','scheduled')) AS held FROM (SELECT * FROM company_mail_sends UNION ALL SELECT * FROM record_mail_company_mail_sends) s
  JOIN (SELECT id,state FROM outbound_messages UNION ALL SELECT id,state FROM record_mail_outbound_messages) m ON m.id=s.outbound_id`).first<{unsettled:number;held:number}>())!;
 const replyTo=replyAddress?.trim()||null,problem=(row.problem??(row.outside==='off'?'off':replyTo&&row.reply_refused===replyTo?'reply_address':null)) as HoldKind|null;
 return {outside:row.outside,checkedAt:row.checked_at,problem:problem&&words[problem],pausedUntil:row.paused_until&&Date.parse(row.paused_until)>Date.now()?row.paused_until:null,replyTo,
  stops:{waiting:stops.waiting,unreadable:stops.unreadable,listPassed:Boolean(row.list_passed_at),failure:stops.failure},undecided:await undecidedCount(db),...sends};
}
