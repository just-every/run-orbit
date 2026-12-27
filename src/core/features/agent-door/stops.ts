import {defineTool,type ToolDefinition} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {createCompanyRelay} from '../../platform/company-relay';
import {STOP_CALLS,STOP_SCOPES,type Stop} from '../outreach/company-stops';
import {readHeard,takeStops} from '../outreach/stops';
import {AgentAccess,agentDatabase} from './native-access';
import {standard} from './records';

export const stopReview = 'Report gaps or conflicts to the owner. Before any later decision, have them reconcile each current, former and extra address in Orbit, every sender and any relay. This review cannot authorize a write or lift the hold.';
export const outsideStop = `For a new bounce or individual refusal elsewhere, keep the original private at its source with the address and time. Suspend contact in every channel. Do not retry, change records or exchange stops. Matching counts can hide a stop Orbit missed. ${stopReview}`;

/** The two calls that carry a stop between the company's tools. Orbit's own are written down where they are heard; see features/outreach/stops.ts. */
export function stopTools(bindings:PlatformBindings) {
  const operator=async(ctx:ConstructorParameters<typeof AgentAccess>[1])=>{const access=new AgentAccess(bindings,ctx);return {access,actor:await access.fullOperator()};};
  const {read,take}=STOP_CALLS,clauses=['RECORD-012','OUT-033'];
  return [
    defineTool({name:'orbit.stops.read',title:read.title,description:`${read.description} ${stopReview}`,
      scope:STOP_SCOPES.read,readOnly:true,classes:['standard'],clauses,untrusted:true,
      inputSchema:read.input as ToolDefinition['inputSchema'],outputSchema:read.output,
      classify:async(_args,ctx)=>{await operator(ctx);return standard();},
      run:async(args,ctx)=>{await operator(ctx);return {result:await readHeard(bindings.DB,args.since as string|undefined)};}}),
    defineTool({name:'orbit.stops.take',title:take.title,
      description:`${take.description} Do not use this exchange to fill gaps, even one row at a time. Keep the original refusal at its source and alert the owner.`,
      scope:STOP_SCOPES.take,readOnly:false,classes:['standard'],clauses,untrusted:true,
      inputSchema:take.input as ToolDefinition['inputSchema'],outputSchema:take.output,
      classify:async(_args,ctx)=>{await operator(ctx);return standard();},
      summary:args=>({target:{name:`${(args.stops as Stop[]).length} stops`},items:['No more email to these people','Their own sign-in emails still go']}),
      run:async(args,ctx)=>{
        const {access,actor}=await operator(ctx);
        const result=await takeStops(bindings.DB,agentDatabase(bindings.DB,access,actor,ctx),{type:'operator',id:ctx.person.id},args.stops as unknown[],args.since as string|undefined,createCompanyRelay(bindings));
        return {result,did:`Took over ${result.taken} new stop${result.taken===1?'':'s'}. ${result.already} ${result.already===1?'was':'were'} known already.`};
      }}),
  ];
}
