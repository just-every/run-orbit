import {sql,type NativeValue} from './targets';
import type {D1Database,D1Sql,TargetRow} from '../../../modules/import-kit/d1/index';

const moved="t.source='timer'";
/** The queue fields and the time are all that the timer writes on a deal, both when it puts one in NOW and when it takes a stale one out again
 * (outreach/timing-repository.ts, outreach/stale-end.ts). */
const written=['queue_state','queue_reason','next_due_at','updated_at'] as const;
/** The timer's entries and the notice that comes with each are no edit and must not hold a record back from undo. */
export const timerEntries=`SELECT t.id FROM timeline_entries t WHERE ${moved}`;
export const timerNotices=`SELECT n.id FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id AND r.record_type='opportunity' JOIN notifications n ON n.kind='opportunity.now' AND n.opportunity_id=r.record_id AND n.created_at=t.recorded_at WHERE ${moved}`;
export const removeTimerTraces=(deal:string):D1Sql[]=>[
 sql(`DELETE FROM notifications WHERE id IN(${timerNotices} AND r.record_id=?)`,deal),
 sql(`DELETE FROM timeline_entries WHERE id IN(SELECT t.id FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id WHERE ${moved} AND r.record_type='opportunity' AND r.record_id=?)`,deal),
];

/** Imported deals whose last change was the timer's, with those fields as the import wrote them.
 * The timer stamps the deal and its own entry with one time, so equal times prove who wrote last. */
export async function beforeTimer(db:D1Database,values:Map<string,TargetRow>){
 const deals=[...values.values()].filter(target=>target.targetKind==='deal');
 const rows=(await db.prepare(`SELECT x.id,x.original_json FROM crm_import_targets x JOIN opportunities o ON o.id=x.id WHERE x.kind='deal' AND x.id IN(SELECT value FROM json_each(?))
  AND EXISTS(SELECT 1 FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id WHERE ${moved} AND r.record_type='opportunity' AND r.record_id=o.id AND t.recorded_at=o.updated_at)`)
  .bind(JSON.stringify(deals.map(deal=>deal.targetId))).all<{id:string;original_json:string}>()).results;
 const originals=new Map(rows.map(row=>[row.id,(JSON.parse(row.original_json) as NativeValue).row]));
 return new Map(deals.flatMap(deal=>{
  const original=originals.get(deal.targetId);if(!original)return [];
  const value=deal.value as unknown as NativeValue;
  return [[`deal:${deal.targetId}`,{...deal,value:{...value,row:{...value.row,...Object.fromEntries(written.map(field=>[field,original[field]]))}}} as unknown as TargetRow]];
 }));
}
