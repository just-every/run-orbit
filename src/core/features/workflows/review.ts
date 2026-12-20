import {payloadHash} from '../../platform/source-security';
import {createId} from '../../shared/ids';
import {clearGuards,guard,refused} from '../identity/store';
import {WorkflowError,type Version} from './contracts';
import {validateDefinition} from './planning';
import {previewVersion,type Scan} from './preview';
import {authorityFence,currentVersion,owner,versionFence,workflowAudit} from './repository';

// All three record tables increment their typed-field epochs on every insert,
// edit and delete. Native ownership and field edits increment their revisions.
// Check the same inputs inside the commit batch, without copying the sales book
// into the Worker or accepting a page assembled across different revisions.
const inputs=`json_array(
 (SELECT json_group_array(json_array(kind,epoch)) FROM (SELECT * FROM identity_custom_field_epochs ORDER BY kind)),
 (SELECT revision FROM forecast_source_clock WHERE id=1),
 (SELECT timezone FROM workspace_settings WHERE id='workspace'),
 (SELECT json_array(count(*),sum(revision)) FROM record_custom_fields),
 (SELECT json_array(count(*),sum(revision)) FROM record_ownership),
 (SELECT json_group_array(json_array(record_type,field,needs_approval)) FROM (SELECT * FROM workflow_field_policies ORDER BY record_type,field)),
 (SELECT json_group_array(json_array(id,updated_at,status,setup_owner)) FROM (SELECT id,updated_at,status,setup_owner FROM operators ORDER BY id)),
 (SELECT recorded_from FROM workflow_journal_metadata WHERE id=1),
 (SELECT max(rowid) FROM workflow_events),
 (SELECT count(*) FROM workflow_events),
 (SELECT count(*) FROM workflow_event_snapshots)
)`;

interface Review {
 actor:string;authority:number;definition:string;state:string;activityAudit:number|null;
 complete:boolean;errors:boolean;continuation?:string;scan?:Scan;
}
function changed(){
 return new WorkflowError(409,'Records, evidence, fields or authority changed. Preview again.');
}
function savedReview(v:Version):Review|undefined{
 return JSON.parse(v.preview_json??'{}').review;
}
async function commit(db:D1Database,v:Version,review:Review,statements:D1PreparedStatement[]){
 try{
  await db.batch([
   authorityFence(db,review.actor,review.authority),versionFence(db,v.workflow_id,v.version),
   guard(db,{sql:`${inputs}=? AND EXISTS(SELECT 1 FROM workflow_versions WHERE workflow_id=? AND version=?
    AND definition_json=? AND status=? AND preview_id IS ? AND json_extract(preview_json,'$.review.continuation') IS ?)`,
    args:[review.state,v.workflow_id,v.version,v.definition_json,v.status,v.preview_id,savedReview(v)?.continuation??null]}),
   // Native activity edits, visibility changes and removals leave the
   // journal intact. Check only audit rows appended since the scan began.
   ...(review.activityAudit===null?[]:[guard(db,{sql:`NOT EXISTS(SELECT 1 FROM audit_entries
    WHERE rowid>? AND action IN('entry.visibility','manual.updated','manual.deleted'))`,args:[review.activityAudit]})]),
   ...statements,clearGuards(db)
  ]);
 }catch(error){
  if(refused(error))throw changed();
  throw error;
 }
}

export async function reviewVersion(db:D1Database,actor:string,id:string,at:string,continuation?:string){
 const {version:authority}=await owner(db,actor),v=await currentVersion(db,id);
 const definition=await payloadHash(v.definition_json);
 const prior=continuation?savedReview(v):undefined;
 if(continuation&&(!prior?.scan||prior.continuation!==continuation||prior.actor!==actor||
    prior.authority!==authority||prior.definition!==definition))throw changed();
 const d=JSON.parse(v.definition_json);
 const {state,audit}=(await db.prepare(`SELECT ${inputs} AS state,COALESCE((SELECT max(rowid) FROM audit_entries),0) AS audit`)
  .first<{state:string;audit:number}>())!;
 const activityAudit=d.trigger.kind==='activity_logged'?prior?.activityAudit??audit:null;
 if(prior&&state!==prior.state)throw changed();
 await validateDefinition(db,actor,d);
 const {scan,result}=await previewVersion(db,{...v,activated_by:actor},at,prior?.scan);
 const previewId=result?createId():null;
 const review:Review={actor,authority,definition,state,activityAudit,complete:!!result,
  errors:!!result&&[...result.records,...result.historical].some(row=>row.errors.length>0),
  ...(scan?{continuation:createId(),scan}:{})};
 const json=JSON.stringify(review);
 // Leave room for the definition and D1's request encoding and row limit.
 if(new TextEncoder().encode(json).length>750000)throw new WorkflowError(400,'Narrow this workflow. Its review is too large to save safely.');
 await commit(db,v,review,[db.prepare(`UPDATE workflow_versions SET preview_id=?,
  preview_json=json_set(json_object('scheduleAfter',json_extract(preview_json,'$.scheduleAfter'),
   'activatedThrough',json_extract(preview_json,'$.activatedThrough')),'$.review',json(?))
  WHERE workflow_id=? AND version=?`).bind(previewId,json,id,v.version)]);
 return result?{version:v.version,complete:true,previewId,...result}
  :{version:v.version,complete:false,continuation:review.continuation,asOf:scan!.asOf};
}

export async function activateVersion(db:D1Database,actor:string,id:string,previewId:string,at:string){
 const {version:authority}=await owner(db,actor),v=await currentVersion(db,id);
 const review=savedReview(v);
 if(previewId!==v.preview_id||!review?.complete||review.scan||review.continuation)
  throw new WorkflowError(409,'Preview this version completely before activation.');
 if(review.actor!==actor||review.authority!==authority||review.definition!==await payloadHash(v.definition_json))throw changed();
 if(review.errors)throw new WorkflowError(409,'Resolve the preview errors before activation.');
 await commit(db,v,review,[
  db.prepare("UPDATE workflow_versions SET status='replaced' WHERE workflow_id=? AND status='active'").bind(id),
  db.prepare(`UPDATE workflow_versions SET status='active',activated_by=?,activated_at=?,authority_version=?,preview_id=NULL,
   preview_json=json_object('activatedThrough',COALESCE((SELECT max(rowid) FROM workflow_events),0))
   WHERE workflow_id=? AND version=?`).bind(actor,at,authority,id,v.version),
  workflowAudit(db,actor,'activated',id,{version:v.version,previewId},at)
 ]);
 return {activated:true};
}
