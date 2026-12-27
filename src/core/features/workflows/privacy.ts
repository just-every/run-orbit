import {legacyCopies,type CopiedField} from './legacy-copies';
import type {WorkflowRecordPlan} from './record-types';
import {mailboxPattern} from '../imports/review-erasure';
import {tables} from '../records/shared';
import {eraseContactPlans,withdrawContactVersions} from './contact-references';
/** Erasure withdraws private plans and cached previews before their source links disappear. */
export async function workflowContactErasure(db:D1Database,survivor:string,contacts:ReadonlySet<string>,identities:string[]){
 const ids=JSON.stringify([...contacts]);
 // Withdraw reviews and record cursors. Retain the journal boundary and
 // the authority restriction so erasure can never promote a rule to native.
 const statements:D1PreparedStatement[]=[db.prepare(`UPDATE workflow_versions SET preview_id=NULL,
  preview_json=CASE WHEN status='active' AND json_type(preview_json,'$.activatedThrough')='integer'
   THEN json_remove(preview_json,'$.review','$.scheduleAfter')
   WHEN json_extract(preview_json,'$.delegation') IS NOT NULL
   THEN json_object('delegation',json_extract(preview_json,'$.delegation')) END`)];
 statements.push(...await eraseWorkflowCopies(db,contacts,identities),
  ...withdrawContactVersions(db,ids,identities),...eraseContactPlans(db,survivor,ids,identities));
 return statements;
}
// Only reverse a retained copy while the target still holds that write.
// Removing the private snapshot is necessary even after an independent edit.
function clearCopy(db:D1Database,copy:CopiedField){
 const {kind,id,field,created,after,before,at}=copy;
 if(!Object.hasOwn(tables,kind)||field==='contactability'||after==null)return [];
 const custom=field.startsWith('custom:');
 if(!custom&&!['name','email','phone','job_title','timezone','primary_domain','title'].includes(field))return [];
 const path='$.'+JSON.stringify(custom?field.slice(7):field);
 const value=JSON.stringify(after),previous=JSON.stringify(before??null);
 // A no-op write never made the existing value a derivative.
 if(!created&&value===previous)return [];
 const stored=custom?"json_extract(json_extract(s.values_json,'$.custom_fields_json'),?)":"json_extract(s.values_json,?)";
 const current=custom?'json_extract(custom_fields_json,?)':field;
 const restore=custom?created?'json_remove(custom_fields_json,?)':'json_set(custom_fields_json,?,json(?))':"json_extract(?,'$')";
 const args=custom?created?[path]:[path,previous]:[created?JSON.stringify('Erased source'):previous];
 const updated="json_extract(s.values_json,'$.updated_at')";
 const snapshots=`FROM workflow_event_snapshots s WHERE s.record_type=? AND s.record_id=? AND ${updated}`;
 // If someone edited this field away and back, even identical text from
 // the later edit is independent. Stop at the first different value.
 const changed=`SELECT min(${updated}) ${snapshots}>? AND ${stored} IS NOT json_extract(?,'$')`;
 const held=`WITH edit(at) AS (${changed})
   SELECT event_id ${snapshots}>=? AND ${stored} IS json_extract(?,'$')
   AND NOT EXISTS(SELECT 1 FROM edit WHERE at<=${updated})`;
 const evidence=[kind,id,at,path,value];
 return [
  db.prepare(`UPDATE ${tables[kind]} SET ${custom?'custom_fields_json':field}=${restore},updated_at=?
   WHERE id=? AND ${current} IS json_extract(?,'$') AND (${changed}) IS NULL`)
    .bind(...args,new Date().toISOString(),id,...(custom?[path]:[]),value,...evidence),
  // Remove the trigger when the copy was on the triggering record. If
  // it was merely associated, keep the peer's event and other snapshots.
  db.prepare(`DELETE FROM workflow_events WHERE record_type=? AND record_id=? AND id IN(${held})`)
    .bind(kind,id,...evidence,...evidence),
  db.prepare(`DELETE FROM workflow_event_snapshots WHERE record_type=? AND record_id=? AND event_id IN(${held})`)
    .bind(kind,id,...evidence,...evidence)
 ];
}

export async function eraseWorkflowCopies(db:D1Database,contacts:ReadonlySet<string>,identities:string[]){
 const {copies}=await legacyCopies(db,contacts);
 const identity=mailboxPattern(identities);
 const mentions=(value:unknown)=>{if(!identity)return false;identity.lastIndex=0;return identity.test(JSON.stringify(value));};
 const derived=await db.prepare(`SELECT plan_json,occurred_at FROM workflow_record_writes
  WHERE EXISTS(SELECT 1 FROM json_each(plan_json,'$.relatedRecords')
   WHERE json_extract(value,'$.recordType')='contact' AND json_extract(value,'$.recordId') IN(SELECT value FROM json_each(?)))
  ORDER BY occurred_at DESC,rowid DESC`).bind(JSON.stringify([...contacts])).all<{plan_json:string;occurred_at:string}>();
 for(const row of derived.results){
  const p=JSON.parse(row.plan_json) as WorkflowRecordPlan;
  if(p.recordType==='contact'&&contacts.has(p.recordId))continue;
  const copied=(field:string,descriptor:unknown)=>{
   if(!descriptor||typeof descriptor!=='object'||!('sourceField' in descriptor))return false;
   if(p.sources)return p.sources[field]?.some(r=>r.recordType==='contact'&&contacts.has(r.recordId));
   const source=(descriptor as {sourceTarget?:string}).sourceTarget??'trigger',root=p.relatedRecords?.[0];
   return source==='form'||source==='trigger'&&root?.recordType==='contact'||['primary_contact','associated_contacts','all_contacts'].includes(source)||source.startsWith('contacts_by_role:');
  };
  const add=(field:string,after:unknown)=>copies.push({kind:p.recordType,id:p.recordId,field,after,before:p.before,created:p.field==='create_record',at:row.occurred_at});
  if(p.field==='create_record'){
   const values=p.createdValues,custom=values?.custom_fields as Record<string,unknown>|undefined;
   if(copied('title',p.action.values?.title)||mentions(values?.title))add('title',values?.title);
   for(const [key,d]of Object.entries(p.action.values?.custom_fields??{})){
    const field='custom:'+key;
    if(copied(field,d)||mentions(custom?.[key]))add(field,custom?.[key]);
   }
  }else if((p.action.kind==='copy'&&copied(p.field,p.action))||mentions(p.after))add(p.field,p.after);
 }
 if(!copies.length)return [];
 // The privacy correction must never become an event for another workflow.
 return [db.prepare("INSERT INTO runtime_controls(name,value) VALUES('workflow_suppressed','erasure')"),
  ...copies.sort((a,b)=>b.at.localeCompare(a.at)).flatMap(copy=>clearCopy(db,copy)),
  db.prepare("DELETE FROM runtime_controls WHERE name='workflow_suppressed'")];
}
export function workflowOperatorErasure(db:D1Database,id:string){return [db.prepare("DELETE FROM notifications WHERE event_key IN(SELECT 'workflow-owner:'||id FROM workflow_record_writes WHERE field='owner_id' AND (before_json=? OR after_json=?))").bind(JSON.stringify(id),JSON.stringify(id)),db.prepare("UPDATE workflow_versions SET status='paused',preview_id=NULL,preview_json=NULL WHERE activated_by=?").bind(id),db.prepare('DELETE FROM workflow_runs WHERE owner_id=?').bind(id),db.prepare('DELETE FROM workflow_record_writes WHERE actor_id=?').bind(id)];}
