import {dealAmount} from './leave-money';

/** Orbit's own count of the deals in a reviewed import, by outcome. */
export type DealTotals = Record<string,{deals:number; valueCents:number; withoutAmount:number}>;

/** What an owner holds against the old system: how many deals were won, lost and open, and for how much. */
export const dealMoney = ({dealTotals,currency}:{dealTotals:DealTotals; currency:string}) =>
 Object.fromEntries(Object.entries(dealTotals).map(([outcome,{deals,valueCents,withoutAmount}])=>[outcome,{deals,amount:dealAmount(valueCents),currency,withoutAmount}]));

/** Every name the files put in charge, and who that is in Orbit. Null: the records come without anybody in charge. */
export const inCharge = ({owners}:{owners?:{value:string; ownerId:string|null; ownerName:string|null; count:number}[]}) =>
 (owners??[]).map(({value,ownerId,ownerName,count})=>({named:value,inOrbit:ownerId ? ownerName : null,records:count}));
