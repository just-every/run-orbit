import type {RecordKind} from '../records/shared';
import {writeIdentity} from './record-plans';
import {canonicalField,type WorkflowRecordAction,type WorkflowRecordReference} from './record-types';

type Entry={
 workflowId:string;version:number;eventId:string;writeId:string;
 field:string;previous:unknown;current:unknown;relatedRecords:WorkflowRecordReference[];copiedFields?:string[];
};
type History={id:string;record_type:RecordKind;record_id:string;payload_json:string;definition_json:string;occurred_at:string};
export type CopiedField={kind:RecordKind;id:string;field:string;before:unknown;after:unknown;created:boolean;at:string};

// Old merges dropped the write plan. A native workflow timeline entry still
// identifies its version, event and write. Verify the exact action, even if
// several actions wrote the same field. A literal or an ambiguous source
// cannot be attributed just because it equals somebody's job title.
async function copiedFields(row:History,entry:Entry){
 if(entry.copiedFields)return entry.copiedFields;
 const root=entry.relatedRecords[0];
 const fromContact=(target='trigger')=>target==='trigger'||target==='form'?
  root.recordType==='contact':['primary_contact','associated_contacts','all_contacts'].includes(target)||target.startsWith('contacts_by_role:');
 const actions:WorkflowRecordAction[]=JSON.parse(row.definition_json).actions;
 for(const [actionIndex,action] of actions.entries()){
  const create=entry.field==='create_record';
  if(create?(action.kind!=='create_record'||(action.target??'trigger')!=='trigger')
   :(action.kind!=='copy'||canonicalField(action.field!)!==entry.field||!fromContact(action.sourceTarget)))continue;
  const target=create?root.recordId:row.record_id;
  if(await writeIdentity({...entry,actionIndex},action,row.record_type,target)!==entry.writeId)continue;
  if(!create)return [entry.field];
  const values=action.values??{};
  const fields:[string,unknown][]=[['title',values.title],...Object.entries(values.custom_fields??{}).map(([key,value]):[string,unknown]=>['custom:'+key,value])];
  return fields.filter(([,d])=>d&&typeof d==='object'&&'sourceField' in d&&fromContact((d as WorkflowRecordAction).sourceTarget)).map(([field])=>field);
 }
 return [];
}

export async function legacyCopies(db:D1Database,erased?:ReadonlySet<string>){
 const rows=await db.prepare(`SELECT t.id,t.payload_json,t.occurred_at,r.record_type,r.record_id,v.definition_json
  FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id
  JOIN workflow_versions v ON v.workflow_id=json_extract(t.payload_json,'$.workflowId')
   AND v.version=json_extract(t.payload_json,'$.version')
  WHERE t.kind='workflow.record_changed' AND t.source='workflow' AND json_extract(t.payload_json,'$.undoOf') IS NULL
   AND NOT EXISTS(SELECT 1 FROM workflow_record_writes WHERE id=json_extract(t.payload_json,'$.writeId'))
   AND EXISTS(SELECT 1 FROM json_each(t.payload_json,'$.relatedRecords') ref
    WHERE json_extract(ref.value,'$.recordType')='contact' AND json_extract(ref.value,'$.recordId') IN(
     ${erased?'SELECT value FROM json_each(?)':"SELECT retired_id FROM record_merge_claims WHERE record_type='contact'"}))
  ORDER BY t.occurred_at DESC,t.rowid DESC`).bind(...(erased?[JSON.stringify([...erased])]:[])).all<History>();
 const copies:CopiedField[]=[],remember:D1PreparedStatement[]=[];
 for(const row of rows.results){
  const entry:Entry=JSON.parse(row.payload_json);
  if(entry.relatedRecords.filter(r=>r.recordType==='contact').length!==1)continue;
  const fields=await copiedFields(row,entry);
  if(!fields.length)continue;
  if(!erased){
   // Preserve only the field names before withdrawing a version that
   // refers to a merged identity. No new copy of a private value or ID.
   if(!entry.copiedFields)remember.push(db.prepare("UPDATE timeline_entries SET payload_json=json_set(payload_json,'$.copiedFields',json(?)) WHERE id=? AND payload_json=?")
    .bind(JSON.stringify(fields),row.id,row.payload_json));
   continue;
  }
  for(const field of fields){
   const created=entry.field==='create_record';
   const values=entry.current as {title?:string;custom_fields?:Record<string,unknown>};
   const after=!created?entry.current:field==='title'?values.title:values.custom_fields?.[field.slice(7)];
   copies.push({kind:row.record_type,id:row.record_id,field,before:entry.previous,after,created,at:row.occurred_at});
  }
 }
 return {copies,remember};
}
