import {currentCancellationSql} from '../ingestion/attendance-correction';
import {bookingChanges} from './changes';

const bookingAttention = `WITH changes AS (${bookingChanges(currentCancellationSql)}), attention AS (
  SELECT id,CASE type WHEN 'meeting.cancelled' THEN 'Meeting cancelled'
    WHEN 'meeting.booked' THEN 'Meeting booked' ELSE 'Meeting rescheduled' END AS reason
  FROM changes WHERE position=1 AND was_cancelled AND id NOT IN (
    SELECT e.value FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id
      JOIN json_each(t.payload_json,'$.evidence') e
    WHERE r.record_type='opportunity' AND r.record_id=?1 AND t.source='orbit-handoff'
      AND json_extract(t.payload_json,'$.movedToNext')=1 AND e.type='text'
  )
  ORDER BY type='meeting.cancelled' DESC,linked_at DESC,link_order DESC LIMIT 1
)`;

// Across bookings an outstanding cancellation takes priority. A late report
// of the original booking cannot displace its current change on a handoff.
export const currentBookingChangeSql = `(s.type NOT IN('meeting.booked','meeting.cancelled','meeting.rescheduled') OR s.id IN (
  ${bookingAttention}
  SELECT id FROM attention UNION ALL
  SELECT id FROM changes WHERE type='meeting.booked' AND NOT was_cancelled
))`;

/** A late booking may raise the score. Keep NOW about the current change and
 * never replace a reply, delivery problem, planned next step or closed deal. */
export const reconcileBookingQueue = (db:D1Database,deal:string,signal:string,at:string) =>
  db.prepare(`${bookingAttention}
    UPDATE opportunities SET queue_reason=attention.reason,updated_at=?3 FROM attention
    WHERE opportunities.id=?1 AND lifecycle='open' AND queue_state='now'
      AND queue_reason IN('Meeting booked','Meeting cancelled','Meeting rescheduled') AND queue_reason<>attention.reason
      AND EXISTS(SELECT 1 FROM changes WHERE id=?2 AND was_cancelled)`).bind(deal,signal,at);
