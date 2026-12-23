import { createId } from '../../shared/ids';
export type RecordKind = 'contact'|'company'|'opportunity';
export const tables = { contact:'contacts',company:'companies',opportunity:'opportunities' } as const;
export class RecordError extends Error { constructor(readonly status:400|403|404|409|413|429, message:string,readonly recordId?:string){super(message);} }
export function audit(db:D1Database,actor:string|null,action:string,kind:string,id:string,details:unknown={},occurredAt=new Date().toISOString(),entryId=createId()) {
 return db.prepare('INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at) VALUES(?,?,?,?,?,?,?)').bind(entryId,actor,action,kind,id,JSON.stringify(details),occurredAt);
}
export function timeline(db:D1Database,actor:string,kind:RecordKind,recordId:string,event:string,payload:unknown,occurredAt=new Date().toISOString()) {
 const id=createId(),now=new Date().toISOString();
 return [db.prepare("INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) VALUES(?,?,?,?,'operator',?,'records',?)").bind(id,event,occurredAt,now,actor,JSON.stringify(payload)),db.prepare('INSERT INTO timeline_entry_records VALUES(?,?,?)').bind(id,kind,recordId)];
}
/** An entry's payload with the customer's words as its body when it is a reply from the native reply door. They
 * are read from its signal and never copied, so they go when it is erased. For full operators' reads only. */
export const replyPayloadSql=(entry:string)=>`COALESCE((SELECT json_set(${entry}.payload_json,'$.body',json_extract(reply.payload_json,'$.data.body')) FROM signals reply WHERE reply.id=${entry}.id AND reply.source_id='sendgrid-replies'),${entry}.payload_json)`;
export function recordTimelineQuery(kind:RecordKind,id:string,event?:string,replyWords=false) {
 return {
  sql:`SELECT ${replyWords?`t.id,t.kind,t.occurred_at,t.recorded_at,t.actor_type,t.actor_id,t.source,${replyPayloadSql('t')} AS payload_json`:'t.*'},CASE WHEN t.actor_type='agent' THEN json_extract(t.payload_json,'$.preparedBy.label') ELSE o.display_name END AS actor_name,s.name AS source_name,e.type AS signal_type
   FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id
   LEFT JOIN operators o ON t.actor_type='operator' AND o.id=t.actor_id
   LEFT JOIN signal_sources s ON s.id=t.source LEFT JOIN signals e ON e.id=t.id
   WHERE r.record_type=? AND r.record_id=?${event===undefined?'':' AND t.kind=?'} ORDER BY t.occurred_at DESC,t.id ASC`,
  bindings:event===undefined?[kind,id]:[kind,id,event]
 };
}
export async function requireRecord(db:D1Database,kind:RecordKind,id:string){const row=await db.prepare(`SELECT * FROM ${tables[kind]} WHERE id=?`).bind(id).first<Record<string,any>>();if(!row)throw new RecordError(404,'Record not found.');return row;}
export function mutationJob(db:D1Database,id:string,actor:string,reason:string){return db.prepare('INSERT INTO record_mutation_jobs VALUES(?,?,?,?) ON CONFLICT(opportunity_id) DO UPDATE SET actor_id=excluded.actor_id,reason=excluded.reason,requested_at=excluded.requested_at').bind(id,actor,reason,new Date().toISOString());}
