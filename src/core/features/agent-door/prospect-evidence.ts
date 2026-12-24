import {z} from 'zod';
import {defineTool, type ResourceDefinition} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {ProspectEvidence, prospectEvidenceScopes} from '../prospecting/evidence';
import {evidenceRecordId, prospectDimensions, selectionInput, withdrawalInput} from '../prospecting/evidence/model';
import {classifyReach,listInput,readReach} from './prospect-reach';
import {objectSchema, outputSchema, standard} from './records';

const target = (args: Record<string, unknown>) => ({kind: 'company', id: String(args.companyId)});
const companyResource = (id: unknown) => `orbit://prospects/${id}`;
const input = (schema: z.ZodType) => ({...z.toJSONSchema(schema, {io: 'input'}), type: 'object' as const});

// The transport admits only declared top-level properties. The native claim
// parser applies the exact dimension and source-specific variant.
const claimSchema = objectSchema({
  companyId: z.toJSONSchema(evidenceRecordId),
  expectedRevision: {type: 'integer', minimum: 1},
  dimension: {type: 'string', enum: [...prospectDimensions]},
  value: {type: 'string', description: 'fit: fit or not_fit. role: the job title or role, up to 200 characters. timing: now, later or no_current_signal. email_eligibility: supports or raises_concern.'},
  source: {type: 'object', description: 'Where you saw it. For a public page: kind external, url (https, without a query string), version (a title or date that identifies what you read), observedAt (UTC instant) and basis. '
    + 'For a signal already in Orbit: kind signal, id, link (company, contact or opportunity, the record the signal is linked to) and basis. basis is observed or inferred.',
    examples: [
      {kind: 'external', url: 'https://example.com/team', version: 'Team page, December 2026', observedAt: '2026-12-01T09:00:00Z', basis: 'observed'},
      {kind: 'signal', id: 'SIGNAL_ID', link: 'contact', basis: 'observed'},
    ]},
  expiresAt: {type: 'string', format: 'date-time'},
  note: {type: 'string'},
}, ['companyId','expectedRevision','dimension','value','source','expiresAt']);

export function prospectEvidenceTools(bindings: PlatformBindings) {
  return [
    defineTool({
      name: 'orbit.prospects.list', title: 'Read the prospect shortlist',
      description: 'List selected native companies, their CRM owners and their current selected people and opportunities, with supply by source for leads added in [supplyFrom, supplyTo). emailPermission says what is recorded: nothing_recorded means no stop and no current email_eligibility claim either, so nobody has recorded why this person may be written to. Counts include added, eligible, suppressed, contacted, replied and qualified leads, plus the current lifecycle of deals linked at intake (won, lost, open). Contacted is contact-wide across all dates and deals, including bounces. Use orbit.drafts.read with opportunity_id and contact_id for that pair. A supplied deal qualifies once it receives a reply from that person and then moves to Qualified. Pass supplyOpportunityId for exact intake, reply and qualification references and times in supply.leads, or includeLeads for all leads (page with afterLead using supply.nextLead). For another qualification stage pass qualifiedStageId from orbit.pipelines.list. For a comparison only, add supplyReach {asOf} with UTC supplyFrom < supplyTo <= asOf <= now. Requires signed records:read, drafts:read and signals:read too. Read supply.reach whole-window totals and coverage once. Page supply.leads by afterLead to check distinct deals reached, reported delivered and answered by a matched human reply. '
        + 'For every verified signal and accepted message, add includeReplies:true inside supplyReach. Keep supply.evidenceVersion as supplyReach.evidenceVersion on continuations. Page supply.replies with supplyReach.afterReply from supply.nextReply, independently of afterLead. Restart both on drift. Never sum pages, sources or windows.',
      scope: prospectEvidenceScopes.read, readOnly: true, classes: ['standard','sensitive'], untrusted: true,
      clauses: ['PROSPECT-001','PROSPECT-006'], inputSchema: input(listInput), outputSchema,
      classify: (args,ctx) => args.supplyReach===undefined ? standard() : classifyReach(bindings,ctx,args),
      run: async (args,ctx) => ({result:args.supplyReach===undefined
        ? await (await ProspectEvidence.forAgent(bindings,ctx)).list(args)
        : await readReach(bindings,ctx,args)}),
    }),
    defineTool({
      name: 'orbit.prospects.select', title: 'Save a prospect selection',
      description: 'Save an owned native company with its exact selected contact and opportunity when known.',
      scope: prospectEvidenceScopes.write, readOnly: false, classes: ['standard'],
      clauses: ['PROSPECT-001'], inputSchema: input(selectionInput), outputSchema, target,
      classify: standard,
      summary: args => ({target: {id:target(args).id}, items: [
        `Contact ${args.contactId ?? 'awaiting identification'}`,
        `Opportunity ${args.opportunityId ?? 'awaiting selection'}`,
      ]}),
      run: async (args, ctx) => {
        const result = await (await ProspectEvidence.forAgent(bindings, ctx)).saveSelection(args);
        return {result, did: 'Saved the selection. Nothing was sent.', resources: [{uri: companyResource(result.companyId), name: 'Prospect evidence'}]};
      },
    }),
    defineTool({
      name: 'orbit.prospects.record_claim', title: 'Record dated prospect evidence',
      description: 'Record one dated claim with its native signal or external citation. expectedRevision is the selection’s current revision, returned by orbit.prospects.select and by each claim you record. A claim supplies research evidence only. The claimId of a current email_eligibility claim with the value supports is the evidence_id orbit.prospects.contact takes.',
      scope: prospectEvidenceScopes.write, readOnly: false, classes: ['standard'], untrusted: true,
      clauses: ['PROSPECT-002'], inputSchema: claimSchema, outputSchema, target,
      classify: standard,
      summary: args => ({target: {id:target(args).id}, items: [String(args.dimension), String(args.value), `Source: ${JSON.stringify(args.source)}`, String(args.expiresAt)]}),
      run: async (args, ctx) => ({result: await (await ProspectEvidence.forAgent(bindings, ctx)).recordClaim(args), did: 'Recorded the claim.'}),
    }),
    defineTool({
      name: 'orbit.prospects.withdraw_claim', title: 'Withdraw an outdated prospect claim',
      description: 'Mark the exact claim withdrawn while retaining its history.',
      scope: prospectEvidenceScopes.write, readOnly: false, classes: ['standard'],
      clauses: ['PROSPECT-002'], inputSchema: input(withdrawalInput), outputSchema, target,
      classify: standard,
      summary: args => ({target: {id:target(args).id}, items: [`Withdraw claim ${args.claimId}`]}),
      run: async (args, ctx) => ({result: await (await ProspectEvidence.forAgent(bindings, ctx)).withdrawClaim(args), did: 'Withdrew the claim. Its history is kept.'}),
    }),
  ];
}

export function prospectEvidenceResource(bindings: PlatformBindings): ResourceDefinition {
  return {
    uriTemplate: 'orbit://prospects/{companyId}', name: 'Prospect evidence',
    description: 'Read dated claims and the full evidence summary. For older claims, append ;beforeClaim=<nextClaim> to the company URI until nextClaim is null.',
    scope: prospectEvidenceScopes.read, classes: ['standard'], classify: standard,
    async read(uri, ctx) {
      // Keep the cursor in the same path segment. The door matches a single template variable.
      const [companyId, beforeClaim, extra] = uri.replace(/^orbit:\/\/prospects\//, '').split(';beforeClaim=');
      if (extra !== undefined) return null;
      try {
        return {json: await (await ProspectEvidence.forAgent(bindings, ctx)).readCandidate({companyId, beforeClaim}), untrusted: true};
      } catch {
        return null;
      }
    },
  };
}
