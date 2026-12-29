import {readWithoutErased} from '../imports/erased-rows';
import {intakePrivacy} from '../records/intake-privacy';
import {z} from 'zod';
import {defineTool,ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {logUnexpected} from '../../platform/unexpected-error';
import {importInput} from '../imports/contracts';
import {importFailureWords} from '../imports/failure-words';
import {importOwners} from '../imports/owners';
import {planTotals} from '../imports/plan-totals';
import {ImportRepository,summary} from '../imports/repository';
import {PipelinesRepository} from '../pipelines/repository';
import {RecordError} from '../records/shared';
import {refused} from './answers';
import {fullSeller} from './evidence';
import {objectSchema,outputSchema,standard} from './records';

const id={type:'string',pattern:'^[0-9A-HJKMNP-TV-Z]{26}$'} as const;
const offset={type:'integer',minimum:0,description:'Start of the next part of a long review: next_offset of the part before.'} as const;
const vendors:Record<string,string>={hubspot:'HubSpot',pipedrive:'Pipedrive',csv:'a file'};
const from=(namespace:string)=>{const [,vendor,...account]=namespace.split(':');return `${vendors[vendor!]??vendor}, account ${account.join(':')}`;};
/** One saved answer of the door is one database value, so a long review comes in parts of this many characters. */
const partSize=600_000;

/** The door's schemas know no rule for the names of a map. The import checks those itself. */
const planInput={...z.toJSONSchema(importInput,{io:'input',override:({jsonSchema})=>{delete jsonSchema.propertyNames;}}),type:'object' as const};

type Review={rows?:unknown[];diagnostics?:unknown[];undo?:{dispositions:unknown[]}|null};
/** The review as the import screens read it. Only its long lists are cut: what an undo did, then diagnostics, then rows.
 * The answer of an undo has the first list alone, so its next_offset goes on in orbit.imports.read. */
function part<T extends Review>(review:T,start=0){
  let position=0,size=0,next:number|null=null;
  const cut=<I>(list:I[])=>list.filter(item=>{
    const at=position++;
    if(at<start||next!==null)return false;
    size+=JSON.stringify(item).length;
    if(at>start&&size>partSize){next=at;return false;}
    return true;
  });
  const {rows,diagnostics,undo}=review;
  return {...review,...undo?{undo:{...undo,dispositions:cut(undo.dispositions)}}:{},...diagnostics?{diagnostics:cut(diagnostics)}:{},...rows?{rows:cut(rows)}:{},next_offset:next as number|null};
}

export function importTools(bindings:PlatformBindings) {
  const {DB:db}=bindings;
  async function repository(ctx:ToolContext) {
    await fullSeller(bindings,ctx);
    return new ImportRepository(db,{operatorId:ctx.person.id,agent:{id:ctx.agent.id,...ctx.consent===undefined?{}:{consent:ctx.consent}}});
  }
  /** An import that stops says what a person can do about it, in the words of the import screens. */
  async function step<T>(work:()=>Promise<T>) {
    try {return await work();}
    catch(error) {
      if(error instanceof ToolRefusal)throw error;
      if(error instanceof RecordError&&error.status===403)throw new ToolRefusal('import_authority_ended','This import was started for somebody who is no longer a full user here, or its agent was stopped or paused.',{next:'The owner can check the agent and the person on the Agents page.'});
      if(error instanceof RecordError)throw error.status===404?refused('resource_unavailable'):new ToolRefusal('import_stopped',error.message,{next:'Leave the review paused. Check existing evidence with orbit.imports.read. Do not retry.'});
      logUnexpected('imports',error);
      throw new ToolRefusal('import_stopped',importFailureWords(error as Error),{next:'Leave the review paused. Check existing evidence with orbit.imports.read. Do not retry.'});
    }
  }
  /** What a person decides on: the source, how many records of each kind come in or stay out, what the deals are worth and how many people may not be emailed. */
  async function planned(repo:ImportRepository,reviewId:string) {
    const review=await repo.review(reviewId);
    if(review.plan_json==='null')throw new RecordError(409,'Source review or connection authority was withdrawn. Leave the move paused. Do not start a new import.');
    const counts=new Map<string,number>();
    const plan=JSON.parse(review.plan_json),{rows}=summary(plan),{erasedRows,heldPeople,dealTotals}=planTotals(plan);
    const currency=await db.prepare("SELECT currency FROM workspace_settings WHERE id='workspace'").first<string>('currency');
    const worth=Object.entries(dealTotals).map(([outcome,{deals,valueCents}])=>`${outcome} deals: ${deals}, worth ${(valueCents/100).toFixed(2)} ${currency}`).sort();
    for(const {kind,status} of rows){const key=`${kind}: ${{ready:'new',linked:'already in Orbit',rejected:'stays out'}[status as 'ready']}`;counts.set(key,(counts.get(key)??0)+1);}
    return {from:from(review.namespace),counts:[...[...counts].map(([key,count])=>`${key}, ${count}`).sort(),...worth,...(erasedRows?[`Rows left out because of erasure: ${erasedRows}`]:[]),...(heldPeople?[`New people who may not be emailed: ${heldPeople}`]:[])]};
  }
  const read=(ctx:ToolContext)=>fullSeller(bindings,ctx).then(standard);
  return [defineTool({
    name:'orbit.imports.setup',title:'Import mapping settings',
    description:'Read workspace currency, time zone, sellers and pipeline stages for import mapping. Connected pulls belong to the owner.',
    scope:'imports:read',readOnly:true,classes:['standard'],clauses:['RECORD-008'],untrusted:true,inputSchema:objectSchema({}),outputSchema,classify:(_args,ctx)=>read(ctx),
    run:async(_args,ctx)=>{
      await (await repository(ctx)).authorized();
      const {pipelines,stages}=await new PipelinesRepository(db).read(),names=new Map(pipelines.map(pipeline=>[pipeline.id,pipeline.name]));
      return {result:{workspace:await db.prepare("SELECT currency,timezone FROM workspace_settings WHERE id='workspace'").first(),sellers:await importOwners(db),
        stages:stages.map(({id,name,pipeline_id})=>({id,name,pipeline_id,pipeline_name:names.get(pipeline_id)}))}};
    },
  }),defineTool({
    name:'orbit.imports.plan',title:'Import plan and saved review',
    description:'Save a dry run for mapped CSV files. Before preview, exclude erased people at source, including earlier addresses, new IDs and linked rows. Preserve stops. Check all pages with orbit.imports.read.',
    scope:'imports:write',readOnly:false,imports:true,classes:['standard'],clauses:['RECORD-008','MIGRATE-001','MIGRATE-002'],untrusted:true,
    inputSchema:planInput,outputSchema,classify:(_args,ctx)=>read(ctx),
    reads:async(args,ctx)=>{
      await fullSeller(bindings,ctx);
      const {idempotency_key:_,...sent}=args,parsed=importInput.safeParse(sent);
      if(!parsed.success)throw new ToolRefusal('invalid_arguments','Check the source files and mapping before requesting review.');
      const privacy=await intakePrivacy(db);
      const {erased,removedCells}=await step(()=>readWithoutErased(db,parsed.data,[],privacy));
      if(erased.size||removedCells)throw new ToolRefusal('subject_erased',`${erased.size} rows left out after erasure. Remove erased addresses and linked rows at source before requesting approval. Nothing was saved.`);
      return {'Intake records':args};
    },
    summary:args=>({target:{name:`Check ${vendors[args.vendor as string]}, account ${args.account}`},items:['Nothing comes in yet.',
      ...(args.files as {kind:string;name:string}[]).map(file=>`${file.kind}: ${file.name}`)]}),
    run:async(args,ctx)=>{
      const {idempotency_key:_,...sent}=args,parsed=importInput.safeParse(sent),repo=await repository(ctx);
      if(!parsed.success)throw new ToolRefusal('invalid_arguments',`Choose supported CSV files, a source account and explicit column mappings. ${parsed.error.issues[0]!.message}`,{field:parsed.error.issues[0]!.path.join('.')});
      return {result:part(await step(()=>repo.dryRun(parsed.data))),did:'Checked the files. Nothing came in yet.'};
    },
  }),defineTool({
    name:'orbit.imports.read',title:'Read imports and how far they are',
    description:'Without id, see the last 50 imports for the person you work for. With id, see rows, checkpoints and undo results. Pass next_offset as offset until null. Reads can withdraw reviews. During isolated updates check Workflows first.',
    scope:'imports:read',readOnly:true,classes:['standard'],clauses:['RECORD-008'],untrusted:true,inputSchema:objectSchema({id,offset},[]),outputSchema,classify:(_args,ctx)=>read(ctx),
    run:async(args,ctx)=>{
      const repo=await repository(ctx);
      return {result:await step(async()=>args.id===undefined?{imports:await repo.list()}:part(await repo.status(args.id as string),args.offset as number|undefined))};
    },
  }),defineTool({
    name:'orbit.imports.apply',title:'Import application',
    description:'Apply the next part of a screened, approved plan with its id and fingerprint. Check state and checkpoint in orbit.imports.read. Never replay uncertain work or use a withdrawn review.',
    scope:'imports:write',readOnly:false,imports:true,classes:['standard'],clauses:['RECORD-008','MIGRATE-001','MIGRATE-002'],untrusted:true,
    inputSchema:objectSchema({id,fingerprint:{type:'string',pattern:'^[a-f0-9]{64}$'}}),outputSchema,classify:(_args,ctx)=>read(ctx),
    summary:(args,ctx)=>step(async()=>{
      const {from,counts}=await planned(await repository(ctx),args.id as string);
      return {target:{id:args.id as string,name:`Import from ${from}`},items:['Brings in the next part, up to about 100 rows.',...counts]};
    }),
    run:async(args,ctx)=>{
      const repo=await repository(ctx),reviewId=args.id as string;
      return step(async()=>{
        await repo.review(reviewId);
        // The live source is asked again before such an import goes on, with the connection the owner made.
        if(await db.prepare('SELECT 1 FROM crm_import_hubspot_reviews WHERE review_id=?').bind(reviewId).first())throw new ToolRefusal('import_stopped','This import reads from the connected HubSpot account.',{next:'Keep the HubSpot pull paused. Do not resume or retry.'});
        const result=await repo.apply(reviewId,args.fingerprint as string),{state,checkpoint,total}=result.job;
        if(['undoing','rolling_back','undone','rolled_back'].includes(state))throw new ToolRefusal('import_stopped','This import was taken back, so nothing came in.',{next:'Leave the files in place. Do not reload or replay them.'});
        return {result,did:state==='completed'?'The whole import is in Orbit.':`${checkpoint} of ${total} parts of the plan are in Orbit.`};
      });
    },
  }),defineTool({
    name:'orbit.imports.undo',title:'Import undo',
    description:'Undo by review id only after a separate decision. Edited records and dependencies can remain. Check dispositions with orbit.imports.read and verify stops against originals. Never restore an older copy.',
    scope:'imports:write',readOnly:false,classes:['standard','destructive'],clauses:['RECORD-008','MIGRATE-001','MIGRATE-002'],untrusted:true,
    inputSchema:objectSchema({id}),outputSchema,
    // The first step is the decision. The rest carries it out, and a review that brought nothing in destroys nothing.
    classify:async(args,ctx,completed)=>{
      const repo=await repository(ctx);
      if(completed)return standard();
      return step(async()=>{
        const {job_id}=await repo.review(args.id as string);
        const job=job_id===null?null:await db.prepare('SELECT state,checkpoint FROM ik_jobs WHERE id=?').bind(job_id).first<{state:string;checkpoint:number}>();
        if(!job||['undoing','rolling_back','undone','rolled_back'].includes(job.state))return standard();
        return [{class:'destructive' as const,facts:{measure:job.checkpoint}}];
      });
    },
    summary:(args,ctx)=>step(async()=>{
      const row=await (await repository(ctx)).review(args.id as string);
      return {target:{id:args.id as string,name:`Take back the import from ${from(row.namespace)}`},items:['Records it brought in leave Orbit. What somebody changed since stays.','Every stop it brought stays: whoever unsubscribed, asked for no email, bounced or was on a list is still Do not contact. Only a hold because the file gave no permission ends, for people who leave with the import.']};
    }),
    run:async(args,ctx)=>{
      const repo=await repository(ctx);
      return step(async()=>{
        const result=await repo.undo(args.id as string),state=result.job?.state;
        return {result:part(result),did:state===undefined?'The review is deleted. Nothing had come in.':state==='undone'||state==='rolled_back'?'The import is out of Orbit.':'Part of the import is out of Orbit. The rest follows.'};
      });
    },
  })];
}
