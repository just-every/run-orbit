import {paymentReports,receipts,salesRows,type PaymentReport} from './sales-view';
import {companyTime,money,paymentTypes} from './sales-facts';
import {companyZone} from './sales-ingest';
import {paymentIdSql} from './sales-targets';

/** What each payment event says of its payment, for a person reading one event at a time: the payment's own reference in its tool, whether the event only
 * reported the same amount again, and which event replaced which when the amount was corrected. It follows the grouping that Sales counts by and
 * changes no total. A payment that an agent recorded names its reference in its own line. */
export async function paymentNotes(db:D1Database,signals:readonly {id:string;type:string|null}[]):Promise<Map<string,string>> {
 const ids=signals.flatMap(({id,type})=>type&&paymentTypes.includes(type)?[id]:[]),notes=new Map<string,string>();
 if(!ids.length)return notes;
 const rows=(await db.prepare(`${salesRows} AND (s.source_id,${paymentIdSql}) IN(SELECT s.source_id,${paymentIdSql} FROM signals s WHERE s.id IN(SELECT value FROM json_each(?2)))
  ORDER BY s.occurred_at,s.rowid`).bind(JSON.stringify(paymentTypes),JSON.stringify(ids)).all<PaymentReport>()).results;
 // An event can stand on several deals. It is still one event.
 const events=paymentReports([...new Map(rows.map(row=>[row.id,row])).values()]),zone=await companyZone(db),asked=new Set(ids);
 const event=(row:PaymentReport)=>`event ${row.source_event_id}, ${companyTime(row.occurred_at,zone)}`,amount=({payment}:PaymentReport)=>money(payment.amountMinor,payment.currency);
 for(const {history,context} of receipts(events)){
  const priced=history.filter(row=>row.payment.amountMinor!==undefined),last=priced.at(-1);
  for(const row of [...history,...context]){
   if(!asked.has(row.id))continue;
   const at=priced.indexOf(row),before=priced[at-1],after=priced.slice(at+1).find(next=>amount(next)!==amount(row)),returned=row.type==='payment.refunded';
   const said=[`${returned?'Refund of payment':row.payment.kind==='deposit'?'Deposit':'Payment'} ${row.payment.id} in ${row.source}, event ${row.source_event_id}.`];
   if(at<0)said.push(history.length>1||context.includes(row)?'It names no amount and adds no payment.':'It names no amount.');
   else if(before)said.push(amount(before)===amount(row)?`The same ${returned?'refund':'payment'} reported again (first: ${event(priced.find(one=>amount(one)===amount(row))!)}). It counts once.`
    :`It replaces ${amount(before)} (${event(before)}).`);
   if(at>=0&&after)said.push(`Replaced by ${amount(after)} (${event(after)})${last!==after&&amount(last!)!==amount(after)?`, and later by ${amount(last!)}`:''}.`);
   notes.set(row.id,said.join(' '));
  }
 }
 return notes;
}
