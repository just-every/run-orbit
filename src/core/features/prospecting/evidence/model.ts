import {z} from 'zod';
import {check} from '../../access/errors';

export const prospectDimensions = ['fit','role','timing','email_eligibility'] as const;
export type ProspectDimension = typeof prospectDimensions[number];
export const evidenceRecordId = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const revision = z.number().int().min(1);
const timestamp = z.iso.datetime({offset:true}).transform(value => new Date(value).toISOString());
const citationUrl = z.string().trim().max(1000).refine(value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search;
  } catch {
    return false;
  }
}, 'Use an HTTPS citation without embedded credentials or query parameters.')
  .transform(value => new URL(value).href);

export const selectionInput = z.strictObject({
  companyId:evidenceRecordId,
  expectedRevision:z.number().int().min(0),
  contactId:evidenceRecordId.nullable(),
  opportunityId:evidenceRecordId.nullable()
});
const source = z.discriminatedUnion('kind',[
  z.strictObject({
    kind:z.literal('signal'), id:evidenceRecordId,
    link:z.enum(['company','contact','opportunity']), basis:z.enum(['observed','inferred'])
  }),
  z.strictObject({
    kind:z.literal('external'), url:citationUrl, version:z.string().trim().min(1).max(160),
    observedAt:timestamp, basis:z.enum(['observed','inferred'])
  })
]);
const provenance = {
  companyId:evidenceRecordId, expectedRevision:revision, source, expiresAt:timestamp,
  note:z.string().trim().min(1).max(500).optional()
};
export const claimInput = z.discriminatedUnion('dimension',[
  z.strictObject({...provenance,dimension:z.literal('fit'),value:z.enum(['fit','not_fit'])}),
  z.strictObject({...provenance,dimension:z.literal('role'),value:z.string().trim().min(1).max(200)}),
  z.strictObject({...provenance,dimension:z.literal('timing'),value:z.enum(['now','later','no_current_signal'])}),
  z.strictObject({...provenance,dimension:z.literal('email_eligibility'),value:z.enum(['supports','raises_concern'])})
]);
export const withdrawalInput = z.strictObject({companyId:evidenceRecordId,expectedRevision:revision,claimId:evidenceRecordId});
export const shortlistInput = z.strictObject({
  after:evidenceRecordId.optional(),limit:z.number().int().min(1).max(50).default(25),
  supplyFrom:timestamp.optional(),supplyTo:timestamp.optional(),qualifiedStageId:evidenceRecordId.optional(),
  includeLeads:z.boolean().optional(),afterLead:evidenceRecordId.optional(),supplyOpportunityId:evidenceRecordId.optional()
});
export const detailInput = z.strictObject({companyId:evidenceRecordId,beforeClaim:evidenceRecordId.optional()});

export function parse<T>(schema:z.ZodType<T>, raw:unknown):T {
  const result = schema.safeParse(raw);
  const issue = result.error?.issues[0];
  check(result.success,issue ? `${issue.path.length ? issue.path.join('.')+': ' : ''}${issue.message}` : 'Invalid prospect evidence input.');
  return result.data;
}

export type StaleReason = 'selection_changed'|'superseded'|'withdrawn'|'expired'|'record_changed'|'source_changed';
export type EvidenceAnchor = 'company'|'contact'|'opportunity';
