import {retireMissingContacts} from './contact-repair';
import {stopRepeatedCreations} from './legacy-creations';
import {defaultProviderFetch,type ProviderFetch} from '../capture/providers/config';
import {createId} from '../../shared/ids';
import {scheduledEvents} from './schedule';
import {retireDelegations} from './delegation';
import {clearGuards,guard,refused} from '../identity/store';
import {archiveImportActive} from '../../platform/archive-maintenance';
import {owner,record,matches,eventById,authorityFence,activeFence,sourceAvailable,rateFence,writeAllowance} from './repository';
import {planActions,workflowContext,type PlannedAction} from './planning';
import {applyEffect} from './effects';
import {approvalFields} from './record-types';
import {applyRecordPlan} from './record-writes';
import {stamp} from './record-plans';
import {workflowField} from './record-validation';
import {type Event,type Run,type Version,type Definition} from './contracts';
import {recoverInterruptedRuns,workflowClaim,workflowDeadLetterAttempts} from './run-claims';
// A plan assembled across a contact merge or erasure must be read again.
const contactEpoch="COALESCE((SELECT epoch FROM identity_custom_field_epochs WHERE kind='contact'),0)";
export async function collectWorkflowRuns(db:D1Database,at=new Date().toISOString()){
 if(await archiveImportActive(db))return;
 await retireDelegations(db);
 await retireMissingContacts(db);
 // Keep partial reviews out of the active-version list. A journal position
 // distinguishes events already present at activation from new clock ties.
 const versions=(await db.prepare(`SELECT workflow_id,version,name,definition_json,status,created_by,created_at,
  activated_by,activated_at,authority_version,preview_id,json_object('delegation',json_extract(preview_json,'$.delegation')) AS preview_json,
  json_extract(preview_json,'$.scheduleAfter') AS scheduleAfter,${contactEpoch} AS contactEpoch,
  COALESCE(json_extract(preview_json,'$.activatedThrough'),0) AS activatedThrough
  FROM workflow_versions WHERE status='active'
  ORDER BY CAST(json_extract(definition_json,'$.order') AS INTEGER),workflow_id`)
  .all<Version&{scheduleAfter:string|null;activatedThrough:number;contactEpoch:number}>()).results;
 for(const v of versions){const d=JSON.parse(v.definition_json) as Definition;
  // Late-logged activities retain a skipped receipt, without planning any actions.
  // Activities already recorded before activation are never replayed.
  const events=d.trigger.kind==='schedule'?await scheduledEvents(db,v,d,at,v.scheduleAfter):
   (await db.prepare(`SELECT * FROM workflow_events e WHERE kind=? AND record_type=?
    AND (occurred_at>? OR (occurred_at=? AND e.rowid>?) OR (e.kind='activity_logged' AND EXISTS(
     SELECT 1 FROM timeline_entries t WHERE t.id=substr(e.id,1,instr(e.id,':')-1)
     AND (t.recorded_at>? OR (t.recorded_at=? AND e.rowid>?)))))
    AND NOT EXISTS(SELECT 1 FROM workflow_runs r WHERE r.workflow_id=? AND r.version=? AND r.event_id=e.id)
    ORDER BY occurred_at,id LIMIT 100`)
    .bind(d.trigger.kind,d.trigger.recordType,v.activated_at,v.activated_at,v.activatedThrough,
     v.activated_at,v.activated_at,v.activatedThrough,v.workflow_id,v.version).all<Event>()).results;
  for(const e of events){const row=await record(db,e.record_type,e.record_id),saved=await db.prepare('SELECT values_json FROM workflow_event_snapshots WHERE event_id=? AND record_type=? AND record_id=?').bind(e.id,e.record_type,e.record_id).first<string>('values_json');const eligible=!!row&&!!saved&&matches(JSON.parse(saved),d,e.occurred_at)&&await sourceAvailable(db,e,v.activated_by!,d);const id=createId(),chain=JSON.parse(e.chain_json) as string[],loop=chain.includes(v.workflow_id)||chain.length>=5,beforeActivation=e.occurred_at<v.activated_at!,plans=loop||!eligible||beforeActivation?[]:await planActions(db,v,e,id,at);
   const rotations=plans.flatMap((p,index)=>p.effect?.rotationCursor===undefined?[]:[{index,cursor:p.effect.rotationCursor}]);
   const evidence=guard(db,{sql:`${contactEpoch}=? AND EXISTS(SELECT 1 FROM workflow_events WHERE id=?)`,
    args:[v.contactEpoch,e.id]});
   try{
    await db.batch([activeFence(db,v),evidence,...rotations.map(r=>guard(db,{sql:'COALESCE((SELECT cursor FROM workflow_rotation WHERE workflow_id=? AND action_index=?),0)=?',args:[v.workflow_id,r.index,r.cursor]})),db.prepare("INSERT OR IGNORE INTO workflow_runs(id,workflow_id,version,event_id,record_type,record_id,owner_id,status,reason,due_at,created_at,updated_at,plan_json,chain_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(id,v.workflow_id,v.version,e.id,e.record_type,e.record_id,v.activated_by,!eligible?'ignored':beforeActivation?'skipped':loop?'stopped':'queued',!eligible?'Trigger conditions or evidence did not qualify':beforeActivation?'Activity occurred before this workflow version was activated. Older activities are not replayed.':loop?'Workflow loop stopped':null,new Date(Date.parse(e.occurred_at)+d.delayMinutes*60000).toISOString(),at,at,JSON.stringify(plans),JSON.stringify([...chain,v.workflow_id])),
     // An old Worker may have lost the run just before collection, too.
     ...(plans.some(p=>p.action.kind==='create_record')?stopRepeatedCreations(db,id):[]),
     ...rotations.map(r=>db.prepare("INSERT INTO workflow_rotation SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM workflow_runs WHERE id=? AND status='queued') ON CONFLICT(workflow_id,action_index) DO UPDATE SET cursor=excluded.cursor").bind(v.workflow_id,r.index,r.cursor+1,id)),clearGuards(db)]);
   }catch(error){
    if(!refused(error))throw error;
    break;
   }
  }
 }
}
async function stop(db:D1Database,run:Run,status:string,reason:string,at:string){await db.prepare("UPDATE workflow_runs SET status=?,reason=?,updated_at=? WHERE id=? AND status='running' AND attempts=?").bind(status,reason,at,run.id,run.attempts).run();}
async function deferRun(db:D1Database,run:Run,limit:number,nextAt:string,at:string){
 await db.prepare("UPDATE workflow_runs SET status='queued',reason=?,due_at=?,updated_at=? WHERE id=? AND status='running' AND attempts=?")
  .bind(`Hourly record write limit ${limit}; next window ${nextAt}`,nextAt,at,run.id,run.attempts).run();
}
export async function dispatchWorkflowRuns(db:D1Database,options:{at?:string;fetcher?:ProviderFetch}={}){
 const now=()=>options.at??new Date().toISOString(),at=now();if(await archiveImportActive(db))return;
 await retireDelegations(db);
 await retireMissingContacts(db);
 await recoverInterruptedRuns(db,at);
 await db.prepare("UPDATE workflow_approvals SET status='expired',decided_at=? WHERE status='pending' AND created_at<=?").bind(at,new Date(Date.parse(at)-7*86400000).toISOString()).run();
 await db.prepare("UPDATE workflow_runs SET status='queued',reason='Approval decisions complete',due_at=?,updated_at=? WHERE status='needs_approval' AND NOT EXISTS(SELECT 1 FROM workflow_approvals WHERE run_id=workflow_runs.id AND status='pending')").bind(at,at).run();
 const runs=(await db.prepare("SELECT * FROM workflow_runs WHERE status='queued' AND due_at<=? ORDER BY due_at,created_at,id LIMIT 100").bind(at).all<Run>()).results;
 for(const run of runs){
  const claimed=await db.prepare("UPDATE workflow_runs SET status='running',attempts=attempts+1,updated_at=? WHERE id=? AND status='queued' AND attempts=? AND due_at<=?")
   .bind(now(),run.id,run.attempts,at).run();if(!claimed.meta.changes)continue;
  run.attempts+=1;
  const claim=workflowClaim(run);
  const v=await db.prepare('SELECT * FROM workflow_versions WHERE workflow_id=? AND version=?').bind(run.workflow_id,run.version).first<Version>(),e=await eventById(db,run.event_id);
  if(!v||v.status!=='active'){await stop(db,run,'stopped',v?.status==='needs_reactivation'?'Revoked authority; workflow needs re-activation':'version replaced',at);continue;}
  try{
   const authority=await owner(db,run.owner_id);if(authority.version!==v.authority_version)throw new Error('Authority changed; workflow needs re-activation.');
  }catch{await db.prepare(`UPDATE workflow_versions SET status='needs_reactivation' WHERE workflow_id=? AND version=? AND ${claim.sql}`).bind(v.workflow_id,v.version,...claim.args).run();await stop(db,run,'stopped','Revoked authority; workflow needs re-activation',now());continue;}
  const row=await record(db,run.record_type,run.record_id),d=JSON.parse(v.definition_json) as Definition;if(!row||!e){await stop(db,run,'stopped','Record or trigger was erased',at);continue;}if(!await sourceAvailable(db,e,run.owner_id,d)){await stop(db,run,'stopped','Trigger evidence is no longer available',at);continue;}if(!matches(row,d,at)){await stop(db,run,'stopped','condition no longer true',at);continue;}
  const plans=JSON.parse(run.plan_json) as PlannedAction[],outcomes:any[]=JSON.parse(run.outcome_json),failedRecords=new Set<string>(outcomes.filter(o=>o.skipped).map(o=>o.recordId));let held=false;
  for(const [index,p]of plans.entries()){
   const prior=await db.prepare('SELECT status,result_json FROM workflow_steps WHERE run_id=? AND ordinal=?').bind(run.id,index).first<{status:string;result_json:string|null}>();
   if(prior?.status==='completed'){
    // Older runs could persist a completed step before saving its outcome on the run.
    const results=JSON.parse(prior.result_json??'[]') as {skipped?:boolean;recordId?:string}[];
    for(const result of results)if(result.skipped&&result.recordId)failedRecords.add(result.recordId);
    continue;
   }
   try{
    const heartbeat=await db.prepare("UPDATE workflow_runs SET updated_at=? WHERE id=? AND status='running' AND attempts=?").bind(now(),run.id,run.attempts).run();
    if(!heartbeat.meta.changes){held=true;break;}
    if(p.error)throw new Error(p.error);
    // Resolve execution-clock stamps once, when the action actually starts.
    // Retain the resulting value across approval holds, retries and restart.
    if(p.action.kind==='stamp'&&p.action.clock!=='trigger'&&!p.stampedAt){
     for(const w of p.writes)if(!w.error&&!w.reason)w.after=await stamp(workflowContext(db,v,e,run.id,at,index),w.action,(await workflowField(db,w.recordType,w.field)).type);
     p.stampedAt=at;
     await db.prepare(`UPDATE workflow_runs SET plan_json=? WHERE id=? AND ${claim.sql}`).bind(JSON.stringify(plans),run.id,...claim.args).run();
    }

    await db.prepare(`INSERT INTO workflow_steps(run_id,ordinal,status,attempts) SELECT ?,?,'running',1 WHERE ${claim.sql} ON CONFLICT(run_id,ordinal) DO UPDATE SET attempts=attempts+1 WHERE status<>'submitting'`).bind(run.id,index,...claim.args).run();
    const results:unknown[]=[];
    for(const w of p.writes){
     if(failedRecords.has(w.recordId)){results.push({skipped:true,recordId:w.recordId,reason:'Earlier action failed on this record'});continue;}
     try {
     if(w.error||w.reason)throw new Error(w.error??w.reason);
     const policy=await db.prepare('SELECT 1 FROM workflow_field_policies WHERE record_type=? AND needs_approval=1 AND field IN(SELECT value FROM json_each(?)) LIMIT 1').bind(w.recordType,JSON.stringify(approvalFields(w))).first();
     const pendingApproval=await db.prepare('SELECT status FROM workflow_approvals WHERE id=?').bind(w.id).first<string>('status');
     if(w.needsApproval||policy||pendingApproval){
      w.needsApproval=true;const approval=await db.prepare('SELECT status FROM workflow_approvals WHERE id=?').bind(w.id).first<string>('status');
      if(approval==='accepted')continue;if(approval==='declined'||approval==='expired')throw new Error(`Approval ${approval}`);
      const target=await record(db,w.recordType,w.recordId);const targetOwner=w.recordType==='opportunity'?target?.owner_id??w.createdValues?.owner_id:await db.prepare('SELECT owner_id FROM record_ownership WHERE record_type=? AND record_id=?').bind(w.recordType,w.recordId).first<string>('owner_id');const approver=p.action.approverId??targetOwner??run.owner_id;
      await db.prepare(`INSERT OR IGNORE INTO workflow_approvals(id,run_id,record_id,approver_id,plan_json,created_at) SELECT ?,?,?,?,?,? WHERE ${claim.sql}`).bind(w.id,run.id,w.recordId,approver,JSON.stringify(w),at,...claim.args).run();held=true;continue;
     }
     const allowance=await writeAllowance(db,v.workflow_id,at,d.writeLimitPerHour??10000);if(!allowance.available){await deferRun(db,run,d.writeLimitPerHour??10000,allowance.nextAt,now());held=true;break;}
     const ctx=workflowContext(db,v,e,run.id,at,index);ctx.writeFences=[guard(db,claim),rateFence(db,v.workflow_id,at,d.writeLimitPerHour??10000),authorityFence(db,run.owner_id,v.authority_version!),activeFence(db,v),db.prepare("INSERT INTO runtime_controls(name,value) VALUES('workflow_chain',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value").bind(run.chain_json)];ctx.afterWriteStatements=[db.prepare("DELETE FROM runtime_controls WHERE name='workflow_chain'")];results.push(await applyRecordPlan(ctx,w));
     }catch(error){const allowance=await writeAllowance(db,v.workflow_id,at,d.writeLimitPerHour??10000);if(!allowance.available){await deferRun(db,run,d.writeLimitPerHour??10000,allowance.nextAt,now());held=true;break;}const failure={skipped:true,recordId:w.recordId,reason:(error as Error).message};failedRecords.add(w.recordId);results.push(failure);outcomes.push(failure);}
    }
    if(held){await stop(db,run,'needs_approval','Per-record approval required',now());break;}
    if(p.effect&&!p.writes.length&&!failedRecords.has(run.record_id)){if(prior?.result_json){const result=JSON.parse(prior.result_json);if(result.batchId)p.effect.batchId=result.batchId;}results.push(await applyEffect(db,v,run,p.effect,index,at,options.fetcher??defaultProviderFetch));}
    outcomes.push({action:index,results});
    await db.batch([
     guard(db,claim),
     db.prepare("UPDATE workflow_steps SET status='completed',result_json=? WHERE run_id=? AND ordinal=?").bind(JSON.stringify(results),run.id,index),
     db.prepare('UPDATE workflow_runs SET outcome_json=?,updated_at=? WHERE id=?').bind(JSON.stringify(outcomes),now(),run.id),
     clearGuards(db)
    ]);
   }catch(error){await stop(db,run,run.attempts>=workflowDeadLetterAttempts?'dead_letter':'failed',(error as Error).message,now());held=true;break;}
  }
  if(!held)await stop(db,run,'completed',failedRecords.size?'Completed with skipped records; inspect action outcomes':'Completed',now());
 }
}
export async function processWorkflows(db:D1Database,options:{at?:string;fetcher?:ProviderFetch}={}){await collectWorkflowRuns(db,options.at);await dispatchWorkflowRuns(db,options);}
