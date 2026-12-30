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
interface Row {id:string;source_event_id:string;type:string;subject:string;occurred_at:string;received_at:string;payload_json:string;source_id:string;source:string;deal_id:string|null;linking_basis:string|null;reason:string|null}
export const salesRows=`SELECT s.id,s.source_event_id,s.type,s.subject,s.occurred_at,s.received_at,s.payload_json,s.source_id,ss.name AS source,l.record_id AS deal_id,l.linking_basis,u.reason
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
function agentEntry(row:Row){
 const saved=JSON.parse(row.payload_json) as Record<'payment'|'refund',{source:string;reference:string;amount_minor:number;currency:string;bill?:string}>;
 return row.source_id===paymentSourceId?saved.payment:saved.refund;
}
function recordedMoney(row:Row,zone:string):Payment {
 const said=agentEntry(row);
 return {id:said.reference,source_id:null,direction:row.source_id===refundSourceId?'returned':'in',kind:null,offer_id:null,amount_minor:said.amount_minor,tax_minor:null,currency:said.currency,bill:said.bill??null,day:companyDay(row.occurred_at,zone),...from({...row,source:said.source},true)};
}
/** Stable spelling for repeat ledger writes. Never use the label to identify an issuer. */
export const sourceKey=(name:string)=>name.trim().normalize('NFKC').toLowerCase().replace(/\s+/g,' ');

export type PaymentReport=Row & {payment:PaymentFact};
interface ToolOffer {offer:Offer;row:Row}
interface Allocation {payment:Payment;dealId:string|null;history:Row[];links:Row[];conflict:boolean;receipts?:Allocation[]}
interface IssuerMovement extends Allocation {history:PaymentReport[];assignments:PaymentReport[];context:PaymentReport[];receipts:Allocation[]}
export function paymentReports(rows:Row[]):PaymentReport[]{
 return rows.flatMap(row=>{
  const fact=factOf(eventOf(row));
  return fact?.kind==='payment'?[{...row,payment:fact.value}]:[];
 });
}

/** Follow the visible references in both directions before filtering. An agent
 * report on another deal has no issuer ID. A deposit can predate its offer. */
async function paymentHistory(db:D1Database,rows:Row[],deposits:ToolOffer[]){
 const ids=new Set(rows.map(row=>byAgent(row)?agentEntry(row).reference:factOf(eventOf(row))?.value.id));
 const bindings=[JSON.stringify(moneyTypes),JSON.stringify([...ids])];
 const related=deposits.length?`UNION SELECT ${paymentIdSql} FROM signals s WHERE s.type='payment.received'
  AND (s.source_id,${paymentOfferIdSql}) IN (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?3))`:'';
 if(deposits.length)bindings.push(JSON.stringify(deposits.map(({row,offer})=>[row.source_id,offer.id])));
 const {results}=await db.prepare(`${salesRows} AND CASE s.source_id
  WHEN '${paymentSourceId}' THEN json_extract(s.payload_json,'$.payment.reference')
  WHEN '${refundSourceId}' THEN json_extract(s.payload_json,'$.refund.reference')
  ELSE ${paymentIdSql} END IN(SELECT value FROM json_each(?2) ${related})
  ORDER BY s.occurred_at,s.rowid`).bind(...bindings).all<Row>();
 return results;
}

/** A refund can reuse the payment's id. Two returns at different moments are two refunds.
 * Keep distinct deposits and payments separate. An omitted kind alone cannot create a second receipt. */
export function receipts(rows:PaymentReport[]){
 const reports=grouped(rows,row=>JSON.stringify([row.source_id,row.type,row.payment.id,row.type==='payment.refunded'?row.occurred_at:null]));
 return [...reports.values()].flatMap(history=>{
  const kinds=grouped(history,row=>row.payment.kind);
  if(!kinds.has('deposit')||!kinds.has('payment'))return [{history,context:[]}];
  // An assignment with neither kind nor price cannot choose one of two
  // receipts or create a third. Keep it visible as context for both.
  const untyped=kinds.get(undefined);
  const context=untyped?.every(row=>row.payment.amountMinor===undefined)?untyped:[];
  if(context.length)kinds.delete(undefined);
  return [...kinds.values()].map(history=>({history,context}));
 });
}

function assignment(rows:Row[],ambiguous=false){
 const deals=new Set(rows.map(row=>row.deal_id));
 return {dealId:!ambiguous&&deals.size===1?rows[0]!.deal_id:null,conflict:deals.size>1};
}

/** Keep a movement's own dates and amount separate from the links that explain its allocation.
 * A new assignment can change a balance without reporting another refund in that period. */
function toolAllocations(rows:PaymentReport[],zone:string){
 const movements=receipts(rows).map<IssuerMovement>(({history,context})=>{
  const assignments=history.filter(row=>row.deal_id&&paymentAssignment(row.linking_basis));
  const links:Row[]=[...history,...context];
  return {history,payment:paymentNow(history,zone),assignments,context,links,receipts:[],...assignment(assignments)};
 });
 const receipt=({payment}:Allocation)=>JSON.stringify([payment.source_id,payment.id]);
 const received=grouped(movements.filter(item=>item.payment.direction==='in'),receipt);
 const ambiguities:BalanceIssue[]=[];
 for(const entries of received.values()){
  const context=entries[0]!.context.filter(row=>row.deal_id&&paymentAssignment(row.linking_basis)&&entries.some(item=>item.dealId!==row.deal_id));
  if(context.length)ambiguities.push({reason:'missing_kind',entries,context});
 }
 for(const item of movements){
  const {payment,history}=item;
  if(payment.direction!=='returned')continue;
  // At one instant the issuer may be correcting a price or reporting
  // separate partials. An assignment alone says nothing about the price.
  const prices=history.filter(row=>row.payment.amountMinor!==undefined);
  if(prices.length>1)ambiguities.push({reason:'same_time',entries:[item],context:prices});
  const matches=(received.get(receipt(item))??[]).filter(one=>!payment.kind||!one.payment.kind||one.payment.kind===payment.kind);
  item.receipts=matches;
  // A linked return can inherit the receipt's assignment. A held return stays open.
  const ambiguous=matches.length>1&&matches.some(one=>!one.assignments.length);
  const inherited=matches.flatMap(one=>one.assignments);
  item.links.push(...(ambiguous?matches.flatMap(one=>one.history):inherited));
  if(history.some(row=>row.deal_id))Object.assign(item,assignment([...item.assignments,...inherited],ambiguous));
 }
 return {movements,ambiguities};
}

interface CopyReview {copy:Allocation;matches:{issuer:IssuerMovement;priceSignalId:string;basis:'amount'|'refund_total'|'deal_reference'}[]}

/** Check prices across deals, including ones the issuer later corrected.
 * A source label or date cannot establish or break a copy. */
function copyMatches({payment:said,dealId}:Allocation,originals:IssuerMovement[]){
 const matches:CopyReview['matches']=[];
 for(const issuer of originals){
  const price=issuer.history.findLast(row=>row.payment.amountMinor===said.amount_minor&&row.payment.currency===said.currency);
  if(price)matches.push({issuer,priceSignalId:price.id,basis:'amount'});
 }
 if(said.direction==='in'){
  if(matches.length||!dealId)return matches;
  // A payout can differ from the receipt in both amount and currency.
  // Require one assigned, priced receipt. If the reference is reused on
  // this deal (even in unresolved Activity), keep independent reports.
  const [issuer,other]=originals.filter(item=>item.dealId===dealId||
   (!item.dealId&&item.history.some(row=>row.deal_id===dealId)));
  if(issuer&&!other&&issuer.dealId===dealId&&issuer.payment.amount_minor!==null){
   const price=issuer.history.findLast(row=>row.payment.amountMinor!==undefined)!;
   matches.push({issuer,priceSignalId:price.id,basis:'deal_reference'});
  }
  return matches;
 }
 // One report may be a running total. Keep every component and never
 // combine different issuers, currencies, or deposit and payment books.
 const parts=originals.filter(({payment})=>payment.currency===said.currency&&payment.amount_minor);
 const receiptKind=({payment,receipts}:IssuerMovement)=>payment.kind??(receipts.length===1?receipts[0]!.payment.kind:null);
 for(const group of grouped(parts,item=>JSON.stringify([item.payment.source_id,receiptKind(item)])).values()){
  let total=0;
  for(const [index,issuer] of group.entries()){
   total+=issuer.payment.amount_minor!;
   if(total===said.amount_minor&&index>0){
    for(const part of group.slice(0,index+1)){
     const price=part.history.findLast(row=>row.payment.amountMinor!==undefined)!;
     matches.push({issuer:part,priceSignalId:price.id,basis:'refund_total'});
    }
   }
   if(total>=said.amount_minor!)break;
  }
 }
 return matches;
}

const balanceReasons={
 possible_payout:'Only the issuer receipt counts. Check the excluded agent report for a fee, currency conversion or separate bank entry.',
 overlap:'The subtotals include reports that may overlap. Check fees, partial returns and independent bank entries.',
 missing_receipt:'There is no corresponding receipt. The return still counts.',
 missing_kind:'The issuer used one ID for a deposit and a payment. An assignment omitted the kind. Check each receipt separately.',
 same_time:'Several refunds were reported for the same instant. Only the latest price counts. Check for separate returns or a correction.',
 unresolved_assignment:'The receipt and return are not both assigned to the same deal. Check both deal IDs and any held facts.',
 currency_mismatch:'The receipt and return do not have the same known currency.',
 unknown_amount:'An amount or currency is missing.',
 excess_returns:'The reported returns exceed the receipt.',
};
type BalanceIssue={entries:Allocation[]}&(
 |{reason:'missing_kind'|'same_time';context:PaymentReport[]}
 |{reason:Exclude<keyof typeof balanceReasons,'missing_kind'|'same_time'>;context?:never});

/** Only an issuer can pass an assignment to its own linked return. Other
 * reports can expose a gap in the evidence, never fill it by moving money. */
function checkBalances(money:Allocation[]){
 const issues:BalanceIssue[]=[];
 const receipts=grouped(money.filter(item=>item.payment.direction==='in'),item=>item.payment.id);
 const returns:{part:Allocation;incoming:Allocation[]}[]=[];
 for(const item of money){
  const {payment,dealId}=item;
  if(dealId&&payment.amount_minor===null)issues.push({reason:'unknown_amount',entries:[item]});
  if(payment.direction!=='returned')continue;
  // A complete issuer pair stands on its own. An agent can point to a
  // possible counterpart when that pair is missing, never to another currency.
  const incoming=item.receipts?.length?item.receipts:(receipts.get(payment.id)??[]).filter(({payment:other})=>
   (payment.by==='agent'||other.by==='agent')&&(!payment.currency||!other.currency||payment.currency===other.currency));
  const entries=[item,...incoming];
  if(!entries.some(entry=>entry.dealId))continue;
  if(!incoming.length)issues.push({reason:'missing_receipt',entries});
  else if(!dealId||incoming.some(other=>other.dealId!==dealId))issues.push({reason:'unresolved_assignment',entries});
  else if(!payment.currency||incoming.some(other=>other.payment.currency!==payment.currency))issues.push({reason:'currency_mismatch',entries});
  else returns.push({part:item,incoming});
 }
 // Check the receipt itself first. A payment cannot cover an excess
 // deposit refund, and two returns cannot each spend the same receipt.
 const byReceipt=grouped(returns.filter(item=>item.incoming.length===1),item=>item.incoming[0]!);
 // A kindless return may draw on both receipts. Include the typed
 // returns in that check too, counting each receipt only once.
 const byIssuer=grouped(returns,({part:{payment,dealId}})=>JSON.stringify([payment.source_id,payment.id,payment.currency,dealId]));
 const shared=[...byIssuer.values()].filter(group=>group.some(item=>item.incoming.length>1));
 const sum=(items:Allocation[])=>items.reduce((total,item)=>total+item.payment.amount_minor!,0);
 for(const group of [...byReceipt.values(),...shared]){
  const incoming=[...new Set(group.flatMap(item=>item.incoming))],parts=group.map(item=>item.part);
  const entries=[...incoming,...parts];
  if(entries.every(item=>item.payment.amount_minor!==null)&&sum(parts)>sum(incoming))issues.push({reason:'excess_returns',entries});
 }
 return issues;
}

async function moneyNow(db:D1Database,rows:Row[],zone:string,partial:boolean,deposits:ToolOffer[]=[]) {
 const money=rows.filter(row=>moneyTypes.includes(row.type));
 const reviews:CopyReview[]=[],reports:Allocation[]=[];
 const history=partial&&(money.length||deposits.length)?await paymentHistory(db,money,deposits):money;
 const {movements:told,ambiguities}=toolAllocations(paymentReports(history.filter(row=>!byAgent(row))),zone);
 const reference=({payment}:Allocation)=>JSON.stringify([payment.direction,payment.id]);
 const originals=grouped(told,reference);
 for(const row of history.filter(byAgent)){
  const copy={payment:recordedMoney(row,zone),dealId:row.deal_id,history:[row],links:[row],conflict:false};
  const candidates=originals.get(reference(copy))??[],matches=copyMatches(copy,candidates);
  if(matches.length){
   reviews.push({copy,matches});
   for(const {issuer,basis} of matches){
    if(!issuer.dealId)issuer.links.push(row);
    if(basis==='deal_reference')ambiguities.push({reason:'possible_payout',entries:[issuer,copy]});
   }
   continue;
  }
  reports.push(copy);
 }
 const movements=[...told,...reports],problems=[...ambiguities,...checkBalances(movements)];
 // Different amounts may be independent money. Keep the reports, but
 // withhold a balance until their possible overlap has been checked.
 for(const group of grouped(reports,item=>JSON.stringify([item.payment.direction,item.payment.id,item.payment.currency])).values()){
  const report=group[0]!;
  const overlap=(originals.get(reference(report))??[]).filter(({payment,dealId})=>
   !payment.currency||payment.currency===report.payment.currency||
   (payment.direction==='in'&&dealId&&group.some(item=>item.dealId===dealId)));
  if(overlap.length||group.length>1)problems.push({reason:'overlap',entries:[...group,...overlap]});
 }
 // Make the held side visible from its counterpart, without assigning it
 // or treating the counterpart's date as the date of the movement.
 for(const {entries} of problems){
  for(const entry of entries)if(!entry.dealId){
   for(const other of entries)if(other.dealId)entry.links.push(...other.history.filter(row=>row.deal_id===other.dealId));
  }
 }
 // Offer links can flag an unassigned deposit for review. They never allocate money.
 const offers=grouped(deposits,({row,offer})=>JSON.stringify([row.source_id,offer.id]));
 for(const item of told){
  const {payment}=item;
  if(payment.direction==='in'&&payment.offer_id){
   const matches=offers.get(JSON.stringify([payment.source_id,payment.offer_id]));
   if(matches)item.links.push(...matches.map(({row})=>row));
  }
 }
 const visible=new Set(rows.map(row=>row.id));
 const counted=movements.filter(item=>item.links.some(row=>visible.has(row.id)));
 counted.sort(({payment:a},{payment:b})=>a.happened_at.localeCompare(b.happened_at)||a.signal_id.localeCompare(b.signal_id));
 return {counted,reviews,problems};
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
function todo(deal:SalesDeal,now:string,pending:Payment[],review:boolean):string[] {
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
  ...deposits.map(offer=>review||covered(offer,[...deal.payments,...pending])
   ?`Check the deposit for ${quoted(offer.title??offer.id)} with the owner. Do not ask for payment.`
   :`Signed, and its deposit is not known to have arrived: ${quoted(offer.title??offer.id)}.`),
  ...open&&signed.length&&!pending.length&&!review?['Signed. Close the deal as won with orbit.opp.lifecycle when nothing else is open.']:[],
  ...open&&!signed.length&&deal.offers.at(-1)?.state==='declined'?[`They declined. ${writable?'Answer them, or close':'Close'} the deal as lost with their reason.`]:[],
 ];
}

function possibleCopy({copy,matches}:CopyReview){
 const {payment}=copy;
 const conflict=matches.some(({issuer})=>issuer.dealId&&issuer.dealId!==copy.dealId);
 const receipt=matches.find(({basis})=>basis==='deal_reference')?.issuer.payment;
 const check=receipt?`For this deal and reference, the issuer reported ${receipt.currency} ${receipt.amount_minor} and the agent reported ${payment.currency} ${payment.amount_minor} (minor units).`
  :matches.some(({basis})=>basis==='refund_total')?'Check the total against each partial return.':'Check for a separate bank entry or issuer correction.';
 const next=`The agent’s ${payment.direction==='in'?'payment':'refund'} ${quoted(payment.id)} from ${quoted(payment.source)} may be a copy. It is excluded from totals. `
  +(conflict?'The report names a different deal. ':'')+`${check} Review possible_copies without filters with the owner. Do not record it again.`;
 return {...payment,opportunity_id:copy.dealId,deal_conflict:conflict,next,matches:matches.map(({issuer:{payment,dealId},priceSignalId,basis})=>({
  source:payment.source,source_id:payment.source_id,signal_id:payment.signal_id,opportunity_id:dealId,price_signal_id:priceSignalId,
  basis,kind:payment.kind,amount_minor:payment.amount_minor,currency:payment.currency,happened_at:payment.happened_at,
 }))};
}

function balanceIssue({reason,entries,context}:BalanceIssue){
 const id=entries[0]!.payment.id;
 const next=`The balance for ${quoted(id)} is unknown. ${balanceReasons[reason]} Read balance_issues without filters. Compare the originals with the owner. Do not join, re-record or chase payment.`;
 return {id,reason,next,movements:entries.map(({payment,dealId})=>({...payment,opportunity_id:dealId})),
  ...reason==='missing_kind'?{assignments:context.map(row=>({signal_id:row.id,opportunity_id:row.deal_id}))}:{},
  ...reason==='same_time'?{reports:context.map(({id,payment})=>({signal_id:id,amount_minor:payment.amountMinor,currency:payment.currency}))}:{}};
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
 return (await readSales(db,filter,now)).view;
}

/** Use the same unfiltered reconciliation as orbit.sales.list. An excluded copy or
 * pending assignment can need review even when the assigned balance is numeric. */
export async function retainedByDeal(db:D1Database,now:string){
 const {view,checks,issues}=await readSales(db,{limit:100},now);
 return {more:view.more,deals:new Map(view.deals.map(({id,retained})=>[id,{retained,review:checks.has(id)||issues.has(id)}]))};
}

async function readSales(db:D1Database,filter:SalesFilter,now:string){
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
 const {counted:money,reviews,problems}=await moneyNow(db,all,zone,incomplete||!!filter.opportunityId,deposits),paymentsByDeal=grouped(money,item=>item.dealId);
 const changed=new Set<string>(),issues=new Map<string,ReturnType<typeof unassignedPayment>[]>(),unassigned=[];
 const checks=new Map<string,{notes:string[];unknown:Set<string|null>}>();
 // Show the same evidence from either side. A review can change both
 // deals without adding a movement to either one's reporting window.
 function review<T extends {next:string}>(entries:Allocation[],line:T,uncertain:boolean,context:PaymentReport[]=[]){
  const ids=new Set(entries.flatMap(entry=>entry.dealId?[entry.dealId]:entry.links.flatMap(row=>row.deal_id??[])));
  for(const row of context)if(row.deal_id)ids.add(row.deal_id);
  if(filter.opportunityId&&!ids.has(filter.opportunityId))return [];
  const recent=entries.some(entry=>entry.links.some(touched));
  for(const id of ids){
   if(recent)changed.add(id);
   const check=checks.get(id)??{notes:[],unknown:new Set<string|null>()};
   check.notes.push(line.next);
   if(uncertain)for(const {payment} of entries)check.unknown.add(payment.currency);
   for(const {payment} of context)if(payment.currency)check.unknown.add(payment.currency);
   checks.set(id,check);
  }
  return recent?[line]:[];
 }
 const copies=reviews.flatMap(item=>review([item.copy,...item.matches.map(match=>match.issuer)],possibleCopy(item),false));
 const balance_issues=problems.flatMap(item=>review(item.entries,balanceIssue(item),true,item.context));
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
  const assigned=paymentsByDeal.get(id)??[],pending=issues.get(id)??[],check=checks.get(id);
  const deal:SalesDeal={id,title:record.title,lifecycle:record.lifecycle,contacts:record.contacts.map(({id,name,email})=>({id,name,no_email:email!==null&&stopped.has(email)})),
   // The tool's own word replaces what an agent copied from it.
   calls:[...calls,...copied.filter(call=>!calls.some(own=>own.id===call.id||own.starts_at===call.starts_at))].sort((one,other)=>(one.starts_at??'').localeCompare(other.starts_at??'')),
   offers:[...offers,...agent.filter(offer=>!offers.some(own=>own.id===offer.id))].sort((one,other)=>one.happened_at.localeCompare(other.happened_at)),
   payments:assigned.map(item=>item.payment),retained:retained(assigned,incomplete,check?.unknown),todo:[],last_at:facts.at(-1)!.occurred_at};
  deal.todo=todo(deal,now,pending,incomplete||!!check).concat(pending.map(issue=>issue.next),check?.notes??[]);
  if(incomplete)deal.todo.push('Older facts may be missing. Check the complete records with the owner before using any balance.');
  return [deal];
 }).sort((one,other)=>other.last_at.localeCompare(one.last_at));
 const payments=money.filter(item=>(!filter.opportunityId||item.dealId===filter.opportunityId)&&item.history.some(touched)).map(item=>item.payment);
 const open=filter.opportunityId?[]:await openLines(db,all.filter(row=>!row.deal_id&&row.reason!==null));
 return {checks,issues,view:{deals:deals.slice(0,filter.limit),more:deals.length>filter.limit||incomplete,came_in:totals(payments),unassigned,
  possible_copies:copies,balance_issues,open,time_zone:zone,today:companyDay(now,zone)}};
}
/** An unknown currency could change any balance. Never present a partial sum as the net. */
function retained(assigned:Allocation[],incomplete:boolean,unresolved=new Set<string|null>()){
 const payments=assigned.map(item=>item.payment);
 const unknownCurrency=unresolved.has(null)||payments.some(payment=>payment.currency===null);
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
