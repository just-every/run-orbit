import {activation} from './delegation';
import {isFullOperator} from '../access/identity-class';
import {planRecordAction,validateAction,type WorkflowContext,type WorkflowRecordPlan,type WorkflowRecordAction} from './record-plans';
import {planEffect,declaredWebhook,type EffectPlan} from './effects';
import type {WorkflowRecordReference} from './record-types';
import {WorkflowError,type Version,type Event,type Definition,type Action} from './contracts';
export interface PlannedAction {action:Action;writes:WorkflowRecordPlan[];effect?:EffectPlan;error?:string;stampedAt?:string}
export const recordKinds=new Set(['set','copy','stamp','clear','add','subtract','move_stage','create_record']);
export function workflowContext(db:D1Database,v:Version,e:Event,runId:string,at:string,index:number):WorkflowContext{return {db,delegatedOperation:activation(v)?.operationId,actorId:v.activated_by??v.created_by,workflowId:v.workflow_id,workflowName:v.name,version:v.version,eventId:e.id,occurredAt:e.occurred_at,runAt:at,runId,recordId:e.record_id,recordType:e.record_type,evidence:e.evidence,actionIndex:index};}
export async function validateDefinition(db:D1Database,actor:string,d:Definition){
 if(d.trigger.kind==='enrichment')throw new WorkflowError(400,'Authorized enrichment signals require ENRICH-001 setup.');
 for(const c of d.conditions)if(!/^(custom:[a-z][a-z0-9_]*|[a-z][a-z0-9_]*)$/.test(c.field))throw new WorkflowError(400,'Choose a record field.');
 for(const a of d.actions){if(a.approverId&&!await isFullOperator(db,a.approverId))throw new WorkflowError(400,'Choose an active operator as the approval assignee.');if(recordKinds.has(a.kind))await validateAction(db,actor,a as WorkflowRecordAction,d.trigger.recordType);else if(a.kind==='webhook'){if(!a.url)throw new WorkflowError(400,'Declare a webhook URL.');declaredWebhook(a.url);}else if(['notify','create_task','remind_task'].includes(a.kind)&&!a.title?.trim())throw new WorkflowError(400,'Enter action content.');}
}
export async function planActions(db:D1Database,v:Version,e:Event,runId:string,at:string,options:{historical?:boolean}={}):Promise<PlannedAction[]>{
 const d=JSON.parse(v.definition_json) as Definition,plans:PlannedAction[]=[],plannedValues=new Map<string,Record<string,unknown>>(),plannedSources=new Map<string,WorkflowRecordReference[]>();
 const formValues=e.kind==='form_submitted'?JSON.parse(await db.prepare('SELECT values_json FROM marketing_form_submissions WHERE id=?').bind(e.id.split(':')[0]).first<string>('values_json')??'{}'):undefined;
 // A narrow action on one company does not need every associated contact
 // and deal snapshot. Creation can have nested copy descriptors.
 const rootOnly=d.actions.every(a=>a.kind!=='create_record'&&(!a.target||a.target==='trigger')&&
  (!a.sourceTarget||a.sourceTarget==='trigger'||a.sourceTarget==='form'));
 const snapshots=(await db.prepare(`SELECT record_type,record_id,values_json FROM workflow_event_snapshots
  WHERE event_id=? ${rootOnly?'AND record_type=? AND record_id=?':''}`)
  .bind(e.id,...(rootOnly?[e.record_type,e.record_id]:[])).all<{record_type:string;record_id:string;values_json:string}>()).results;
 const triggerSnapshots=new Map(snapshots.map(s=>[`${s.record_type}:${s.record_id}`,JSON.parse(s.values_json)]));
 const context=(index:number)=>({...workflowContext(db,v,e,runId,at,index),plannedValues,plannedSources,formValues,triggerSnapshots,previewHistorical:options.historical});
 for(const [index,a]of d.actions.entries()){
  try{
   if(recordKinds.has(a.kind)){plans.push({action:a,writes:await planRecordAction(context(index),a as WorkflowRecordAction)});continue;}
   const effect=await planEffect(db,a,{record_id:e.record_id,record_type:e.record_type,workflow_id:v.workflow_id},index);
   if(a.kind==='assign_owner'&&e.record_type==='opportunity'){const action={kind:'set',field:'owner_id',value:effect.ownerId} as WorkflowRecordAction;plans.push({action:a,writes:await planRecordAction(context(index),action),effect});}else plans.push({action:a,writes:[],effect});
  }catch(error){plans.push({action:a,writes:[],error:(error as Error).message});}
 }
 return plans;
}
