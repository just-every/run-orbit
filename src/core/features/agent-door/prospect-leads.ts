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
      + 'Give the source a name, its as-of time and its address when it has one. Each lead needs a company and a dated fit claim with your reason; '
      + 'add the person and an email_eligibility claim (supports, with its basis, such as a published business address or an opt-in) when you have them. '
      + 'Orbit links an existing company by domain, skips people already in the CRM or added from the same source, refuses suppressed addresses without storing them, '
      + 'and otherwise creates the company, person, an open deal you own and the prospect selection, with the source kept as a signal the claims cite. '
      + 'For independent readback, give each lead a unique opaque deliveryKey and use orbit.prospects.read_delivery. '
      + 'Each result says what happened; firstEmailEvidenceId is the evidence_id orbit.prospects.contact takes. orbit.prospects.list returns the supply numbers by source.',
    scope: prospectEvidenceScopes.write, readOnly: false, classes: ['standard'], untrusted: true,
    clauses: ['PROSPECT-001', 'PROSPECT-002'], inputSchema, outputSchema,
    classify: standard,
    summary: args => {
      const source = args.source as {name?: string; asOf?: string} | undefined, leads = (args.leads ?? []) as Array<{company?: {name?: string}}>;
      return {target: {name: `Leads from ${source?.name ?? 'a source'}`}, items: [
        `${leads.length} lead${leads.length === 1 ? '' : 's'} as of ${source?.asOf ?? 'unknown'}`,
        ...leads.map(lead => String(lead.company?.name ?? 'Unnamed company')),
      ]};
    },
    run: async (args, ctx) => ({result: await LeadIntake.add(bindings, ctx, args)}),
  }), defineTool({
    name: 'orbit.prospects.read_delivery', title: 'Verify a supplied lead',
    description: 'Find one persisted intake signal by exact sourceName and deliveryKey. Returns the original linked CRM IDs when visible, '
      + 'or unavailable or ambiguous without IDs. This evidence grants no contact permission and does not establish qualification.',
    scope: prospectEvidenceScopes.read, readOnly: true, classes: ['standard'], untrusted: true,
    clauses: ['PROSPECT-001', 'PROSPECT-002'], inputSchema: {...schema(deliveryInput), type: 'object'}, outputSchema,
    classify: standard,
    run: async (args, ctx) => ({result: await (await ProspectEvidence.forAgent(bindings, ctx)).readDelivery(args)}),
  })];
}
