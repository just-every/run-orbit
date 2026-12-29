import {createId} from '../../shared/ids';
import {stopLinkedContactFollowUps} from '../outreach/contact-follow-up-stop';
import {stopReason} from '../outreach/stop-reason';
import {attendanceCorrection,attentionStatements} from './attendance-correction';
import {confidence,type SignalEvent} from './contracts';
import type {SignalTarget} from './linking-repository';
import type {IngestionRepository} from './repository';
import {attention,companyTime,describeFact,kindOf,readFact,withdrawn,type SalesFact} from './sales-facts';
import {factOrder,heard,lateMark,saleTargets} from './sales-targets';

export const companyZone=async(db:D1Database)=>await db.prepare("SELECT timezone FROM workspace_settings WHERE id='workspace'").first<string>('timezone')??'UTC';

/** A calendar or offer tool sends its facts; Orbit writes the line a person reads, in the company's own time zone.
 * `problem` names what the sender must repair. A meeting whose call cannot be read is still taken as the plain event it was before. */
export async function withFact(db:D1Database,body:unknown):Promise<{body:unknown;problem?:{field:string;reason:string};unread?:string}>{
 if(!body||typeof body!=='object')return {body};
 const event=body as Record<string,unknown>,type=event.type==='meeting.canceled'?'meeting.cancelled':event.type;
 if(typeof type!=='string'||!kindOf(type)||withdrawn(type)||(event.data as {test?:unknown}|undefined)?.test===true)return {body};
 const {fact,problem}=readFact(type,event.data);
 if(problem)return kindOf(type)==='call'&&event.subject!==undefined?{body,unread:`${problem.field}: ${problem.reason}`}:{body,problem};
 return {body:fact&&event.subject===undefined?{...event,subject:describeFact(type,fact,await companyZone(db))}:body};
}

/** What the deal's own Activity says about how the fact came. */
export async function factEvidence(db:D1Database,event:SignalEvent,targets:SignalTarget[],late:boolean){
 const deal=targets.find(target=>target.type==='opportunity');
 const closed=deal&&await db.prepare("SELECT lifecycle,closed_at FROM opportunities WHERE id=? AND lifecycle<>'open'").bind(deal.id).first<{lifecycle:string;closed_at:string|null}>();
 const zone=await companyZone(db),text=[
  `Happened ${companyTime(event.occurredAt,zone)} (${zone}).`,
  late?'It came late: something newer was already known, so nothing else changed.':'',
  closed?`This deal was already ${closed.lifecycle}. It stays closed.`:'',
 ].filter(Boolean).join(' ');
 return {text,...(late&&event.type==='meeting.cancelled'?{lateCancellation:true}:{})};
}

/** One fact from another tool becomes evidence on its deal, or stays open with the reason. Nothing is sent and no deal is won, lost or reopened by it. */
export async function prepareFact(repository:IngestionRepository,source:string,given:SignalEvent,fact:SalesFact,hash:string,raw:string){
 const db=repository.db,id=createId(),at=new Date().toISOString(),event={...given,occurredAt:new Date(given.occurredAt).toISOString()};
 const [{targets,contactId,held},{late,mark}]=await Promise.all([saleTargets(db,source,event,fact),factOrder(db,source,event,fact)]);
 const type=late?lateMark(event.type):event.type,kept={...event,type},corrects=event.corrects??mark;
 const statements=[
  db.prepare('INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,payload_hash,confidence,linking_basis,created_at,payload_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
   .bind(id,source,event.eventId,type,event.subject,event.occurredAt,at,hash,fact.kind==='call'?confidence(event.type):'observed',targets[0]?.basis??'Unlinked',at,raw),
  db.prepare('UPDATE signal_sources SET last_accepted_at=?,updated_at=? WHERE id=?').bind(at,at,source),
  ...(corrects?await attendanceCorrection(db,source,{...event,corrects},at):[]),
  ...await repository.linkStatements(id,kept,targets,source,at,'source',source,held?undefined:await factEvidence(db,event,targets,late)),
  ...(late?[]:factAttention(db,event.type,targets,at)),
  heard(db,`${id}:fact`,event.type,`orbit://signals/${id}`,at),
 ];
 if(held){
  statements.push(db.prepare('INSERT INTO unlinked_signals(signal_id,reason) VALUES(?,?)').bind(id,held));
  // Which deal is open, who booked is not: letters that chase this person stop at once.
  if(contactId&&event.type==='meeting.booked')statements.push(...stopLinkedContactFollowUps(db,[contactId],at,stopReason(event.type)));
 }
 return {id,linked:!held,held,statements};
}
export const factAttention=(db:D1Database,type:string,targets:SignalTarget[],at:string)=>attention[type]
 ?targets.filter(target=>target.type==='opportunity').map(target=>attentionStatements(db,target.id,at,attention[type]!)):[];
