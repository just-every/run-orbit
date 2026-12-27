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
      return {result:{...result,...Object.fromEntries(money)},did:result.recorded?`Saved the ${definition.label.toLowerCase()} report. Check possible_copies, balance_issues and unassigned money in orbit.sales.list. This tool moved no money.`:'This report was already saved. Nothing changed.',resources:[{uri:recordUri('opportunity',ref.id),name:'CRM record'}]};
    },
  });
  const guidance='Keep payments and refunds unchanged during the hold. Do not copy a connected tool’s report. Check orbit.sales.list without filters for unassigned money, possible_copies and balance_issues. Subtotals can include overlapping reports. A different reference can double count the same money. '
    +'After the hold, a saved report is evidence only. Each source and reference pair is saved once. A matching repeat returns the first record (recorded: false). A different amount, currency or deal for that pair is refused. Issuer evidence takes precedence over apparent copies in totals. This tool moves no money. ';
  return [tool({
    name:'orbit.payments.record',title:'Record a payment on a deal',label:'Payment',input:paymentInput,output:{payment:saved,payments:items,paid:items},save:recordPayment,
    description:guidance+'Save what arrived according to the bank statement or payment tool, even when it differs from the bill. Include the reference, amount, currency, time and any bill number. Recording a payment creates no bill and leaves the deal’s value, outcome and reason unchanged. '
      +'orbit.records.read returns assigned payments and their known sum as paid. An empty list cannot establish that the customer still owes money.',
  }),tool({
    name:'orbit.refunds.record',title:'Record a refund on a deal',label:'Refund',input:refundInput,output:{refund:saved,refunds:items,refunded:items},save:recordRefund,
    description:guidance+'Save what the payment tool says was given back with its reference, amount, currency and time. The deal keeps its value, outcome and reason. orbit.records.read returns assigned refunds and their known sum as refunded. A refund alone cannot assign a receipt.',
  })];
}
