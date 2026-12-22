import {z} from 'zod';

const timestamp = z.iso.datetime({offset:true}).transform(value => new Date(value).toISOString());
const text = (max:number) => z.string().trim().min(1).max(max);
const sourceUrl = z.string().trim().max(1000).refine(value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}, 'Use an HTTPS source address without embedded credentials.').transform(value => new URL(value).href);
const basis = z.enum(['observed','inferred']);

/** Where a batch of leads came from. The agent names it; Orbit keeps it on each lead. */
export const leadSource = z.strictObject({
  name:text(160),
  kind:text(40).optional(),
  url:sourceUrl.optional(),
  asOf:timestamp,
});

// An opaque, case-sensitive correlation value. Never trim or fold it.
const deliveryKey = z.string().min(1).max(200).regex(/^[!-~]+$/);
export const deliveryInput = z.strictObject({sourceName:leadSource.shape.name,deliveryKey});

/** One lead as read from the source. Only the company is required. */
export const leadInput = z.strictObject({
  deliveryKey:deliveryKey.optional(),
  company:z.strictObject({name:text(200),domain:text(253).optional()}),
  person:z.strictObject({
    name:text(200).optional(),
    email:z.email().max(320).optional(),
    jobTitle:text(200).optional(),
  }).optional(),
  fit:z.strictObject({value:z.enum(['fit','not_fit']),reason:text(500),basis:basis.optional(),expiresAt:timestamp.optional()}),
  eligibility:z.strictObject({value:z.enum(['supports','raises_concern']),basis:text(500),expiresAt:timestamp.optional()}).optional(),
  dealTitle:text(200).optional(),
});

export const addLeadsInput = z.strictObject({
  source:leadSource,
  leads:z.array(z.unknown()).min(1).max(50),
  stageId:z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/).optional(),
});

export const supplyWindow = z.strictObject({
  supplyFrom:timestamp.optional(),
  supplyTo:timestamp.optional(),
});

export type LeadSource = z.infer<typeof leadSource>;
export type LeadInput = z.infer<typeof leadInput>;
export type LeadOutcome = {
  index:number;
  outcome:'added'|'existing'|'duplicate'|'suppressed'|'refused'|'failed';
  reason?:string;
  companyId?:string;
  contactId?:string;
  opportunityId?:string;
  leadId?:string;
  selected?:boolean;
  claims?:{fit?:string;email_eligibility?:string};
  /** The evidence_id orbit.prospects.contact takes for this lead's first email. */
  firstEmailEvidenceId?:string|null;
  /** What a first email still needs, when this lead has no evidence for one. */
  next?:string;
};

/** Default freshness of a lead's claims when the agent gives no expiry. */
export const defaultClaimDays = 90;
