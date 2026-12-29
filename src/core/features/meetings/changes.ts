import {meetingSourceId} from '../ingestion/source-authority';
import {customerSignalSql} from '../signals/test-events';

// The ledger embeds the booking in the event ID. A connected calendar
// names the call in data.call.id. Scope both to their source and never
// group by attendee, title or start time. With no ID each event stands alone.
// ?1 is the opportunity throughout.
export const bookingChanges = (include='1') => `
  SELECT s.id,s.type,l.linked_at,l.rowid AS link_order,
    row_number() OVER (booking ORDER BY s.occurred_at DESC,s.rowid DESC) AS position,
    max(s.type='meeting.cancelled') OVER booking AS was_cancelled
  FROM signal_links l JOIN signals s ON s.id=l.signal_id
  WHERE l.record_type='opportunity' AND l.record_id=?1 AND s.type IN('meeting.booked','meeting.cancelled','meeting.rescheduled')
    AND ${customerSignalSql()} AND ${include}
  WINDOW booking AS (PARTITION BY s.source_id,CASE
    WHEN s.source_id='${meetingSourceId}' AND instr(s.source_event_id,':event:')>0
      THEN substr(s.source_event_id,1,instr(s.source_event_id,':event:'))
    WHEN json_type(s.payload_json,'$.data.call.id')='text'
      AND length(trim(json_extract(s.payload_json,'$.data.call.id'))) BETWEEN 1 AND 200
      THEN 'call:'||trim(json_extract(s.payload_json,'$.data.call.id'))
    ELSE s.id END)`;

// A booking is evaluated immediately after linking it, within the same batch.
// An older report still scores, but cannot replace a decision on a newer change.
export const supersededBookingSql = `EXISTS(
  SELECT 1 FROM (${bookingChanges()})
  WHERE type='meeting.booked' AND position>1 AND link_order=(
    SELECT max(rowid) FROM signal_links WHERE record_type='opportunity' AND record_id=?1
  )
)`;
