/** Orbit's own mail provider writes these sources; no signed tool may claim them. */
export const mailProviderSourceIds=['sendgrid-events','sendgrid-replies'] as const;
/** Leads a seller or its agent adds are recorded under this native source. */
export const leadSupplySourceId='orbit-leads';
/** A signed source sends events. One the owner marks also sends website enquiries: a person asking for a direct answer. */
export const signedSource='signed_webhook',websiteEnquirySource='website_enquiries';
export const externalSourceTypes=[signedSource,websiteEnquirySource] as const;
export const externalSourceSql=`type IN(${externalSourceTypes.map(type=>`'${type}'`).join(',')})`;
/** Orbit writes this on an enquiry it accepted from a marked source; a sender cannot supply it. */
export const websiteEnquiryBasis='Website enquiry';
/** The person's agreement to an answer: the exact words they saw, and when. */
export const websiteConsentSql="(json_extract(s.payload_json,'$.data.consent.text') IS NOT NULL AND json_extract(s.payload_json,'$.data.consent.at') IS NOT NULL)";
const nativeSourceIds=[...mailProviderSourceIds,leadSupplySourceId];
/** Capture, the mail provider and lead supply own their namespaces even before a source is connected. */
export const signedSourcePredicate=`type NOT IN('capture','mail_provider','lead_supply') AND lower(substr(id,1,8))<>'capture-' AND lower(id) NOT IN(${nativeSourceIds.map(id=>`'${id}'`).join(',')})`;
export function isNativeSource(id:string,type?:string){
 const key=id.toLowerCase();
 return key.startsWith('capture-')||(nativeSourceIds as readonly string[]).includes(key)||type==='capture'||type==='mail_provider'||type==='lead_supply';
}
