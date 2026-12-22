import {z} from 'zod';
import {defineTool,ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {ProposalOutcomes,proposalInput,proposalFilter} from '../proposals/outcomes';
import {revisionGuard} from '../access/mutations';
import {RecordsRepository} from '../records/repository';
import {fullSeller} from './evidence';
import {agentDatabase,AgentAccess} from './native-access';
import {objectSchema,outputSchema,readRecord,recordUri,standard,string} from './records';
import {refused,reread} from './answers';

const schema=(value:z.ZodType)=>({...z.toJSONSchema(value,{io:'input'}),type:'object' as const});

/** Orbit holds no proposal tool of its own: these record what the agent read elsewhere on the deal it belongs to,
 * and close the deal when the company's agent decides it is won or lost. */
export function proposalTools(bindings:PlatformBindings) {
  const deal=(ctx:ToolContext,id:unknown)=>readRecord(bindings,ctx,'opportunity',String(id));
  const target=async(args:Record<string,unknown>,ctx:ToolContext)=>({kind:'opportunity',id:(await deal(ctx,args.opportunity_id??args.id)).ref.id});
  return [
    defineTool({name:'orbit.proposals.record',title:'Record what happened to a proposal',
      description:'Save on a deal what another proposal tool says about one proposal: sent, changed, signed, declined, expired or withdrawn. '
        +'Copy source (that tool’s name), proposal_id, revision, status and occurred_at from its answer; buyer_email must be a contact on the deal, which keeps a proposal off the wrong one. '
        +'The same source, proposal, revision and status is saved once: sending it again returns the record as first saved (recorded: false). '
        +'It appears on the deal’s timeline as reported by you. It sends nothing and never moves, values or closes the deal.',
      scope:'records:write',readOnly:false,classes:['standard'],clauses:['SIGNAL-001','SIGNAL-002'],untrusted:true,
      inputSchema:schema(proposalInput),outputSchema,target,
      classify:async(args,ctx)=>{await fullSeller(bindings,ctx);await deal(ctx,args.opportunity_id);return standard();},
      summary:async(args,ctx)=>({target:{id:String(args.opportunity_id),name:String((await deal(ctx,args.opportunity_id)).fields.title)},items:[`Proposal ${args.status}: ${args.title}`,`${args.source} ${args.proposal_id}, revision ${args.revision}`]}),
      run:async(args,ctx)=>{
        await fullSeller(bindings,ctx);
        const result=await ProposalOutcomes.record(bindings,ctx,args),current=await deal(ctx,args.opportunity_id);
        return {result:{...result,deal:{id:current.ref.id,title:current.fields.title,lifecycle:current.fields.lifecycle,revision:current.ref.revision}},
          resources:[{uri:recordUri('opportunity',current.ref.id),name:'CRM record'}]};
      }}),
    defineTool({name:'orbit.proposals.list',title:'Find recorded proposals',
      description:'Each proposal recorded on a deal with its latest saved outcome, newest first: source, proposal_id, revision, status, occurred_at, amount, the deal and its lifecycle. '
        +'Use status sent or changed to find the ones to check again in the tool that made them. This is what was last recorded, not a live reading of that tool.',
      scope:'records:read',readOnly:true,classes:['standard'],clauses:['SIGNAL-001'],untrusted:true,
      inputSchema:schema(proposalFilter),outputSchema,
      classify:async(_args,ctx)=>{await fullSeller(bindings,ctx);return standard();},
      run:async(args,ctx)=>{await fullSeller(bindings,ctx);return {result:await ProposalOutcomes.list(bindings.DB,args)};}}),
    defineTool({name:'orbit.deals.close',title:'Close a deal as won or lost',
      description:'Close an open deal with a reason, which the timeline keeps with your name. It leaves the work queue and email scheduled on it is cancelled. '
        +'Won is the company’s sales result, not proof of payment. Closing it the same way again changes nothing; only a person reopens a deal or changes won to lost.',
      scope:'records:write',readOnly:false,classes:['standard'],clauses:['OPP-001'],
      inputSchema:objectSchema({id:string,state:{type:'string',enum:['won','lost']},reason:{type:'string',minLength:1,maxLength:2000}}),outputSchema,target,
      revision:async(args,ctx)=>(await deal(ctx,args.id)).ref.revision,
      classify:async(args,ctx)=>{await fullSeller(bindings,ctx);await deal(ctx,args.id);return standard();},
      summary:async(args,ctx)=>({target:{id:String(args.id),name:String((await deal(ctx,args.id)).fields.title)},items:[`Close as ${args.state}`,String(args.reason)]}),
      run:async(args,ctx)=>{
        const access=new AgentAccess(bindings,ctx),actor=await access.fullOperator(),before=await deal(ctx,args.id),{id,revision}=before.ref;
        const resources=[{uri:recordUri('opportunity',id),name:'CRM record'}];
        if(before.fields.lifecycle===args.state)return {result:{id,state:args.state,changed:false},resources};
        if(before.fields.lifecycle!=='open')throw new ToolRefusal('invalid_arguments',`This deal is already closed as ${before.fields.lifecycle}. Nothing was changed.`,
          {field:'state',next:'Leave it closed and report the difference to the person you work for; a person can reopen the deal in Orbit.'});
        if(args.expected_revision!==undefined&&args.expected_revision!==revision)throw refused('revision_conflict',{next:reread});
        access.addDependencyFences(actor,revisionGuard('graph_records',id,actor.workspaceId,revision,'opportunity'),'deal-close');
        try {
          await new RecordsRepository(agentDatabase(bindings.DB,access,actor,ctx)).lifecycle(id,args.state as 'won'|'lost',String(args.reason),ctx.person.id);
        } catch(error) {
          if((await deal(ctx,id)).ref.revision!==revision)throw refused('revision_conflict',{next:reread});
          throw error;
        }
        return {result:{id,state:args.state,changed:true},resources};
      }}),
  ];
}
