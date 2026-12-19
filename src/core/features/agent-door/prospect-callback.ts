import {defineTool, ToolRefusal, type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {phonePattern} from '../calls/provider';
import {snapshot} from '../delegation/evidence';
import {reservedCallbackAuthority} from '../prospecting/callback-authority';
import {proposeReservedAct, verifyReservedAct} from '../prospecting/reserved';
import {requireReservedAvailable} from '../prospecting/reserved-authority';
import {AgentAccess, agentDatabase} from './native-access';
import {objectSchema, outputSchema, standard, string} from './records';

export function prospectCallbackTools(bindings: PlatformBindings) {
  const authority = reservedCallbackAuthority(bindings.DB);
  const target = (args: Record<string, unknown>) => ({kind: 'opportunity', id: String(args.opportunity_id)});
  const ids = (args: Record<string, unknown>) => ({opportunityId: String(args.opportunity_id), handoffId: String(args.handoff_id)});
  const agent = (ctx: ToolContext) => ({actor: ctx.person.id, client: ctx.agent.id});
  async function access(ctx: ToolContext) {
    if (ctx.door !== 'mcp' || !ctx.consent || !bindings.RER_OWNER_CLAIM_ISSUER) throw new ToolRefusal('insufficient_scope','This tool runs only for an agent paired through the company\'s Business door with consent; this credential cannot use it.',{next:'Call it through the Business door (rer business call app.access with the scope the tool names), or leave this step to a person in Orbit and carry on with other work.'});
    const service = new AgentAccess(bindings,ctx);
    const actor = await service.fullOperator();
    return agentDatabase(bindings.DB,service,actor,ctx);
  }
  async function prepare(args: Record<string, unknown>, ctx: ToolContext) {
    const db = await access(ctx);
    await requireReservedAvailable(db);
    const input = {
      ...ids(args), contactId: String(args.contact_id), assigneeId: ctx.person.id,
      sourceSignalId: String(args.evidence_id),
      prepared: {channel: 'phone' as const, destination: String(args.destination), subject: null, body: String(args.opener)},
    };
    const permission = await authority({...input,channel: 'phone',destination:input.prepared.destination,sourceRevision:'',preparedRevision:''});
    if (permission.state !== 'human_reserved') {const reason='A current callback request for this number and the owner’s calling connection are required. A later reply or booking ends the request.';throw new ToolRefusal('resource_unavailable', reason, {reason});}
    return {db, input, permission};
  }
  return [
    defineTool({
      name: 'orbit.prospects.prepare_callback', title: 'Prepare a customer-requested callback',
      description: 'Prepare the exact call opener when the customer requested a callback and the installation’s calling line requires the owner’s live voice.',
      scope: 'prospects:write', readOnly: false, classes: ['gated'], untrusted: true, clauses: ['PROSPECT-004','PROSPECT-008'],
      target, inputSchema: objectSchema({
        opportunity_id: string, handoff_id: string, contact_id: string, evidence_id: string,
        destination: {type: 'string', pattern: phonePattern.source}, opener: {type: 'string', minLength: 1, maxLength: 4000},
      }), outputSchema,
      classify: async (args, ctx, completed) => {
        if (completed) {await access(ctx);return [...completed];}
        await prepare(args, ctx);
        return [{class:'gated',facts:{measure:1,provider:'twilio',step:'live callback'}}];
      },
      summary: async (args, ctx) => {
        const {input,permission} = await prepare(args,ctx);
        return {target:{id:target(args).id}, items:[permission.reservation.limitation, input.prepared.destination, input.prepared.body, input.sourceSignalId]};
      },
      run: async (args, ctx) => {
        const {db,input,permission} = await prepare(args,ctx);
        const selected = await snapshot(db,`opportunities/${input.opportunityId}`);
        const result = await proposeReservedAct(db,agent(ctx),authority,{...input,opportunityRevision:selected.revision});
        if (result.state==='reserved') ctx.emit('prospect.callback_prepared',`orbit://operations/${encodeURIComponent(result.target)}`);
        return {result:result.state==='reserved'?{...result,limitation:permission.reservation.limitation}:result};
      },
    }),
    defineTool({
      name: 'orbit.prospects.callback_status', title: 'Read the outcome of a reserved callback',
      description: 'Read the named person’s attributed report and any linked provider observation.',
      scope: 'prospects:read', readOnly: true, classes: ['standard'], untrusted: true, clauses: ['PROSPECT-004','PROSPECT-006'],
      target, inputSchema: objectSchema({opportunity_id:string,handoff_id:string,provider_event_id:string},['opportunity_id','handoff_id']), outputSchema,
      classify: standard,
      run: async (args, ctx) => ({result: await verifyReservedAct(await access(ctx),agent(ctx),ids(args),typeof args.provider_event_id==='string'?args.provider_event_id:undefined)}),
    }),
  ];
}
