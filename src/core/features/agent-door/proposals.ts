import {z} from 'zod';
import {defineTool,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {ProposalOutcomes,proposalInput,proposalFilter} from '../proposals/outcomes';
import {fullSeller} from './evidence';
import {outputSchema,readRecord,recordUri,standard} from './records';

const schema=(value:z.ZodType)=>({...z.toJSONSchema(value,{io:'input'}),type:'object' as const});

/** Orbit holds no proposal tool of its own: these record what the agent read elsewhere on the deal it belongs to.
 * A record never closes the deal; orbit.opp.lifecycle does, when the agent decides it is won or lost. */
export function proposalTools(bindings:PlatformBindings) {
  const deal=(ctx:ToolContext,id:unknown)=>readRecord(bindings,ctx,'opportunity',String(id));
  const target=async(args:Record<string,unknown>,ctx:ToolContext)=>({kind:'opportunity',id:(await deal(ctx,args.opportunity_id)).ref.id});
  return [
    defineTool({name:'orbit.proposals.record',title:'Record what happened to a proposal',
      description:'Save on a deal what another proposal tool says about one proposal: sent, changed, signed, declined, expired or withdrawn. '
        +'Copy source (that tool’s name), proposal_id, revision, status and occurred_at from its answer; buyer_email must be a contact on the deal, which keeps a proposal off the wrong one. '
        +'The same source, proposal, revision and status is saved once: sending it again returns the record as first saved (recorded: false). '
        +'It appears on the deal’s timeline as reported by you. It is your report, not proof of delivery, signature or payment. It sends nothing and never moves, values or closes the deal; use orbit.opp.lifecycle to close it. Like any new evidence about a person, it puts the buyer’s unsent drafts out of date, so a scheduled one is not sent.',
      scope:'records:write',readOnly:false,classes:['standard'],clauses:['SIGNAL-001','SIGNAL-002'],untrusted:true,
      inputSchema:schema(proposalInput),outputSchema,target,
      classify:async(args,ctx)=>{await fullSeller(bindings,ctx);await deal(ctx,args.opportunity_id);return standard();},
      summary:async(args,ctx)=>({target:{id:String(args.opportunity_id),name:String((await deal(ctx,args.opportunity_id)).fields.title)},items:[`Proposal ${args.status}: ${args.title}`,`${args.source} ${args.proposal_id}, revision ${args.revision}`,
        ...args.amount_minor===undefined?[]:[`Amount: ${args.amount_minor} ${args.currency} (smallest unit)`]]}),
      run:async(args,ctx)=>{
        await fullSeller(bindings,ctx);
        const result=await ProposalOutcomes.record(bindings,ctx,args),current=await deal(ctx,args.opportunity_id);
        return {result:{...result,deal:{id:current.ref.id,title:current.fields.title,lifecycle:current.fields.lifecycle,revision:current.ref.revision}},
          did:result.recorded?`Recorded on the deal that the proposal was ${args.status}.`:'This was already on the deal. Nothing changed.',
          resources:[{uri:recordUri('opportunity',current.ref.id),name:'CRM record'}]};
      }}),
    defineTool({name:'orbit.proposals.list',title:'Find recorded proposals',
      description:'Each proposal recorded on a deal with its latest saved outcome, newest first: source, proposal_id, revision, status, occurred_at, amount, the deal and its lifecycle. '
        +'Use status sent or changed to find the ones to check again in the tool that made them. This is what was last recorded, not a live reading of that tool.',
      scope:'records:read',readOnly:true,classes:['standard'],clauses:['SIGNAL-001'],untrusted:true,
      inputSchema:schema(proposalFilter),outputSchema,
      classify:async(_args,ctx)=>{await fullSeller(bindings,ctx);return standard();},
      run:async(args,ctx)=>{await fullSeller(bindings,ctx);return {result:await ProposalOutcomes.list(bindings.DB,args)};}}),
  ];
}
