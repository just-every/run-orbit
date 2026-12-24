import {z} from 'zod';
import {defineTool} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {ProspectEvidence, prospectEvidenceScopes} from '../prospecting/evidence';
import {LeadIntake} from '../prospecting/leads/intake';
import {deliveryInput, leadInput, leadSource} from '../prospecting/leads/model';
import {objectSchema, outputSchema, standard} from './records';

const schema = (value: z.ZodType) => z.toJSONSchema(value, {io: 'input'});
const inputSchema = objectSchema({
  source: schema(leadSource),
  leads: {type: 'array', minItems: 1, maxItems: 50, items: schema(leadInput)},
  stageId: {type: 'string', pattern: '^[0-9A-HJKMNP-TV-Z]{26}$'},
}, ['source', 'leads']);

export function prospectLeadTools(bindings: PlatformBindings) {
  return [defineTool({
    name: 'orbit.prospects.add', title: 'Add leads from a source',
    description: 'Bring up to 50 leads into the CRM from a source you chose (a pasted or fetched list, a directory or site you read, another tool). '
      + 'Give the source a name, its as-of time and its address when it has one. Each lead needs a company, a person, or both, and a fit: fit or not_fit with your reason, or unknown when you cannot tell. '
      + 'Add an email_eligibility claim (supports, with its basis, such as a published business address or an opt-in) when you have one. '
      + 'A new lead creates the company (linked when Orbit already has it), the person, an open deal you own and the prospect selection, with the source kept as a signal. '
      + 'Name the company when you know it: a name decides before a shared mail domain, and one company under two spellings stays one. When Orbit is unsure it keeps companies apart, and maybeSameCompany names what each might be. '
      + 'notSaved and claimsNotRecorded list anything you gave that no record or claim holds. '
      + 'No deal is opened for a lead without a person, for a second person at a company that already has a selected one, or for not_fit: opportunityId is then null and next says what to do. '
      + 'A person already in the CRM answers existing: the new source and reason are kept as a signal, and opportunityId and openDeals name their open deals. '
      + 'Give every enquiry its own opaque deliveryKey. Without one, a second enquiry from the same person and source answers duplicate and is not kept. '
      + 'orbit.prospects.read_delivery finds each kept lead by that key. Suppressed addresses are refused without storing them. '
      + 'firstEmailEvidenceId is the evidence_id orbit.prospects.contact takes. orbit.prospects.list returns the supply numbers by source.',
    scope: prospectEvidenceScopes.write, readOnly: false, imports: true, classes: ['standard'], untrusted: true,
    clauses: ['PROSPECT-001', 'PROSPECT-002'], inputSchema, outputSchema,
    classify: standard,
    summary: args => {
      const source = args.source as {name?: string; asOf?: string} | undefined, leads = (args.leads ?? []) as Array<{company?: {name?: string}; person?: {name?: string; email?: string; phone?: string}; eligibility?: {value?: string; basis?: string}}>;
      return {target: {name: `Leads from ${source?.name ?? 'a source'}`}, items: [
        `${leads.length} lead${leads.length === 1 ? '' : 's'} as of ${source?.asOf ?? 'unknown'}`,
        // Who may be written to follows from this list, so each lead names its person, address and reason.
        ...leads.map(lead => [lead?.company?.name, lead?.person?.name, lead?.person?.email, lead?.person?.phone,
          lead?.eligibility && `email ${lead.eligibility.value}: ${lead.eligibility.basis}`].filter(Boolean).join(', ').replace(/\s+/g, ' ') || 'Unnamed lead'),
      ]};
    },
    run: async (args, ctx) => ({result: await LeadIntake.add(bindings, ctx, args)}),
  }), defineTool({
    name: 'orbit.prospects.read_delivery', title: 'Verify a supplied lead',
    description: 'Find one persisted intake signal by exact sourceName and deliveryKey, whether orbit.prospects.add answered added or existing. Returns the source, the fit with its reason and the original linked CRM IDs when visible, '
      + 'or unavailable or ambiguous without IDs. This evidence grants no contact permission and does not establish qualification.',
    scope: prospectEvidenceScopes.read, readOnly: true, classes: ['standard'], untrusted: true,
    clauses: ['PROSPECT-001', 'PROSPECT-002'], inputSchema: {...schema(deliveryInput), type: 'object'}, outputSchema,
    classify: standard,
    run: async (args, ctx) => ({result: await (await ProspectEvidence.forAgent(bindings, ctx)).readDelivery(args)}),
  })];
}
