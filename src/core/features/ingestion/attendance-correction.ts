import {evaluationStatements} from '../workbench/evaluation-repository';
import {IngestionError,type SignalEvent} from './contracts';

const marks = ['meeting.completed','meeting.no_show'];
const corrections = [...marks,'meeting.rescheduled','meeting.cancelled'];
const label = (type:string) => type==='meeting.no_show' ? 'Meeting no-show' : type.replaceAll('.',' ').replace(/^./,letter=>letter.toUpperCase());

/** The deal comes to NOW unless something more pressing is there. */
export const attentionStatements = (db:D1Database, opportunityId:string, at:string, reason:string) => db.prepare(`UPDATE opportunities SET queue_state='now',
  queue_reason=CASE WHEN queue_state='now' AND queue_reason IN('Customer reply','Delivery problem') THEN queue_reason ELSE ? END,
  next_due_at=NULL,updated_at=? WHERE id=? AND lifecycle='open'`).bind(reason,at,opportunityId);
/** A missed meeting needs a new time. */
export const noShowStatements = (db:D1Database, opportunityId:string, at:string) => attentionStatements(db,opportunityId,at,'Meeting no-show');

/** Takes back the attendance mark `corrects` names. The earlier signal keeps its id, source event id and
 * original payload; its type gains `.withdrawn`, so no score, promise or meeting count rests on it, and
 * every deal it was linked to is evaluated again. */
export async function attendanceCorrection(db:D1Database, source:string, event:SignalEvent, at:string) {
  if (!corrections.includes(event.type)) throw new IngestionError(400,`corrects takes back an attendance mark. Send it with ${corrections.join(', ')}.`);
  const earlier = await db.prepare('SELECT id,type FROM signals WHERE source_id=? AND source_event_id=?').bind(source,event.corrects).first<{id:string;type:string}>();
  if (!earlier) throw new IngestionError(409,'No event from this source has the eventId in corrects. Send that event first.');
  if (!marks.includes(earlier.type)) throw new IngestionError(409,`The event in corrects is ${earlier.type}, which holds no attendance mark to take back.`);
  const deals = (await db.prepare("SELECT record_id AS id FROM signal_links WHERE signal_id=? AND record_type='opportunity'").bind(earlier.id).all<{id:string}>()).results;
  return [
    // Two corrections of one mark cannot both take it back.
    db.prepare("INSERT INTO runtime_controls(name,value) SELECT 'attendance_correction',NULL WHERE NOT EXISTS(SELECT 1 FROM signals WHERE id=? AND type=?)").bind(earlier.id,earlier.type),
    db.prepare('UPDATE signals SET type=? WHERE id=?').bind(`${earlier.type}.withdrawn`,earlier.id),
    db.prepare("UPDATE timeline_entries SET payload_json=json_set(payload_json,'$.text',?) WHERE kind='signal.recorded' AND json_extract(payload_json,'$.signalId')=?")
      .bind(`${label(earlier.type)}: withdrawn by a later correction from the same source.`,earlier.id),
    ...deals.flatMap(deal=>[
      ...evaluationStatements(db,deal.id,source,'Attendance mark withdrawn',new Date(at)),
      db.prepare("UPDATE opportunities SET queue_reason=?,updated_at=? WHERE id=? AND lifecycle='open' AND queue_state='now' AND queue_reason=?")
        .bind(label(event.type),at,deal.id,label(earlier.type)),
    ]),
  ];
}
