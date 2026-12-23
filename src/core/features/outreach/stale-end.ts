import {timeline} from '../records/shared';

/** The entries `t` that say somebody did something on a deal: not the timer, not the scoring that follows every change, and not a handover. */
export const activity = "t.source<>'timer' AND t.kind NOT IN('opportunity.evaluated','owner.changed','task.reassigned')";
/**
 * A deal is in NOW as stale because nothing happened on it. A call, visit, note or change since then takes that reason away, and the deal
 * leaves NOW with the reason on its timeline (OPP-007). A deal in NOW for any other reason stays, and so does one that only changed hands:
 * nobody spoke to the customer, and the colleague who takes it over needs to see that.
 */
const reason = 'Something happened on this deal, so it is no longer stale';
/** Why a deal is in NOW once its expected close date is behind it. It leaves NOW when that date is cleared or moved ahead. */
export const closeDatePassed = 'Expected close date passed';
const closeDateChanged = 'The expected close date was cleared or moved ahead';
/** Saving such a date takes the deal out of NOW at once. endStale does it for a date that changed any other way. */
export const closeDateSaved = (db:D1Database, actor:string, deal:Record<string,unknown>, closeAt:unknown, at:string) =>
 deal.lifecycle==='open' && deal.queue_state==='now' && deal.queue_reason===closeDatePassed && (!closeAt || String(closeAt)>at) ? [
  db.prepare("UPDATE opportunities SET queue_state='none',queue_reason=NULL,next_due_at=NULL WHERE id=?").bind(deal.id),
  ...timeline(db,actor,'opportunity',String(deal.id),'queue.moved',{previous:{state:'now',reason:closeDatePassed,dueAt:deal.next_due_at??null},current:{state:'none',reason:null,dueAt:null},reason:closeDateChanged}),
 ] : [];
export const endStale = (db:D1Database, run:string, at:string) => [
 db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
  SELECT ?||o.id,'queue.moved',?,?,'feature',NULL,'timer',json_object('opportunityId',o.id,'previous',json_object('state',o.queue_state,'reason',o.queue_reason,'dueAt',o.next_due_at),'current',json_object('state','none','reason',NULL,'dueAt',NULL),'reason',CASE o.queue_reason WHEN '${closeDatePassed}' THEN ? ELSE ? END)
  FROM opportunities o CROSS JOIN workspace_settings w LEFT JOIN pipeline_stage_rules s ON s.stage_id=o.stage_id
  WHERE o.lifecycle='open' AND o.queue_state='now' AND (o.queue_reason='${closeDatePassed}' AND (o.expected_close_at IS NULL OR o.expected_close_at>?)
   OR o.queue_reason='Opportunity became stale' AND EXISTS(SELECT 1 FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id
   WHERE r.record_type='opportunity' AND r.record_id=o.id AND ${activity}
   AND julianday(t.occurred_at)>=julianday(?)-COALESCE(s.stale_interval_days,w.stale_interval_days)))`).bind(`${run}:`,at,at,closeDateChanged,reason,at,at),
 db.prepare("INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) SELECT id,'opportunity',json_extract(payload_json,'$.opportunityId') FROM timeline_entries WHERE id>=? AND id<?")
  .bind(`${run}:`,`${run};`),
 db.prepare("UPDATE opportunities SET queue_state='none',queue_reason=NULL,updated_at=? WHERE lifecycle='open' AND queue_state='now' AND EXISTS(SELECT 1 FROM timeline_entries t WHERE t.id=?||opportunities.id)")
  .bind(at,`${run}:`),
];
