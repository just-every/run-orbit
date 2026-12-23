import {importRate} from './contracts';

/** What one unit of a foreign currency is worth in the workspace currency, as the person importing states it. */
export type ImportRates=Record<string,string>;

/** Orbit counts every deal in one currency. An amount in another one is carried only at a rate somebody stated,
 * and the record keeps the amount, currency and rate it came from. */
export function dealValue(cents:number,data:{amount?:string;currency?:string;currency_rate?:string},workspace:string,rates:ImportRates={}){
 const currency=data.currency?.toUpperCase();
 if(!currency)return {cents,original:{}};
 if(!/^[A-Z]{3}$/.test(currency))throw new Error('Deal currency must be a three-letter code such as EUR.');
 if(currency===workspace&&data.amount)return {cents,original:{}};
 if(!data.amount)return {cents,original:{'Original value':`${currency}, no amount in the file`}};
 // A rate in the deal's own row is the one it was sold at; the rate for its currency serves the rows without one.
 const rate=data.currency_rate||rates[currency];
 if(data.currency_rate&&!importRate.safeParse(data.currency_rate).success)throw new Error(`The deal’s rate is not a number above 0. It says what 1 ${currency} is worth in ${workspace}, for example 1.1875.`);
 if(!rate)throw new Error(`The deal currency is ${currency} and this workspace counts in ${workspace}. Say on the import what 1 ${currency} is worth in ${workspace}, and Orbit carries the converted value with the original beside it.`);
 const converted=Math.round(cents*Number(rate));
 if(converted>100000000000)throw new Error('The converted deal value exceeds the Orbit value limit.');
 return {cents:converted,original:{'Original value':`${currency} ${(cents/100).toFixed(2)}`,'Rate used':`1 ${currency} = ${rate} ${workspace}`}};
}

/** The currencies in a deals file that need a rate before their amounts can be carried. */
export function currenciesNeedingRate(rows:string[][],mapping:Record<string,string>,workspace:string){
 const [headers=[],...deals]=rows,currency=headers.indexOf(mapping.currency),amount=headers.indexOf(mapping.amount),rate=headers.indexOf(mapping.currency_rate);
 if(currency<0||amount<0)return [];
 return [...new Set(deals.filter(row=>row[amount]?.trim()&&!row[rate]?.trim()).map(row=>row[currency]?.trim().toUpperCase()))].filter(code=>/^[A-Z]{3}$/.test(code??'')&&code!==workspace);
}
