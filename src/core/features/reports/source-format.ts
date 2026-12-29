import type {DealFigures,SourceResults} from '../sources/results';
import type {CurrencySpend} from '../sources/tally';

/** A source has every figure. Deals nobody recorded a source for have no spend or leads. */
export type RowFigures = DealFigures&Partial<SourceResults['totals']>;

export const money = (cents:number, currency:string) => new Intl.NumberFormat('en-US',{style:'currency',currency,
  minimumFractionDigits:cents%100===0 ? 0 : 2,maximumFractionDigits:2}).format(cents/100);
export const count = (n:number, one:string, many=one+'s') => `${n} ${n===1 ? one : many}`;
const NOT_RECORDED = 'Not recorded';
type Shown = {text:string;note?:string;unknown?:boolean;loss?:boolean};
const known = (cents:number|null, currency:string, note?:string):Shown =>
  cents===null ? {text:NOT_RECORDED,unknown:true} : {text:money(cents,currency),...(note ? {note} : {})};
const missing = (n:number, what:string) => n ? `${count(n,'deal')} ${what}` : undefined;

const net = (cents:number|null|undefined,currency:string):Shown =>
  cents==null ? {text:'Unknown',unknown:true} : {text:money(cents,currency),loss:cents<0};

function paymentNet({retained,currency,won,wonWithoutJobCost,spendCents,sourcesWithoutSpend}:RowFigures, other:CurrencySpend[]):Shown {
  if (!retained) return {text:'—'};
  const {amountCents,netCents,missingReceipt,needsReview,incompatibleCurrency,more} = retained;
  const shown = net(netCents,currency);
  if (!won) return {...shown,note:'No wins'};
  if (more) return {...shown,note:'Payment evidence incomplete'};
  if (amountCents===null) {
    const gaps = [missing(missingReceipt,'without a receipt'),missing(needsReview,'for review'),
      missing(incompatibleCurrency,'in incompatible currency')].filter(Boolean);
    return {...shown,note:['Retained unknown',...gaps].join(' · ')};
  }
  const notes = [`Retained ${money(amountCents,currency)}`];
  if (netCents===null) {
    if (wonWithoutJobCost) notes.push('Job cost missing');
    if (spendCents===undefined) notes.push('No source spend assigned');
    else if (sourcesWithoutSpend) notes.push(`Spend missing for ${count(sourcesWithoutSpend,'source')}`);
    else if (spendCents===null && !other.length) notes.push('Spend missing');
    if (other.length) notes.push('Spend in another currency');
  }
  return {...shown,note:notes.join(' · ')};
}

/** One row's cells in reading order: what it cost, what came back, what is still open. An unknown says so in words. */
export function cells(row:RowFigures, other:CurrencySpend[] = row.otherSpend??[]) {
  const {currency} = row, abroad = other.map(spend => money(spend.spendCents,spend.currency)).join(' and ');
  return {
    spend:row.spendCents===null && abroad ? {text:abroad} : known(row.spendCents??null,currency,abroad ? `and ${abroad}` : undefined),
    qualified:row.qualified===null ? {text:'No such stage',unknown:true} : {text:String(row.qualified)},
    won:row.wonValueCents===null ? {text:String(row.won),note:'Value not recorded'}
      : {text:String(row.won),...(row.won ? {note:[money(row.wonValueCents,currency),missing(row.wonWithoutValue,'without a value')].filter(Boolean).join(', ')} : {})},
    lost:{text:String(row.lost)},
    open:{text:String(row.open),...(row.open ? {note:row.openValueCents===null ? 'Value not recorded'
      : [money(row.openValueCents,currency),missing(row.openWithoutValue,'without a value')].filter(Boolean).join(', ')} : {})},
    contribution:row.contributionCents===null ? {text:NOT_RECORDED,note:missing(row.wonWithoutJobCost,'without a job cost'),unknown:true}
      : {text:money(row.contributionCents,currency),note:row.contributionDeals<row.won ? `${row.contributionDeals} of ${count(row.won,'won deal')}` : undefined},
    net:net(row.netSoFarCents,currency),
    payment:paymentNet(row,other),
  } satisfies Record<string,Shown>;
}
export type {Shown};

const day = (key:string, options:Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US',{timeZone:'UTC',...options}).format(new Date(key+'T00:00:00Z'));
export const dayLabel = (key:string) => day(key,{month:'short',day:'numeric'});
export function rangeLabel(from:string, through:string) {
  const year = through.slice(0,4), first = from.slice(0,4)===year ? dayLabel(from) : `${dayLabel(from)}, ${from.slice(0,4)}`;
  return `${first} – ${dayLabel(through)}, ${year}`;
}

/** "1,250.50" as 125050 cents, or null when it is not an amount. */
export function centsFrom(text:string) {
  const plain = text.replace(/[,\s]/g,'');
  return /^\d{1,9}(\.\d{1,2})?$/.test(plain) ? Math.round(Number(plain)*100) : null;
}
