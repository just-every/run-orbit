/** A reviewed export must fit Orbit's integral cents without rounding. */
export function hubSpotCents(value:string|undefined){
 const match=/^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2})0*)?$/.exec(value??'');
 if(!match)throw new Error('Export a non-negative Amount that Orbit can store exactly in cents.');
 const cents=Number(match[1].replaceAll(',','')+(match[2]??'').padEnd(2,'0'));
 if(!Number.isSafeInteger(cents)||cents>100000000000)throw new Error('Deal amount exceeds the Orbit value limit.');
 return cents;
}
