import {canonicalJson,type D1Sql} from '../../../modules/import-kit/d1/index';
type DealRow=Record<string,unknown>&{id:string;updated_at:string};
/** What the minute timer sets on a deal by itself, when its close date passes or nothing happens on it. */
const marks=['queue_state','queue_reason','next_due_at','updated_at'];
const own=(row:DealRow)=>canonicalJson(Object.fromEntries(Object.entries(row).filter(([field])=>!marks.includes(field))) as never);
/**
 * Undo keeps a deal somebody edited, with the people and companies on it. The timer is nobody: when its mark is the only change since the
 * import, the mark, its timeline entry and its notice go before the deal is compared.
 */
export async function takeBackTimerMarks(db:D1Database,jobId:string,authority:D1Sql){
 const rows=(await db.prepare(`SELECT o.*,t.original_json AS imported FROM ik_provenance p JOIN crm_import_targets t ON t.kind='deal' AND t.id=p.target_id JOIN opportunities o ON o.id=p.target_id
  WHERE p.job_id=? AND p.target_kind='deal' AND p.reversed=0 AND EXISTS(SELECT 1 FROM timeline_entries e JOIN timeline_entry_records r ON r.timeline_entry_id=e.id
   WHERE r.record_type='opportunity' AND r.record_id=o.id AND e.source='timer' AND e.occurred_at=o.updated_at)`).bind(jobId).all<DealRow&{imported:string}>()).results;
 const marked=rows.flatMap(({imported,...now})=>{
  const row=(JSON.parse(imported) as {row:DealRow}).row;
  return own(now as DealRow)===own(row) ? [{id:row.id,seen:now.updated_at,queue_state:row.queue_state,queue_reason:row.queue_reason,next_due_at:row.next_due_at,updated_at:row.updated_at}] : [];
 });
 if(!marked.length)return;
 const list=JSON.stringify(marked);
 await db.batch([
  db.prepare(`DELETE FROM notifications WHERE kind='opportunity.now' AND opportunity_id IN(SELECT o.id FROM json_each(?) m JOIN opportunities o ON o.id=json_extract(m.value,'$.id') AND o.updated_at=json_extract(m.value,'$.seen'))
   AND ${authority.sql}`).bind(list,...authority.params!),
  db.prepare(`DELETE FROM timeline_entries WHERE source='timer' AND id IN(SELECT r.timeline_entry_id FROM json_each(?) m JOIN opportunities o ON o.id=json_extract(m.value,'$.id') AND o.updated_at=json_extract(m.value,'$.seen')
   JOIN timeline_entry_records r ON r.record_type='opportunity' AND r.record_id=o.id) AND ${authority.sql}`).bind(list,...authority.params!),
  db.prepare(`UPDATE opportunities SET (${marks.join(',')})=(SELECT ${marks.map(field=>`json_extract(m.value,'$.${field}')`).join(',')} FROM json_each(?) m WHERE json_extract(m.value,'$.id')=opportunities.id)
   WHERE EXISTS(SELECT 1 FROM json_each(?) m WHERE json_extract(m.value,'$.id')=opportunities.id AND json_extract(m.value,'$.seen')=opportunities.updated_at) AND ${authority.sql}`).bind(list,list,...authority.params!),
 ]);
}
