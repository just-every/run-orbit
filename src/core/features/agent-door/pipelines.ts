import {defineTool} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {PipelinesRepository} from '../pipelines/repository';
import {AgentAccess} from './native-access';
import {objectSchema,outputSchema,standard} from './records';

export function pipelineTools(bindings:PlatformBindings) {
  return [defineTool({
    name:'orbit.pipelines.list',
    title:'List pipelines and deal stages',
    description:'List the default and other pipelines in the native sales workspace, with ordered stage IDs and required deal fields. Use a stage ID to create a deal or move it within its current pipeline.',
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
      return {result:{pipelines:pipelines.map(pipeline=>({
        id:pipeline.id,
        name:pipeline.name,
        is_default:pipeline.is_default===1,
        stages:stages.filter(stage=>stage.pipeline_id===pipeline.id).map(({id,name,position,required_fields})=>({
          id,name,position,required_fields,
        })),
      }))}};
    },
  })];
}
