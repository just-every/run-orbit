/** Orbit's own mail provider writes these sources; no signed tool may claim them. */
export const mailProviderSourceIds=['sendgrid-events','sendgrid-replies'] as const;
/** Leads a seller or its agent adds are recorded under this native source. */
export const leadSupplySourceId='orbit-leads';
/** What an agent read about a proposal in another tool is recorded under this native source. */
export const proposalSourceId='orbit-proposals';
/** Refunds an agent read in a payment tool are recorded under this native source. */
export const refundSourceId='orbit-refunds';
/** What an agent read about a meeting in a booking tool is recorded under this native source. */
export const meetingSourceId='orbit-meetings';
/** Payments an agent read in a bank statement or payment tool are recorded under this native source. */
export const paymentSourceId='orbit-payments';
/** A signed source sends events. One the owner marks also sends website enquiries: a person asking for a direct answer. */
export const signedSource='signed_webhook',websiteEnquirySource='website_enquiries';
export const externalSourceTypes=[signedSource,websiteEnquirySource] as const;
export const externalSourceSql=`type IN(${externalSourceTypes.map(type=>`'${type}'`).join(',')})`;
/** Orbit writes this on an enquiry it accepted from a marked source; a sender cannot supply it. */
export const websiteEnquiryBasis='Website enquiry';
const nativeSourceIds=[...mailProviderSourceIds,leadSupplySourceId,proposalSourceId,refundSourceId,paymentSourceId,meetingSourceId];
/** Capture, the mail provider, lead supply, recorded proposals, refunds, payments and meetings own their namespaces even before a source is connected. */
export const signedSourcePredicate=`type NOT IN('capture','mail_provider','lead_supply','proposal_record','refund_record','payment_record','meeting_record') AND lower(substr(id,1,8))<>'capture-' AND lower(id) NOT IN(${nativeSourceIds.map(id=>`'${id}'`).join(',')})`;
export function isNativeSource(id:string,type?:string){
 const key=id.toLowerCase();
 return key.startsWith('capture-')||(nativeSourceIds as readonly string[]).includes(key)||type==='capture'||type==='mail_provider'||type==='lead_supply'||type==='proposal_record'||type==='refund_record'||type==='payment_record'||type==='meeting_record';
}
