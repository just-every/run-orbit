import {connectedReviewAuthority} from './pipedrive/authority';
import type {ConnectedSource} from './source';
import type {D1Sql} from '../../../modules/import-kit/d1/index';
import {ownerKinds,writeOwnerTarget,removeOwnerTarget} from './owner-targets';
import {importOwnerNotice} from './owner-notices';
import { sha256,createD1ImportJob,applyD1ImportBatches,readD1ImportJob,undoD1Import,rollbackD1Import,readD1ImportUndoReport,type D1ImportContext,type ImportPlan } from '../../../modules/import-kit/d1/index';
import type { AuthenticatedOperator } from '../identity';
import { createId } from '../../shared/ids';
import { RecordError } from '../records/shared';
import { prepareImport } from './planner';
import { targets,sql } from './targets';
import { prepareUndo } from './undo';
import {reconcileReceipt,type ExportReceipt} from './pipedrive/export-receipt';
import {reviewStatements,reviewPlan,savedReceipt} from './reviews';
import {importOwnerSummary} from './owners';
import {importReviewRows} from './review-labels';
import type { ImportInput } from './contracts';
const pipedriveExportPrefix='orbit:pipedrive:api-export-';
export const importAuthority=(actor:AuthenticatedOperator)=>sql("EXISTS(SELECT 1 FROM sessions s JOIN operators o ON o.id=s.operator_id JOIN access_memberships m ON m.operator_id=o.id WHERE s.id=? AND s.operator_id=? AND s.revoked_at IS NULL AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND o.status='active' AND m.workspace_id='workspace' AND m.status='active' AND m.role='legacy_operator' AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=o.id)) AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))",actor.sessionId,actor.operatorId);
const ownerPredicate="EXISTS(SELECT 1 FROM operators WHERE id=? AND setup_owner=1 AND status='active')";
const mayReadReview=`(namespace NOT GLOB '${pipedriveExportPrefix}*' OR ${ownerPredicate})`;
function namespaceAuthority(actor:AuthenticatedOperator,namespace:string){
 const native=importAuthority(actor);
 return namespace.startsWith(pipedriveExportPrefix)?sql(`(${native.sql}) AND ${ownerPredicate}`,...native.params!,actor.operatorId):native;
}
export class ImportRepository {
 constructor(readonly db:D1Database,readonly actor:AuthenticatedOperator){}
 context(namespace:string,review?:{id:string;fingerprint:string},undo=false):D1ImportContext{return{destination:'workspace',namespace,mappingVersion:'orbit-csv-v1',batchSize:10,maxBatches:1,reversalPolicy:'preserve-conflicts',storage:{database:this.db,targets:{...targets,write:target=>ownerKinds.includes(target.targetKind)?writeOwnerTarget(target,undo?this.actor.operatorId:undefined):targets.write(target),remove:(destination,kind,id)=>ownerKinds.includes(kind)?removeOwnerTarget(kind,id,undo?this.actor.operatorId:undefined):targets.remove(destination,kind,id),preparePreservedUndo:prepareUndo}},authorization:{principalId:this.actor.operatorId,predicate:(_action,destination)=>{if(destination!=='workspace')return sql('0');const p=namespaceAuthority(this.actor,namespace);return review?sql(`(${p.sql}) AND EXISTS(SELECT 1 FROM crm_import_reviews WHERE id=? AND actor_id=? AND fingerprint=? AND plan_json<>'null') AND (NOT EXISTS(SELECT 1 FROM crm_import_hubspot_reviews h WHERE h.review_id=?) OR (EXISTS(SELECT 1 FROM operators WHERE id=? AND setup_owner=1) AND EXISTS(SELECT 1 FROM crm_import_hubspot_reviews h JOIN crm_import_hubspot_pulls p ON p.id=h.pull_id JOIN crm_import_hubspot_connection c ON c.id=p.connection_id WHERE h.review_id=? AND p.state='reviewable' AND c.state='connected' AND c.secret_ciphertext IS NOT NULL))) AND (${connectedReviewAuthority(review.id).sql})`,...p.params!,review.id,this.actor.operatorId,review.fingerprint,review.id,this.actor.operatorId,review.id,...connectedReviewAuthority(review.id).params!):p;}}};}
 async authorized(){const p=importAuthority(this.actor);if(!(await this.db.prepare(`SELECT (${p.sql}) AS ok`).bind(...p.params!).first<{ok:number}>())?.ok)throw new RecordError(403,'A current full native operator session is required.');}
 async dryRun(input:ImportInput,originals:import('../../../modules/import-kit/d1/index').SourceBundle['artifacts']=[],connected?:ConnectedSource,authority?:D1Sql,extra?:(id:string)=>D1PreparedStatement[],receipt?:(review:ReturnType<typeof summary>)=>ExportReceipt){
  await this.authorized();
  const namespace=`orbit:${input.vendor}:${input.account}`;
  const id=createId(),native=namespaceAuthority(this.actor,namespace);
  const fence=authority?sql(`(${native.sql}) AND (${authority.sql})`,...native.params!,...authority.params!):native;
  const digest=receipt?connected?.artifacts.find(file=>file.name==='pipedrive-api-export.json')?.sha256:undefined;
  const match=`FROM crm_import_reviews r LEFT JOIN ik_jobs j ON j.id=r.job_id
    WHERE r.namespace=? AND r.actor_id=? AND json_extract(r.plan_json,'$.exportFile')=?
    AND (r.job_id IS NULL OR j.state IN ('queued','applying','failed','completed'))`;
  const bindings=[namespace,this.actor.operatorId,digest??null];
  // Replan against the current destination, retaining creation times and revisions
  // for the same export so repeated previews can compare their exact effects.
  const clock=digest?await this.db.prepare(`SELECT r.created_at ${match} AND (${fence.sql}) ORDER BY r.created_at LIMIT 1`)
   .bind(...bindings,...fence.params!).first<string>('created_at'):null;
  const at=clock??new Date().toISOString();
  const plan=await prepareImport(input,this.context(namespace),originals,connected,at);
  const details=summary(plan),report=receipt?.(details);
  let saveFence=fence;
  if(digest&&report){
   const samePlan="r.fingerprint=? AND json_extract(r.plan_json,'$.receipt')=?";
   const exact=[plan.fingerprint,sha256(JSON.stringify(report))];
   const prior=await this.db.prepare(`SELECT r.id ${match} AND ${samePlan} AND (${fence.sql}) ORDER BY (j.state='completed') DESC LIMIT 1`)
    .bind(...bindings,...exact,...fence.params!).first<{id:string}>();
   if(prior)return{id:prior.id,...details};
   // A concurrent first preview chooses the generation clock. Retry from that
   // clock instead of publishing another live review with new timestamps.
   saveFence=sql(`(${fence.sql}) AND NOT EXISTS (SELECT 1 ${match} AND r.id<>? AND (r.created_at<>? OR (${samePlan})))`,
    ...fence.params!,...bindings,id,at,...exact);
  }
  await this.db.batch([...reviewStatements(this.db,id,this.actor.operatorId,plan,saveFence,report,digest,at),...extra?.(id)??[]]);
  return{id,...details};
 }
 async review(id:string){await this.authorized();const row=await this.db.prepare(`SELECT * FROM crm_import_reviews WHERE id=? AND actor_id=? AND ${mayReadReview}`).bind(id,this.actor.operatorId,this.actor.operatorId).first<{id:string;namespace:string;fingerprint:string;plan_json:string;job_id:string|null;safety_pending:number}>();if(!row)throw new RecordError(404,'Import review not found for this operator.');const fence=connectedReviewAuthority(id),available=(await this.db.prepare(`SELECT (${fence.sql}) AS ok`).bind(...fence.params!).first<{ok:number}>())?.ok;return {...row,receiptDigest:available&&row.plan_json!=='null'?JSON.parse(row.plan_json).receipt as string|undefined:undefined,sourceWithdrawalReason:available?'erasure':'connection',plan_json:available?await reviewPlan(this.db,id,row.plan_json):'null'};}
 async list(){await this.authorized();return(await this.db.prepare(`SELECT r.id,r.namespace,r.created_at,r.safety_pending,j.state,j.error FROM crm_import_reviews r LEFT JOIN ik_jobs j ON j.id=r.job_id WHERE r.actor_id=? AND (r.namespace NOT GLOB '${pipedriveExportPrefix}*' OR ${ownerPredicate}) ORDER BY r.created_at DESC LIMIT 50`).bind(this.actor.operatorId,this.actor.operatorId).all()).results;}
 async undoReport(id:string,context:D1ImportContext){const dispositions=[];let offset=0;for(;;){const page=await readD1ImportUndoReport(id,context,{offset,limit:1000});dispositions.push(...page.dispositions.map(d=>({targetKind:d.targetKind,targetId:d.targetId,disposition:d.disposition,reason:d.reason})));if(page.nextOffset===null)break;offset=page.nextOffset;}return{dispositions};}
 async status(id:string){const row=await this.review(id),context=this.context(row.namespace);return{id,...row.plan_json==='null'?{sourceWithdrawn:true,sourceWithdrawalReason:row.sourceWithdrawalReason}:summary(JSON.parse(row.plan_json)),job:row.job_id?await readD1ImportJob(row.job_id,context):null,undo:row.job_id?await this.undoReport(row.job_id,context):null};}
 async apply(id:string,fingerprint:string){let review=await this.review(id);if(review.plan_json==='null')throw new RecordError(409,'Source review or connection authority was withdrawn. Start a new import from current source data.');if(review.fingerprint!==fingerprint)throw new RecordError(409,'The dry run changed. Review it again.');const context=this.context(review.namespace,{id,fingerprint}),plan=JSON.parse(review.plan_json) as ImportPlan;
 if(plan.entries.some(e=>e.source.kind==='suppression'&&e.rejection))throw new RecordError(409,'Resolve all rejected suppression rows before applying any records.');
 if(!review.job_id){const p=namespaceAuthority(this.actor,review.namespace);await this.db.prepare(`UPDATE crm_import_reviews SET safety_pending=1 WHERE id=? AND actor_id=? AND ${p.sql}`).bind(id,this.actor.operatorId,...p.params!).run();const job=await createD1ImportJob(plan,{...context,reviewedFingerprint:fingerprint,operationKey:id});await this.db.prepare(`UPDATE crm_import_reviews SET job_id=? WHERE id=? AND actor_id=? AND ${p.sql}`).bind(job.id,id,this.actor.operatorId,...p.params!).run();review=await this.review(id);}
 let job=await readD1ImportJob(review.job_id!,context);
 if(job.checkpoint===0)job=await applyD1ImportBatches(job.id,{...context,batchSize:1});
 // The first entry is the whole suppression set, committed atomically. Contact and send fences stay shut on failure.
 if(job.checkpoint>0){const p=namespaceAuthority(this.actor,review.namespace);await this.db.prepare(`UPDATE crm_import_reviews SET safety_pending=0 WHERE id=? AND job_id=? AND safety_pending=1 AND EXISTS(SELECT 1 FROM ik_jobs WHERE id=? AND checkpoint>0) AND ${p.sql}`).bind(id,job.id,job.id,...p.params!).run();}
 if(job.state==='applying'||job.state==='queued'||job.state==='failed')job=await applyD1ImportBatches(job.id,context);
 if(job.state==='completed'&&!review.namespace.startsWith(pipedriveExportPrefix))await this.db.batch([importOwnerNotice(this.db,job.id,this.actor.operatorId,importAuthority(this.actor))]);
 if(job.state==='completed'&&review.receiptDigest){
  const receipt=await savedReceipt(this.db,id,review.receiptDigest);
  return {id,job,receipt:await reconcileReceipt(this.db,receipt),diagnostics:plan.diagnostics};
 }
 return {id,job};
 }
 async undo(id:string){const row=await this.review(id),context=this.context(row.namespace,undefined,true);if(!row.job_id){const p=namespaceAuthority(this.actor,row.namespace);await this.db.prepare(`DELETE FROM crm_import_reviews WHERE id=? AND actor_id=? AND ${p.sql}`).bind(id,this.actor.operatorId,...p.params!).run();return {id,job:null};}
 const current=await readD1ImportJob(row.job_id,context),job=await (['completed','undoing','undone'].includes(current.state)?undoD1Import:rollbackD1Import)(row.job_id,context);
 if(['undone','rolled_back'].includes(job.state)){const p=namespaceAuthority(this.actor,row.namespace);await this.db.prepare(`UPDATE crm_import_reviews SET safety_pending=0 WHERE id=? AND ${p.sql}`).bind(id,...p.params!).run();}
 return{id,job,undo:await this.undoReport(row.job_id,context)};
 }
}
export function summary(plan:ImportPlan){const reviewRow=importReviewRows(plan);return{fingerprint:plan.fingerprint,owners:importOwnerSummary(plan),counts:{...plan.counts,input:plan.counts.input-1-plan.entries.filter(e=>e.source.kind.endsWith('-owner')||e.source.kind==='owner-mapping'||['task-series','task-entry'].includes(e.source.kind)).length},rows:plan.entries.filter(e=>e.source.kind!=='safety'&&e.source.kind!=='owner-mapping'&&!['task-series','task-entry'].includes(e.source.kind)&&!e.source.kind.endsWith('-owner')).map(e=>{const kind=e.source.kind.replace(/-reference$/,''),reference=e.effects.find(effect=>effect.targetKind==='reference'),record=(reference?.value as any)?.row,company=e.effects.find(effect=>effect.targetKind==='company'),review=reviewRow({...e.source,kind}),displayName=review.displayName??(kind==='company'&&e.source.sourceId.startsWith('company-name:')?(company?.value as any)?.row?.name:undefined);const owner=plan.entries.find(item=>item.source.kind===`${kind}-owner`&&(item.source.payload as any).sourceRowId===e.source.sourceId)?.effects[0],ownerChange=(owner?.value as any)?.history;return{...ownerChange?{ownerChange}:{},kind,sourceId:e.source.sourceId,...displayName?{displayName}:{},...review.details?{details:review.details}:{},location:e.source.location,status:e.rejection?'rejected':reference&&record?.record_kind!=='suppression'?'linked':e.effects.length?'ready':'linked',reason:e.rejection??e.unmapped.map(m=>m.reason).join(' '),...record&&['contact','company','deal'].includes(record.record_kind)?{recordKind:record.record_kind==='deal'?'opportunity':record.record_kind,recordId:record.record_id}:{}};}),diagnostics:plan.diagnostics,suppressed:(plan.entries[0].source.payload as any).emails.length};}
