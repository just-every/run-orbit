import {defineTool,type ToolDefinition} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {createCompanyRelay} from '../../platform/company-relay';
import {STOP_CALLS,STOP_SCOPES,type Stop} from '../outreach/company-stops';
import {readHeard,takeStops} from '../outreach/stops';
import {activeSuppressionTokens} from '../records/suppression';
import {loggedHolds} from '../switch-on/logged-stops';
import {AgentAccess,agentDatabase} from './native-access';
import {standard} from './records';

export const stopReview = 'Check current, former and alternate addresses in Orbit, every sender and any relay. Report gaps to the owner.';
export const outsideStop = `Respect refusals. Keep bounce and refusal evidence private at source. Keep affected or uncertain recipients paused. Never retry or switch channels.`;

// Beside the answer every tool shares: whom a loaded send log holds. It is no refusal to pass on, but it says who is meant.
const mostHolds = 1000;
const holdSchema = {type:'array',maxItems:mostHolds,items:{type:'object',properties:{email:{type:'string'},file:{type:'string'},row:{type:'integer'},undelivered:{type:'boolean'}},required:['email','file','row','undelivered'],additionalProperties:false}};

/** The two calls that carry a stop between the company's tools. Orbit's own are written down where they are heard; see features/outreach/stops.ts. */
export function stopTools(bindings:PlatformBindings) {
  const operator=async(ctx:ConstructorParameters<typeof AgentAccess>[1])=>{const access=new AgentAccess(bindings,ctx);return {access,actor:await access.fullOperator()};};
  const {read,take}=STOP_CALLS,clauses=['RECORD-012','OUT-033'];
  return [
    defineTool({name:'orbit.stops.read',title:read.title,description:`${read.description} send_log_holds names whom a loaded file holds, by row, at most ${mostHolds}. Those are no dated refusals to pass on. ${stopReview}`,
      scope:STOP_SCOPES.read,readOnly:true,classes:['standard'],clauses,untrusted:true,
      inputSchema:read.input as ToolDefinition['inputSchema'],outputSchema:{...read.output,properties:{...read.output.properties,send_log_holds:holdSchema}},
      classify:async(_args,ctx)=>{await operator(ctx);return standard();},
      run:async(args,ctx)=>{await operator(ctx);
        const heard=await readHeard(bindings.DB,args.since as string|undefined),{holds}=await loggedHolds(bindings.DB,await activeSuppressionTokens(bindings.DB));
        return {result:{...heard,...(holds.length?{send_log_holds:holds.slice(0,mostHolds)}:{})}};}}),
    defineTool({name:'orbit.stops.take',title:take.title,
      description:`${take.description} Keep originals at source. ${stopReview}`,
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
