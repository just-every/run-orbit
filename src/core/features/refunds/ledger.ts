import {z} from 'zod';
import {ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {payloadHash} from '../../platform/source-security';
import {createId} from '../../shared/ids';
import {AgentAccess,agentDatabase} from '../agent-door/native-access';
import {IngestionRepository} from '../ingestion/repository';
import {refundSourceId} from '../ingestion/source-authority';

const text=(max:number)=>z.string().trim().min(1).max(max);
export const refundInput=z.strictObject({
  opportunity_id:text(200).describe('The deal the money was paid for.'),
  source:text(100).describe('The payment tool’s name. Use the same name every time.'),
  reference:text(200).describe('The refund’s own id in that tool. A second refund on the same deal has another id.'),
  amount_minor:z.number().int().min(1).max(100_000_000_000).describe('What was given back, in the currency’s smallest unit, such as cents.'),
  currency:z.string().regex(/^[A-Z]{3}$/),
  refunded_at:z.iso.datetime({offset:true}).describe('When that tool says the refund was made.'),
});
type Refund=Omit<z.infer<typeof refundInput>,'opportunity_id'>;
interface Row {id:string;received_at:string;payload_json:string;opportunity_id:string|null}

const select=`SELECT s.id,s.received_at,s.payload_json,l.record_id AS opportunity_id FROM signals s
  LEFT JOIN signal_links l ON l.signal_id=s.id AND l.record_type='opportunity' WHERE s.source_id='${refundSourceId}'`;
const facts=(row:Row)=>({...JSON.parse(row.payload_json).refund as Refund,recorded_at:row.received_at,signal_id:row.id});

/** Refunds a payment tool reported for a deal, kept as amounts beside the deal's value and outcome. */
export async function recordRefund(bindings:PlatformBindings,ctx:ToolContext,raw:unknown) {
  const parsed=refundInput.safeParse(Object.fromEntries(Object.entries(raw as object).filter(([key])=>key in refundInput.shape)));
  if(!parsed.success)throw new ToolRefusal('invalid_arguments',parsed.error.issues[0]!.message,{field:parsed.error.issues[0]!.path.join('.')});
  const {opportunity_id:dealId,...given}=parsed.data,db=bindings.DB,at=new Date(ctx.now()).toISOString();
  const refund={...given,refunded_at:new Date(given.refunded_at).toISOString()};
  if(refund.refunded_at>at)throw new ToolRefusal('invalid_arguments','refunded_at is in the future. Nothing was saved.',{field:'refunded_at',next:'Record the refund once the payment tool says it was made.'});
  const eventId='refund:'+(await payloadHash(`${refund.source.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')}|${refund.reference}`)).slice(0,40);
  const prior=async()=>{
    const row=await db.prepare(`${select} AND s.source_event_id=?`).bind(eventId).first<Row>();
    if(!row)return null;
    const before=facts(row);
    if(row.opportunity_id!==dealId||before.amount_minor!==refund.amount_minor||before.currency!==refund.currency)
      throw new ToolRefusal('invalid_arguments',`This refund is already recorded as ${before.amount_minor} ${before.currency} on deal ${row.opportunity_id}. The saved record was kept.`,{field:'reference',
        next:'Read the refund again in the payment tool. A second refund has its own reference. If the saved record is wrong, tell the person you work for.'});
    return {recorded:false,refund:before};
  };
  const known=await prior();
  if(known)return known;
  const access=new AgentAccess(bindings,ctx),actor=await access.fullOperator(),guarded=agentDatabase(db,access,actor,ctx),id=createId(Date.parse(at));
  const format=new Intl.NumberFormat('en-US',{style:'currency',currency:refund.currency});
  const subject=`Refund: ${format.format(refund.amount_minor/10**(format.resolvedOptions().maximumFractionDigits??2))} · ${refund.source} ${refund.reference}`;
  const type=`${refundSourceId}:recorded`,basis='Deal named by the agent',payload=JSON.stringify({refund});
  try {
    await guarded.batch([
      guarded.prepare("INSERT OR IGNORE INTO signal_sources(id,name,type,enabled,created_at,updated_at) VALUES(?,'Refunds','refund_record',1,?,?)").bind(refundSourceId,at,at),
      // The agent reports what it read in the payment tool; Orbit did not observe it.
      guarded.prepare('INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,payload_hash,confidence,linking_basis,created_at,payload_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(id,refundSourceId,eventId,type,subject,refund.refunded_at,at,await payloadHash(payload),'inferred',basis,at,payload),
      guarded.prepare('UPDATE signal_sources SET last_accepted_at=? WHERE id=?').bind(at,refundSourceId),
      ...await new IngestionRepository(guarded).linkStatements(id,{eventId,type,subject,occurredAt:refund.refunded_at,record:{type:'opportunity',id:dealId}},
        [{type:'opportunity',id:dealId,basis}],ctx.person.id,at,'operator',refund.source),
    ]);
  } catch(error) {
    // Another call saved the same refund first.
    const first=await prior();
    if(first)return first;
    throw error;
  }
  return {recorded:true,refund:{...refund,recorded_at:at,signal_id:id}};
}

/** Every refund on a deal and their sum in each currency. Empty when none is recorded. */
export async function dealRefunds(db:D1Database,dealId:string) {
  const refunds=(await db.prepare(`${select} AND l.record_id=? ORDER BY s.occurred_at,s.id`).bind(dealId).all<Row>()).results.map(facts);
  if(!refunds.length)return {};
  const sums=new Map<string,number>();
  for(const refund of refunds)sums.set(refund.currency,(sums.get(refund.currency)??0)+refund.amount_minor);
  return {refunds,refunded:[...sums].map(([currency,amount_minor])=>({currency,amount_minor}))};
}
