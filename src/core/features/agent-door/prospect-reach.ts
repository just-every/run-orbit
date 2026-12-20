import {z} from 'zod';
import type {ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {deny} from '../access/errors';
import {evidenceRecordId,shortlistInput,parse} from '../prospecting/evidence/model';
import {reachBindings,reachEvidenceSql,reachMeasureSql} from '../prospecting/leads/reach-evidence';
import {supplyReach,type ReachRow} from '../prospecting/leads/reach';
import {AgentAccess} from './native-access';
import {signedExecution} from './signed-execution';
import {refused} from './answers';
import {standard} from './records';

const instant=z.iso.datetime().regex(/T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/)
  .transform(value=>new Date(value).toISOString());
const cutoff=z.strictObject({
  asOf:instant,
  includeReplies:z.literal(true).optional(),
  afterReply:evidenceRecordId.optional(),
  evidenceVersion:z.string().regex(/^[a-f0-9]{64}$/).optional(),
});
export const listInput=shortlistInput.extend({supplyReach:cutoff.optional()});
const comparison=shortlistInput.pick({limit:true,afterLead:true,supplyOpportunityId:true})
  .extend({supplyFrom:instant,supplyTo:instant,supplyReach:cutoff,includeLeads:z.literal(true).optional()});
const scopes=['prospects:read','records:read','drafts:read','signals:read'];

async function admission(bindings:PlatformBindings,ctx:ToolContext,args:unknown) {
  if (ctx.door!=='mcp' || !ctx.consent || !bindings.RER_OWNER_CLAIM_ISSUER || ctx.clientId?.startsWith('orbit-delegation:'))
    throw refused('insufficient_scope');
  const missing=scopes.filter(scope=>!ctx.scopes.includes(scope));
  if (missing.length) throw refused('insufficient_scope',{scope:missing.join(' ')});
  const {supplyFrom:from,supplyTo:to,supplyReach:{asOf,...replies},...page}=parse(comparison,args);
  const continuing=replies.includeReplies && (page.afterLead || replies.afterReply);
  if ((continuing && !replies.evidenceVersion) || (!replies.includeReplies && (replies.afterReply || replies.evidenceVersion)))
    throw refused('invalid_arguments',{field:'supplyReach',next:'Start with includeReplies true and use the returned evidenceVersion on each continuation.'});
  if (!(from<to && to<=asOf && Date.parse(asOf)<=ctx.now()))
    throw refused('invalid_arguments',{field:'supplyReach',next:'Use UTC instants with supplyFrom < supplyTo <= asOf <= now.'});

  const access=new AgentAccess(bindings,ctx), actor=await access.fullOperator(), db=bindings.DB;
  const query=(sql:string)=>db.prepare(sql).bind(actor.tenantId,actor.workspaceId,...reachBindings(from,to,asOf));
  async function read(...statements:D1PreparedStatement[]) {
    const fences=access.fence(actor,'read').map(s=>db.prepare(s.sql).bind(...s.bindings));
    try {
      return (await db.batch([...fences,...statements])).slice(fences.length);
    } catch (error) {
      if (/CHECK constraint failed/.test(String(error))) deny('Prospect evidence access changed.');
      throw error;
    }
  }
  return {read,query,page:{...page,...replies},window:{from,to,asOf}};
}

export async function classifyReach(bindings:PlatformBindings,ctx:ToolContext,args:unknown) {
  const {read,query}=await admission(bindings,ctx,args);
  const [result]=await read(query(reachMeasureSql));
  const {records}=result.results[0] as {records:number};
  const classes=standard();
  classes.push({class:'sensitive',facts:{kind:'customer_correspondence',measure:records}});
  return classes;
}

export async function readReach(bindings:PlatformBindings,ctx:ToolContext,args:unknown) {
  const {read,query,page,window}=await admission(bindings,ctx,args);
  const execution=signedExecution(ctx,'orbit.prospects.list',ctx.approvers.length>0);
  const measure=bindings.DB.prepare(`SELECT json_extract(item.value,'$.facts.measure') AS records
    FROM (${execution.sql}) decision,json_each(decision.classes) item
    WHERE decision.consent=? AND json_extract(item.value,'$.class')='sensitive'
      AND json_extract(item.value,'$.facts.kind')='customer_correspondence'`).bind(...execution.bindings,ctx.consent);
  const [policy,evidence]=await read(measure,query(reachEvidenceSql));
  // An approval or a concurrent graph edit must never widen the measured read.
  if (policy.results.length!==1 || (policy.results[0] as {records:number}).records!==evidence.results.length)
    throw refused('resource_unavailable');
  return {supply:await supplyReach(window,evidence.results as ReachRow[],page)};
}
