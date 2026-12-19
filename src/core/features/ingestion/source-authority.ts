/** Orbit's own mail provider writes these sources; no signed tool may claim them. */
export const mailProviderSourceIds=['sendgrid-events','sendgrid-replies'] as const;
/** Leads a seller or its agent adds are recorded under this native source. */
export const leadSupplySourceId='orbit-leads';
const nativeSourceIds=[...mailProviderSourceIds,leadSupplySourceId];
/** Capture, the mail provider and lead supply own their namespaces even before a source is connected. */
export const signedSourcePredicate=`type NOT IN('capture','mail_provider','lead_supply') AND lower(substr(id,1,8))<>'capture-' AND lower(id) NOT IN(${nativeSourceIds.map(id=>`'${id}'`).join(',')})`;
export function isNativeSource(id:string,type?:string){
 const key=id.toLowerCase();
 return key.startsWith('capture-')||(nativeSourceIds as readonly string[]).includes(key)||type==='capture'||type==='mail_provider'||type==='lead_supply';
}
