import {defineTool,ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {revisionGuard} from '../access/mutations';
import {RecordsRepository} from '../records/repository';
import {reread} from './answers';
import {ClosingDayError,closingTime} from '../records/closing-day';
import {AgentAccess,agentDatabase} from './native-access';
import {objectSchema,outputSchema,readRecord,recordUri,standard,string} from './records';

/** OPP-001: close a deal through the same action a person uses. Reopening stays
 * with a person, so there is no open state here. Closing a deal the way it is
 * already closed changes nothing; closing it the other way is refused. */
export function dealOutcomeTools(bindings:PlatformBindings) {
  const deal = (args:Record<string,unknown>,ctx:ToolContext) => readRecord(bindings,ctx,'opportunity',String(args.id));
  async function closing(args:Record<string,unknown>,ctx:ToolContext) {
    const access=new AgentAccess(bindings,ctx),actor=await access.fullOperator(),record=await deal(args,ctx),{lifecycle}=record.fields;
    if(!String(args.reason).trim())throw new ToolRefusal('invalid_arguments','Give the reason the deal was won or lost.',{field:'reason',reason:'missing'});
    if(lifecycle!=='open'&&lifecycle!==args.state)throw new ToolRefusal('invalid_arguments',`This deal is already recorded as ${lifecycle}. Nothing changed.`,{
      field:'state',reason:`already_${lifecycle}`,
      next:`If that is wrong, ask a person to reopen the deal at ${new URL(`/app/opportunities/${args.id}`,bindings.AUTH_ORIGIN!).href}, then close it again with a new idempotency_key.`});
    const closedAt=await closingTime(bindings.DB,args.closed_on).catch((error:unknown)=>{
      throw error instanceof ClosingDayError?new ToolRefusal('invalid_arguments',error.message,{field:'closed_on',reason:error.reason}):error;
    });
    return {access,actor,record,closedAt};
  }
  return [defineTool({
    name:'orbit.opp.lifecycle',title:'Close a deal as won or lost',
    description:'Close an open deal as won or lost with the reason. Take the reason for a yes or a no from what the customer wrote; use lost for a lead that is junk, a competitor or not a fit. The reason appears in the won and lost reasons report, so keep the wording consistent. Give closed_on, a day on the company calendar, when the customer decided before today, so the weekly reports count it in the right week. Send the deal’s ref.revision from orbit.records.read as expected_revision, so a deal that changed since you read it is refused. Set value_cents with orbit.records.update before closing as won, then read the deal again. Closing takes the deal out of NOW, makes its unsent drafts out of date and cancels its scheduled email. It sends nothing and is a sales result, never a payment or a signed contract. Closing it again the same way returns changed: false with the reason first saved. Keep decisions and money records paused during the hold. Check orbit.sales.list for receipts, returns and possible copies. Keep payment amounts out of the closing reason. Only a person can reopen a closed deal or change won to lost.',
    scope:'records:write',readOnly:false,classes:['standard'],clauses:['OPP-001','SURFACE-002'],outputSchema,
    inputSchema:objectSchema({id:string,state:{type:'string',enum:['won','lost']},reason:{type:'string',minLength:1,maxLength:2000},closed_on:{type:'string',format:'date'}},['id','state','reason']),
    target:async(args,ctx)=>({kind:'opportunity',id:(await deal(args,ctx)).ref.id}),
    revision:async(args,ctx)=>(await deal(args,ctx)).ref.revision,
    classify:async(args,ctx,completed)=>{
      if(completed){await new AgentAccess(bindings,ctx).fullOperator();return [...completed];}
      await closing(args,ctx);return standard();
    },
    summary:async(args,ctx)=>({target:{id:String(args.id),name:String((await deal(args,ctx)).fields.title??args.id)},items:[`Record as ${args.state}${args.closed_on?` on ${args.closed_on}`:''}`,`Reason: ${args.reason}`]}),
    run:async(args,ctx)=>{
      const {access,actor,record,closedAt}=await closing(args,ctx),id=String(args.id),revision=record.ref.revision,changed=record.fields.lifecycle==='open';
      if(changed) {
        // The native action commits only while the deal is still at the revision read here.
        access.addDependencyFences(actor,revisionGuard('graph_records',id,actor.workspaceId,revision,'opportunity'),'deal-outcome');
        try {
          await new RecordsRepository(agentDatabase(bindings.DB,access,actor,ctx)).lifecycle(id,args.state as 'won'|'lost',String(args.reason).trim(),ctx.person.id,closedAt);
        } catch(error) {
          const current=(await deal(args,ctx)).ref.revision;
          if(current!==revision)throw new ToolRefusal('revision_conflict','The deal changed during this call. Nothing was recorded.',{current_revision:current,next:reread});
          throw error;
        }
      }
      const row=await bindings.DB.prepare('SELECT lifecycle,closed_at,close_reason,NULLIF(value_cents,0) AS value_cents FROM opportunities WHERE id=?').bind(id).first();
      return {result:{id,changed,...row},did:changed?`Closed the deal as ${args.state}.`:`The deal was already closed as ${args.state}. Nothing changed.`,resources:[{uri:recordUri('opportunity',id),name:'Closed deal'}]};
    },
  })];
}
