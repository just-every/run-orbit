import {createId} from '../../shared/ids';
import {nativeMailDatabase,recordMailDatabase} from './record-mail-storage';
import {staleDraftReason} from './stop-reason';

/** Stop evidence is committed even if no follow-up was queued at the time. */
export function prospectFollowUpOpen(contact:string,sourceReceivedAt:string){
 return `NOT EXISTS(SELECT 1 FROM prospect_follow_up_stops stop
  WHERE stop.contact_id=${contact} AND stop.stopped_at>=${sourceReceivedAt})`;
}

/** The caller supplies the exact recipient selection from its authorized stop. */
export function stopContactFollowUps(db:D1Database,recipients:string,bindings:unknown[],at:string,reason:string){
 const native=nativeMailDatabase(db),record=recordMailDatabase(native),stopId=createId();
 const retryAt=new Date(Date.parse(at)+300000).toISOString(),draftReason=staleDraftReason(reason);
 return [native,record].flatMap(store=>{
  // A provider request already in flight can still produce an acceptance receipt.
  // Move it out of queued before contact and obligation triggers cancel queued work.
  const stopped=`FROM outbound_messages m WHERE m.settlement_id=? AND m.scheduled_at IS NOT NULL AND m.contact_id IN(${recipients})`;
  const cancelled=`${stopped} AND m.state='cancelled'`;
  return [
   store.prepare(`UPDATE outbound_messages SET state='delivery-unknown',failure='Follow-up stopped while provider acceptance was unresolved',next_attempt_at=?,updated_at=?,settlement_id=?
    WHERE state='queued' AND mailbox_submission_claimed=1 AND contact_id IN(${recipients})`).bind(retryAt,at,stopId,...bindings),
   store.prepare(`UPDATE outbound_messages SET state='cancelled',failure=?,updated_at=?,settlement_id=?
    WHERE state IN('draft','scheduled','queued') AND contact_id IN(${recipients})`).bind(reason,at,stopId,...bindings),
   store.prepare(`UPDATE drafts SET is_stale=1,stale_reason=?,updated_at=? WHERE (is_stale=0 OR stale_reason IS NOT ?) AND recipient_contact_id IN(${recipients})
    AND NOT EXISTS(SELECT 1 FROM outbound_messages m WHERE m.draft_id=drafts.id AND m.revision=drafts.revision AND m.state IN('accepted','delivered','bounced'))`).bind(draftReason,at,draftReason,...bindings),
   store.prepare(`UPDATE opportunities SET queue_state='now',queue_reason=CASE
    WHEN id IN(SELECT m.opportunity_id ${cancelled}) THEN ? ELSE ? END,next_due_at=NULL,updated_at=?
    WHERE lifecycle='open' AND id IN(SELECT m.opportunity_id ${stopped})`).bind(stopId,...bindings,reason,draftReason,at,stopId,...bindings),
   // The native schedule trigger may already have written these for a scheduled row.
   // A claimed schedule and a record-mail schedule use the same cancellation identity.
   store.prepare(`INSERT OR IGNORE INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
    SELECT 'schedule-stop:'||m.id||':cancelled','message.schedule_stopped',?,?,'feature',NULL,'outreach',json_object('messageId',m.id,'state',m.state,'reason',m.failure)
    ${cancelled} AND m.opportunity_id IN(SELECT id FROM opportunities WHERE lifecycle='open')`).bind(at,at,stopId,...bindings),
   store.prepare(`INSERT OR IGNORE INTO timeline_entry_records(timeline_entry_id,record_type,record_id)
    SELECT 'schedule-stop:'||m.id||':cancelled','opportunity',m.opportunity_id ${cancelled}
    AND m.opportunity_id IN(SELECT id FROM opportunities WHERE lifecycle='open')`).bind(stopId,...bindings),
   store.prepare(`INSERT OR IGNORE INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at)
    SELECT 'schedule-stop:'||m.id||':cancelled',NULL,'outreach.schedule_stopped','outbound_message',m.id,json_object('feature','outreach','state',m.state),?
    ${cancelled} AND m.opportunity_id IN(SELECT id FROM opportunities WHERE lifecycle='open')`).bind(at,stopId,...bindings),
  ];
 }).concat(
  native.prepare(`INSERT INTO prospect_follow_up_stops(contact_id,stopped_at)
   SELECT id,? FROM contacts WHERE id IN(${recipients})
   ON CONFLICT(contact_id) DO UPDATE SET stopped_at=max(stopped_at,excluded.stopped_at)`).bind(at,...bindings),
  record.prepare(`UPDATE record_mail_obligations SET closed_at=?,closed_reason=?
   WHERE closed_at IS NULL AND contact_id IN(${recipients})`).bind(at,reason,...bindings),
  native.prepare(`UPDATE handoff_tasks SET status='cancelled',revision=lower(hex(randomblob(16))),updated_at=?
   WHERE status='open' AND id IN(SELECT handoff_id FROM prospect_reserved_acts WHERE contact_id IN(${recipients}))`)
   .bind(at,...bindings),
 );
}

export function stopExactContactFollowUps(db:D1Database,id:string,at:string,reason:string){
 return stopContactFollowUps(db,'SELECT ?',[id],at,reason);
}

export function stopLinkedContactFollowUps(db:D1Database,ids:string[],at:string,reason:string){
 return ids.length?stopContactFollowUps(db,'SELECT value FROM json_each(?)',[JSON.stringify(ids)],at,reason):[];
}
