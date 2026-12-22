import {defineTool,ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {revisionGuard} from '../access/mutations';
import {RecordsRepository} from '../records/repository';
import {refused,reread} from './answers';
import {AgentAccess,agentDatabase} from './native-access';
import {objectSchema,outputSchema,readRecord,recordUri,standard,string} from './records';

/** OPP-001: record a deal as won or lost through the same action a person uses.
 * Reopening stays with a person, so a closed deal is refused here. */
export function dealOutcomeTools(bindings:PlatformBindings) {
  const deal = (args:Record<string,unknown>,ctx:ToolContext) => readRecord(bindings,ctx,'opportunity',String(args.id));
  async function open(args:Record<string,unknown>,ctx:ToolContext) {
    const access=new AgentAccess(bindings,ctx),actor=await access.fullOperator(),record=await deal(args,ctx);
    const row=await bindings.DB.prepare('SELECT lifecycle FROM opportunities WHERE id=?').bind(args.id).first<{lifecycle:string}>();
    if(!row)throw refused('resource_unavailable');
    if(!String(args.reason).trim())throw new ToolRefusal('invalid_arguments','Give the reason the deal was won or lost.',{field:'reason',reason:'missing'});
    if(row.lifecycle!=='open')throw new ToolRefusal('invalid_arguments',`This deal is already recorded as ${row.lifecycle}. Nothing changed.`,{
      reason:`already_${row.lifecycle}`,
      next:`If that is wrong, ask a person to reopen the deal at ${new URL(`/app/opportunities/${args.id}`,bindings.AUTH_ORIGIN!).href}, then close it again with a new idempotency_key.`});
    return {access,actor,record};
  }
  return [defineTool({
    name:'orbit.records.close',title:'Record a deal as won or lost',
    description:'Close an open deal as won or lost with the reason. The reason appears in the won and lost reasons report, so keep the wording consistent. Set value_cents with orbit.records.update before closing as won. Closing makes the deal’s unsent drafts out of date, cancels its scheduled email and removes it from NOW. It records a sales result, never a payment or a signed contract. Only a person can reopen a closed deal.',
    scope:'records:write',readOnly:false,classes:['standard'],clauses:['OPP-001','SURFACE-002'],outputSchema,
    inputSchema:objectSchema({id:string,state:{type:'string',enum:['won','lost']},reason:{type:'string',minLength:1,maxLength:2000}}),
    target:async(args,ctx)=>({kind:'opportunity',id:(await deal(args,ctx)).ref.id}),
    revision:async(args,ctx)=>(await deal(args,ctx)).ref.revision,
    classify:async(args,ctx,completed)=>{
      if(completed){await new AgentAccess(bindings,ctx).fullOperator();return [...completed];}
      await open(args,ctx);return standard();
    },
    summary:async(args,ctx)=>({target:{id:String(args.id),name:String((await deal(args,ctx)).fields.title??args.id)},items:[`Record as ${args.state}`,`Reason: ${args.reason}`]}),
    run:async(args,ctx)=>{
      const {access,actor,record}=await open(args,ctx),id=String(args.id),revision=record.ref.revision;
      access.addDependencyFences(actor,revisionGuard('graph_records',id,actor.workspaceId,revision,'opportunity'),'deal-outcome');
      try {
        await new RecordsRepository(agentDatabase(bindings.DB,access,actor,ctx)).lifecycle(id,args.state as 'won'|'lost',String(args.reason).trim(),ctx.person.id);
      } catch(error) {
        const current=(await deal(args,ctx)).ref.revision;
        if(current!==revision)throw new ToolRefusal('revision_conflict','The deal changed during this call. Nothing was recorded.',{current_revision:current,next:reread});
        throw error;
      }
      const row=await bindings.DB.prepare('SELECT lifecycle,closed_at,close_reason,value_cents FROM opportunities WHERE id=?').bind(id).first();
      const uri=recordUri('opportunity',id);
      return {result:{id,...row},resources:[{uri,name:'Closed deal'}]};
    },
  })];
}
