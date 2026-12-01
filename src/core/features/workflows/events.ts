import {createId} from '../../shared/ids';

// Require stored calendar evidence and the current deal link, independent of the incoming payload.
export const capturedMeetingLink=`EXISTS(SELECT 1 FROM signals s JOIN capture_items i ON i.signal_id=s.id AND i.source_id=s.source_id AND i.kind='event'
 JOIN signal_links l ON l.signal_id=s.id AND l.record_type='opportunity'
 JOIN timeline_entry_records r ON r.timeline_entry_id=t.id AND r.record_type=l.record_type AND r.record_id=l.record_id
 WHERE s.id=t.id AND s.type='meeting.completed' AND l.record_id=?
 AND NOT EXISTS(SELECT 1 FROM signal_links other
  WHERE other.signal_id=s.id AND other.record_type='opportunity' AND other.record_id<>l.record_id))`;

export function capturedMeetingEvent(db:D1Database,signalId:string,opportunityId:string){
 return db.prepare(`INSERT OR IGNORE INTO workflow_events(id,kind,record_type,record_id,occurred_at,evidence)
 SELECT t.id||':'||?,'activity_logged','opportunity',?,t.occurred_at,'Captured meeting completed'
 FROM timeline_entries t WHERE t.id=? AND t.kind='signal.recorded' AND ${capturedMeetingLink}
 AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('workflow_suppressed','archive_import','restore','archive_applying'))`)
 .bind(opportunityId,opportunityId,signalId,opportunityId);
}

/** Finish the event's association snapshot inside the record mutation transaction. */
export function workflowAssociationEvent(db:D1Database,id:string,at:string){
 const event="SELECT id FROM workflow_events WHERE record_type='opportunity' AND record_id=? AND occurred_at=? ORDER BY rowid DESC LIMIT 1";
 return [db.prepare("INSERT INTO workflow_events(id,kind,record_type,record_id,occurred_at,evidence,chain_json) SELECT ?,'record_changed','opportunity',?,?, 'Associated contacts changed',COALESCE((SELECT value FROM runtime_controls WHERE name='workflow_chain'),'[]') WHERE NOT EXISTS(SELECT 1 FROM workflow_events WHERE record_type='opportunity' AND record_id=? AND occurred_at=?)").bind(createId(),id,at,id,at),
 db.prepare(`UPDATE workflow_event_snapshots SET values_json=json_set(values_json,'$.contact_ids',json((SELECT json_group_array(contact_id) FROM opportunity_contacts WHERE opportunity_id=?)),'$.primary_contact_id',(SELECT contact_id FROM opportunity_contacts WHERE opportunity_id=? AND is_primary=1)) WHERE record_type='opportunity' AND record_id=? AND event_id=(${event})`).bind(id,id,id,id,at),
 db.prepare(`DELETE FROM workflow_event_snapshots WHERE record_type='contact' AND record_id NOT IN(SELECT contact_id FROM opportunity_contacts WHERE opportunity_id=?) AND event_id=(${event})`).bind(id,id,at),
 db.prepare(`INSERT OR IGNORE INTO workflow_event_snapshots SELECT (${event}),'contact',c.id,json_object('id',c.id,'name',c.name,'email',c.email,'phone',c.phone,'job_title',c.job_title,'timezone',c.timezone,'company_id',c.company_id,'contactability',c.contactability,'custom_fields_json',c.custom_fields_json,'updated_at',c.updated_at) FROM contacts c JOIN opportunity_contacts l ON l.contact_id=c.id WHERE l.opportunity_id=?`).bind(id,at,id)];
}
