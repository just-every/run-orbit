import {meetingSourceId,paymentSourceId,proposalSourceId,refundSourceId} from './source-authority';
import {customerSignalSql} from '../signals/test-events';
import {stoppedAmong} from '../outreach/company-stop-list';
import {callTypes,companyDay,companyTime,factOf,offerTypes,paymentTypes,type CallFact,type OfferFact,type PaymentFact} from './sales-facts';
import {companyZone} from './sales-ingest';
import type {SignalEvent} from './contracts';
import {quoted} from '../../shared/quoted';

const agentTypes=['sent','changed','signed','declined','expired','withdrawn'].map(status=>`${proposalSourceId}:${status}`);
const agentMoney=[`${paymentSourceId}:recorded`,`${refundSourceId}:recorded`],moneyTypes=[...paymentTypes,...agentMoney];
const types=JSON.stringify([...callTypes,...offerTypes,...moneyTypes,...agentTypes]);
interface Row {id:string;type:string;subject:string;occurred_at:string;received_at:string;payload_json:string;source_id:string;source:string;deal_id:string|null;reason:string|null}
/** Where a fact came from, when it happened there and when Orbit got it. */
interface From {source:string;by:'tool'|'agent';happened_at:string;received_at:string;signal_id:string}
const from=(row:Row,agent=false):From=>({source:row.source,by:agent?'agent':'tool',happened_at:row.occurred_at,received_at:row.received_at,signal_id:row.id});

export interface Call extends From {id:string;title:string|null;state:string;starts_at:string|null;starts_local:string|null;ends_at:string|null;reason:string|null;url:string|null}
export interface Offer extends From {id:string;title:string|null;state:string;opened_at:string|null;revision:number|null;amount_minor:number|null;tax_minor:number|null;deposit_minor:number|null;currency:string|null;reason:string|null;url:string|null}
export interface Payment extends From {id:string;direction:'in'|'returned';kind:string|null;offer_id:string|null;amount_minor:number|null;tax_minor:number|null;currency:string|null;bill:string|null;day:string}
export interface SalesDeal {id:string;title:string;lifecycle:string;contacts:{id:string;name:string|null;no_email:boolean}[];calls:Call[];offers:Offer[];payments:Payment[];todo:string[];last_at:string}
export interface OpenLine extends From {what:string;email:string|null;name:string|null;reason:string;deals:{id:string;title:string;lifecycle:string}[]}

const states:Record<string,string>={'meeting.booked':'booked','meeting.rescheduled':'booked','meeting.cancelled':'cancelled','meeting.completed':'held','meeting.no_show':'missed',
 'proposal.sent':'sent','proposal.changed':'changed, not sent yet','proposal.signed':'signed','proposal.declined':'declined','proposal.withdrawn':'withdrawn','proposal.expired':'expired'};

/** One thing's events, oldest first, become what is true now. A value a later event leaves out keeps the last one said. */
function callNow(rows:Row[],zone:string):Call {
 const last=rows.at(-1)!,values=rows.map(row=>(factOf(eventOf(row))!.value as CallFact)),value=Object.assign({},...values.map(known)) as CallFact;
 // A reason belongs to the change that gave it.
 const reason=(factOf(eventOf(last))!.value as CallFact).reason??null;
 return {id:value.id,title:value.title??null,state:states[last.type]!,starts_at:value.start??null,starts_local:value.start?`${companyTime(value.start,zone)} (${zone})`:null,ends_at:value.end??null,reason,url:value.url??null,...from(last)};
}
function offerNow(rows:Row[]):Offer {
 const events=rows.filter(row=>row.type!=='proposal.opened'),last=events.at(-1)??rows.at(-1)!,opened=rows.filter(row=>row.type==='proposal.opened').at(-1);
 const said=(row:Row)=>known(factOf(eventOf(row))!.value as OfferFact) as Partial<OfferFact>;
 // Opening an offer changes nothing in it.
 const ordered=[...rows.filter(row=>row.type==='proposal.opened'),...events].map(said),value=Object.assign({},...ordered) as OfferFact;
 // A price belongs to the revision it was said of: one signature never takes the amount of another revision.
 const revision=said(last).revision,price=revision===undefined?value:Object.assign({},...ordered.filter(one=>one.revision===undefined||one.revision===revision)) as OfferFact;
 // A reason belongs to the refusal that gave it.
 const reason=(factOf(eventOf(last))!.value as OfferFact).reason??null;
 return {id:value.id,title:value.title??null,state:states[last.type]??'sent',opened_at:opened?.occurred_at??null,revision:revision??value.revision??null,amount_minor:price.amountMinor??null,tax_minor:price.taxMinor??null,deposit_minor:price.depositMinor??null,currency:price.currency??null,reason,url:value.url??null,...from(last)};
}
/** What an agent read in a bank statement or payment tool: orbit.payments.record and orbit.refunds.record. */
function recordedMoney(row:Row,zone:string):Payment {
 const saved=JSON.parse(row.payload_json) as Record<'payment'|'refund',{source:string;reference:string;amount_minor:number;currency:string;bill?:string}|undefined>,said=(saved.payment??saved.refund)!;
 return {id:said.reference,direction:saved.refund?'returned':'in',kind:null,offer_id:null,amount_minor:said.amount_minor,tax_minor:null,currency:said.currency,bill:said.bill??null,day:companyDay(row.occurred_at,zone),...from({...row,source:said.source},true)};
}
/** One spelling of the name an agent gives a source. */
export const sourceKey=(name:string)=>name.trim().normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
/** Every payment once, however many events its tool sent about it; the last one stands. A refund may carry the id of the payment it returns part of,
 * so two at different moments are two. The tool's own word replaces what an agent copied from it: the same id on the same deal, or from the source
 * the agent named, or open with the same amount. The same number on another customer's deal is another payment. */
function moneyNow(rows:Row[],zone:string):Payment[] {
 const money=rows.filter(row=>moneyTypes.includes(row.type)),thing=(row:Row)=>JSON.stringify([row.source_id,row.type,...(({id,kind})=>[id,kind])(factOf(eventOf(row))!.value as PaymentFact),...row.type==='payment.refunded'?[row.occurred_at]:[]]);
 const told=[...grouped(money.filter(row=>!byAgent(row)),thing).values()].map(group=>({deal:group.at(-1)!.deal_id,one:paymentNow(group,zone)}));
 const sameId=grouped(told,({one})=>`${one.direction}|${one.id}`);
 const copied=(row:Row,copy:Payment)=>(sameId.get(`${copy.direction}|${copy.id}`)??[]).some(({deal,one})=>deal===row.deal_id||sourceKey(one.source)===sourceKey(copy.source)
  ||deal===null&&one.amount_minor===copy.amount_minor&&one.currency===copy.currency);
 return [...told.map(({one})=>one),...money.filter(byAgent).flatMap(row=>{const copy=recordedMoney(row,zone);return copied(row,copy)?[]:[copy];})]
  .sort((one,other)=>one.happened_at.localeCompare(other.happened_at)||one.signal_id.localeCompare(other.signal_id));
}
/** The payments on one deal, oldest first, for its record. */
export async function dealPayments(db:D1Database,dealId:string):Promise<Payment[]> {
 const {results}=await db.prepare(`SELECT s.id,s.type,s.subject,s.occurred_at,s.received_at,s.payload_json,s.source_id,ss.name AS source,l.record_id AS deal_id,NULL AS reason
  FROM signal_links l JOIN signals s ON s.id=l.signal_id JOIN signal_sources ss ON ss.id=s.source_id
  WHERE l.record_type='opportunity' AND l.record_id=?1 AND s.type IN(SELECT value FROM json_each(?2)) AND ${customerSignalSql()} ORDER BY s.occurred_at,s.rowid`).bind(dealId,JSON.stringify(moneyTypes)).all<Row>();
 return results.length?moneyNow(results.filter(row=>byAgent(row)||factOf(eventOf(row))),await companyZone(db)):[];
}
function paymentNow(rows:Row[],zone:string):Payment {
 const row=rows.at(-1)!,value=Object.assign({},...rows.map(row=>known(factOf(eventOf(row))!.value as PaymentFact))) as PaymentFact;
 return {id:value.id,direction:row.type==='payment.refunded'?'returned':'in',kind:value.kind??null,offer_id:value.offerId??null,amount_minor:value.amountMinor??null,tax_minor:value.taxMinor??null,currency:value.currency??null,bill:null,day:companyDay(row.occurred_at,zone),...from(row)};
}
/** What an agent read in another tool and recorded itself: orbit.proposals.record. */
function recorded(row:Row):Offer {
 const said=(JSON.parse(row.payload_json) as {proposal:Record<string,unknown>}).proposal as {source:string;proposal_id:string;title:string;status:string;revision:number;amount_minor?:number;currency?:string;note?:string;url?:string};
 return {id:said.proposal_id,title:said.title,state:states[`proposal.${said.status}`]!,opened_at:null,revision:said.revision,amount_minor:said.amount_minor??null,tax_minor:null,deposit_minor:null,currency:said.currency??null,reason:said.note??null,url:said.url??null,...from({...row,source:said.source},true)};
}
/** The same for a call an agent wrote down with orbit.meetings.record, its changes oldest first. */
function recordedCall(rows:Row[],zone:string):Call {
 const last=rows.at(-1)!,said=(JSON.parse(last.payload_json) as {meeting:{source:string;booking_id:string;title:string;starts_at:string}}).meeting;
 return {id:said.booking_id,title:said.title,state:states[last.type]!,starts_at:said.starts_at,starts_local:`${companyTime(said.starts_at,zone)} (${zone})`,ends_at:null,reason:null,url:null,...from({...last,source:said.source},true)};
}
const bookingOf=(row:Row)=>{const said=(JSON.parse(row.payload_json) as {meeting:{source:string;booking_id:string}}).meeting;return `${said.source.toLowerCase()}|${said.booking_id}`;};
const byAgent=(row:Row)=>[proposalSourceId,meetingSourceId,paymentSourceId,refundSourceId].includes(row.source_id);
function grouped<T,K>(rows:readonly T[],by:(row:T)=>K):Map<K,T[]> {
 const groups=new Map<K,T[]>();
 for(const row of rows){const key=by(row),group=groups.get(key);if(group)group.push(row);else groups.set(key,[row]);}
 return groups;
}
const known=<T extends object>(value:T)=>Object.fromEntries(Object.entries(value).filter(([,part])=>part!==undefined));
const eventOf=(row:Row)=>({...JSON.parse(row.payload_json),type:row.type}) as SignalEvent;

/** Money is shown when it is known; a call that is over with no word on it is a question, not a held call. Nothing here asks for a letter to somebody who wants none. */
function todo(deal:SalesDeal,now:string):string[] {
 const open=deal.lifecycle==='open',ahead=deal.calls.some(call=>call.state==='booked'&&(call.starts_at===null||call.starts_at>now)),last=deal.calls.at(-1);
 const signed=deal.offers.filter(offer=>offer.state==='signed');
 // Part of a deposit is not the deposit. A payment whose amount the tool did not say may be all of it.
 const paid=(offer:Offer)=>{const towards=deal.payments.filter(payment=>payment.direction==='in'&&(payment.offer_id===null||payment.offer_id===offer.id));
  return towards.some(payment=>payment.amount_minor===null)||towards.filter(payment=>payment.currency===offer.currency).reduce((sum,payment)=>sum+payment.amount_minor!,0)>=offer.deposit_minor!;};
 const stopped=deal.contacts.filter(contact=>contact.no_email),writable=open&&!stopped.length;
 return [
  ...open?stopped.map(contact=>`${contact.name?quoted(contact.name):'A contact'} asked for no more email. Do not write to them.`):[],
  ...writable&&!ahead&&last?.state==='missed'?['They missed the call. Offer a new time.']:[],
  ...writable&&!ahead&&last?.state==='cancelled'?['The call was cancelled and no new one is booked.']:[],
  ...deal.calls.filter(call=>call.state==='booked'&&call.starts_at!==null&&(call.ends_at??call.starts_at)<now).map(call=>`Nobody said yet whether the call of ${call.starts_local} was held.`),
  ...signed.filter(offer=>offer.deposit_minor&&!paid(offer)).map(offer=>`Signed, and its deposit is not known to have arrived: ${quoted(offer.title??offer.id)}.`),
  ...open&&signed.length?['Signed. Close the deal as won with orbit.opp.lifecycle when nothing else is open.']:[],
  ...open&&!signed.length&&deal.offers.at(-1)?.state==='declined'?[`They declined. ${writable?'Answer them, or close':'Close'} the deal as lost with their reason.`]:[],
 ];
}

export interface SalesFilter {opportunityId?:string;since?:string;limit:number}
export async function salesNow(db:D1Database,filter:SalesFilter,now:string){
 const zone=await companyZone(db);
 const {results:rows}=await db.prepare(`SELECT s.id,s.type,s.subject,s.occurred_at,s.received_at,s.payload_json,s.source_id,ss.name AS source,l.record_id AS deal_id,u.reason
  FROM signals s JOIN signal_sources ss ON ss.id=s.source_id LEFT JOIN signal_links l ON l.signal_id=s.id AND l.record_type='opportunity'
  LEFT JOIN unlinked_signals u ON u.signal_id=s.id AND u.resolved_at IS NULL
  WHERE s.type IN(SELECT value FROM json_each(?1)) AND ${customerSignalSql()} AND (l.record_id IS NOT NULL OR u.signal_id IS NOT NULL)
   AND (json_extract(s.payload_json,'$.data.call.id') IS NOT NULL OR s.source_id='${meetingSourceId}' OR s.type NOT LIKE 'meeting.%') AND (?2 IS NULL OR l.record_id=?2)
  ORDER BY s.occurred_at DESC,s.rowid DESC LIMIT 5001`).bind(types,filter.opportunityId??null).all<Row>();
 const incomplete=rows.length>5000,all=rows.slice(0,5000).reverse().filter(row=>byAgent(row)||factOf(eventOf(row)));
 const byDeal=grouped(all.filter(row=>row.deal_id),row=>row.deal_id!);
 const titles=new Map((await db.prepare(`SELECT o.id,o.title,o.lifecycle,(SELECT json_group_array(json_object('id',c.id,'name',c.name,'email',lower(trim(c.email))) ORDER BY oc.is_primary DESC) FROM opportunity_contacts oc JOIN contacts c ON c.id=oc.contact_id WHERE oc.opportunity_id=o.id) AS contacts
  FROM opportunities o WHERE o.id IN(SELECT value FROM json_each(?))`).bind(JSON.stringify([...byDeal.keys()])).all<{id:string;title:string;lifecycle:string;contacts:string}>()).results.map(row=>[row.id,{...row,contacts:JSON.parse(row.contacts) as {id:string;name:string|null;email:string|null}[]}]));
 const stopped=await stoppedAmong(db,[...new Set([...titles.values()].flatMap(row=>row.contacts.flatMap(contact=>contact.email??[])))]);
 const touched=({received_at,occurred_at}:Pick<Row,'received_at'|'occurred_at'>)=>!filter.since||received_at>filter.since||occurred_at>filter.since;
 const deals=[...byDeal].flatMap(([id,facts])=>{
  const record=titles.get(id);if(!record||!facts.some(touched))return [];
  const things=(names:readonly string[])=>[...grouped(facts.filter(row=>!byAgent(row)&&names.includes(row.type)),row=>`${row.source_id}|${factOf(eventOf(row))!.value.id}`).values()];
  const offers=things(offerTypes).map(offerNow),agent=[...grouped(facts.filter(row=>row.source_id===proposalSourceId).map(recorded),offer=>`${offer.source}|${offer.id}`).values()].map(said=>said.at(-1)!);
  const calls=things(callTypes).map(group=>callNow(group,zone)),copied=[...grouped(facts.filter(row=>row.source_id===meetingSourceId),bookingOf).values()].map(group=>recordedCall(group,zone));
  const deal:SalesDeal={id,title:record.title,lifecycle:record.lifecycle,contacts:record.contacts.map(({id,name,email})=>({id,name,no_email:email!==null&&stopped.has(email)})),
   // The tool's own word replaces what an agent copied from it.
   calls:[...calls,...copied.filter(call=>!calls.some(own=>own.id===call.id||own.starts_at===call.starts_at))].sort((one,other)=>(one.starts_at??'').localeCompare(other.starts_at??'')),
   offers:[...offers,...agent.filter(offer=>!offers.some(own=>own.id===offer.id))].sort((one,other)=>one.happened_at.localeCompare(other.happened_at)),
   payments:moneyNow(facts,zone),todo:[],last_at:facts.at(-1)!.occurred_at};
  deal.todo=todo(deal,now);
  return [deal];
 }).sort((one,other)=>other.last_at.localeCompare(one.last_at));
 const payments=moneyNow(all,zone).filter(one=>touched({received_at:one.received_at,occurred_at:one.happened_at}));
 const open=filter.opportunityId?[]:await openLines(db,all.filter(row=>!row.deal_id&&row.reason!==null));
 return {deals:deals.slice(0,filter.limit),more:deals.length>filter.limit||incomplete,came_in:totals(payments),open,time_zone:zone,today:companyDay(now,zone)};
}
/** Per currency. A payment whose amount the tool did not say is counted and never added as zero. */
function totals(payments:Payment[]){
 return [...grouped(payments,payment=>payment.currency)].map(([currency,group])=>{
  const sum=(direction:Payment['direction'])=>group.filter(payment=>payment.direction===direction&&payment.amount_minor!==null).reduce((total,payment)=>total+payment.amount_minor!,0);
  return {currency,received_minor:currency?sum('in'):null,returned_minor:currency?sum('returned'):null,payments:group.filter(payment=>payment.direction==='in').length,amount_unknown:group.filter(payment=>payment.amount_minor===null).length};
 });
}
async function openLines(db:D1Database,rows:Row[]):Promise<OpenLine[]>{
 const emails=[...new Set(rows.flatMap(row=>(JSON.parse(row.payload_json) as {email?:string}).email?.trim().toLowerCase()??[]))];
 const deals=emails.length?(await db.prepare(`WITH people AS (SELECT lower(trim(email)) AS email,id FROM contacts WHERE lower(trim(email)) IN(SELECT value FROM json_each(?1))
   UNION SELECT lower(trim(identity_key)),survivor_id FROM record_aliases WHERE record_type='contact' AND lower(trim(identity_key)) IN(SELECT value FROM json_each(?1)))
  SELECT p.email,o.id,o.title,o.lifecycle FROM people p JOIN opportunity_contacts oc ON oc.contact_id=p.id JOIN opportunities o ON o.id=oc.opportunity_id ORDER BY o.lifecycle='open' DESC,o.updated_at DESC`).bind(JSON.stringify(emails)).all<{email:string;id:string;title:string;lifecycle:string}>()).results:[];
 return rows.map(row=>{
  const event=JSON.parse(row.payload_json) as {email?:string;data?:{name?:unknown}},email=event.email?.trim()??null;
  return {what:row.subject,email,name:typeof event.data?.name==='string'?event.data.name:null,reason:row.reason!,deals:deals.filter(deal=>deal.email===email?.toLowerCase()).map(({id,title,lifecycle})=>({id,title,lifecycle})),...from(row)};
 });
}
