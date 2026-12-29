import {savedHubSpot,savedPipedrive} from './saved-pulls';
import {connectedReviewAuthority} from './pipedrive/authority';
import type {ConnectedSource} from './source';
import type {D1Sql} from '../../../modules/import-kit/d1/index';
import {ownerKinds,writeOwnerTarget,removeOwnerTarget} from './owner-targets';
import {importOwnerNotice,withdrawImportOwnerNotice} from './owner-notices';
import { createD1ImportJob,applyD1ImportBatches,readD1ImportJob,undoD1Import,rollbackD1Import,readD1ImportUndoReport,type D1ImportContext,type ImportPlan } from '../../../modules/import-kit/d1/index';
import {importAuthority,type ImportActor} from './authority';
import { createId } from '../../shared/ids';
import { RecordError } from '../records/shared';
import { prepareImport } from './planner';
import {stillInOrbit} from './loaded-before';
import { targets,sql } from './targets';
import { prepareUndo } from './undo';
import {permissionHolds,stopRemove} from './targets-stop';
import {rememberStops} from '../outreach/stops';
import {reviewStatements,reviewPlan,screenedReview} from './reviews';
import {importOwnerSummary} from './owners';
import {importReviewRows} from './review-labels';
import {planTotals} from './plan-totals';
import type { ImportInput } from './contracts';
export {importAuthority} from './authority';
/** 400 rows that write nothing take a step about as long as 100 new records. */
const stepRows=100,fewestRows=10,longestStep=400;
/** Every step reads the whole plan again, so new records go 100 at a time, together with the rows between them that write nothing. Rows too large to travel together, such as long letters, go in smaller
 * steps; a refused step has saved nothing. */
async function inSteps<T>(step:(batchSize:number)=>Promise<T>,first=stepRows){
 for(let rows=first;;rows=Math.max(fewestRows,Math.floor(rows/3)))try{return await step(rows);}
  catch(error){if(rows===fewestRows||!/_(TRANSPORT|VALUE|STATEMENT)_LIMIT$/.test((error as Error).message))throw error;}
}
export class ImportRepository {
 constructor(readonly db:D1Database,readonly actor:ImportActor){}
 context(namespace:string,review?:{id:string;fingerprint:string;currency?:string},undo?:{released:string[]}):D1ImportContext{return{destination:'workspace',namespace,mappingVersion:'orbit-csv-v1',batchSize:10,maxBatches:1,reversalPolicy:'preserve-conflicts',storage:{database:this.db,targets:{...targets,write:target=>ownerKinds.includes(target.targetKind)?writeOwnerTarget(target,undo?this.actor.operatorId:undefined):targets.write(target),remove:(destination,kind,id)=>ownerKinds.includes(kind)?removeOwnerTarget(kind,id,undo?this.actor.operatorId:undefined):kind==='suppression'?stopRemove(id,undo?.released):targets.remove(destination,kind,id),preparePreservedUndo:prepareUndo}},authorization:{principalId:this.actor.operatorId,predicate:(_action,destination)=>{if(destination!=='workspace')return sql('0');const p=importAuthority(this.actor);
  if(!review)return p;
  const connection=connectedReviewAuthority(review.id);
  const currency=review.currency?sql("EXISTS(SELECT 1 FROM workspace_settings WHERE id='workspace' AND currency=?)",review.currency):sql("1");
  return sql(`(${p.sql}) AND EXISTS(SELECT 1 FROM crm_import_reviews WHERE id=? AND actor_id=? AND fingerprint=? AND plan_json<>'null')
   AND (NOT EXISTS(SELECT 1 FROM crm_import_hubspot_reviews h WHERE h.review_id=?) OR
    (EXISTS(SELECT 1 FROM operators WHERE id=? AND setup_owner=1) AND EXISTS(SELECT 1 FROM crm_import_hubspot_reviews h JOIN crm_import_hubspot_pulls p ON p.id=h.pull_id JOIN crm_import_hubspot_connection c ON c.id=p.connection_id WHERE h.review_id=? AND p.state='reviewable' AND c.state='connected' AND c.secret_ciphertext IS NOT NULL)))
   AND (${connection.sql}) AND (${currency.sql})`,...p.params!,review.id,this.actor.operatorId,review.fingerprint,
    review.id,this.actor.operatorId,review.id,...connection.params!,...currency.params!);
 }}};}
 async authorized(){const p=importAuthority(this.actor);if(!(await this.db.prepare(`SELECT (${p.sql}) AS ok`).bind(...p.params!).first<{ok:number}>())?.ok)throw new RecordError(403,'A current full native operator session is required.');}
 async dryRun(input:ImportInput,originals:import('../../../modules/import-kit/d1/index').SourceBundle['artifacts']=[],connected?:ConnectedSource,authority?:D1Sql,extra?:(id:string,review:ReturnType<typeof summary>)=>D1PreparedStatement[]){await this.authorized();const {plan,refusedLinks,privacyFence,...more}=await prepareImport(input,this.context(`orbit:${input.vendor}:${input.account}`),originals,connected),id=createId(),p=importAuthority(this.actor);
 const review=summary(plan);
 await this.db.batch([privacyFence,...reviewStatements(this.db,id,this.actor.operatorId,plan,authority?sql(`(${p.sql}) AND (${authority.sql})`,...p.params!,...authority.params!):p),...extra?.(id,review)??[]]);
 // The native response can point to the exact source line during review.
 // Agent call outcomes are durable, so never copy a refused buyer ID into one.
 if(!('agent' in this.actor))for(const row of review.rows)if(row.kind==='deal'&&row.status==='rejected')row.reason=refusedLinks.get(row.sourceId)??row.reason;
 return{id,...review,...more};
 }
 async review(id:string,reversing=false){
  await this.authorized();
  const row=await this.db.prepare(`SELECT r.*,h.pull_id AS hubspot,p.pull_id AS pipedrive FROM crm_import_reviews r
   LEFT JOIN crm_import_hubspot_reviews h ON h.review_id=r.id LEFT JOIN crm_import_pipedrive_reviews p ON p.review_id=r.id
   WHERE r.id=? AND r.actor_id=?`).bind(id,this.actor.operatorId).first<{id:string;namespace:string;fingerprint:string;plan_json:string;job_id:string|null;safety_pending:number;hubspot:string|null;pipedrive:string|null}>();
  if(!row)throw new RecordError(404,'Import review not found for this operator.');
  // Even a withdrawn review can have live pages. Conversely a screened
  // CSV plan may have been built from an unchecked provider snapshot.
  const pull=row.hubspot?await savedHubSpot(this.db,this.actor,row.hubspot):row.pipedrive?await savedPipedrive(this.db,this.actor,row.pipedrive):null;
  const fence=connectedReviewAuthority(id),available=(await this.db.prepare(`SELECT (${fence.sql}) AS ok`).bind(...fence.params!).first<{ok:number}>())?.ok;
  const active=pull?.state==='reviewable'||pull?.state==='ready';
  const body=reversing&&row.job_id&&available?await reviewPlan(this.db,id,row.plan_json)
   :pull?.removed?'null':await screenedReview(this.db,id,row.plan_json,importAuthority(this.actor),active);
  const erased=available||pull?.state==='withdrawn'||body==='null';
  return {...row,sourceWithdrawalReason:erased?'erasure':'connection',plan_json:available?body:'null'};
 }
 async list(){await this.authorized();return(await this.db.prepare('SELECT r.id,r.namespace,r.created_at,r.safety_pending,j.state,j.error FROM crm_import_reviews r LEFT JOIN ik_jobs j ON j.id=r.job_id WHERE r.actor_id=? ORDER BY r.created_at DESC LIMIT 50').bind(this.actor.operatorId).all()).results;}
 async undoReport(id:string,context:D1ImportContext){const dispositions=[];let offset=0;for(;;){const page=await readD1ImportUndoReport(id,context,{offset,limit:1000});dispositions.push(...page.dispositions.map(d=>({targetKind:d.targetKind,targetId:d.targetId,disposition:d.disposition,reason:d.reason})));if(page.nextOffset===null)break;offset=page.nextOffset;}return{dispositions};}
 async status(id:string){
  const row=await this.review(id),context=this.context(row.namespace);
  const job=row.job_id?await readD1ImportJob(row.job_id,context):null;
  // Before reversal there are no dispositions. Reading the reversal ledger for
  // a large applied import needlessly loads the whole custody inventory.
  const undo=job?['undoing','undone','rolling_back','rolled_back'].includes(job.state)
   ?await this.undoReport(job.id,context):{dispositions:[]}:null;
  return {id,...row.plan_json==='null'?{sourceWithdrawn:true,sourceWithdrawalReason:row.sourceWithdrawalReason}:summary(JSON.parse(row.plan_json)),job,undo};
 }
 async apply(id:string,fingerprint:string){let review=await this.review(id);if(review.plan_json==='null')throw new RecordError(409,'Source review or connection authority was withdrawn. Start a new import from current source data.');if(review.fingerprint!==fingerprint)throw new RecordError(409,'The dry run changed. Review it again.');const plan=JSON.parse(review.plan_json) as ImportPlan;
 // Use saved source values so reviews written by earlier versions get the same fence.
 const currencies=new Set(plan.entries.filter(entry=>entry.source.kind==='deal'&&!entry.rejection&&entry.effects.length)
  .map(entry=>{const payload=entry.source.payload as {data?:{currency?:string};valuedIn?:{currency:string}};return payload.valuedIn?.currency??payload.data?.currency?.toUpperCase();}).filter((value):value is string=>!!value));
 const [currency]=currencies;
 if(currencies.size>1||currency&&currency!==await this.db.prepare("SELECT currency FROM workspace_settings WHERE id='workspace'").first('currency'))
  throw new RecordError(409,'The workspace currency differs from the reviewed deals. Review the source amounts again.');
 const context=this.context(review.namespace,{id,fingerprint,currency});
 if(plan.entries.some(e=>e.source.kind==='suppression'&&e.rejection))throw new RecordError(409,'Resolve all rejected suppression rows before applying any records.');
 if(!review.job_id&&!await stillInOrbit(this.db,plan))throw new RecordError(409,'Records from an earlier import that these rows count on are gone from Orbit since this dry run. Run it again.');
 if(!review.job_id){const p=importAuthority(this.actor);await this.db.prepare(`UPDATE crm_import_reviews SET safety_pending=1 WHERE id=? AND actor_id=? AND ${p.sql}`).bind(id,this.actor.operatorId,...p.params!).run();const job=await createD1ImportJob(plan,{...context,reviewedFingerprint:fingerprint,operationKey:id});await this.db.prepare(`UPDATE crm_import_reviews SET job_id=? WHERE id=? AND actor_id=? AND ${p.sql}`).bind(job.id,id,this.actor.operatorId,...p.params!).run();review=await this.review(id);}
 let job=await readD1ImportJob(review.job_id!,context);
 if(job.checkpoint===0)job=await applyD1ImportBatches(job.id,{...context,batchSize:1});
 // The first entry is the whole suppression set, committed atomically. Contact and send fences stay shut on failure.
 if(job.checkpoint>0){const p=importAuthority(this.actor);await this.db.prepare(`UPDATE crm_import_reviews SET safety_pending=0 WHERE id=? AND job_id=? AND EXISTS(SELECT 1 FROM ik_jobs WHERE id=? AND checkpoint>0) AND ${p.sql}`).bind(id,job.id,job.id,...p.params!).run();}
 if(job.state==='applying'||job.state==='queued'||job.state==='failed'){
  // A record that is applied once more carries the earlier import's own proof with it, and 100 of those never fit. Trying them first costs more than the step.
  const {id:jobId}=job,next=plan.entries.slice(job.checkpoint,job.checkpoint+longestStep),writing=next.filter(entry=>entry.effects.length);
  const repeated=await this.db.prepare('SELECT 1 found FROM ik_sources WHERE identity IN(SELECT value FROM json_each(?)) LIMIT 1').bind(JSON.stringify(writing.slice(0,stepRows).map(entry=>entry.identity))).first('found');
  job=await inSteps(batchSize=>applyD1ImportBatches(jobId,{...context,batchSize}),repeated?fewestRows:writing.length>stepRows?next.indexOf(writing[stepRows]):longestStep);
 }
 if(job.state==='completed')await this.db.batch([importOwnerNotice(this.db,job.id,this.actor.operatorId,importAuthority(this.actor))]);
 return {id,job};
 }
 async undo(id:string){const row=await this.review(id,true),context=this.context(row.namespace,undefined,{released:row.job_id&&row.plan_json!=='null'?permissionHolds(JSON.parse(row.plan_json)):[]});if(!row.job_id){const p=importAuthority(this.actor);await this.db.prepare(`DELETE FROM crm_import_reviews WHERE id=? AND actor_id=? AND ${p.sql}`).bind(id,this.actor.operatorId,...p.params!).run();return {id,job:null};}
 const current=await readD1ImportJob(row.job_id,context);
 // Whoever asked to be left alone keeps the time and the place of it once the import's own list is gone.
 if(!['undoing','undone','rolling_back','rolled_back'].includes(current.state))await rememberStops(this.db);
 const reverse=['completed','undoing','undone'].includes(current.state)?undoD1Import:rollbackD1Import,job=await inSteps(batchSize=>reverse(current.id,{...context,batchSize}));
 if(['undone','rolled_back'].includes(job.state)){const p=importAuthority(this.actor);await this.db.batch([this.db.prepare(`UPDATE crm_import_reviews SET safety_pending=0 WHERE id=? AND ${p.sql}`).bind(id,...p.params!),withdrawImportOwnerNotice(this.db,job.id,p)]);}
 return{id,job,undo:await this.undoReport(row.job_id,context)};
 }
}
export function summary(plan:ImportPlan){const reviewRow=importReviewRows(plan);return{fingerprint:plan.fingerprint,owners:importOwnerSummary(plan),counts:{...plan.counts,input:plan.counts.input-1-plan.entries.filter(e=>e.source.kind.endsWith('-owner')||e.source.kind==='owner-mapping'||['task-series','task-entry'].includes(e.source.kind)).length},rows:plan.entries.filter(e=>e.source.kind!=='safety'&&e.source.kind!=='owner-mapping'&&!['task-series','task-entry'].includes(e.source.kind)&&!e.source.kind.endsWith('-owner')).map(e=>{const kind=e.source.kind.replace(/-reference$/,''),reference=e.effects.find(effect=>effect.targetKind==='reference'),record=(reference?.value as any)?.row,company=e.effects.find(effect=>effect.targetKind==='company'),before=e.source.payload as {broughtBefore?:boolean;record?:string},review=reviewRow({...e.source,kind}),displayName=review.displayName??(kind==='company'&&e.source.sourceId.startsWith('company-name:')?(company?.value as any)?.row?.name:undefined);const owner=plan.entries.find(item=>item.source.kind===`${kind}-owner`&&(item.source.payload as any).sourceRowId===e.source.sourceId)?.effects[0],ownerChange=(owner?.value as any)?.history;return{...ownerChange?{ownerChange}:{},kind,sourceId:e.source.sourceId,...displayName?{displayName}:{},...review.details?{details:review.details}:{},location:e.source.location,status:e.rejection?'rejected':reference&&record?.record_kind!=='suppression'?'linked':e.effects.length?'ready':'linked',reason:e.rejection??e.unmapped.map(m=>m.reason).join(' '),...record&&['contact','company','deal'].includes(record.record_kind)?{recordKind:record.record_kind==='deal'?'opportunity':record.record_kind,recordId:record.record_id}:before.broughtBefore&&before.record&&['contact','company','deal'].includes(kind)?{recordKind:kind==='deal'?'opportunity':kind,recordId:before.record}:{}};}),diagnostics:plan.diagnostics,...planTotals(plan),suppressed:(plan.entries[0].source.payload as any).emails.length};}
