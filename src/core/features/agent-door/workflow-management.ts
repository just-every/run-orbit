import {defineTool,type ToolContext,type ClassAndFacts} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {sha256} from '../identity/store';
import {pauseWorkflow} from '../workflows/controls';
import {WorkflowError,type Version} from '../workflows/contracts';
import {activation,eligibleDrafts,grantFence,internalDraft,sameGrant,type DelegatedReview,type Grant} from '../workflows/delegation';
import {currentVersion,owner} from '../workflows/repository';
import {activateVersion,previewInputs,recheckVersion,reviewedDraft,reviewVersion} from '../workflows/review';
import {refused} from './answers';
import {AgentAccess,agentDatabase} from './native-access';
import {objectSchema,outputSchema,standard,string} from './records';
import {signedExecution} from './signed-execution';

type Args=Record<string,unknown>;
type Verb='drafts'|'preview'|'recheck'|'activate'|'pause';
const required={drafts:['records:read'],preview:['records:read'],recheck:['records:read'],activate:['records:read','records:write'],pause:[]};
const live=():ClassAndFacts[]=>[{class:'live',facts:{service:'workflows',measure:1}}];
const target=(args:Args)=>({kind:'workflow',id:String(args.id)});
const fields={id:string,version:{type:'integer',minimum:1}};
const common={readOnly:false,untrusted:true,outputSchema,target,clauses:['AUTO-003','AUTO-005','SURFACE-008']};

// The read's native target binds the immutable preview to the exact signed
// sequence, even if Business adopts the same policy document again.
const recheckTarget=(args:Args,grant:Grant)=>sha256(JSON.stringify([
 args.id,args.version,args.preview_id,grant.principal,grant.epoch,grant.settings,grant.sequence
]));

function reviewKind(v:Version,args:Args,delegated:DelegatedReview){
 if(v.status==='active'){
  if(v.version!==delegated.version||!sameGrant(activation(v),delegated.grant))
   throw new WorkflowError(409,'Choose this delegation’s current activation.');
  return 'workflow_activation';
 }
 previewInputs(v,String(args.preview_id),delegated);
 return 'workflow_preview';
}

async function admit(bindings:PlatformBindings,ctx:ToolContext,verb:Verb,args:Args,executing=false){
 const missing=required[verb].filter(scope=>!ctx.scopes.includes(scope));
 if(missing.length)throw refused('insufficient_scope',{scope:missing.join(' ')});
 if(ctx.door!=='mcp'||!ctx.consent||!ctx.clientId||!bindings.RER_OWNER_CLAIM_ISSUER)throw refused('resource_unavailable');
 const access=new AgentAccess(bindings,ctx),actor=await access.fullOperator(),db=bindings.DB;
 await owner(db,ctx.person.id);
 const principal=await sha256(JSON.stringify([ctx.person.id,ctx.agent.id,ctx.agent.specialist,ctx.consent,ctx.clientId]));
 const state=await db.prepare(`SELECT json_extract(s.envelope,'$.seq') AS sequence,b.rev AS settings
  FROM agent_door_state s JOIN bs_settings b ON b.singleton=1 AND b.stopped=0 WHERE s.id=1`)
  .first<{sequence:number;settings:number}>();
 if(!state)throw refused('resource_unavailable');
 const grant={principal,epoch:actor.policyEpoch,...state};
 const delegated:DelegatedReview={version:Number(args.version),grant,operationId:ctx.operationId};
 if(verb==='activate'&&typeof args.recheck_id==='string'){
  const id=args.recheck_id;
  const read=signedExecution({...ctx,operationId:id},'orbit.workflows.recheck',true);
  delegated.recheck={id,fence:{sql:`EXISTS(${read.sql}
   AND json_extract(d.row,'$.outcome')='done' AND json_extract(d.row,'$.door')='mcp'
   AND json_extract(d.row,'$.resource.kind')='workflow_preview'
   AND json_extract(d.row,'$.resource.id')=? AND json_extract(d.row,'$.consent')=?)`,
   args:[...read.bindings,await recheckTarget(args,grant),ctx.consent]}};
 }
 const guard=grantFence(grant);
 if(verb!=='pause'&&!await db.prepare('SELECT 1 WHERE '+guard.sql).bind(...guard.args).first())throw refused('resource_unavailable');
 // A key belongs to one agent in the door. Do not return a pending or
 // completed call to a different consent issued to the same agent.
 if(ctx.idempotencyKey&&await db.prepare(`SELECT 1 FROM agent_door_calls c JOIN agent_door_audit d ON d.id=c.decision_id
  WHERE c.agent=? AND c.key=? AND (json_extract(d.row,'$.consent') IS NOT ?
   OR json_extract(d.row,'$.agent.specialist') IS NOT ?)`)
  .bind(ctx.agent.id,ctx.idempotencyKey,ctx.consent,ctx.agent.specialist??null).first())throw refused('resource_unavailable');
 if(executing){
  const collecting=(verb==='drafts'||verb==='recheck')&&ctx.approvers.length>0;
  const decision=signedExecution(ctx,'orbit.workflows.'+verb,collecting),key=crypto.randomUUID();
  const decisionArgs:(string|number)[]=[...decision.bindings];
  if(verb==='recheck'){
   // A receipt for a consumed preview is never a fresh draft inspection.
   decision.sql+=` AND json_extract(d.row,'$.resource.id')=? AND json_extract(d.row,'$.resource.kind')=(
    SELECT CASE status WHEN 'active' THEN 'workflow_activation' WHEN 'draft' THEN 'workflow_preview' END
    FROM workflow_versions WHERE workflow_id=? AND version=?)`;
   decisionArgs.push(await recheckTarget(args,grant),String(args.id),delegated.version);
  }
  access.addDependencyFences(actor,[
   {sql:`INSERT INTO access_write_guards VALUES(?,CASE WHEN EXISTS(${decision.sql} AND json_extract(d.row,'$.consent')=?)
     ${verb==='pause'?'':'AND '+guard.sql} THEN 1 ELSE 0 END)`,
    bindings:[key,...decisionArgs,ctx.consent,...(verb==='pause'?[]:guard.args)]},
   {sql:'DELETE FROM access_write_guards WHERE id=?',bindings:[key]}
  ],'workflow-decision');
 }
 return {db:executing?agentDatabase(db,access,actor,ctx):db,delegated,id:String(args.id),actor:ctx.person.id};
}

async function running(db:D1Database,id:string,args:Args,delegated:DelegatedReview){
 const v=await db.prepare("SELECT * FROM workflow_versions WHERE workflow_id=? AND version=? AND status='active'")
  .bind(id,delegated.version).first<Version>();
 const active=v&&activation(v);
 if(!v||!active||active.operationId!==args.activation_id||active.principal!==delegated.grant.principal)
  throw new WorkflowError(409,'Choose the current activation made with this delegation.');
 return v;
}

export function workflowManagement(bindings:PlatformBindings,native:<T>(work:()=>Promise<T>)=>Promise<T>){
 const inspect=async(verb:Verb,args:Args,ctx:ToolContext,stage:'classify'|'summary')=>{
  const {db,id,delegated}=await admit(bindings,ctx,verb,args);
  if(verb==='pause'){
   const v=await running(db,id,args,delegated);
   return {target:{id,name:v.name},items:[ctx.origin,'Pause version '+v.version,'Activation '+args.activation_id]};
  }
  const v=await currentVersion(db,id),definition=internalDraft(v,delegated.version);
  const items=[ctx.origin,'Version '+v.version,JSON.stringify(definition)];
  if(verb==='activate'){
   // A policy change can itself block live. Classify the same manager's
   // exact draft first, then require current evidence before any hold or run.
   const review=stage==='classify'?previewInputs(v,String(args.preview_id),delegated)
    :await reviewedDraft(db,v,String(args.preview_id),delegated);
   items.push('Preview '+v.preview_id,JSON.stringify(review.counts),'Standing internal changes until paused or authority ends');
   if(delegated.recheck)items.push('Recheck '+delegated.recheck.id);
  }
  return {target:{id,name:v.name},items};
 };
 const admission=(verb:Verb)=>({
  revision:(args:Args,ctx:ToolContext)=>native(async()=>{
   const {db,id,delegated}=await admit(bindings,ctx,verb,args);
   return (verb==='pause'?await running(db,id,args,delegated):await currentVersion(db,id)).version;
  }),
  classify:(args:Args,ctx:ToolContext,completed?:readonly ClassAndFacts[])=>native(async()=>{
   if(completed){
    const {db,id,delegated}=await admit(bindings,ctx,verb,args);
    if(verb==='preview'){
     const v=await currentVersion(db,id),saved=JSON.parse(v.preview_json??'{}');
     if(v.version!==delegated.version||!sameGrant(saved.review?.grant??saved.delegation,delegated.grant))
      throw new WorkflowError(409,'Start a new preview with current authority.');
    }
   }else await inspect(verb,args,ctx,'classify');
   return verb==='preview'?standard():live();
  }),
  summary:(args:Args,ctx:ToolContext)=>native(()=>inspect(verb,args,ctx,'summary'))
 });
 return [
  defineTool({name:'orbit.workflows.drafts',title:'Find internal workflow drafts',
   description:'For the owner with records:read. List IDs, names and versions of current scheduled contact draft candidates without a running version. Pass next_offset as offset, even on empty pages.',
   scope:'workflows:preview',classes:['standard'],readOnly:true,untrusted:true,outputSchema,clauses:['AUTO-003'],
   inputSchema:objectSchema({offset:{type:'integer',minimum:0,maximum:2147483647}},[]),
   classify:(args,ctx)=>native(async()=>{await admit(bindings,ctx,'drafts',args);return standard();}),
   run:(args,ctx)=>native(async()=>{
    const {db}=await admit(bindings,ctx,'drafts',args,true);
    return {result:await eligibleDrafts(db,Number(args.offset??0))};
   })
  }),
  defineTool({...common,...admission('preview'),name:'orbit.workflows.preview',title:'Preview an internal workflow draft',
   description:'For the owner with records:read. Review the current scheduled contact timezone or job title draft. Follow each continuation with a new key. No activation.',
   scope:'workflows:preview',classes:['standard'],inputSchema:objectSchema({...fields,continuation:string},['id','version']),
   run:(args,ctx)=>native(async()=>{
    const {db,id,actor,delegated}=await admit(bindings,ctx,'preview',args,true);
    const result=await reviewVersion(db,actor,id,new Date(ctx.now()).toISOString(),args.continuation as string|undefined,delegated);
    ctx.emit('workflow.previewed','orbit://workflows/'+id);
    return {result};
   })
  }),
  defineTool({...common,name:'orbit.workflows.recheck',title:'Recheck a scheduled contact workflow preview',
   description:'For the owner with records:read. Rerun a completed preview under current policy without changing the draft. Review the returned plan and include recheck_id on activation. If the scan needs paging, start a new workflows.preview. An already activated preview returns only its status.',
   scope:'workflows:preview',classes:['standard'],readOnly:true,inputSchema:objectSchema({...fields,preview_id:string}),
   target:(args,ctx)=>native(async()=>{
    const {db,id,delegated}=await admit(bindings,ctx,'recheck',args);
    const kind=reviewKind(await currentVersion(db,id),args,delegated);
    return {kind,id:await recheckTarget(args,delegated.grant)};
   }),
   classify:(args,ctx)=>native(async()=>{
    const {db,id,delegated}=await admit(bindings,ctx,'recheck',args);
    reviewKind(await currentVersion(db,id),args,delegated);
    return standard();
   }),
   run:(args,ctx)=>native(async()=>{
    const {db,id,actor,delegated}=await admit(bindings,ctx,'recheck',args,true);
    return {result:await recheckVersion(db,actor,id,String(args.preview_id),new Date(ctx.now()).toISOString(),delegated)};
   })
  }),
  defineTool({...common,...admission('activate'),name:'orbit.workflows.activate',title:'Activate a reviewed scheduled contact workflow',
   description:'For the owner with records:read and records:write. Activate exactly the current draft after a complete preview by this grant. Include recheck_id if reviewed again under new policy. Live policy applies. Keep activation_id for pause.',
   scope:'workflows:activate',classes:['live'],inputSchema:objectSchema({...fields,preview_id:string,recheck_id:string},['id','version','preview_id']),
   run:(args,ctx)=>native(async()=>{
    const {db,id,actor,delegated}=await admit(bindings,ctx,'activate',args,true);
    const result=await activateVersion(db,actor,id,String(args.preview_id),new Date(ctx.now()).toISOString(),delegated);
    ctx.emit('workflow.activated','orbit://workflows/'+id);
    return {result:{...result,id,version:delegated.version,activation_id:delegated.operationId},did:`Activated version ${delegated.version} of the workflow.`};
   })
  }),
  defineTool({...common,...admission('pause'),name:'orbit.workflows.pause',title:'Pause a delegated workflow',
   description:'Stop only this grant’s exact running activation. Requires the version and activation_id from workflows.activate. Live policy applies.',
   scope:'workflows:pause',classes:['live'],inputSchema:objectSchema({...fields,activation_id:string}),
   run:(args,ctx)=>native(async()=>{
    const {db,id,actor,delegated}=await admit(bindings,ctx,'pause',args,true);
    const result=await pauseWorkflow(db,actor,id,new Date(ctx.now()).toISOString(),{version:delegated.version,
     operationId:String(args.activation_id),principal:delegated.grant.principal});
    ctx.emit('workflow.paused','orbit://workflows/'+id);
    return {result,did:'Paused the workflow.'};
   })
  })
 ];
}
