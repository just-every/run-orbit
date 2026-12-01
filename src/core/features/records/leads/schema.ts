import { z } from 'zod';

export const leadId = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);
export const leadStatus = z.enum(['new', 'qualified', 'converted']);
export const leadConsent = z.enum(['not_recorded', 'contactable', 'do_not_contact']);
export const activityKind = z.enum(['note', 'call', 'meeting']);
const requiredText = z.string().trim().min(1).max(500);
const optionalDomain = z.string().trim().max(500).toLowerCase().transform(domain => domain.replace(/^www\./, ''))
  .refine(domain => !domain || /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain), 'Enter a company domain without a URL or path.')
  .optional();
export const newLead = z.object({
  name: requiredText,
  email: z.string().trim().max(500).pipe(z.email()),
  companyName: requiredText,
  companyDomain: optionalDomain,
  source: requiredText,
  consent: leadConsent.default('not_recorded'),
}).strict();
export const leadActivity = z.object({
  kind: activityKind,
  text: z.string().trim().min(1).max(10000),
}).strict();
const fieldValues = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]));
export const leadConversion = z.object({
  stageId: leadId,
  title: requiredText,
  valueCents: z.number().int().min(0).max(100000000000).default(0),
  ownerId: leadId.nullable().optional(),
  expectedContactId: leadId.nullable().optional(),
  expectedCompanyId: leadId.nullable().optional(),
  expectedCloseAt: z.iso.datetime().optional(),
  contactFields: fieldValues.optional(),
  companyFields: fieldValues.optional(),
  dealFields: fieldValues.optional(),
}).strict();
