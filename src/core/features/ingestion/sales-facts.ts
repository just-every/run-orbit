import {z} from 'zod';
import type {SignalEvent} from './contracts';

/** SIGNAL-002: what a calendar, an offer tool or a payment tool says about one thing it holds. The thing has its own
 * id in that tool, so a later event about it finds the same deal, whoever it is addressed to by then. */
export const callTypes=['meeting.booked','meeting.rescheduled','meeting.cancelled','meeting.completed','meeting.no_show'];
export const offerTypes=['proposal.sent','proposal.opened','proposal.changed','proposal.signed','proposal.declined','proposal.withdrawn','proposal.expired'];
export const paymentTypes=['payment.received','payment.refunded'];
/** What brings an open deal to NOW, with the reason a person reads there: somebody has to answer it. */
export const attention:Readonly<Record<string,string>>={'meeting.cancelled':'Meeting cancelled','proposal.signed':'Offer signed','proposal.declined':'Offer declined'};
export const newFromTool='New from another tool';
/** An attendance mark that a newer one from the same tool replaced. It stays as evidence and counts for nothing. An offer its sender withdrew,
 * `proposal.withdrawn`, is a type of its own. */
export const withdrawn=(type:string)=>/^meeting\..+\.withdrawn$/.test(type);
export const saidType=(type:string)=>withdrawn(type)?type.replace(/\.withdrawn$/,''):type;

const text=(max:number)=>z.string().trim().min(1).max(max);
const at=z.iso.datetime({offset:true}).transform(value=>new Date(value).toISOString());
const zone=text(100).refine(value=>{try{new Intl.DateTimeFormat('en-GB',{timeZone:value});return true;}catch{return false;}},'Use a time zone name such as Europe/Amsterdam.');
const minor=z.number().int().min(0).max(100_000_000_000);
const currency=z.string().regex(/^[A-Z]{3}$/,'Use the three capital letters of the currency, such as EUR.');
const link=z.url({protocol:/^https$/}).max(1000);
const priced=(value:{currency?:string|undefined;amountMinor?:number|undefined;taxMinor?:number|undefined;depositMinor?:number|undefined})=>
 value.currency!==undefined||[value.amountMinor,value.taxMinor,value.depositMinor].every(amount=>amount===undefined);
const withCurrency={path:['currency'],error:'An amount needs its currency.'};

const call=z.object({id:text(200),title:text(300).optional(),start:at.optional(),end:at.optional(),previousStart:at.optional(),timeZone:zone.optional(),reason:text(1000).optional(),url:link.optional()});
const offer=z.object({id:text(200),title:text(300).optional(),revision:z.number().int().min(1).max(1_000_000).optional(),
 amountMinor:minor.optional(),taxMinor:minor.optional(),depositMinor:minor.optional(),currency:currency.optional(),reason:text(1000).optional(),url:link.optional()})
 .refine(priced,withCurrency);
const payment=z.object({id:text(200),offerId:text(200).optional(),title:text(300).optional(),kind:z.enum(['deposit','payment']).optional(),
 amountMinor:minor.optional(),taxMinor:minor.optional(),currency:currency.optional(),url:link.optional()})
 .refine(priced,withCurrency);

export type CallFact=z.infer<typeof call>;
export type OfferFact=z.infer<typeof offer>;
export type PaymentFact=z.infer<typeof payment>;
export type SalesFact={kind:'call';value:CallFact}|{kind:'offer';value:OfferFact}|{kind:'payment';value:PaymentFact};
export const kindOf=(type:string):SalesFact['kind']|null=>{
 const base=saidType(type);
 return callTypes.includes(base)?'call':offerTypes.includes(base)?'offer':paymentTypes.includes(base)?'payment':null;
};

/** `problem` names the field a sender must repair. A meeting event may still come without its call, as it always could. */
export function readFact(type:string,data:unknown):{fact:SalesFact|null;problem?:{field:string;reason:string}} {
 const kind=kindOf(type);
 if(!kind)return {fact:null};
 const given=(data as Record<string,unknown>|undefined)?.[kind];
 if(given===undefined&&kind==='call')return {fact:null};
 const parsed={call,offer,payment}[kind].safeParse(given);
 if(parsed.success)return {fact:{kind,value:parsed.data} as SalesFact};
 const issue=parsed.error.issues[0]!;
 return {fact:null,problem:{field:['data',kind,...issue.path].join('.'),reason:issue.message}};
}
export const factOf=(event:Pick<SignalEvent,'type'|'data'>)=>readFact(event.type,event.data).fact;

/** An amount in a currency's smallest unit, for a person to read. */
export function money(amountMinor:number|undefined,code:string|undefined):string {
 if(amountMinor===undefined||!code)return '';
 const format=new Intl.NumberFormat('en-US',{style:'currency',currency:code});
 return format.format(amountMinor/10**(format.resolvedOptions().maximumFractionDigits??2));
}
/** The company reads every time in its own zone and on its own day. */
export const companyTime=(at:string,timeZone:string)=>new Intl.DateTimeFormat('en-GB',{timeZone,weekday:'short',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(at));
export const companyDay=(at:string,timeZone:string)=>new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));

const said:Record<string,string>={
 'meeting.booked':'Call booked','meeting.rescheduled':'Call moved','meeting.cancelled':'Call cancelled','meeting.completed':'Call held','meeting.no_show':'Call missed',
 'proposal.sent':'Offer sent','proposal.opened':'Offer opened','proposal.changed':'Offer changed, not sent yet','proposal.signed':'Offer signed','proposal.declined':'Offer declined','proposal.withdrawn':'Offer withdrawn','proposal.expired':'Offer expired',
 'payment.received':'Payment received','payment.refunded':'Payment returned',
};
/** One line for a person, from what the tool said. What it did not say is left out. */
export function describeFact(type:string,fact:SalesFact,timeZone:string):string {
 const words=fact.kind==='payment'&&fact.value.kind==='deposit'?said[type]!.replace('Payment','Deposit'):said[type]!;
 const parts:(string|undefined)[]=[fact.value.title];
 if(fact.kind==='call'){
  const {start,previousStart}=fact.value;
  if(start)parts.push(`${previousStart?`${companyTime(previousStart,timeZone)} → `:''}${companyTime(start,timeZone)} (${timeZone})`);
  parts.push(fact.value.reason);
 }else{
  const {amountMinor,taxMinor,currency:code}=fact.value,amount=money(amountMinor,code);
  parts.push(amount&&(taxMinor===undefined?amount:`${amount} including ${money(taxMinor,code)} tax`));
  if(fact.kind==='offer')parts.push(type==='proposal.sent'||type==='proposal.signed'?money(fact.value.depositMinor,code)&&`deposit ${money(fact.value.depositMinor,code)}`:undefined,fact.value.reason);
 }
 return `${words}${parts.filter(Boolean).length?`: ${parts.filter(Boolean).join(' · ')}`:''}`.replace(/\s+/g,' ').slice(0,2000);
}
