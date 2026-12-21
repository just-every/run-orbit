import {clearGuards,guard,refused} from '../identity/store';
import {WorkflowError} from './contracts';
import {stopDelegatedRuns} from './delegation';
import {authorityFence,owner,workflowAudit} from './repository';

// Native only. Join the installed version to its original activation, even
// when a newer draft or a subsequent preview obscures the reviewed plan.
const installed=`FROM workflow_versions v JOIN audit_entries a
 ON a.id=json_extract(v.preview_json,'$.delegation.operationId')
 AND a.action='workflow.activated' AND a.entity_id=v.workflow_id
 AND json_extract(a.details_json,'$.version')=v.version`;

export async function ownerDelegations(db:D1Database){
 return (await db.prepare(`SELECT v.workflow_id AS workflowId,v.version,v.name,v.status,
  v.activated_at AS activatedAt,v.activated_by AS sponsorId,
  json_extract(a.details_json,'$.preparedBy.agent.id') AS agentId,
  json_extract(a.details_json,'$.previewId') AS previewId
  ${installed} WHERE v.status IN('active','needs_reactivation','paused')
  ORDER BY v.activated_at DESC,v.workflow_id,v.version DESC`).all()).results;
}

export async function pauseDelegation(db:D1Database,actor:string,id:string,
 target:{version:number;previewId:string},at:string){
 const authority=await owner(db,actor);
 try{
  await db.batch([
   authorityFence(db,actor,authority.version),
   guard(db,{sql:`EXISTS(SELECT 1 ${installed} WHERE v.workflow_id=? AND v.version=?
    AND v.status IN('active','needs_reactivation') AND json_extract(a.details_json,'$.previewId')=?)`,
    args:[id,target.version,target.previewId]}),
   ...stopDelegatedRuns(db,id,at,{only:target.version}),
   db.prepare("UPDATE workflow_versions SET status='paused' WHERE workflow_id=? AND version=?").bind(id,target.version),
   workflowAudit(db,actor,'paused',id,target,at),
   clearGuards(db)
  ]);
 }catch(error){
  if(refused(error))throw new WorkflowError(409,'Activation or owner changed. Refresh workflows before pausing.');
  throw error;
 }
 return {paused:true,version:target.version};
}
