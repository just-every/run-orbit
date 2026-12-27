import {z} from 'zod';
import {defineTool,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {dealMoney,paymentInput,recordPayment,recordRefund,refundInput} from '../refunds/ledger';
import {fullSeller} from './evidence';
import {items,readRecord,recordUri,resultSchema,standard} from './records';

/** Orbit takes no payments. These keep what the agent read in a bank statement or payment tool as amounts on the deal. */
export function moneyTools(bindings:PlatformBindings) {
  const deal=(ctx:ToolContext,id:unknown)=>readRecord(bindings,ctx,'opportunity',String(id));
  const saved={type:'object',additionalProperties:true};
  const tool=(definition:{name:string;title:string;description:string;label:string;input:z.ZodObject;output:Record<string,object>;save:typeof recordRefund})=>defineTool({
    name:definition.name,title:definition.title,description:definition.description,
    scope:'records:write',readOnly:false,classes:['standard'],clauses:['SIGNAL-001','OPP-001'],untrusted:true,
    inputSchema:{...z.toJSONSchema(definition.input,{io:'input'}),type:'object' as const},
    outputSchema:resultSchema({recorded:{type:'boolean'},...definition.output}),
    target:async(args,ctx)=>({kind:'opportunity',id:(await deal(ctx,args.opportunity_id)).ref.id}),
    classify:async(args,ctx)=>{await fullSeller(bindings,ctx);await deal(ctx,args.opportunity_id);return standard();},
    summary:async(args,ctx)=>({target:{id:String(args.opportunity_id),name:String((await deal(ctx,args.opportunity_id)).fields.title)},items:[`${definition.label} of ${args.amount_minor} ${args.currency} (smallest unit)`,`${args.source} ${args.reference}`,`At: ${args.paid_at??args.refunded_at}`,...args.bill?[`Bill: ${args.bill}`]:[]]}),
    run:async(args,ctx)=>{
      await fullSeller(bindings,ctx);
      const {ref}=await deal(ctx,args.opportunity_id),result=await definition.save(bindings,ctx,args);
      // A saved report can be a copy of a receipt allocated elsewhere. The write result still requires both lists.
      const money=Object.entries({payments:[],paid:[],refunds:[],refunded:[],...await dealMoney(bindings.DB,ref.id)}).filter(([key])=>key in definition.output);
      return {result:{...result,...Object.fromEntries(money)},did:result.recorded?`Recorded the ${definition.label.toLowerCase()} on the deal. Orbit moved no money.`:'This was already on the deal. Nothing changed.',resources:[{uri:recordUri('opportunity',ref.id),name:'CRM record'}]};
    },
  });
  return [tool({
    name:'orbit.payments.record',title:'Record a payment on a deal',label:'Payment',input:paymentInput,output:{payment:saved,payments:items,paid:items},save:recordPayment,
    description:'Save on a deal what a bank statement or payment tool says the customer paid: its reference, amount, currency, time and the bill it pays. Save the amount that arrived, also when it differs from the bill. The deal keeps its value, its won or lost outcome and its reason; '
      +'orbit.records.read returns payments and their sum as paid. No payments there means none is recorded, not that nothing was paid. The same source and reference is saved once: sending it again returns the first record (recorded: false). '
      +'Do not record a payment a connected tool already sent, which orbit.sales.list shows: its line in the bank statement has another reference and would count twice. '
      +'It moves no money, makes no bill and is your report, not proof of payment.',
  }),tool({
    name:'orbit.refunds.record',title:'Record a refund on a deal',label:'Refund',input:refundInput,output:{refund:saved,refunds:items,refunded:items},save:recordRefund,
    description:'Save on a deal what a payment tool says was given back: its reference, amount, currency and time. The deal keeps its value, its won or lost outcome and its reason; '
      +'orbit.records.read returns refunds and their sum as refunded. The same source and reference is saved once: sending it again returns the first record (recorded: false). '
      +'It moves no money and is your report, not proof of payment.',
  })];
}
