import {ownerUndoHistory} from './owner-undo';
import {createId} from '../../shared/ids';
import {canonicalJson,sha256,type D1Database,type D1Sql,type TargetRow} from '../../../modules/import-kit/d1/index';
import {nativeId} from './source';
const sql=(sql:string,...params:any[]):D1Sql=>({sql,params});
export const ownerKinds=['contact-owner','company-owner'];
const recordKind=(kind:string)=>kind==='contact-owner'?'contact':'company';
/** Owners of one kind of record in a fixed number of reads, however many the import holds. */
export async function readOwnerTargets(db:D1Database,destination:string,kind:string,ids:string[]):Promise<Map<string,TargetRow>>{
 const wanted=JSON.stringify(ids),within='IN(SELECT value FROM json_each(?))';
 const [rows,markers,records]=await Promise.all([
  db.prepare(`SELECT * FROM record_ownership WHERE record_type=? AND record_id ${within}`).bind(recordKind(kind),wanted).all(),
  db.prepare(`SELECT id,revision,original_json FROM crm_import_targets WHERE kind=? AND id ${within}`).bind(kind,wanted).all(),
  db.prepare(`SELECT id,updated_at FROM ${kind==='contact-owner'?'contacts':'companies'} WHERE id ${within}`).bind(wanted).all(),
 ]);
 const markerOf=new Map(markers.results.map(marker=>[marker.id,marker])),recordOf=new Map(records.results.map(record=>[record.id,record]));
 return new Map(rows.results.map(row=>{
  const id=row.record_id,marker=markerOf.get(id),value={row,recordUpdatedAt:recordOf.get(id)?.updated_at??null,history:marker?JSON.parse(marker.original_json).history??null:null};
  return [id,{destination,targetKind:kind,targetId:id,value,revision:marker?.revision??sha256(canonicalJson(value))}];
 }));
}
export const readOwnerTarget=async(db:D1Database,destination:string,kind:string,id:string)=>(await readOwnerTargets(db,destination,kind,[id])).get(id);
export function matchesOwnerTarget(target:TargetRow|null,kind:string,id:string){
 if(!target)return sql('NOT EXISTS(SELECT 1 FROM record_ownership WHERE record_type=? AND record_id=?)',recordKind(kind),id);
 const {row}=target.value as any;
 return sql(`EXISTS(SELECT 1 FROM record_ownership WHERE record_type=? AND record_id=? AND owner_id IS ? AND revision=? AND updated_at=?) AND (SELECT updated_at FROM ${kind==='contact-owner'?'contacts':'companies'} WHERE id=?) IS ? AND (SELECT revision FROM crm_import_targets WHERE kind=? AND id=?) IS ?`,recordKind(kind),id,row.owner_id,row.revision,row.updated_at,id,(target.value as any).recordUpdatedAt,kind,id,target.revision===sha256(canonicalJson(target.value))?null:target.revision);
}
function invalidateOwnershipReviews(kind:string,id:string){return sql("UPDATE ownership_batch_items SET failure='Record changed during import' WHERE record_id=? AND batch_id IN(SELECT id FROM ownership_batches WHERE record_type=? AND state IN('reviewed','applied'))",id,recordKind(kind));}
function removeOwnerHistory(kind:string,id:string){
 const history="SELECT json_extract(original_json,'$.history.id') FROM crm_import_targets WHERE kind=? AND id=?";
 return [sql(`DELETE FROM timeline_entries WHERE id IN(${history})`,kind,id),sql(`DELETE FROM record_ownership_history WHERE id IN(${history})`,kind,id)];
}
export function writeOwnerTarget(target:TargetRow,undoActor?:string){
 const {row,history}=target.value as any,kind=recordKind(target.targetKind),statements=[invalidateOwnershipReviews(target.targetKind,target.targetId),...undoActor?ownerUndoHistory(target.targetKind,target.targetId,row.owner_id,undoActor):[]];
 statements.push(sql("INSERT INTO runtime_controls(name,value) SELECT 'crm_owner_fence',NULL WHERE ? IS NOT NULL AND NOT EXISTS(SELECT 1 FROM operators WHERE id=? AND status='active' AND EXISTS(SELECT 1 FROM access_memberships m WHERE m.operator_id=operators.id AND m.workspace_id='workspace' AND m.status='active' AND m.role='legacy_operator') AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=operators.id))",row.owner_id,row.owner_id));
 statements.push(sql('INSERT INTO record_ownership(record_type,record_id,owner_id,revision,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(record_type,record_id) DO UPDATE SET owner_id=excluded.owner_id,revision=excluded.revision,updated_at=excluded.updated_at',kind,target.targetId,row.owner_id,row.revision,row.updated_at));
 if(history){
  statements.push(sql("INSERT OR IGNORE INTO record_ownership_history(id,record_type,record_id,previous_owner_id,owner_id,actor_id,batch_id,action,revision,occurred_at) VALUES(?,?,?,?,?,?,NULL,'assigned',?,?)",history.id,kind,target.targetId,history.previous,row.owner_id,history.actor,row.revision,row.updated_at));
  statements.push(sql("INSERT OR IGNORE INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) VALUES(?,'owner.changed',?,?,'source',?,'import',?)",history.id,row.updated_at,row.updated_at,history.actor,JSON.stringify({action:row.owner_id===null?'unassigned':history.previous?'reassigned':'assigned',previous:history.previous,previousOwnerName:history.previousOwnerName,current:row.owner_id,currentOwnerName:history.ownerName,reason:'CSV import',importName:history.importName})));
  statements.push(sql('INSERT OR IGNORE INTO timeline_entry_records(timeline_entry_id,record_type,record_id) VALUES(?,?,?)',history.id,kind,target.targetId));
 }
 if(target.revision===sha256(canonicalJson(target.value)))statements.push(sql('DELETE FROM crm_import_targets WHERE kind=? AND id=?',target.targetKind,target.targetId));
 else statements.push(sql('INSERT INTO crm_import_targets(kind,id,revision,original_json) VALUES(?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET revision=excluded.revision,original_json=excluded.original_json',target.targetKind,target.targetId,target.revision,canonicalJson(target.value)));
 return statements;
}
export function removeOwnerTarget(kind:string,id:string,undoActor?:string){return [invalidateOwnershipReviews(kind,id),...undoActor?ownerUndoHistory(kind,id,null,undoActor):removeOwnerHistory(kind,id),sql('DELETE FROM record_ownership WHERE record_type=? AND record_id=?',recordKind(kind),id),sql('DELETE FROM crm_import_targets WHERE kind=? AND id=?',kind,id)];}
export interface OwnerSnapshot {row:Record<string,any>|null;recordUpdatedAt:string|null;ownerName:string|null;marker:{revision:string;original_json:string}|null}
/** Read the reviewed owner set in two bounded queries, including matched native records. */
export async function importOwnerSnapshots(db:D1Database,records:{kind:string;id:string}[]){
 const snapshots=new Map<string,OwnerSnapshot>();
 for(const kind of ['contact','company']){
  const ids=JSON.stringify([...new Set(records.filter(record=>record.kind===kind).map(record=>record.id))]);
  const rows=(await db.prepare(`SELECT n.id,n.updated_at AS record_updated_at,x.owner_id,x.revision,x.updated_at,o.display_name,t.revision AS marker_revision,t.original_json
   FROM ${kind==='contact'?'contacts':'companies'} n LEFT JOIN record_ownership x ON x.record_type=? AND x.record_id=n.id LEFT JOIN operators o ON o.id=x.owner_id LEFT JOIN crm_import_targets t ON t.kind=? AND t.id=n.id WHERE n.id IN(SELECT value FROM json_each(?))`).bind(kind,`${kind}-owner`,ids).all<any>()).results;
  for(const row of rows)snapshots.set(`${kind}:${row.id}`,{row:row.revision===null?null:{record_type:kind,record_id:row.id,owner_id:row.owner_id,revision:row.revision,updated_at:row.updated_at},recordUpdatedAt:row.record_updated_at,ownerName:row.display_name,marker:row.marker_revision?{revision:row.marker_revision,original_json:row.original_json}:null});
 }
 return snapshots;
}
/** Each mapping is an independent, reviewed Kit effect with its own before-image. */
export function plannedOwner(snapshots:Map<string,OwnerSnapshot>,namespace:string,kind:string,id:string,sourceId:string,owner:{ownerId:string|null;ownerName:string|null},actor:string,at:string,importName:string){
 const targetKind=`${kind}-owner`,snapshot=snapshots.get(`${kind}:${id}`),previous=snapshot?.row,saved=snapshot?.marker;
 if(saved){const value=JSON.parse(saved.original_json),revision=value.history?.reviewedRevision;
  // One person can be both a lead and a contact in the same old system. The row that set the owner keeps its say.
  if(value.history?.namespace===namespace&&value.history.sourceId!==undefined&&value.history.sourceId!==sourceId)return [];
  if(value.history?.namespace===namespace||value.history?.id===nativeId(namespace,'owner-history',`${kind}:${sourceId}`))return [{targetKind,targetId:id,...revision?{expectedRevision:revision}:{},value}];}
 if((previous?.owner_id??null)===owner.ownerId)return [];
 const value=previous?{row:previous,recordUpdatedAt:snapshot!.recordUpdatedAt,history:saved?JSON.parse(saved.original_json).history??null:null}:null,revision=value?(saved?.revision??sha256(canonicalJson(value))):null;
 return [{targetKind,targetId:id,...revision?{expectedRevision:revision}:{},value:{recordUpdatedAt:snapshot?.recordUpdatedAt??at,row:{record_type:kind,record_id:id,owner_id:owner.ownerId,revision:(previous?.revision??0)+1,updated_at:at},history:{namespace,sourceId,reviewedRevision:revision,id:createId(),previous:previous?.owner_id??null,previousOwnerName:snapshot?.ownerName??null,ownerName:owner.ownerName,actor,importName}}}];
}
