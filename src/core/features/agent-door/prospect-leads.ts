import {intakeItems,intakeReads} from './intake';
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
    name: 'orbit.prospects.add', title: 'Lead intake',
    description:'Add up to 50 leads with their source and evidence. Before intake, exclude erased people at source, including earlier addresses and new IDs. Preserve stops. Check prior delivery with orbit.prospects.read_delivery. Never replay a batch.',
    scope: prospectEvidenceScopes.write, readOnly: false, imports: true, classes: ['standard'], untrusted: true,
    clauses: ['PROSPECT-001', 'PROSPECT-002'], inputSchema, outputSchema,reads:intakeReads(bindings),
    classify: standard,
    summary: async args => {
      const source = args.source as {name?: string; asOf?: string} | undefined, leads = (args.leads ?? []) as Array<{company?: {name?: string}; person?: {name?: string; email?: string; phone?: string}; eligibility?: {value?: string; basis?: string}}>;
      return {target: {name: `Leads from ${source?.name ?? 'a source'}`}, items: [
        `${leads.length} lead${leads.length === 1 ? '' : 's'} as of ${source?.asOf ?? 'unknown'}`,
        // Who may be written to follows from this list, so each lead names its person, address and reason.
        ...await intakeItems(bindings.DB,leads,lead => [lead?.company?.name, lead?.person?.name, lead?.person?.email, lead?.person?.phone,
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
