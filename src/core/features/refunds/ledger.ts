import {z} from 'zod';
import {ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {payloadHash} from '../../platform/source-security';
import {createId} from '../../shared/ids';
import {AgentAccess,agentDatabase} from '../agent-door/native-access';
import {IngestionRepository} from '../ingestion/repository';
import {dealPayments} from '../ingestion/sales-view';
import {paymentSourceId,refundSourceId} from '../ingestion/source-authority';

const text=(max:number)=>z.string().trim().min(1).max(max);
export const refundInput=z.strictObject({
  opportunity_id:text(200).describe('The deal the money was paid for.'),
  source:text(100).describe('The payment tool’s name. Use the same name every time.'),
  reference:text(200).describe('The refund’s own id in that tool. A second refund on the same deal has another id.'),
  amount_minor:z.number().int().min(1).max(100_000_000_000).describe('What was given back, in the currency’s smallest unit, such as cents.'),
  currency:z.string().regex(/^[A-Z]{3}$/),
  refunded_at:z.iso.datetime({offset:true}).describe('When that tool says the refund was made.'),
});
export const paymentInput=z.strictObject({
  opportunity_id:text(200).describe('The deal the customer paid for.'),
  source:text(100).describe('Where you read it: the bank statement or the payment tool’s name. Use the same name every time.'),
  reference:text(200).describe('The payment’s own id there. A second payment on the same deal has another id. If a statement line has no id, use its date, payer and text.'),
  amount_minor:z.number().int().min(1).max(100_000_000_000).describe('What arrived, tax included, in the currency’s smallest unit, such as cents. Not what was billed.'),
  currency:z.string().regex(/^[A-Z]{3}$/),
  paid_at:z.iso.datetime({offset:true}).describe('When that source says the money arrived.'),
  bill:text(200).optional().describe('The bill it pays, by its number in your billing tool or list.'),
});
interface Given {source:string;reference:string;amount_minor:number;currency:string;bill?:string}
interface Row {id:string;received_at:string;payload_json:string;opportunity_id:string|null}
const ledgers={
  refund:{sourceId:refundSourceId,name:'Refunds',type:'refund_record',label:'Refund',field:'refunded_at',early:'Record the refund once the payment tool says it was made.'},
  payment:{sourceId:paymentSourceId,name:'Payments',type:'payment_record',label:'Payment',field:'paid_at',early:'Record the payment once the money has arrived.'},
} as const;
type Ledger=keyof typeof ledgers;

const select=(kind:Ledger)=>`SELECT s.id,s.received_at,s.payload_json,l.record_id AS opportunity_id FROM signals s
  LEFT JOIN signal_links l ON l.signal_id=s.id AND l.record_type='opportunity' WHERE s.source_id='${ledgers[kind].sourceId}'`;
const facts=(kind:Ledger,row:Row)=>({...JSON.parse(row.payload_json)[kind] as Given,recorded_at:row.received_at,signal_id:row.id});
function parse<T extends z.ZodObject>(schema:T,raw:unknown):z.infer<T> {
  const parsed=schema.safeParse(Object.fromEntries(Object.entries(raw as object).filter(([key])=>key in schema.shape)));
  if(!parsed.success)throw new ToolRefusal('invalid_arguments',parsed.error.issues[0]!.message,{field:parsed.error.issues[0]!.path.join('.')});
  return parsed.data;
}
export const recordRefund=(bindings:PlatformBindings,ctx:ToolContext,raw:unknown)=>{
  const {opportunity_id,refunded_at,...given}=parse(refundInput,raw);
  return record('refund',bindings,ctx,opportunity_id,refunded_at,given);
};
export const recordPayment=(bindings:PlatformBindings,ctx:ToolContext,raw:unknown)=>{
  const {opportunity_id,paid_at,...given}=parse(paymentInput,raw);
  return record('payment',bindings,ctx,opportunity_id,paid_at,given);
};

/** Money another tool reported for a deal, kept as amounts beside the deal's value and outcome. */
async function record(kind:Ledger,bindings:PlatformBindings,ctx:ToolContext,dealId:string,when:string,given:Given) {
  const ledger=ledgers[kind],db=bindings.DB,at=new Date(ctx.now()).toISOString(),occurredAt=new Date(when).toISOString();
  const entry={...given,[ledger.field]:occurredAt};
  if(occurredAt>at)throw new ToolRefusal('invalid_arguments',`${ledger.field} is in the future. Nothing was saved.`,{field:ledger.field,next:ledger.early});
  const eventId=`${kind}:`+(await payloadHash(`${given.source.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')}|${given.reference}`)).slice(0,40);
  const prior=async()=>{
    const row=await db.prepare(`${select(kind)} AND s.source_event_id=?`).bind(eventId).first<Row>();
    if(!row)return null;
    const before=facts(kind,row);
    if(row.opportunity_id!==dealId||before.amount_minor!==given.amount_minor||before.currency!==given.currency)
      throw new ToolRefusal('invalid_arguments',`This ${kind} is already recorded as ${before.amount_minor} ${before.currency} on deal ${row.opportunity_id}. The saved record was kept.`,{field:'reference',
        next:`Read the ${kind} again where you found it. A second ${kind} has its own reference. If the saved record is wrong, tell the person you work for.`});
    return {recorded:false,[kind]:before};
  };
  const known=await prior();
  if(known)return known;
  const access=new AgentAccess(bindings,ctx),actor=await access.fullOperator(),guarded=agentDatabase(db,access,actor,ctx),id=createId(Date.parse(at));
  const format=new Intl.NumberFormat('en-US',{style:'currency',currency:given.currency});
  const subject=`${ledger.label}: ${format.format(given.amount_minor/10**(format.resolvedOptions().maximumFractionDigits??2))}${given.bill?` for bill ${given.bill}`:''} · ${given.source} ${given.reference}`;
  const type=`${ledger.sourceId}:recorded`,basis='Deal named by the agent',payload=JSON.stringify({[kind]:entry});
  try {
    await guarded.batch([
      guarded.prepare('INSERT OR IGNORE INTO signal_sources(id,name,type,enabled,created_at,updated_at) VALUES(?,?,?,1,?,?)').bind(ledger.sourceId,ledger.name,ledger.type,at,at),
      // The agent reports what it read in the other tool; Orbit did not observe it.
      guarded.prepare('INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,payload_hash,confidence,linking_basis,created_at,payload_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(id,ledger.sourceId,eventId,type,subject,occurredAt,at,await payloadHash(payload),'inferred',basis,at,payload),
      guarded.prepare('UPDATE signal_sources SET last_accepted_at=? WHERE id=?').bind(at,ledger.sourceId),
      ...await new IngestionRepository(guarded).linkStatements(id,{eventId,type,subject,occurredAt,record:{type:'opportunity',id:dealId}},
        [{type:'opportunity',id:dealId,basis}],ctx.person.id,at,'operator',given.source),
    ]);
  } catch(error) {
    // Another call saved the same amount first.
    const first=await prior();
    if(first)return first;
    throw error;
  }
  return {recorded:true,[kind]:{...entry,recorded_at:at,signal_id:id}};
}

/** Every payment and refund on a deal and their sums in each currency, whether an agent recorded it or a connected tool sent it. Empty when none is known.
 * An amount the tool did not say is null and stays out of the sum. */
export async function dealMoney(db:D1Database,dealId:string) {
  const money=await dealPayments(db,dealId);
  const read=(kind:Ledger)=>{
    const sums=new Map<string,number>(),rows=money.filter(one=>one.direction===(kind==='refund'?'returned':'in'))
      .map(one=>({source:one.source,by:one.by,reference:one.id,amount_minor:one.amount_minor,currency:one.currency,...one.bill?{bill:one.bill}:{},[ledgers[kind].field]:one.happened_at,recorded_at:one.received_at,signal_id:one.signal_id}));
    for(const row of rows)if(row.currency&&row.amount_minor!==null)sums.set(row.currency,(sums.get(row.currency)??0)+row.amount_minor);
    return {rows,sums:[...sums].map(([currency,amount_minor])=>({currency,amount_minor}))};
  };
  const paid=read('payment'),back=read('refund');
  return {...paid.rows.length?{payments:paid.rows,paid:paid.sums}:{},...back.rows.length?{refunds:back.rows,refunded:back.sums}:{}};
}
