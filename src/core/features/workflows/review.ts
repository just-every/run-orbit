import {retireMissingContacts} from './contact-repair';
import {missingContact} from './contact-references';
import {activation,internalDraft,sameGrant,sameManager,standingAuthority,stopDelegatedRuns,type Grant,type DelegatedReview} from './delegation';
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
 grant?:Grant;counts?:{records:number;historical:number;changes:number;approvals:number;effects:number};
 complete:boolean;errors:boolean;continuation?:string;scan?:Scan;planHash?:string;
}
function changed(){
 return new WorkflowError(409,'Records, evidence, fields or authority changed. Preview again.');
}
function savedReview(v:Version):Review|undefined{
 return JSON.parse(v.preview_json??'{}').review;
}
// Identify the proposed effect for classification and inspection. Only
// reviewedDraft can establish authority to approve or execute it.
export function previewInputs(v:Version,previewId:string,delegated?:DelegatedReview){
 if(delegated)internalDraft(v,delegated.version);
 const review=savedReview(v);
 if(previewId!==v.preview_id||!review?.complete||review.scan||review.continuation||!sameManager(review.grant,delegated?.grant))
  throw new WorkflowError(409,'Preview this version completely before activation.');
 if(review.errors)throw new WorkflowError(409,'Resolve the preview errors before activation.');
 return review;
}

export async function reviewedDraft(db:D1Database,v:Version,previewId:string,delegated?:DelegatedReview){
 const review=previewInputs(v,previewId,delegated);
 if(delegated?.recheck){
  const {fence}=delegated.recheck;
  if(!await db.prepare('SELECT 1 WHERE '+fence.sql).bind(...fence.args).first())throw changed();
 }else if(!sameGrant(review.grant,delegated?.grant))throw changed();
 return review;
}

async function commit(db:D1Database,v:Version,review:Review,statements:D1PreparedStatement[]){
 try{
  await db.batch([
   authorityFence(db,review.actor,review.authority),versionFence(db,v.workflow_id,v.version),
   guard(db,{sql:`${inputs}=? AND EXISTS(SELECT 1 FROM workflow_versions WHERE workflow_id=? AND version=?
    AND definition_json=? AND NOT ${missingContact('definition_json')} AND status=? AND preview_id IS ? AND json_extract(preview_json,'$.review.continuation') IS ?)`,
    args:[review.state,v.workflow_id,v.version,v.definition_json,v.status,v.preview_id,savedReview(v)?.continuation??null]}),
   // A new manager rule must never displace someone else's running version.
   ...(review.grant?[guard(db,{sql:"NOT EXISTS(SELECT 1 FROM workflow_versions WHERE workflow_id=? AND status='active')",args:[v.workflow_id]})]:[]),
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

// The scan time moves on a fresh read. The records, historical evidence,
// changes and coverage must still describe the same plan.
function planHash(result:NonNullable<Awaited<ReturnType<typeof previewVersion>>['result']>){
 const {records,historical,counts,historyCoverage}=result;
 return payloadHash(JSON.stringify([records,historical,counts,historyCoverage.recordedFrom,historyCoverage.complete]));
}

export async function recheckVersion(db:D1Database,actor:string,id:string,previewId:string,at:string,delegated:DelegatedReview){
 const v=await currentVersion(db,id);
 // A caller reconciling an uncertain activation can see that this exact
 // preview was consumed. Never issue a recheck_id or return the old plan.
 if(v.status==='active'){
  const live=activation(v);
  if(!live||!sameGrant(live,delegated.grant)||v.version!==delegated.version)throw changed();
  const [receipt]=await db.batch([db.prepare(`SELECT 1 FROM workflow_versions v JOIN audit_entries a
   ON a.id=json_extract(v.preview_json,'$.delegation.operationId') AND a.entity_id=v.workflow_id
   WHERE v.workflow_id=? AND v.version=? AND v.status='active' AND v.activated_by=?
   AND a.id=? AND a.action='workflow.activated' AND json_extract(a.details_json,'$.previewId')=?
   AND ${standingAuthority}`).bind(id,v.version,actor,live.operationId,previewId)]);
  if(!receipt!.results.length)throw changed();
  return {id,version:v.version,status:'activated'};
 }
 const review=previewInputs(v,previewId,delegated);
 if(review.actor!==actor||review.definition!==await payloadHash(v.definition_json))throw changed();
 const definition=JSON.parse(v.definition_json);
 await validateDefinition(db,actor,definition);
 const {result}=await previewVersion(db,{...v,activated_by:actor},at);
 if(!result)throw new WorkflowError(409,'Run a new paged workflow preview.');
 if(review.planHash!==await planHash(result))throw changed();
 // Repeat all snapshot and signed execution guards without replacing the
 // saved review, advancing a cursor or changing the running version.
 await commit(db,v,review,[]);
 return {id,version:v.version,name:v.name,definition,complete:true,previewId,...result,recheck_id:delegated.operationId};
}

export async function reviewVersion(db:D1Database,actor:string,id:string,at:string,continuation?:string,delegated?:DelegatedReview){
 const {version:authority}=await owner(db,actor);
 await retireMissingContacts(db);
 const v=await currentVersion(db,id);
 if(delegated)internalDraft(v,delegated.version);
 const definition=await payloadHash(v.definition_json);
 const prior=continuation?savedReview(v):undefined;
 if(continuation&&(!prior?.scan||prior.continuation!==continuation||prior.actor!==actor||
    prior.authority!==authority||prior.definition!==definition||!sameGrant(prior.grant,delegated?.grant)))throw changed();
 const d=JSON.parse(v.definition_json);
 if(d.withdrawn)throw new WorkflowError(409,'A referenced contact is no longer available. Create and preview a new workflow.');
 const {state,audit}=(await db.prepare(`SELECT ${inputs} AS state,COALESCE((SELECT max(rowid) FROM audit_entries),0) AS audit`)
  .first<{state:string;audit:number}>())!;
 const activityAudit=d.trigger.kind==='activity_logged'?prior?.activityAudit??audit:null;
 if(prior&&state!==prior.state)throw changed();
 await validateDefinition(db,actor,d);
 const {scan,result}=await previewVersion(db,{...v,activated_by:actor},at,prior?.scan);
 const previewId=result?createId():null;
 const review:Review={actor,authority,definition,state,activityAudit,complete:!!result,
  ...(delegated?{grant:delegated.grant,counts:result?.counts,planHash:result?await planHash(result):undefined}:{}),
  errors:!!result&&[...result.records,...result.historical].some(row=>row.errors.length>0),
  ...(scan?{continuation:createId(),scan}:{})};
 const json=JSON.stringify(review);
 // Leave room for the definition and D1's request encoding and row limit.
 if(new TextEncoder().encode(json).length>750000)throw new WorkflowError(400,'Narrow this workflow. Its review is too large to save safely.');
 await commit(db,v,review,[db.prepare(`UPDATE workflow_versions SET preview_id=?,
  preview_json=json_set(COALESCE(preview_json,'{}'),'$.review',json(?))
  WHERE workflow_id=? AND version=?`).bind(previewId,json,id,v.version)]);
 return result?{version:v.version,complete:true,previewId,...result,...(delegated?{id,name:v.name,definition:d}:{})}
  :{version:v.version,complete:false,continuation:review.continuation,asOf:scan!.asOf};
}

export async function activateVersion(db:D1Database,actor:string,id:string,previewId:string,at:string,delegated?:DelegatedReview){
 const {version:authority}=await owner(db,actor);
 await retireMissingContacts(db);
 const v=await currentVersion(db,id);
 const review=await reviewedDraft(db,v,previewId,delegated);
 if(review.actor!==actor||review.authority!==authority||review.definition!==await payloadHash(v.definition_json))throw changed();
 const grant=delegated?JSON.stringify({...delegated.grant,operationId:delegated.operationId}):null;
 await commit(db,v,review,[
  ...(delegated?.recheck?[guard(db,delegated.recheck.fence)]:[]),
  // A later native activation cannot convert prior delegated work to owner work.
  ...(!delegated?stopDelegatedRuns(db,id,at,{include:v.version}):[]),
  db.prepare("UPDATE workflow_versions SET status='replaced' WHERE workflow_id=? AND status='active'").bind(id),
  db.prepare(`UPDATE workflow_versions SET status='active',activated_by=?,activated_at=?,authority_version=?,preview_id=NULL,
   preview_json=json_patch(json_object('activatedThrough',COALESCE((SELECT max(rowid) FROM workflow_events),0)),
    json_object('delegation',json(?)))
   WHERE workflow_id=? AND version=?`).bind(actor,at,authority,grant,id,v.version),
  workflowAudit(db,actor,'activated',id,{version:v.version,previewId,recheckId:delegated?.recheck?.id},at,delegated?.operationId)
 ]);
 return {activated:true};
}
