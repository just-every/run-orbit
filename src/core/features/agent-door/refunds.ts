import {z} from 'zod';
import {defineTool,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {dealRefunds,recordRefund,refundInput} from '../refunds/ledger';
import {fullSeller} from './evidence';
import {items,readRecord,recordUri,resultSchema,standard} from './records';

/** Orbit takes no payments. This keeps what the agent read in a payment tool as an amount on the deal. */
export function refundTools(bindings:PlatformBindings) {
  const deal=(ctx:ToolContext,id:unknown)=>readRecord(bindings,ctx,'opportunity',String(id));
  return [defineTool({
    name:'orbit.refunds.record',title:'Record a refund on a deal',
    description:'Save on a deal what a payment tool says was given back: its reference, amount, currency and time. The deal keeps its value, its won or lost outcome and its reason; '
      +'orbit.records.read returns refunds and their sum as refunded. The same source and reference is saved once: sending it again returns the first record (recorded: false). '
      +'It moves no money and is your report, not proof of payment.',
    scope:'records:write',readOnly:false,classes:['standard'],clauses:['SIGNAL-001','OPP-001'],untrusted:true,
    inputSchema:{...z.toJSONSchema(refundInput,{io:'input'}),type:'object' as const},
    outputSchema:resultSchema({recorded:{type:'boolean'},refund:{type:'object',additionalProperties:true},refunds:items,refunded:items}),
    target:async(args,ctx)=>({kind:'opportunity',id:(await deal(ctx,args.opportunity_id)).ref.id}),
    classify:async(args,ctx)=>{await fullSeller(bindings,ctx);await deal(ctx,args.opportunity_id);return standard();},
    summary:async(args,ctx)=>({target:{id:String(args.opportunity_id),name:String((await deal(ctx,args.opportunity_id)).fields.title)},items:[`Refund of ${args.amount_minor} ${args.currency} (smallest unit)`,`${args.source} ${args.reference}`]}),
    run:async(args,ctx)=>{
      await fullSeller(bindings,ctx);
      const {ref}=await deal(ctx,args.opportunity_id),saved=await recordRefund(bindings,ctx,args);
      return {result:{...saved,...await dealRefunds(bindings.DB,ref.id)},resources:[{uri:recordUri('opportunity',ref.id),name:'CRM record'}]};
    },
  })];
}
