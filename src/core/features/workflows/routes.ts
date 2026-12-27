import {retireMissingContacts} from './contact-repair';
import {staleVersion,withdrawnDefinition} from './contact-references';
import {ownerDelegations,pauseDelegation} from './owner-delegations';
import {presentRun} from './run-presentation';
import {saveWorkflowDraft} from './authoring';
import {isFullOperator} from '../access/identity-class';
import {retireDelegations} from './delegation';
import {pauseWorkflow,resumeWorkflowRun,undoWorkflowRun,undoWorkflowVersion} from './controls';
import {uncertainWebhook,workflowResumeStates} from './run-claims';
import {guard} from '../identity/store';
import type {ProviderFetch} from '../capture/providers/config';
import {Hono} from 'hono';
import {z} from 'zod';
import type {AuthenticatedOperator} from '../identity';
import {activateVersion,reviewVersion} from './review';
import {WorkflowError,type Version} from './contracts';
import {approvalRecordLabels} from './approval-labels';
import {activeWorkflowVersions,authorityFence,activeFence,owner,runById,eventById,record,workflowAudit,matches,sourceAvailable,rateFence,writeAllowance} from './repository';
import {workflowContext} from './planning';
import {processWorkflows} from './engine';
import {applyRecordPlan} from './record-writes';
import type {WorkflowRecordPlan} from './record-plans';
export function workflowRoutes(db:D1Database,options:{fetcher?:ProviderFetch;now?:()=>Date}={}){
 const app=new Hono<{Variables:{operator:AuthenticatedOperator}}>(),now=()=>options.now?.().toISOString()??new Date().toISOString();
 app.onError((error,c)=>{const status=error instanceof WorkflowError?error.status:error instanceof z.ZodError?400:('status' in error?Number(error.status):503);return c.json({error:error instanceof z.ZodError?error.issues.map(i=>i.message).join(' '):error.message},status as 400);});
 const actor=(c:{get:(key:'operator')=>AuthenticatedOperator})=>c.get('operator').operatorId;

 app.get('/access',async c=>{const a=actor(c);if(!await isFullOperator(db,a))throw new WorkflowError(403,'An active operator is required.');return c.json({manage:!!await db.prepare("SELECT 1 FROM operators WHERE id=? AND setup_owner=1 AND status='active'").bind(a).first()});});
 app.get('/',async c=>{await owner(db,actor(c));
  const activeVersions=await activeWorkflowVersions(db);
  // The first read after an upgrade must not echo an old draft's missing
  // contact, even before the next collection or review retires it in D1.
  const withdrawnVersions=(await db.prepare(`SELECT workflow_id AS workflowId,name,version
   FROM workflow_versions WHERE json_extract(definition_json,'$.withdrawn')='contact_erased' OR (${staleVersion})
   ORDER BY name,workflow_id,version`).all()).results;
  const workflows=(await db.prepare(`SELECT workflow_id,version,name,status,activated_at,
   CASE WHEN ${staleVersion} THEN ${withdrawnDefinition} ELSE definition_json END AS definition_json
   FROM workflow_versions v WHERE version=(SELECT max(version) FROM workflow_versions WHERE workflow_id=v.workflow_id)
   ORDER BY created_at,workflow_id`).all<Version>()).results.map(v=>{
    const definition=JSON.parse(v.definition_json),status=definition.withdrawn?'withdrawn':v.status;
    return {id:v.workflow_id,name:v.name,version:v.version,status,definition,activatedAt:v.activated_at,
     activeVersion:activeVersions.find(a=>a.id===v.workflow_id)?.version??null,needsReactivation:status==='needs_reactivation'};
   });
  const runs=(await db.prepare(`SELECT r.*,v.name,v.activated_at,e.occurred_at,${uncertainWebhook('r.id')} AS uncertain_webhook,COALESCE(o.title,c.name,b.name) AS record_label FROM workflow_runs r JOIN workflow_versions v ON v.workflow_id=r.workflow_id AND v.version=r.version LEFT JOIN workflow_events e ON e.id=r.event_id LEFT JOIN opportunities o ON r.record_type='opportunity' AND o.id=r.record_id LEFT JOIN contacts c ON r.record_type='contact' AND c.id=r.record_id LEFT JOIN companies b ON r.record_type='company' AND b.id=r.record_id WHERE r.status<>'ignored' ORDER BY r.created_at DESC,r.id DESC LIMIT 100`).all<any>()).results.map(r=>({id:r.id,workflowId:r.workflow_id,workflowName:r.name,version:r.version,recordId:r.record_id,recordType:r.record_type,recordLabel:r.record_label,recordHref:r.record_label?`/app/${r.record_type==='opportunity'?'opportunities':r.record_type==='company'?'companies':'contacts'}/${encodeURIComponent(r.record_id)}`:null,occurredAt:r.occurred_at,activatedAt:r.activated_at,status:r.status,reason:r.reason,dueAt:r.due_at,attempts:r.attempts,canResume:!r.uncertain_webhook&&workflowResumeStates.includes(r.status),outcome:JSON.parse(r.outcome_json)}));
  const approvals=(await db.prepare('SELECT a.*,e.evidence AS trigger_evidence,e.occurred_at AS trigger_time,e.id AS trigger_id FROM workflow_approvals a JOIN workflow_runs r ON r.id=a.run_id LEFT JOIN workflow_events e ON e.id=r.event_id ORDER BY a.created_at DESC LIMIT 100').all<any>()).results.map(a=>{const p=JSON.parse(a.plan_json);return {id:a.id,runId:a.run_id,recordId:a.record_id,recordType:p.recordType,field:p.field,before:p.before,after:p.after,evidence:a.trigger_evidence?`${a.trigger_evidence} at ${a.trigger_time} (event ${a.trigger_id})`:'Trigger evidence unavailable',status:a.status,approverId:a.approver_id};});return c.json({workflows,withdrawnVersions,runs,delegations:await ownerDelegations(db),approvals:await approvalRecordLabels(db,approvals)});
 });
 app.get('/records/:kind/:id/history',async c=>{await owner(db,actor(c));const kind=z.enum(['contact','company','opportunity']).parse(c.req.param('kind'));if(!await record(db,kind,c.req.param('id')))throw new WorkflowError(404,'Record not found.');return c.json({history:(await db.prepare("SELECT id,workflow_id AS workflowId,workflow_name AS workflowName,version,event_id AS eventId,field,before_json,after_json,actor_id AS actorId,occurred_at AS occurredAt,undone_at AS undoneAt FROM workflow_record_writes WHERE record_type=? AND record_id=? ORDER BY occurred_at DESC,rowid DESC LIMIT 100").bind(kind,c.req.param('id')).all<any>()).results.map(({before_json,after_json,...r})=>({...r,source:'workflow',before:JSON.parse(before_json),after:JSON.parse(after_json)}))});});
 app.get('/approvals',async c=>{const a=actor(c);if(!await isFullOperator(db,a))throw new WorkflowError(403,'An active operator is required to read workflow approvals.');const kind=c.req.query('recordType'),id=c.req.query('recordId');if(kind&&!['contact','company','opportunity'].includes(kind))throw new WorkflowError(400,'Choose a record type.');const where=['a.approver_id=?',"a.status='pending'"],args:string[]=[a];if(id){where.push('a.record_id=?');args.push(id);}const rows=(await db.prepare(`SELECT a.*,v.name,v.version,e.evidence AS trigger_evidence,e.occurred_at AS trigger_time,e.id AS trigger_id FROM workflow_approvals a JOIN workflow_runs r ON r.id=a.run_id JOIN workflow_versions v ON v.workflow_id=r.workflow_id AND v.version=r.version LEFT JOIN workflow_events e ON e.id=r.event_id WHERE ${where.join(' AND ')} ORDER BY a.created_at,a.id LIMIT 100`).bind(...args).all<any>()).results;return c.json({approvals:await approvalRecordLabels(db,rows.map(a=>{const p=JSON.parse(a.plan_json);return {id:a.id,runId:a.run_id,recordId:a.record_id,recordType:p.recordType,workflowName:a.name,version:a.version,field:p.field,before:p.before,after:p.after,evidence:a.trigger_evidence?`${a.trigger_evidence} at ${a.trigger_time} (event ${a.trigger_id})`:'Trigger evidence unavailable',status:a.status,createdAt:a.created_at};}).filter(a=>!kind||a.recordType===kind))});});
 app.get('/field-policies',async c=>{await owner(db,actor(c));return c.json({policies:(await db.prepare('SELECT record_type AS recordType,field,needs_approval AS needsApproval FROM workflow_field_policies ORDER BY 1,2').all()).results});});
 app.post('/field-policies',async c=>{const a=actor(c),authority=await owner(db,a),p=z.object({recordType:z.enum(['contact','company','opportunity']),field:z.string().min(1).max(100),needsApproval:z.boolean()}).strict().parse(await c.req.json());await db.batch([authorityFence(db,a,authority.version),db.prepare('INSERT INTO workflow_field_policies VALUES(?,?,?) ON CONFLICT(record_type,field) DO UPDATE SET needs_approval=excluded.needs_approval').bind(p.recordType,p.field,Number(p.needsApproval)),workflowAudit(db,a,'field_policy','workspace',p,now())]);return c.json({saved:true});});
 const save=async(c:any,id?:string)=>c.json(await saveWorkflowDraft(db,actor(c),await c.req.json(),now(),id));
 app.post('/',c=>save(c));
 app.post('/process',async c=>{await owner(db,actor(c));await processWorkflows(db,{at:options.now?.().toISOString(),fetcher:options.fetcher});return c.json({processed:true});});
 app.get('/runs/:id',async c=>{await owner(db,actor(c));const r=await runById(db,c.req.param('id')),e=await eventById(db,r.event_id),steps=(await db.prepare('SELECT * FROM workflow_steps WHERE run_id=? ORDER BY ordinal').bind(r.id).all()).results;return c.json({run:r,event:e,steps,plan:JSON.parse(r.plan_json),outcome:JSON.parse(r.outcome_json),presentation:await presentRun(db,r,e,steps,actor(c))});});
 app.post('/runs/:id/resume',async c=>c.json(await resumeWorkflowRun(db,actor(c),c.req.param('id'),now())));
 app.post('/runs/:id/undo',async c=>c.json(await undoWorkflowRun(db,actor(c),c.req.param('id'),now())));

 for(const decision of ['accept','decline'] as const)app.post(`/approvals/:id/${decision}`,async c=>{
  const a=actor(c),id=c.req.param('id'),approval=await db.prepare('SELECT * FROM workflow_approvals WHERE id=?').bind(id).first<any>();if(!approval)throw new WorkflowError(404,'Approval item not found.');if(approval.approver_id!==a)throw new WorkflowError(403,'Only the named approver can decide this item.');if(approval.status!=='pending')throw new WorkflowError(409,'This item is no longer pending.');if(Date.parse(approval.created_at)<=Date.parse(now())-7*86400000){await db.prepare("UPDATE workflow_approvals SET status='expired',decided_at=? WHERE id=?").bind(now(),id).run();throw new WorkflowError(409,'The approval expired after seven days.');}
  if(decision==='accept'){await retireDelegations(db);await retireMissingContacts(db);}
  const r=await runById(db,approval.run_id);if(!['needs_approval','queued','running'].includes(r.status))throw new WorkflowError(409,'The workflow run is no longer awaiting approval.');const v=await db.prepare('SELECT * FROM workflow_versions WHERE workflow_id=? AND version=?').bind(r.workflow_id,r.version).first<Version>(),e=await eventById(db,r.event_id);if(!v||v.status!=='active'||!e)throw new WorkflowError(409,'Workflow version or trigger is no longer active.');const activator=await owner(db,r.owner_id);if(activator.version!==v.authority_version)throw new WorkflowError(403,'Activator authority changed; re-activation is required.');const row=await record(db,r.record_type,r.record_id);if(!row||!matches(row,JSON.parse(v.definition_json),now()))throw new WorkflowError(409,'condition no longer true');
  if(decision==='accept'&&!await sourceAvailable(db,e,r.owner_id,JSON.parse(v.definition_json)))throw new WorkflowError(409,'Trigger evidence is no longer available.');
  const p=JSON.parse(approval.plan_json) as WorkflowRecordPlan;if(decision==='accept'){const limit=JSON.parse(v.definition_json).writeLimitPerHour??10000,allowance=await writeAllowance(db,v.workflow_id,now(),limit);if(!allowance.available)throw new WorkflowError(429,`Hourly record write limit ${limit}; next window ${allowance.nextAt}`);const ctx=workflowContext(db,v,e,r.id,now(),0);ctx.approvedWriteId=p.id;ctx.writeFences=[db.prepare("INSERT INTO runtime_controls(name,value) VALUES('workflow_chain',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value").bind(r.chain_json),rateFence(db,v.workflow_id,now(),JSON.parse(v.definition_json).writeLimitPerHour??10000),authorityFence(db,r.owner_id,v.authority_version!),activeFence(db,v),guard(db,{sql:"EXISTS(SELECT 1 FROM workflow_approvals WHERE id=? AND status='pending' AND approver_id=?) AND EXISTS(SELECT 1 FROM operators WHERE id=? AND status='active') AND EXISTS(SELECT 1 FROM workflow_runs WHERE id=? AND status IN('needs_approval','queued','running'))",args:[id,a,a,r.id]})];ctx.afterWriteStatements=[db.prepare("UPDATE workflow_approvals SET status='accepted',decided_at=?,decided_by=? WHERE id=? AND status='pending'").bind(now(),a,id),workflowAudit(db,a,'approved',r.workflow_id,{runId:r.id,approvalId:id},now()),db.prepare("DELETE FROM runtime_controls WHERE name='workflow_chain'")];await applyRecordPlan(ctx,p);}else await db.prepare("UPDATE workflow_approvals SET status='declined',decided_at=?,decided_by=? WHERE id=? AND status='pending'").bind(now(),a,id).run();await db.prepare("UPDATE workflow_runs SET status='queued',reason='Approval decision recorded',due_at=?,updated_at=? WHERE id=? AND status='needs_approval' AND NOT EXISTS(SELECT 1 FROM workflow_approvals WHERE run_id=? AND status='pending')").bind(now(),now(),r.id,r.id).run();return c.json({decided:true});
 });
 app.post('/:id/preview',async c=>{
  const {continuation}=z.object({continuation:z.string().min(1).optional()}).strict().parse(c.req.raw.body?await c.req.json():{});
  return c.json(await reviewVersion(db,actor(c),c.req.param('id'),now(),continuation));
 });
 app.post('/:id/activate',async c=>{
  const {previewId}=z.object({previewId:z.string()}).strict().parse(await c.req.json());
  return c.json(await activateVersion(db,actor(c),c.req.param('id'),previewId,now()));
 });
 app.post('/:id/pause-delegation',async c=>{
  const target=z.object({version:z.number().int().positive(),previewId:z.string().min(1)}).strict().parse(await c.req.json());
  return c.json(await pauseDelegation(db,actor(c),c.req.param('id'),target,now()));
 });
 app.post('/:id/pause',async c=>c.json(await pauseWorkflow(db,actor(c),c.req.param('id'),now())));
 app.post('/:id/undo',async c=>c.json(await undoWorkflowVersion(db,actor(c),c.req.param('id'),z.object({version:z.number().int().positive(),from:z.iso.datetime(),to:z.iso.datetime()}).strict().parse(await c.req.json()),now())));
 app.post('/:id',c=>save(c,c.req.param('id')));
 return app;
}
