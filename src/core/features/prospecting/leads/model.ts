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

const fitDetail = {basis:basis.optional(),expiresAt:timestamp.optional()};

/** One lead as read from the source: a company, a person, or both. */
export const leadInput = z.strictObject({
  deliveryKey:deliveryKey.optional(),
  company:z.strictObject({name:text(200),domain:text(253).optional()}).optional(),
  person:z.strictObject({
    name:text(200).optional(),
    email:z.email().max(320).optional(),
    phone:text(80).optional(),
    jobTitle:text(200).optional(),
  }).optional(),
  fit:z.union([
    z.strictObject({value:z.enum(['fit','not_fit']),reason:text(500),...fitDetail}),
    z.strictObject({value:z.literal('unknown'),reason:text(500).optional(),...fitDetail}),
  ]),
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
export interface OpenDeal {id:string;title:string;stage:string|null}
export type LeadOutcome = {
  erased?:true;
  index:number;
  outcome:'added'|'existing'|'duplicate'|'suppressed'|'refused'|'failed';
  reason?:string;
  companyId?:string;
  contactId?:string;
  /** The lead's deal, or the open deal it belongs to. Null when there is none; next says why and what to do. */
  opportunityId?:string|null;
  /** Every open deal, when this person or company already has some. */
  openDeals?:OpenDeal[];
  /** The most recent closed deal, when none is open. */
  lastClosedDeal?:{id:string;title:string;lifecycle:'won'|'lost';closedAt:string|null};
  /** Details in this lead that differ from the saved person, company or deal. Orbit did not change those. */
  notSaved?:Record<string,string>;
  /** Fit and eligibility kept with the lead only, because this person is not the company's selected prospect. */
  claimsNotRecorded?:{fit?:{value:string;reason:string};email_eligibility?:{value:string;basis:string}};
  /** Saved companies this lead's company might be. Orbit did not join them; reason says why. */
  maybeSameCompany?:{id:string;name:string;why:string}[];
  /** Other people saved with this phone number. */
  samePhoneContactIds?:string[];
  leadId?:string;
  selected?:boolean;
  claims?:{fit?:string;email_eligibility?:string};
  /** The evidence_id orbit.prospects.contact takes for this lead's first email. */
  firstEmailEvidenceId?:string|null;
  /** What this lead still needs, and the call that does it. */
  next?:string;
};

/** Default freshness of a lead's claims when the agent gives no expiry. */
export const defaultClaimDays = 90;
