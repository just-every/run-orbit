import {z} from 'zod';
import {payloadHash} from '../../platform/source-security';
import {check} from '../access/errors';

const text = (max:number) => z.string().trim().min(1).max(max);
export const recordId = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/,'Use the record’s exact ID.');
export const calendarDay = z.iso.date('Use a date such as 2026-12-21.');
// Minor units, as deal values already are (value_cents). A zero is a recorded zero.
const amountCents = z.number().int('Give the amount in whole cents.').min(0).max(100_000_000_000);
const currency = z.string().regex(/^[A-Z]{3}$/,'Use a three-letter currency code such as USD.');
const sourceName = text(160).refine(value => !value.includes('@'),'Name the source without an email address.');

export const costKinds = ['spend','job'] as const;
export type CostKind = typeof costKinds[number];

export const recordCost = z.strictObject({
  kind:z.enum(costKinds),
  source:sourceName.optional(),
  opportunityId:recordId.optional(),
  incurredOn:calendarDay,
  amountCents,
  currency:currency.optional(),
  note:text(500).optional(),
}).refine(value => value.kind==='spend' ? value.source && !value.opportunityId : value.opportunityId && !value.source,
  'Spend names a source. A job cost names an opportunityId. Give exactly one of them.');

export const correctCost = z.strictObject({
  id:recordId,
  source:sourceName.optional(),
  incurredOn:calendarDay.optional(),
  amountCents:amountCents.optional(),
  currency:currency.optional(),
  note:text(500).nullable().optional(),
  removed:z.boolean().optional(),
  reason:text(500),
}).refine(({id:_id,reason:_reason,...changes}) => Object.values(changes).some(value => value!==undefined),
  'Say what to change, or set removed to true.');

export const listCosts = z.strictObject({
  id:recordId.optional(),
  kind:z.enum(costKinds).optional(),
  source:text(160).optional(),
  opportunityId:recordId.optional(),
  from:calendarDay.optional(),
  through:calendarDay.optional(),
  includeRemoved:z.boolean().optional(),
  limit:z.number().int().min(1).max(100).optional(),
  before:recordId.optional(),
});

const stage = recordId.optional();
export const readResults = z.strictObject({
  includeRetained:z.boolean().optional().describe('Show current payments after returns for the same wins, including noRecordedSource and its weeks. Also requires signals:read.'),
  from:calendarDay.optional(),
  through:calendarDay.optional(),
  qualifiedStageId:stage,
  limit:z.number().int().min(1).max(50).optional(),
  cursor:z.string().max(1000).optional(),
});

export const readDeals = z.strictObject({
  from:calendarDay.optional(),
  through:calendarDay.optional(),
  qualifiedStageId:stage,
  source:text(160).optional(),
  unattributed:z.boolean().optional(),
  state:z.enum(['open','won','lost']).optional(),
  missingJobCost:z.boolean().optional(),
  limit:z.number().int().min(1).max(100).optional(),
  after:recordId.optional(),
}).refine(value => !(value.source && value.unattributed),'Ask for one source or for unattributed deals, not both.');

export function parse<T>(schema:z.ZodType<T>, raw:unknown):T {
  const result = schema.safeParse(raw), issue = result.error?.issues[0];
  check(result.success,issue ? `${issue.path.length ? issue.path.join('.')+': ' : ''}${issue.message}` : 'Invalid input.');
  return result.data;
}

/** "Google Ads", "google-ads" and "google_ads" are one source. A tag in a link
 * and the name someone types beside an invoice rarely match letter for letter,
 * and a missed match would show a working source as one that brings nothing. */
export const sourceKey = (name:string) => name.normalize('NFKC').toLowerCase().replace(/[\s_-]+/g,' ').trim();

/** A page visitor can put anything in a tag. Never repeat an address from one. */
export async function sourceLabel(name:string|null) {
  const label = (name??'').trim().slice(0,160) || '(unnamed)';
  return label.includes('@') ? 'Redacted source '+(await payloadHash(label)).slice(0,12) : label;
}

/** The latest revision of every entry. Removed entries stay readable and never count. */
export const currentCosts = 'SELECT c.* FROM cost_entries c WHERE c.revision=(SELECT max(r.revision) FROM cost_entries r WHERE r.id=c.id)';
