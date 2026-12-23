import {defineTool,ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {pipelineInput,requiredDealFields} from '../pipelines/contracts';
import {PipelinesRepository} from '../pipelines/repository';
import {AgentAccess,agentDatabase} from './native-access';
import {objectSchema,outputSchema,standard,string} from './records';
import {workspaceCurrency} from './deal-context';

const stageSchema=objectSchema({
  id:string,
  name:{type:'string',minLength:1,maxLength:100},
  probability:{type:'number',minimum:0,maximum:100},
  required_fields:{type:'array',maxItems:100,items:{type:'string',maxLength:107}},
  stale_interval_days:{type:['integer','null'],minimum:1,maximum:365},
},['name','probability']);

interface StageArgument {id?:string;name:string;probability:number;required_fields?:string[];stale_interval_days?:number|null}

export function pipelineTools(bindings:PlatformBindings) {
  /** The exact change, checked against the current stages before policy decides. */
  async function plan(args:Record<string,unknown>,ctx:ToolContext) {
    const access=new AgentAccess(bindings,ctx),actor=await access.fullOperator();
    const parsed=pipelineInput.safeParse({name:args.name,...(args.revision===undefined?{}:{revision:args.revision}),
      stages:(args.stages as StageArgument[]).map(({required_fields,stale_interval_days,...stage})=>({...stage,
        requiredFields:required_fields??[],staleIntervalDays:stale_interval_days??null}))});
    if(!parsed.success) {
      const issue=parsed.error.issues[0]!,field=issue.path.join('.').replace('requiredFields','required_fields').replace('staleIntervalDays','stale_interval_days');
      throw new ToolRefusal('invalid_arguments',`${field}: ${issue.message}`,{field,
        ...(field.includes('required_fields')?{next:`Use ${requiredDealFields.join(', ')} or custom:<field name>, then resend with a new idempotency_key.`}:{})});
    }
    const input=parsed.data;
    const {pipelines,stages}=await new PipelinesRepository(bindings.DB).read();
    const same=pipelines.find(item=>item.id!==args.id&&item.name.toLowerCase()===input.name.toLowerCase());
    if(same)throw new ToolRefusal('invalid_arguments',`A pipeline named ${same.name} already exists. Nothing changed.`,{field:'name',reason:'name_in_use',
      next:`Choose another name, or change that pipeline by sending its id ${same.id} and its revision from orbit.pipelines.list.`});
    if(args.id===undefined) {
      if(input.revision!==undefined||input.stages.some(stage=>stage.id))throw new ToolRefusal('invalid_arguments','A new pipeline takes no revision and no stage ids.',{
        field:'id',next:'To change a pipeline, add its id from orbit.pipelines.list. To create one, leave out revision and every stage id.'});
      return {access,actor,input,removed:[]};
    }
    const current=pipelines.find(item=>item.id===args.id);
    if(!current)throw new ToolRefusal('resource_unavailable','No pipeline has this id. Nothing changed.',{next:'Take the id from orbit.pipelines.list, or leave id out to create a pipeline.'});
    if(input.revision===undefined)throw new ToolRefusal('invalid_arguments','Changing a pipeline replaces its stage list, so it needs the revision you read.',{
      field:'revision',reason:'missing',next:'Read orbit.pipelines.list, then resend with that revision and every stage to keep, each with its id.'});
    if(input.revision!==current.revision)throw new ToolRefusal('revision_conflict','The pipeline changed after you read it. Nothing changed.',{
      current_revision:current.revision,next:'Read orbit.pipelines.list again, then resend with its revision and a new idempotency_key.'});
    const removed=stages.filter(stage=>stage.pipeline_id===current.id&&!input.stages.some(item=>item.id===stage.id));
    for(const stage of removed) {
      const deals=await bindings.DB.prepare('SELECT count(*) AS count FROM opportunities WHERE stage_id=?').bind(stage.id).first<number>('count');
      if(deals)throw new ToolRefusal('invalid_arguments',`The stage ${stage.name} still holds ${deals} deal${deals===1?'':'s'}, so it cannot be removed. Nothing changed.`,{
        field:'stages',reason:'occupied_stage',next:`Keep the stage by sending its id ${stage.id}, or move its deals with orbit.records.update first.`});
    }
    return {access,actor,input,removed};
  }
  return [defineTool({
    name:'orbit.pipelines.list',
    title:'List pipelines and deal stages',
    description:'List the default and other pipelines in the native sales workspace, with their revision, ordered stage IDs, win probability, stale interval, required deal fields and the currency deal values are in. Use a stage ID to create a deal or move it within its current pipeline. Change stages with orbit.pipelines.save.',
    scope:'records:read',
    readOnly:true,
    inputSchema:objectSchema({}),
    outputSchema,
    classes:['standard'],
    clauses:['OPP-009'],
    untrusted:true,
    classify:async(_args,ctx)=>{
      await new AgentAccess(bindings,ctx).fullOperator();
      return standard();
    },
    run:async(_args,ctx)=>{
      await new AgentAccess(bindings,ctx).fullOperator();
      const {pipelines,stages}=await new PipelinesRepository(bindings.DB).read();
      return {result:{currency:await workspaceCurrency(bindings.DB),pipelines:pipelines.map(pipeline=>({
        id:pipeline.id,
        name:pipeline.name,
        revision:pipeline.revision,
        is_default:pipeline.is_default===1,
        stages:stages.filter(stage=>stage.pipeline_id===pipeline.id).map(({id,name,position,probability,required_fields,stale_interval_days})=>({
          id,name,position,probability,required_fields,stale_interval_days,
        })),
      }))}};
    },
  }),defineTool({
    name:'orbit.pipelines.save',
    title:'Create a pipeline or change its stages',
    description:'Without id, create a pipeline. With id and the revision from orbit.pipelines.list, replace that pipeline’s name and whole ordered stage list: send every stage to keep with its id, and new stages without one. required_fields and stale_interval_days return to none when left out. Leaving out a stage deletes it, which cannot be undone and is refused while any deal is in it. probability is the win chance from 0 to 100 used in forecasts. Won and lost are not stages: use orbit.opp.lifecycle.',
    scope:'pipelines:write',
    readOnly:false,
    inputSchema:objectSchema({id:string,revision:{type:'integer',minimum:1},name:{type:'string',minLength:1,maxLength:100},
      stages:{type:'array',minItems:1,maxItems:100,items:stageSchema}},['name','stages']),
    outputSchema,
    classes:['standard','destructive'],
    clauses:['OPP-009','SURFACE-002','SURFACE-007'],
    target:args=>args.id===undefined?null:{kind:'pipeline',id:String(args.id)},
    classify:async(args,ctx,completed)=>{
      if(completed){await new AgentAccess(bindings,ctx).fullOperator();return [...completed];}
      const {removed}=await plan(args,ctx);
      return removed.length?[...standard(),{class:'destructive',facts:{measure:removed.length}}]:standard();
    },
    summary:async(args,ctx)=>{
      const {input,removed}=await plan(args,ctx);
      return {target:{...(args.id===undefined?{}:{id:String(args.id)}),name:input.name},items:[
        ...input.stages.map((stage,index)=>`Stage ${index+1}: ${stage.name}, ${stage.probability}%${stage.id?'':', new'}, required fields: ${stage.requiredFields.join(', ')||'none'}, stale after: ${stage.staleIntervalDays===null?'workspace setting':`${stage.staleIntervalDays} days`}`),
        ...removed.map(stage=>`Delete stage: ${stage.name}`),
      ]};
    },
    run:async(args,ctx)=>{
      const {access,actor,input}=await plan(args,ctx),repository=new PipelinesRepository(agentDatabase(bindings.DB,access,actor,ctx));
      const {id}=args.id===undefined?await repository.create(input,ctx.person.id):await repository.update(String(args.id),input,ctx.person.id);
      const {pipelines,stages}=await new PipelinesRepository(bindings.DB).read(),saved=pipelines.find(item=>item.id===id)!;
      const own=stages.filter(stage=>stage.pipeline_id===id).map(stage=>({id:stage.id,name:stage.name,probability:stage.probability}));
      return {result:{id,name:saved.name,revision:saved.revision,stages:own},did:`${args.id===undefined?'Created':'Saved'} the pipeline with ${own.length} stage${own.length===1?'':'s'}.`};
    },
  })];
}
