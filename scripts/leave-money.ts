import type {ArchiveRow} from './archive-tables';

/** A deal's value: Orbit keeps hundredths, whatever the currency. */
export const dealAmount = (cents:number) => (cents/100).toFixed(2);
/** A payment in its currency's smallest unit: 1250 is 12.50 euros and 1250 yen. */
function paid(minor:number, currency:string){
 const digits = new Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits??2;
 return (minor/10**digits).toFixed(digits);
}

interface Said {source?:string; reference?:string; id?:string; bill?:string; offerId?:string; amount_minor?:number; amountMinor?:number; currency?:string; paid_at?:string; refunded_at?:string}

/** Money another tool reported for a deal, or that an agent read there and wrote down. Null for any other signal. */
export function payment(row:ArchiveRow, payload:{payment?:Said; refund?:Said; data?:{payment?:Said}}, tool:string|number|null|undefined){
 const direct = /^payment\.(received|refunded)$/.exec(String(row.type))?.[1], said = direct ? payload.data?.payment : payload.payment??payload.refund;
 if(!said) return null;
 const {currency} = said, minor = said.amount_minor??said.amountMinor;
 return {id:row.id,kind:direct==='refunded' || payload.refund ? 'refund' : 'payment',occurred_at:said.paid_at??said.refunded_at??row.occurred_at,
  amount:minor===undefined || !currency ? '' : paid(minor,currency),currency,source:said.source??tool,reference:said.reference??said.id,bill:said.bill??said.offerId};
}
