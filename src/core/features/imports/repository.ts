import {hubspotFileReceipt} from './hubspot/file-receipt';
import {connectedReviewAuthority} from './pipedrive/authority';
import type {ConnectedSource} from './source';
import type {D1Sql} from '../../../modules/import-kit/d1/index';
import {ownerKinds,writeOwnerTarget,removeOwnerTarget} from './owner-targets';
import {importOwnerNotice} from './owner-notices';
import { createD1ImportJob,applyD1ImportBatches,readD1ImportJob,undoD1Import,rollbackD1Import,readD1ImportUndoReport,type D1ImportContext,type ImportPlan } from '../../../modules/import-kit/d1/index';
import type { AuthenticatedOperator } from '../identity';
import { createId } from '../../shared/ids';
import { RecordError } from '../records/shared';
import { prepareImport } from './planner';
import { targets,sql } from './targets';
import { prepareUndo } from './undo';
import {reviewStatements,reviewPlan} from './reviews';
import {importOwnerSummary} from './owners';
import {importReviewRows} from './review-labels';
import type { ImportInput } from './contracts';
export const importAuthority=(actor:AuthenticatedOperator)=>sql("EXISTS(SELECT 1 FROM sessions s JOIN operators o ON o.id=s.operator_id JOIN access_memberships m ON m.operator_id=o.id WHERE s.id=? AND s.operator_id=? AND s.revoked_at IS NULL AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND o.status='active' AND m.workspace_id='workspace' AND m.status='active' AND m.role='legacy_operator' AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=o.id)) AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))",actor.sessionId,actor.operatorId);
export class ImportRepository {
 constructor(readonly db:D1Database,readonly actor:AuthenticatedOperator){}
 context(namespace:string,review?:{id:string;fingerprint:string},undo=false):D1ImportContext{return{destination:'workspace',namespace,mappingVersion:'orbit-csv-v1',batchSize:10,maxBatches:1,reversalPolicy:'preserve-conflicts',storage:{database:this.db,targets:{...targets,write:target=>ownerKinds.includes(target.targetKind)?writeOwnerTarget(target,undo?this.actor.operatorId:undefined):targets.write(target),remove:(destination,kind,id)=>ownerKinds.includes(kind)?removeOwnerTarget(kind,id,undo?this.actor.operatorId:undefined):targets.remove(destination,kind,id),preparePreservedUndo:prepareUndo}},authorization:{principalId:this.actor.operatorId,predicate:(_action,destination)=>{if(destination!=='workspace')return sql('0');const p=importAuthority(this.actor);return review?sql(`(${p.sql}) AND EXISTS(SELECT 1 FROM crm_import_reviews WHERE id=? AND actor_id=? AND fingerprint=? AND plan_json<>'null') AND (NOT EXISTS(SELECT 1 FROM crm_import_hubspot_reviews h WHERE h.review_id=?) OR (EXISTS(SELECT 1 FROM operators WHERE id=? AND setup_owner=1) AND EXISTS(SELECT 1 FROM crm_import_hubspot_reviews h JOIN crm_import_hubspot_pulls p ON p.id=h.pull_id JOIN crm_import_hubspot_connection c ON c.id=p.connection_id WHERE h.review_id=? AND p.state='reviewable' AND c.state='connected' AND c.secret_ciphertext IS NOT NULL))) AND (${connectedReviewAuthority(review.id).sql})`,...p.params!,review.id,this.actor.operatorId,review.fingerprint,review.id,this.actor.operatorId,review.id,...connectedReviewAuthority(review.id).params!):p;}}};}
 async authorized(){const p=importAuthority(this.actor);if(!(await this.db.prepare(`SELECT (${p.sql}) AS ok`).bind(...p.params!).first<{ok:number}>())?.ok)throw new RecordError(403,'A current full native operator session is required.');}
 async dryRun(input:ImportInput,originals:import('../../../modules/import-kit/d1/index').SourceBundle['artifacts']=[],connected?:ConnectedSource,authority?:D1Sql,extra?:(id:string)=>D1PreparedStatement[],fileDigest?:string){await this.authorized();const plan=await prepareImport(input,this.context(`orbit:${input.vendor}:${input.account}`),originals,connected),id=createId(),p=importAuthority(this.actor);
 await this.db.batch([...reviewStatements(this.db,id,this.actor.operatorId,plan,authority?sql(`(${p.sql}) AND (${authority.sql})`,...p.params!,...authority.params!):p,fileDigest),...extra?.(id)??[]]);return{id,...summary(plan)};
 }
 async reviewedFiles(input:ImportInput,source:ConnectedSource,authority:D1Sql,digest:string){
  await this.authorized();
  // Saved jobs are reusable for identical source bytes and mapping choices.
  // Withdrawn reviews lose their digest with their plan. Undo permits a fresh review.
  const previous=await this.db.prepare(`SELECT r.id FROM crm_import_reviews r JOIN ik_jobs j ON j.id=r.job_id
   WHERE r.actor_id=? AND r.namespace=? AND json_extract(r.plan_json,'$.fileDigest')=?
     AND j.state IN('queued','applying','failed','completed') AND (${authority.sql})
   ORDER BY r.created_at DESC,r.id DESC LIMIT 1`).bind(this.actor.operatorId,`orbit:${input.vendor}:${input.account}`,digest,...authority.params!).first<{id:string}>();
  return previous?this.status(previous.id):this.dryRun(input,[],source,authority,undefined,digest);
 }
 async review(id:string){await this.authorized();const row=await this.db.prepare('SELECT * FROM crm_import_reviews WHERE id=? AND actor_id=?').bind(id,this.actor.operatorId).first<{id:string;namespace:string;fingerprint:string;plan_json:string;job_id:string|null;safety_pending:number}>();if(!row)throw new RecordError(404,'Import review not found for this operator.');const fence=connectedReviewAuthority(id),available=(await this.db.prepare(`SELECT (${fence.sql}) AS ok`).bind(...fence.params!).first<{ok:number}>())?.ok;return {...row,sourceWithdrawalReason:available?'erasure':'connection',plan_json:available?await reviewPlan(this.db,id,row.plan_json):'null'};}
 async list(){await this.authorized();return(await this.db.prepare('SELECT r.id,r.namespace,r.created_at,r.safety_pending,j.state,j.error FROM crm_import_reviews r LEFT JOIN ik_jobs j ON j.id=r.job_id WHERE r.actor_id=? ORDER BY r.created_at DESC LIMIT 50').bind(this.actor.operatorId).all()).results;}
 async undoReport(id:string,context:D1ImportContext){const dispositions=[];let offset=0;for(;;){const page=await readD1ImportUndoReport(id,context,{offset,limit:1000});dispositions.push(...page.dispositions.map(d=>({targetKind:d.targetKind,targetId:d.targetId,disposition:d.disposition,reason:d.reason})));if(page.nextOffset===null)break;offset=page.nextOffset;}return{dispositions};}
 async status(id:string){
  const row=await this.review(id),context=this.context(row.namespace),job=row.job_id?await readD1ImportJob(row.job_id,context):null;
  // There are no dispositions until reversal starts. A normal read should not
  // load the full custody and provenance inventory just to return an empty list.
  const undo=job&&['undoing','undone','rolling_back','rolled_back'].includes(job.state)
   ?await this.undoReport(job.id,context):job?{dispositions:[]}:null;
  return{id,...row.plan_json==='null'?{sourceWithdrawn:true,sourceWithdrawalReason:row.sourceWithdrawalReason}:summary(JSON.parse(row.plan_json)),job,undo};
 }
 async apply(id:string,fingerprint:string){let review=await this.review(id);if(review.plan_json==='null')throw new RecordError(409,'Source review or connection authority was withdrawn. Start a new import from current source data.');if(review.fingerprint!==fingerprint)throw new RecordError(409,'The dry run changed. Review it again.');const context=this.context(review.namespace,{id,fingerprint}),plan=JSON.parse(review.plan_json) as ImportPlan;
 if(plan.entries.some(e=>e.source.kind==='suppression'&&e.rejection))throw new RecordError(409,'Resolve all rejected suppression rows before applying any records.');
 if(!review.job_id){const p=importAuthority(this.actor);await this.db.prepare(`UPDATE crm_import_reviews SET safety_pending=1 WHERE id=? AND actor_id=? AND ${p.sql}`).bind(id,this.actor.operatorId,...p.params!).run();const job=await createD1ImportJob(plan,{...context,reviewedFingerprint:fingerprint,operationKey:id});await this.db.prepare(`UPDATE crm_import_reviews SET job_id=? WHERE id=? AND actor_id=? AND ${p.sql}`).bind(job.id,id,this.actor.operatorId,...p.params!).run();review=await this.review(id);}
 let job=await readD1ImportJob(review.job_id!,context);
 if(job.checkpoint===0)job=await applyD1ImportBatches(job.id,{...context,batchSize:1});
 // The first entry is the whole suppression set, committed atomically. Contact and send fences stay shut on failure.
 if(job.checkpoint>0){const p=importAuthority(this.actor);await this.db.prepare(`UPDATE crm_import_reviews SET safety_pending=0 WHERE id=? AND job_id=? AND EXISTS(SELECT 1 FROM ik_jobs WHERE id=? AND checkpoint>0) AND ${p.sql}`).bind(id,job.id,job.id,...p.params!).run();}
 if(job.state==='applying'||job.state==='queued'||job.state==='failed')job=await applyD1ImportBatches(job.id,context);
 if(job.state==='completed'&&!plan.diagnostics.some(item=>item.code==='HUBSPOT_FILE_EXPORT'))await this.db.batch([importOwnerNotice(this.db,job.id,this.actor.operatorId,importAuthority(this.actor))]);
 return {id,job};
 }
 async undo(id:string){const row=await this.review(id),context=this.context(row.namespace,undefined,true);if(!row.job_id){const p=importAuthority(this.actor);await this.db.prepare(`DELETE FROM crm_import_reviews WHERE id=? AND actor_id=? AND ${p.sql}`).bind(id,this.actor.operatorId,...p.params!).run();return {id,job:null};}
 const current=await readD1ImportJob(row.job_id,context),job=await (['completed','undoing','undone'].includes(current.state)?undoD1Import:rollbackD1Import)(row.job_id,context);
 if(['undone','rolled_back'].includes(job.state)){const p=importAuthority(this.actor);await this.db.prepare(`UPDATE crm_import_reviews SET safety_pending=0 WHERE id=? AND ${p.sql}`).bind(id,...p.params!).run();}
 return{id,job,undo:await this.undoReport(row.job_id,context)};
 }
}
export function summary(plan:ImportPlan){
 const reviewRow=importReviewRows(plan);
 const supportEntry=(kind:string)=>kind==='safety'||kind==='owner-mapping'||kind.endsWith('-owner')||['task-series','task-entry'].includes(kind);
 const owners=new Map(plan.entries.filter(entry=>entry.source.kind.endsWith('-owner')).map(entry=>[`${entry.source.kind}:${(entry.source.payload as any).sourceRowId}`,entry.effects[0]]));
 const reviewed=plan.entries.filter(entry=>!supportEntry(entry.source.kind)).map(entry=>{
  const kind=entry.source.kind.replace(/-reference$/,''),reference=entry.effects.find(effect=>effect.targetKind==='reference');
  const record=(reference?.value as any)?.row,company=entry.effects.find(effect=>effect.targetKind==='company'),review=reviewRow({...entry.source,kind});
  const displayName=review.displayName??(kind==='company'&&entry.source.sourceId.startsWith('company-name:')?(company?.value as any)?.row?.name:undefined);
  const ownerChange=(owners.get(`${kind}-owner:${entry.source.sourceId}`)?.value as any)?.history;
  const status=entry.rejection?'rejected' as const:reference&&record?.record_kind!=='suppression'?'linked' as const:entry.effects.length?'ready' as const:'linked' as const;
  return {entry,row:{
   ...ownerChange?{ownerChange}:{},kind,sourceId:entry.source.sourceId,
   ...displayName?{displayName}:{},...review.details?{details:review.details}:{},
   location:entry.source.location,status,reason:entry.rejection??entry.unmapped.map(m=>m.reason).join(' '),
   ...record&&['contact','company','deal'].includes(record.record_kind)?{recordKind:record.record_kind==='deal'?'opportunity':record.record_kind,recordId:record.record_id}:{},
  }};
 });
 const fileExport=hubspotFileReceipt(plan,reviewed);
 return {
  fingerprint:plan.fingerprint,owners:importOwnerSummary(plan),
  counts:{...plan.counts,input:plan.counts.input-plan.entries.filter(entry=>supportEntry(entry.source.kind)).length},
  rows:reviewed.map(({row})=>row),
  diagnostics:plan.diagnostics.filter(item=>item.code!=='HUBSPOT_SOURCE_ROW'),
  suppressed:(plan.entries[0].source.payload as any).emails.length,
  ...fileExport?{fileExport}:{},
 };
}
