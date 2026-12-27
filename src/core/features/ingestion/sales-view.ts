import {meetingSourceId,paymentSourceId,proposalSourceId,refundSourceId} from './source-authority';
import {customerSignalSql} from '../signals/test-events';
import {stoppedAmong} from '../outreach/company-stop-list';
import {callTypes,companyDay,companyTime,factOf,offerTypes,paymentTypes,type CallFact,type OfferFact,type PaymentFact} from './sales-facts';
import {companyZone} from './sales-ingest';
import {paymentAssignment,paymentIdSql,paymentOfferIdSql} from './sales-targets';
import type {SignalEvent} from './contracts';
import {quoted} from '../../shared/quoted';

const agentTypes=['sent','changed','signed','declined','expired','withdrawn'].map(status=>`${proposalSourceId}:${status}`);
const agentMoney=[`${paymentSourceId}:recorded`,`${refundSourceId}:recorded`],moneyTypes=[...paymentTypes,...agentMoney];
const types=JSON.stringify([...callTypes,...offerTypes,...moneyTypes,...agentTypes]);
interface Row {id:string;type:string;subject:string;occurred_at:string;received_at:string;payload_json:string;source_id:string;source:string;deal_id:string|null;linking_basis:string|null;reason:string|null}
const salesRows=`SELECT s.id,s.type,s.subject,s.occurred_at,s.received_at,s.payload_json,s.source_id,ss.name AS source,l.record_id AS deal_id,l.linking_basis,u.reason
 FROM signals s JOIN signal_sources ss ON ss.id=s.source_id LEFT JOIN signal_links l ON l.signal_id=s.id AND l.record_type='opportunity'
 LEFT JOIN unlinked_signals u ON u.signal_id=s.id AND u.resolved_at IS NULL
 WHERE s.type IN(SELECT value FROM json_each(?1)) AND ${customerSignalSql()} AND (l.record_id IS NOT NULL OR u.signal_id IS NOT NULL)`;
/** Where a fact came from, when it happened there and when Orbit got it. */
interface From {source:string;by:'tool'|'agent';happened_at:string;received_at:string;signal_id:string}
const from=(row:Row,agent=false):From=>({source:row.source,by:agent?'agent':'tool',happened_at:row.occurred_at,received_at:row.received_at,signal_id:row.id});

export interface Call extends From {id:string;title:string|null;state:string;starts_at:string|null;starts_local:string|null;ends_at:string|null;reason:string|null;url:string|null}
export interface Offer extends From {id:string;title:string|null;state:string;opened_at:string|null;revision:number|null;amount_minor:number|null;tax_minor:number|null;deposit_minor:number|null;currency:string|null;reason:string|null;url:string|null}
export interface Payment extends From {id:string;source_id:string|null;direction:'in'|'returned';kind:string|null;offer_id:string|null;amount_minor:number|null;tax_minor:number|null;currency:string|null;bill:string|null;day:string}
export interface SalesDeal {id:string;title:string;lifecycle:string;contacts:{id:string;name:string|null;no_email:boolean}[];calls:Call[];offers:Offer[];payments:Payment[];retained:{currency:string|null;amount_minor:number|null}[];todo:string[];last_at:string}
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
 return {id:said.reference,source_id:null,direction:saved.refund?'returned':'in',kind:null,offer_id:null,amount_minor:said.amount_minor,tax_minor:null,currency:said.currency,bill:said.bill??null,day:companyDay(row.occurred_at,zone),...from({...row,source:said.source},true)};
}
/** One spelling of the name an agent gives a source. */
export const sourceKey=(name:string)=>name.trim().normalize('NFKC').toLowerCase().replace(/\s+/g,' ');

type PaymentReport=Row & {payment:PaymentFact};
interface ToolOffer {offer:Offer;row:Row}
interface Allocation {payment:Payment;dealId:string|null;history:Row[];links:Row[];conflict:boolean;incomplete?:boolean}
function paymentReports(rows:Row[]):PaymentReport[]{
 return rows.flatMap(row=>{
  const fact=factOf(eventOf(row));
  return fact?.kind==='payment'?[{...row,payment:fact.value}]:[];
 });
}

/** A single-deal read or a limited sales window may omit the very signal that names
 * the deal. A deposit can also arrive before the offer that explains it. */
async function paymentHistory(db:D1Database,reports:PaymentReport[],copies:Allocation[],deposits:ToolOffer[]){
 const ids=new Set([...reports.map(row=>row.payment.id),...copies.map(copy=>copy.payment.id)]);
 // An agent's copy names a tool in the agent's own words, without a source id.
 const sources=new Set([...reports.map(row=>row.source_id),...deposits.map(({row})=>row.source_id)]);
 const bindings=[JSON.stringify(paymentTypes),JSON.stringify([...ids]),copies.length?null:JSON.stringify([...sources])];
 const related=deposits.length?`UNION SELECT ${paymentIdSql} FROM signals s WHERE s.type='payment.received'
  AND (s.source_id,${paymentOfferIdSql}) IN (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?4))`:'';
 if(deposits.length)bindings.push(JSON.stringify(deposits.map(({row,offer})=>[row.source_id,offer.id])));
 const {results}=await db.prepare(`${salesRows} AND ${paymentIdSql} IN(SELECT value FROM json_each(?2) ${related})
  AND (?3 IS NULL OR s.source_id IN(SELECT value FROM json_each(?3)))
  ORDER BY s.occurred_at,s.rowid`).bind(...bindings).all<Row>();
 return paymentReports(results);
}

/** A refund can reuse the payment's id. Two returns at different moments are two refunds.
 * Keep distinct deposits and payments separate. An omitted kind alone cannot create a second receipt. */
function receipts(rows:PaymentReport[]){
 const reports=grouped(rows,row=>JSON.stringify([row.source_id,row.type,row.payment.id,row.type==='payment.refunded'?row.occurred_at:null]));
 return [...reports.values()].flatMap(history=>{
  const kinds=grouped(history,row=>row.payment.kind);
  return kinds.has('deposit')&&kinds.has('payment')?[...kinds.values()]:[history];
 });
}

function assignment(rows:Row[],ambiguous=false){
 const deals=new Set(rows.map(row=>row.deal_id));
 return {dealId:!ambiguous&&deals.size===1?rows[0]!.deal_id:null,conflict:deals.size>1};
}

/** Keep a movement's own dates and amount separate from the links that explain its allocation.
 * A new assignment can change a balance without reporting another refund in that period. */
function toolAllocations(rows:PaymentReport[],zone:string){
 const movements=receipts(rows).map(history=>{
  const assignments=history.filter(row=>row.deal_id&&paymentAssignment(row.linking_basis));
  const links:Row[]=[...history];
  return {history,payment:paymentNow(history,zone),assignments,links,...assignment(assignments),incomplete:false};
 });
 const receipt=({payment}:Allocation)=>JSON.stringify([payment.source_id,payment.id]);
 const received=grouped(movements.filter(item=>item.payment.direction==='in'),receipt);
 for(const item of movements){
  const {payment,history}=item;
  if(payment.direction!=='returned')continue;
  const matches=(received.get(receipt(item))??[]).filter(one=>!payment.kind||!one.payment.kind||one.payment.kind===payment.kind);
  // A linked return can inherit the receipt's assignment. A held return stays open.
  const ambiguous=matches.length>1&&matches.some(one=>!one.assignments.length);
  const inherited=matches.flatMap(one=>one.assignments);
  item.links.push(...(ambiguous?matches.flatMap(one=>one.history):inherited));
  if(history.some(row=>row.deal_id))Object.assign(item,assignment([...item.assignments,...inherited],ambiguous));
  // Review of a return cannot assign a receipt. Show the missing side even on
  // a filtered read and withhold the net until both sides can be placed.
  for(const other of matches){
   if(item.dealId&&!other.dealId){
    other.links.push(...item.assignments);
    item.incomplete=true;
   }
   if(other.dealId&&!item.dealId)other.incomplete=true;
  }
 }
 return movements;
}

interface CopyReview {copy:Allocation;matches:{issuer:Allocation;priceSignalId:string|null}[]}
async function moneyNow(db:D1Database,rows:Row[],zone:string,partial:boolean,deposits:ToolOffer[]=[]) {
 const money=rows.filter(row=>moneyTypes.includes(row.type));
 const counted:Allocation[]=[],reviews:CopyReview[]=[];
 if(!money.length&&!deposits.length)return {counted,reviews};
 const copies=money.filter(byAgent).map(row=>({payment:recordedMoney(row,zone),dealId:row.deal_id,history:[row],links:[row],conflict:false}));
 const reports=paymentReports(money.filter(row=>!byAgent(row))),visible=new Set(rows.map(row=>row.id));
 const told=toolAllocations(partial?await paymentHistory(db,reports,copies,deposits):reports,zone);
 // Only an agent report can be a copy. Issuers keep separate books even
 // when their display names and every detail of a receipt coincide.
 const reference=({payment}:Allocation)=>JSON.stringify([payment.direction,payment.id]);
 const originals=grouped(told,reference);
 for(const copy of copies){
  const said=copy.payment,name=sourceKey(said.source);
  const matches=(originals.get(reference(copy))??[]).flatMap(issuer=>{
   const named=sourceKey(issuer.payment.source)===name;
   if(!named&&issuer.dealId&&issuer.dealId!==copy.dealId)return [];
   // Keep the actual price evidence. A subsequent assignment can omit it,
   // and a correction must not bring back a copy of the earlier amount.
   const price=issuer.history.findLast(row=>row.payment.amountMinor===said.amount_minor&&row.payment.currency===said.currency);
   return named||price?[{issuer,priceSignalId:price?.id??null}]:[];
  });
  if(!matches.length){counted.push(copy);continue;}
  reviews.push({copy,matches});
  // Expose a held original on the copy's deal without letting the agent assign it.
  for(const {issuer} of matches)if(!issuer.dealId||issuer.dealId===copy.dealId)issuer.links.push(...copy.history);
 }
 // Offer links can flag an unassigned deposit for review. They never allocate money.
 const offers=grouped(deposits,({row,offer})=>JSON.stringify([row.source_id,offer.id]));
 for(const item of told){
  const {payment}=item;
  if(payment.direction==='in'&&payment.offer_id){
   const matches=offers.get(JSON.stringify([payment.source_id,payment.offer_id]));
   if(matches)item.links.push(...matches.map(({row})=>row));
  }
  if(item.links.some(row=>visible.has(row.id)))counted.push(item);
 }
 counted.sort(({payment:a},{payment:b})=>a.happened_at.localeCompare(b.happened_at)||a.signal_id.localeCompare(b.signal_id));
 return {counted,reviews};
}

/** The payments on one deal, oldest first, for its record. */
export async function dealPayments(db:D1Database,dealId:string):Promise<Payment[]> {
 const {results}=await db.prepare(`${salesRows} AND l.record_id=?2 ORDER BY s.occurred_at,s.rowid`).bind(JSON.stringify(moneyTypes),dealId).all<Row>();
 if(!results.length)return [];
 const {counted}=await moneyNow(db,results,await companyZone(db),true);
 return counted.filter(item=>item.dealId===dealId).map(item=>item.payment);
}
function paymentNow(rows:PaymentReport[],zone:string):Payment {
 const row=rows.at(-1)!,value:PaymentFact={id:row.payment.id};
 for(const {payment} of rows){
  // An allocation may omit the amount. Never carry an earlier price across currencies.
  if(payment.currency&&payment.currency!==value.currency){delete value.amountMinor;delete value.taxMinor;}
  Object.assign(value,known(payment));
 }
 return {id:value.id,source_id:row.source_id,direction:row.type==='payment.refunded'?'returned':'in',kind:value.kind??null,offer_id:value.offerId??null,amount_minor:value.amountMinor??null,tax_minor:value.taxMinor??null,currency:value.currency??null,bill:null,day:companyDay(row.occurred_at,zone),...from(row)};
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
function todo(deal:SalesDeal,now:string,pending:Payment[]):string[] {
 const open=deal.lifecycle==='open',ahead=deal.calls.some(call=>call.state==='booked'&&(call.starts_at===null||call.starts_at>now)),last=deal.calls.at(-1);
 const signed=deal.offers.filter(offer=>offer.state==='signed');
 // Part of a deposit is not the deposit. A payment whose amount the tool did not say may be all of it.
 const covered=(offer:Offer,lines:Payment[])=>{const towards=lines.filter(payment=>payment.direction==='in'&&(payment.offer_id===null||payment.offer_id===offer.id));
  return towards.some(payment=>payment.amount_minor===null)||towards.filter(payment=>payment.currency===offer.currency).reduce((sum,payment)=>sum+payment.amount_minor!,0)>=offer.deposit_minor!;};
 const deposits=signed.filter(offer=>offer.deposit_minor&&!covered(offer,deal.payments));
 const stopped=deal.contacts.filter(contact=>contact.no_email),writable=open&&!stopped.length;
 return [
  ...open?stopped.map(contact=>`${contact.name?quoted(contact.name):'A contact'} asked for no more email. Do not write to them.`):[],
  ...writable&&!ahead&&last?.state==='missed'?['They missed the call. Offer a new time.']:[],
  ...writable&&!ahead&&last?.state==='cancelled'?['The call was cancelled and no new one is booked.']:[],
  ...deal.calls.filter(call=>call.state==='booked'&&call.starts_at!==null&&(call.ends_at??call.starts_at)<now).map(call=>`Nobody said yet whether the call of ${call.starts_local} was held.`),
  ...deposits.map(offer=>covered(offer,[...deal.payments,...pending])
   ?`An unassigned receipt may cover the deposit for ${quoted(offer.title??offer.id)}. Check with the owner. Do not ask for payment.`
   :`Signed, and its deposit is not known to have arrived: ${quoted(offer.title??offer.id)}.`),
  ...open&&signed.length&&!pending.length?['Signed. Close the deal as won with orbit.opp.lifecycle when nothing else is open.']:[],
  ...open&&!signed.length&&deal.offers.at(-1)?.state==='declined'?[`They declined. ${writable?'Answer them, or close':'Close'} the deal as lost with their reason.`]:[],
 ];
}

function possibleCopy({copy,matches}:CopyReview){
 const {payment}=copy;
 const next=`The agent’s ${payment.direction==='in'?'payment':'refund'} ${quoted(payment.id)} from ${quoted(payment.source)} may be a copy. It is excluded from totals. Read possible_copies without filters. Check for another bank or an issuer correction with the owner. Do not record it again.`;
 return {...payment,opportunity_id:copy.dealId,next,matches:matches.map(({issuer:{payment,dealId},priceSignalId})=>({
  source:payment.source,source_id:payment.source_id,signal_id:payment.signal_id,opportunity_id:dealId,price_signal_id:priceSignalId,
  kind:payment.kind,amount_minor:payment.amount_minor,currency:payment.currency,happened_at:payment.happened_at,
 }))};
}

function unassignedPayment({payment,conflict,history}:Allocation){
 const sourceId=history[0]!.source_id;
 const source=payment.source===sourceId?`source ID ${quoted(sourceId)}`:`${quoted(payment.source)} (source ID ${quoted(sourceId)})`;
 const offer=payment.offer_id?` for offer ${quoted(payment.offer_id)}`:'';
 const reason=conflict?'conflicting deal links':history.some(row=>row.deal_id)?'no explicit deal assignment':'an open review';
 const next=`${payment.direction==='in'?'Payment':'Refund'} ${quoted(payment.id)}${offer} from ${source} has ${reason}. It counts once overall and on no deal. `
  +'Check the original receipt and Activity with the owner. Confirm which deal ID the issuer assigned to this payment ID. Do not record it again or credit a campaign.';
 return {...payment,reason,next};
}

export interface SalesFilter {opportunityId?:string;since?:string;limit:number}
export async function salesNow(db:D1Database,filter:SalesFilter,now:string){
 const zone=await companyZone(db);
 const {results:rows}=await db.prepare(`${salesRows}
   AND (json_extract(s.payload_json,'$.data.call.id') IS NOT NULL OR s.source_id='${meetingSourceId}' OR s.type NOT LIKE 'meeting.%') AND (?2 IS NULL OR l.record_id=?2)
  ORDER BY s.occurred_at DESC,s.rowid DESC LIMIT 5001`).bind(types,filter.opportunityId??null).all<Row>();
 const incomplete=rows.length>5000,all=rows.slice(0,5000).reverse().filter(row=>byAgent(row)||factOf(eventOf(row)));
 const byDeal=grouped(all.filter(row=>row.deal_id),row=>row.deal_id!);
 const touched=({received_at,occurred_at}:Row)=>!filter.since||received_at>filter.since||occurred_at>filter.since;
 const offerGroups=grouped(all.filter(row=>row.deal_id&&!byAgent(row)&&offerTypes.includes(row.type)),row=>JSON.stringify([row.deal_id,row.source_id,factOf(eventOf(row))!.value.id]));
 const offersNow=[...offerGroups.values()].map(history=>({offer:offerNow(history),row:history.at(-1)!}));
 const offersByDeal=grouped(offersNow,item=>item.row.deal_id);
 const deposits=offersNow.filter(({offer})=>offer.state==='signed'&&offer.deposit_minor);
 const {counted:money,reviews}=await moneyNow(db,all,zone,incomplete||!!filter.opportunityId,deposits),paymentsByDeal=grouped(money,item=>item.dealId);
 const changed=new Set<string>(),issues=new Map<string,ReturnType<typeof unassignedPayment>[]>(),unassigned=[];
 const copies=reviews.map(review=>{
  const {copy,matches}=review,recent=copy.history.some(touched)||matches.some(({issuer})=>issuer.links.some(touched));
  if(recent&&copy.dealId)changed.add(copy.dealId);
  return {line:possibleCopy(review),recent};
 });
 const copiesByDeal=grouped(copies,copy=>copy.line.opportunity_id);
 for(const item of money){
  // A new allocation changes the earlier deal too, even though its Activity stays where it was recorded.
  const {links}=item,recent=links.some(touched);
  const issue=item.dealId?null:unassignedPayment(item);
  if(issue&&recent)unassigned.push(issue);
  for(const id of new Set(links.map(row=>row.deal_id))){
   if(!id||filter.opportunityId&&filter.opportunityId!==id)continue;
   // The named deal may have no other event in the most recent 5,000.
   if(!byDeal.has(id))byDeal.set(id,links.filter(row=>row.deal_id===id));
   if(recent)changed.add(id);
   if(issue){
    const pending=issues.get(id)??[];
    pending.push(issue);
    issues.set(id,pending);
   }
  }
 }
 const titles=new Map((await db.prepare(`SELECT o.id,o.title,o.lifecycle,(SELECT json_group_array(json_object('id',c.id,'name',c.name,'email',lower(trim(c.email))) ORDER BY oc.is_primary DESC) FROM opportunity_contacts oc JOIN contacts c ON c.id=oc.contact_id WHERE oc.opportunity_id=o.id) AS contacts
  FROM opportunities o WHERE o.id IN(SELECT value FROM json_each(?))`).bind(JSON.stringify([...byDeal.keys()])).all<{id:string;title:string;lifecycle:string;contacts:string}>()).results.map(row=>[row.id,{...row,contacts:JSON.parse(row.contacts) as {id:string;name:string|null;email:string|null}[]}]));
 const stopped=await stoppedAmong(db,[...new Set([...titles.values()].flatMap(row=>row.contacts.flatMap(contact=>contact.email??[])))]);
 const deals=[...byDeal].flatMap(([id,facts])=>{
  const record=titles.get(id);if(!record||!changed.has(id)&&!facts.some(touched))return [];
  const callGroups=grouped(facts.filter(row=>!byAgent(row)&&callTypes.includes(row.type)),row=>`${row.source_id}|${factOf(eventOf(row))!.value.id}`);
  const offers=(offersByDeal.get(id)??[]).map(item=>item.offer),agent=[...grouped(facts.filter(row=>row.source_id===proposalSourceId).map(recorded),offer=>`${offer.source}|${offer.id}`).values()].map(said=>said.at(-1)!);
  const calls=[...callGroups.values()].map(group=>callNow(group,zone)),copied=[...grouped(facts.filter(row=>row.source_id===meetingSourceId),bookingOf).values()].map(group=>recordedCall(group,zone));
  const assigned=paymentsByDeal.get(id)??[],pending=issues.get(id)??[];
  const deal:SalesDeal={id,title:record.title,lifecycle:record.lifecycle,contacts:record.contacts.map(({id,name,email})=>({id,name,no_email:email!==null&&stopped.has(email)})),
   // The tool's own word replaces what an agent copied from it.
   calls:[...calls,...copied.filter(call=>!calls.some(own=>own.id===call.id||own.starts_at===call.starts_at))].sort((one,other)=>(one.starts_at??'').localeCompare(other.starts_at??'')),
   offers:[...offers,...agent.filter(offer=>!offers.some(own=>own.id===offer.id))].sort((one,other)=>one.happened_at.localeCompare(other.happened_at)),
   payments:assigned.map(item=>item.payment),retained:retained(assigned,incomplete),todo:[],last_at:facts.at(-1)!.occurred_at};
  deal.todo=todo(deal,now,pending).concat(pending.map(issue=>issue.next),(copiesByDeal.get(id)??[]).map(copy=>copy.line.next));
  if(assigned.some(item=>item.incomplete))deal.todo.push('Only one side of a receipt and return is assigned. The affected balance is unknown. Check both with the owner.');
  return [deal];
 }).sort((one,other)=>other.last_at.localeCompare(one.last_at));
 const payments=money.filter(item=>(!filter.opportunityId||item.dealId===filter.opportunityId)&&item.history.some(touched)).map(item=>item.payment);
 const open=filter.opportunityId?[]:await openLines(db,all.filter(row=>!row.deal_id&&row.reason!==null));
 return {deals:deals.slice(0,filter.limit),more:deals.length>filter.limit||incomplete,came_in:totals(payments),unassigned,
  possible_copies:copies.filter(copy=>copy.recent).map(copy=>copy.line),open,time_zone:zone,today:companyDay(now,zone)};
}
/** An unknown currency could change any balance. Never present a partial sum as the net. */
function retained(assigned:Allocation[],incomplete:boolean){
 const payments=assigned.map(item=>item.payment);
 const unresolved=new Set(assigned.filter(item=>item.incomplete).map(item=>item.payment.currency));
 const unknownCurrency=payments.some(payment=>payment.currency===null);
 return totals(payments).map(({currency,received_minor,returned_minor,amount_unknown})=>({
  currency,amount_minor:incomplete||unresolved.has(currency)||unknownCurrency||amount_unknown||received_minor===null||returned_minor===null?null:received_minor-returned_minor,
 }));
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
