import {contactEmailKey} from '../records/identity';
import {erasedMailboxAction,suppressionHashes} from '../records/suppression';
import {customerSignalSql} from '../signals/test-events';
import {callTypes,offerTypes,paymentTypes,type PaymentFact,type SalesFact} from './sales-facts';
import type {SignalEvent} from './contracts';
import type {SignalTarget} from './linking-repository';

const things={
 call:{types:callTypes,path:'$.data.call.id'},
 offer:{types:offerTypes,path:'$.data.offer.id'},
 payment:{types:paymentTypes,path:'$.data.payment.id'},
};
const withLate=(types:readonly string[])=>JSON.stringify(types.flatMap(type=>[type,`${type}.withdrawn`]));

/** Every event of one source about one thing. ?1 source, ?2 its event types, ?3 where its id is, ?4 the id. */
const aboutThing="s.source_id=?1 AND s.type IN(SELECT value FROM json_each(?2)) AND json_extract(s.payload_json,?3)=?4";
const thingBindings=(source:string,kind:SalesFact['kind'],id:string)=>[source,withLate(things[kind].types),things[kind].path,id] as const;

const explicitRecord='Explicit Orbit record ID';
export const paymentAssignment=(basis:string|null)=>basis===explicitRecord||basis==='Joined by a person'||basis==='Operator reviewed record link';
// readFact trims the id but the stored evidence is the original JSON. SQLite's default
// trim removes only spaces. Match the whitespace and line terminators of String.trim().
export const paymentIdSql=`trim(json_extract(s.payload_json,'$.data.payment.id'),
 char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279))`;

/** Use the basis Orbit saved on the opportunity link. The signal itself can still say
 * "Unlinked" after a person joined it. Two choices at the same level need review. */
export function paymentDeals(links:readonly {deal_id:string|null;linking_basis:string|null}[]){
 const linked=new Set<string>(),named=new Set<string>();
 for(const {deal_id,linking_basis} of links){
  if(!deal_id)continue;
  linked.add(deal_id);
  if(paymentAssignment(linking_basis))named.add(deal_id);
 }
 return [...(named.size?named:linked)];
}

async function priorPaymentDeals(db:D1Database,source:string,payment:PaymentFact){
 const {results}=await db.prepare(`SELECT DISTINCT o.id AS deal_id,l.linking_basis,s.type,json_extract(s.payload_json,'$.data.payment.kind') AS kind
  FROM signals s JOIN signal_links l ON l.signal_id=s.id AND l.record_type='opportunity' JOIN opportunities o ON o.id=l.record_id
  WHERE s.source_id=? AND s.type IN('payment.received','payment.refunded') AND ${paymentIdSql}=? AND ${customerSignalSql()}`)
  .bind(source,payment.id).all<{deal_id:string;linking_basis:string;type:string;kind:string|null}>();
 const received=results.filter(row=>row.type==='payment.received');
 const known=received.length?received:results;
 return paymentDeals(known.filter(row=>!payment.kind||!row.kind||row.kind===payment.kind));
}

async function dealsOfThing(db:D1Database,source:string,kind:'call'|'offer',id:string){
 return (await db.prepare(`SELECT DISTINCT o.id FROM signals s JOIN signal_links l ON l.signal_id=s.id AND l.record_type='opportunity' JOIN opportunities o ON o.id=l.record_id WHERE ${aboutThing}`)
  .bind(...thingBindings(source,kind,id)).all<{id:string}>()).results.map(row=>row.id);
}

export const heldReasons={
 noAddress:'It came without an email address, so nobody here can be matched',
 unknown:'Nobody here has this address',
 noDeal:'This person has no deal yet',
 severalOpen:'This person has more than one open deal',
 severalClosed:'This person has more than one deal and none of them is open',
 conflictingPayment:'This payment is linked to different deals. Check its allocation with the owner.',
};
export interface SaleTargets {targets:SignalTarget[];contactId:string|null;held:string|null}

/** SIGNAL-004: which deal a fact belongs to, never by a guess. In this order: the deal the tool names; the deal this same call,
 * offer or payment is already on, also when it has closed; the only open deal of the person with exactly this address;
 * their only deal when none is open. Anything else stays open with the reason until somebody joins it. */
export async function saleTargets(db:D1Database,source:string,event:SignalEvent,fact:SalesFact):Promise<SaleTargets>{
 const key=event.email?contactEmailKey(event.email):null;
 const matches=key?(await db.prepare("SELECT id FROM contacts WHERE email_key=?1 UNION SELECT survivor_id AS id FROM record_aliases WHERE record_type='contact' AND identity_key=?1").bind(key).all<{id:string}>()).results:[];
 const contactId=matches.length===1?matches[0]!.id:event.record?.type==='contact'?await db.prepare('SELECT id FROM contacts WHERE id=?').bind(event.record.id).first<string>('id'):null;
 const on=async(id:string,basis:string):Promise<SaleTargets>=>({contactId,held:null,targets:[
  ...(contactId&&await db.prepare('SELECT 1 FROM opportunity_contacts WHERE opportunity_id=? AND contact_id=?').bind(id,contactId).first()?[{type:'contact' as const,id:contactId,basis}]:[]),
  {type:'opportunity',id,basis}]});
 if(event.record?.type==='opportunity'&&await db.prepare('SELECT 1 FROM opportunities WHERE id=?').bind(event.record.id).first())return on(event.record.id,explicitRecord);
 let known=fact.kind==='payment'?await priorPaymentDeals(db,source,fact.value):await dealsOfThing(db,source,fact.kind,fact.value.id);
 if(fact.kind==='payment'&&known.length>1)return {targets:[],contactId,held:heldReasons.conflictingPayment};
 if(!known.length&&fact.kind==='payment'&&fact.value.offerId)known=await dealsOfThing(db,source,'offer',fact.value.offerId);
 if(known.length===1)return on(known[0]!,`The same ${fact.kind==='payment'?'payment or offer':fact.kind} is already on this deal`);
 if(!contactId)return {targets:[],contactId:null,held:key?heldReasons.unknown:heldReasons.noAddress};
 const deals=(await db.prepare('SELECT o.id,o.lifecycle FROM opportunity_contacts oc JOIN opportunities o ON o.id=oc.opportunity_id WHERE oc.contact_id=?').bind(contactId).all<{id:string;lifecycle:string}>()).results;
 const open=deals.filter(deal=>deal.lifecycle==='open'),chosen=open.length?open:deals;
 if(chosen.length===1)return on(chosen[0]!.id,open.length?'Exact address and the only open deal':'Exact address and the only deal');
 return {targets:[],contactId,held:!deals.length?heldReasons.noDeal:open.length?heldReasons.severalOpen:heldReasons.severalClosed};
}

const marks=['meeting.completed','meeting.no_show'];
/** Tools deliver late and out of order. `late`: something newer is already known about the same thing, so this one is kept as evidence and
 * moves nothing. `mark`: the attendance mark this event replaces. */
export async function factOrder(db:D1Database,source:string,event:SignalEvent,fact:SalesFact):Promise<{late:boolean;mark:string|null}>{
 if(event.type==='proposal.opened')return {late:false,mark:null};
 const rows=(await db.prepare(`SELECT s.type,s.source_event_id,s.occurred_at FROM signals s WHERE ${aboutThing} AND s.source_event_id<>?5 AND s.type<>'proposal.opened' ORDER BY s.occurred_at DESC,s.rowid DESC`)
  .bind(...thingBindings(source,fact.kind,fact.value.id),event.eventId).all<{type:string;source_event_id:string;occurred_at:string}>()).results;
 // Each payment stands for itself: a refund does not make the payment before it untrue.
 const late=fact.kind!=='payment'&&rows.some(row=>row.occurred_at>event.occurredAt);
 const corrects=fact.kind==='call'&&!late&&event.type!=='meeting.booked';
 return {late,mark:corrects?rows.find(row=>marks.includes(row.type))?.source_event_id??null:null};
}
export const lateMark=(type:string)=>marks.includes(type)?`${type}.withdrawn`:type;

/** The agent hears of every fact, joined or open. Reading it applies the caller's own scopes. */
export const heard=(db:D1Database,id:string,type:string,uri:string,at:string)=>
 db.prepare("INSERT INTO agent_door_events(id,uri,event) VALUES(?1,?2,json_object('id',?1,'type',?3,'uri',?2,'at',?4,'actor',json('{\"kind\":\"business\"}')))").bind(id,uri,type,at);

/** A person erased here stays erased: what another tool still sends about the time before that is answered and not kept. */
export async function erasedSince(db:D1Database,event:SignalEvent):Promise<boolean>{
 if(!event.email||!await db.prepare('SELECT 1 FROM audit_entries WHERE action=? LIMIT 1').bind(erasedMailboxAction).first())return false;
 return Boolean(await db.prepare('SELECT 1 FROM audit_entries WHERE action=? AND entity_id IN(SELECT value FROM json_each(?)) AND occurred_at>=? LIMIT 1')
  .bind(erasedMailboxAction,JSON.stringify(await suppressionHashes(db,event.email)),new Date(event.occurredAt).toISOString()).first());
}
