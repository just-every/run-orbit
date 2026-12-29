import {intakePrivacy} from '../records/intake-privacy';
import {formOpportunity} from '../forms/opportunity-intake';
import {stoppedAmong} from '../outreach/company-stop-list';
import {heardStop} from '../outreach/stops';
import {contactEmailKey} from '../records/identity';
import {RecordsRepository} from '../records/repository';
import {RecordError,timeline} from '../records/shared';
import {contactStopStatements} from '../records/suppression-effects';
import {customerSignalSql} from '../signals/test-events';
import {attentionStatements} from './attendance-correction';
import {IngestionError,type SignalEvent} from './contracts';
import type {SignalTarget} from './linking-repository';
import {IngestionRepository} from './repository';
import {callTypes,factOf,newFromTool,offerTypes,paymentTypes,saidType,withdrawn,type SalesFact} from './sales-facts';
import {factAttention,factEvidence} from './sales-ingest';
import {factOrder,saleTargets} from './sales-targets';

const types=JSON.stringify([...callTypes,...offerTypes,...paymentTypes].flatMap(type=>[type,`${type}.withdrawn`]));
interface Row {id:string;source_id:string;source_event_id:string;type:string;subject:string;occurred_at:string;payload_json:string}
export interface OpenFact {id:string;source:string;event:SignalEvent;fact:SalesFact}

const openFact=(row:Row):OpenFact|null=>{
 const event={...JSON.parse(row.payload_json),eventId:row.source_event_id,type:row.type,subject:row.subject,occurredAt:row.occurred_at} as SignalEvent,fact=factOf({...event,type:saidType(row.type)});
 return fact&&{id:row.id,source:row.source_id,event,fact};
};
/** Facts nobody has joined yet, oldest first, so a deal's Activity and state follow the order in which they happened. */
export async function openFacts(db:D1Database,where='1=1',bindings:unknown[]=[],limit=200):Promise<OpenFact[]>{
 const {results}=await db.prepare(`SELECT s.id,s.source_id,s.source_event_id,s.type,s.subject,s.occurred_at,s.payload_json FROM unlinked_signals u JOIN signals s ON s.id=u.signal_id
  WHERE u.resolved_at IS NULL AND s.type IN(SELECT value FROM json_each(?)) AND ${customerSignalSql()} AND ${where} ORDER BY s.occurred_at,s.rowid LIMIT ${limit}`).bind(types,...bindings).all<Row>();
 return results.flatMap(row=>openFact(row)??[]);
}
export async function openFactCount(db:D1Database){
 return (await db.prepare(`SELECT count(*) AS n FROM unlinked_signals u JOIN signals s ON s.id=u.signal_id WHERE u.resolved_at IS NULL AND s.type IN(SELECT value FROM json_each(?)) AND ${customerSignalSql()}`).bind(types).first<number>('n'))!;
}
const sameThing=(one:OpenFact,other:OpenFact)=>one.source===other.source&&(one.fact.kind===other.fact.kind&&one.fact.value.id===other.fact.value.id
 ||one.fact.kind==='offer'&&other.fact.kind==='payment'&&other.fact.value.offerId===one.fact.value.id
 ||one.fact.kind==='payment'&&one.fact.value.offerId!==undefined&&(other.fact.kind==='offer'&&other.fact.value.id===one.fact.value.offerId||other.fact.kind==='payment'&&other.fact.value.offerId===one.fact.value.offerId));

type By={id:string;type:'operator'|'source'};
async function joinStatements(db:D1Database,item:OpenFact,targets:SignalTarget[],by:By,at:string){
 const {late}=await factOrder(db,item.source,item.event,item.fact),past=late||withdrawn(item.event.type);
 return [
  db.prepare("INSERT INTO runtime_controls(name,value) SELECT 'open_fact_current',NULL WHERE NOT EXISTS(SELECT 1 FROM unlinked_signals WHERE signal_id=? AND resolved_at IS NULL)").bind(item.id),
  ...await new IngestionRepository(db).linkStatements(item.id,item.event,targets,by.id,at,by.type,by.type==='operator'?'operator.review':item.source,await factEvidence(db,item.event,targets,past)),
  ...(past?[]:factAttention(db,item.event.type,targets,at)),
  db.prepare('UPDATE unlinked_signals SET resolved_at=? WHERE signal_id=?').bind(at,item.id),
 ];
}

/** Join every open fact that no longer needs an answer: its deal is now named by the same rules a new event follows. */
export async function settleOpenFacts(db:D1Database,by?:By,where?:string,bindings?:unknown[]):Promise<string[]>{
 const joined:string[]=[];
 for(const item of await openFacts(db,where,bindings)){
  const {targets,held}=await saleTargets(db,item.source,item.event,item.fact);
  if(held)continue;
  try{await db.batch(await joinStatements(db,item,targets,by??{id:item.source,type:'source'},new Date().toISOString()));joined.push(item.id);}
  // Somebody joined it, or its contact or deal went, in the same moment: the next look decides.
  catch(error){if(!/runtime_controls.value|UNIQUE/.test(String(error)))throw error;}
 }
 return joined;
}

/** The same join for a person on Review. Null: this event is not a fact about one call, offer or payment, so it links as it always did. */
export async function joinReviewed(db:D1Database,signalId:string,target:{type:'contact'|'company'|'opportunity';id:string}|null,person:string):Promise<Joined|null>{
 if(!(await openFacts(db,'s.id=?',[signalId])).length)return null;
 if(!target)return joinFact(db,signalId,{contactOnly:true},person);
 if(target.type==='opportunity')return joinFact(db,signalId,{opportunityId:target.id},person);
 const deals=target.type==='contact'?(await db.prepare("SELECT o.id FROM opportunity_contacts oc JOIN opportunities o ON o.id=oc.opportunity_id WHERE oc.contact_id=? AND o.lifecycle='open'").bind(target.id).all<{id:string}>()).results:[];
 if(deals.length!==1)throw new IngestionError(409,'Choose the deal this belongs to. A call, an offer or a payment is kept on one deal.');
 return joinFact(db,signalId,{opportunityId:deals[0]!.id,contactId:target.id,contactOnly:true},person);
}

export interface JoinInput {opportunityId?:string;contactId?:string;title?:string;name?:string;contactOnly?:boolean}
export interface Joined {opportunity_id:string;contact_id:string|null;joined:string[];created:string[];address_added:boolean;stopped:boolean}

/** SIGNAL-004: a person, or the agent for them, says once whose call or offer this is. The other open facts about the same call or offer come along, and the
 * address stays with the contact, so later ones find the deal by themselves. Without a deal it starts one, with a contact who may not be written to until somebody permits it. */
export async function joinFact(db:D1Database,signalId:string,input:JoinInput,person:string):Promise<Joined>{
 const [item]=await openFacts(db,'s.id=?',[signalId]);
 if(!item)throw new IngestionError(409,'That fact is not open: it is already on a deal, or it is not a call, an offer or a payment from another tool.');
 const at=new Date().toISOString(),key=item.event.email?contactEmailKey(item.event.email):null,created:string[]=[],statements:D1PreparedStatement[]=[];
 if(key){
  const privacy=await intakePrivacy(db);
  if((await privacy.matches([key])).size)throw new IngestionError(409,'This evidence was left out after erasure.');
  statements.push(privacy.fence);
 }
 const holder=key?await db.prepare("SELECT id,company_id FROM contacts WHERE email_key=?1 UNION SELECT c.id,c.company_id FROM record_aliases a JOIN contacts c ON c.id=a.survivor_id WHERE a.record_type='contact' AND a.identity_key=?1").bind(key).first<{id:string;company_id:string|null}>():null;
 let dealId=input.opportunityId,contactId=holder?.id??null,addressAdded=false;
 if(dealId){
  if(!await db.prepare('SELECT 1 FROM opportunities WHERE id=?').bind(dealId).first())throw new IngestionError(404,'Deal not found.');
  const people=(await db.prepare('SELECT contact_id AS id,is_primary FROM opportunity_contacts WHERE opportunity_id=? ORDER BY is_primary DESC').bind(dealId).all<{id:string;is_primary:number}>()).results;
  if(holder&&!people.some(row=>row.id===holder.id))throw new IngestionError(409,`This address belongs to another contact, ${holder.id}, who is not on that deal. Add that contact to the deal first, or merge the two contacts if they are one person.`);
  if(!holder&&key){
   const chosen=input.contactId?people.find(row=>row.id===input.contactId):people.length===1?people[0]:undefined;
   if(!chosen)throw new IngestionError(400,people.length?'More than one person is on that deal. Say which contact this address belongs to.':'Nobody is on that deal yet. Add its contact first.');
   contactId=chosen.id;addressAdded=true;
  }
 }else{
  const open=holder?(await db.prepare("SELECT o.id FROM opportunity_contacts oc JOIN opportunities o ON o.id=oc.opportunity_id WHERE oc.contact_id=? AND o.lifecycle='open'").bind(holder.id).all<{id:string}>()).results:[];
  if(open.length)throw new IngestionError(409,`This person has an open deal: ${open.map(row=>row.id).join(', ')}. Say which one this belongs to.`);
  if(!key)throw new IngestionError(400,'This came without an email address, so it can only be joined to a deal that exists.');
  const given=item.event.data?.name,name=input.name?.trim()||(typeof given==='string'?given.trim():'')||null;
  try{
   if(!holder){
    const saved=await new RecordsRepository(db).prepareSave('contact',{name,email:item.event.email!.trim(),contactability:'do_not_contact'},person,undefined,{ordinaryEdit:true});
    contactId=saved.id;created.push('contact');
    statements.push(...saved.statements,...timeline(db,person,'contact',saved.id,'contactability.started',{contactability:'do_not_contact',reason:'captured_evidence',signalId,text:'Created as Do not contact. A call or an offer in another tool is not permission to email.'}));
   }
   const deal=await formOpportunity(db,{},{title:input.title?.trim()||item.fact.value.title||undefined},{newContact:true,contactId:contactId!,companyId:holder?.company_id??null,ownerId:person,email:item.event.email!,...(name?{name}:{}),at});
   dealId=deal.id!;created.push('deal');statements.push(...deal.statements,attentionStatements(db,dealId,at,newFromTool));
  }catch(error){
   if(error instanceof RecordError)throw new IngestionError(error.status===429?503:error.status,`${error.message} Create the deal with what it needs, then join this to it.`);
   throw error;
  }
 }
 const basis=item.fact.kind==='payment'&&input.contactOnly?'Only the contact was reviewed':'Joined by a person';
 const targets:SignalTarget[]=[...(contactId?[{type:'contact' as const,id:contactId,basis}]:[]),{type:'opportunity',id:dealId!,basis}];
 let stopped=false;
 if(addressAdded){
  statements.push(db.prepare('INSERT INTO record_aliases(record_type,identity_key,survivor_id,retired_id,created_at) VALUES(\'contact\',?,?,?,?)').bind(key,contactId,contactId,at));
  // One person, one stop: whichever address said it.
  const own=(await db.prepare("SELECT email FROM contacts WHERE id=?1 AND email IS NOT NULL UNION SELECT identity_key FROM record_aliases WHERE record_type='contact' AND survivor_id=?1").bind(contactId).all<{email:string}>()).results.map(row=>row.email.trim().toLowerCase());
  const said=[...await stoppedAmong(db,[key!,...own])];stopped=said.length>0;
  if(stopped){
   const [email,when]=said[0]!,stop=await heardStop(db,email);
   statements.push(...await contactStopStatements(db,contactId!,[key],'asked',{at:stop?.at??when??at,said_to:stop?.said_to??'Orbit, at another address of theirs',asked:true}));
  }
 }
 const group=(await openFacts(db)).filter(other=>other.id===item.id||sameThing(item,other));
 for(const one of group){
  // A person chose one fact. Other receipts can follow its offer into
  // Activity without acquiring a reviewed assignment of their own.
  const links=one.id!==item.id&&one.fact.kind==='payment'
   ?targets.map(target=>({...target,basis:'Linked through a related payment or offer'})):targets;
  statements.push(...await joinStatements(db,one,links,{id:person,type:'operator'},at));
 }
 try{await db.batch(statements);}
 catch(error){if(/runtime_controls.value|UNIQUE|RECORD_IDENTITY_CONFLICT/.test(String(error)))throw new IngestionError(409,'The deal, the contact or this fact changed meanwhile. Read it again before joining.');throw error;}
 const rest=key?await settleOpenFacts(db,{id:person,type:'operator'},"lower(trim(json_extract(s.payload_json,'$.email')))=?",[key]):[];
 return {opportunity_id:dealId!,contact_id:contactId,joined:[...group.map(one=>one.id),...rest],created,address_added:addressAdded,stopped};
}
