import {parseCsv} from '../../../shared/csv';
import type {ImportInput} from '../../imports/contracts';
import {currenciesNeedingRate,type ImportRates} from '../../imports/deal-currency';

/** Orbit never looks a rate up or guesses one: the person importing states it, and every converted deal shows it. */
export function ImportCurrencies({files,currency,rates,setRates}:{files:ImportInput['files'];currency:string;rates:ImportRates;setRates:(rates:ImportRates)=>void}){
 const deals=files.find(file=>file.kind==='deal');
 const foreign=deals?currenciesNeedingRate(parseCsv(deals.csv.replace(/^\uFEFF/,'')),deals.mapping,currency):[];
 if(!foreign.length)return null;
 return <fieldset><legend>Deals in other currencies</legend><p>Orbit counts every deal in {currency}. Say what one unit of each other currency is worth, and each deal keeps its original amount and the rate you gave. Without a rate, those deals are not imported.</p><div className="crm-field-grid">{foreign.map(code=><label key={code}>1 {code} in {currency}<input inputMode="decimal" pattern="\d{1,9}(\.\d{1,12})?" title="A number such as 1.1875" aria-label={`1 ${code} in ${currency}`} value={rates[code]??''} onChange={event=>{const {[code]:_,...rest}=rates,value=event.target.value.trim();setRates(value?{...rest,[code]:value}:rest);}}/></label>)}</div></fieldset>;
}
