import {ToolRefusal,type ToolDefinition} from '../../../base/modules/agent-door/index.ts';
import {isOrbitCode,refused,reread} from './answers';
import {AccessError} from '../access/errors';
import {RecordError} from '../records/shared';
import {MissingStageFields} from '../pipelines/stage-policy';
import {DelegationError} from '../delegation/protocol';
import {DraftRevisionConflict} from '../drafts/service';
import {WorkbenchError} from '../workbench/repository';

/** Native refusal semantics survive the shared transport; restricted and absent
 * records have the same public shape. Unknown failures remain failures. */
const changed=(conflict:boolean)=>conflict?{next:reread}:{};
function refusal(error:unknown):never {
  // The native message names custom fields. Keep discovery behind its own read grant.
  if(error instanceof MissingStageFields)throw new ToolRefusal('invalid_arguments','Missing required deal fields.',{
    reason:'missing_stage_fields',
    next:'Use orbit.pipelines.list with records:read to check required_fields for the destination stage. Supply the required values with a new idempotency_key.'
  });
  // Restricted and absent records answer alike; other native refusals keep Orbit's own words for the record.
  if(error instanceof AccessError)throw error.code==='permission'?refused('resource_unavailable'):new ToolRefusal(error.code==='conflict'?'revision_conflict':error.code==='validation'?'invalid_arguments':'native_unavailable',error.message,changed(error.code==='conflict'));
  if(error instanceof RecordError)throw [403,404].includes(error.status)?refused('resource_unavailable'):new ToolRefusal(error.status===409?'revision_conflict':'invalid_arguments',error.message,changed(error.status===409));
  if(error instanceof DelegationError){
    const code=({NOT_FOUND:'resource_unavailable',SCOPE_DENIED:'resource_unavailable',DELEGATION_INVALID:'unauthenticated',REVISION_CONFLICT:'revision_conflict',AUDIENCE_CHANGED:'audience_changed',OPERATION_CONFLICT:'idempotency_conflict',INVALID_REQUEST:'invalid_arguments'} as Record<string,string>)[error.code]??error.code.toLowerCase();
    if(code==='revision_conflict')throw new ToolRefusal(code,'The record changed before this call. Nothing ran.',changed(true));
    if(isOrbitCode(code))throw refused(code);
  }
  // A draft the record's own rules refuse (a contact not on the deal, one that must not be contacted) says why, so the caller can correct it.
  if(error instanceof WorkbenchError)throw error.status===400||error.status===409?new ToolRefusal('invalid_arguments',error.message,{reason:error.message}):refused('resource_unavailable');
  if(error instanceof DraftRevisionConflict)throw new ToolRefusal('revision_conflict','The draft changed before this call. Nothing ran.',changed(true));
  throw error;
}
export function nativeTool(tool:ToolDefinition):ToolDefinition {
  const wrap = <A extends unknown[],R>(fn:(...args:A)=>R|Promise<R>) => async(...args:A):Promise<R>=>{try{return await fn(...args);}catch(error){return refusal(error);}};
  return {...tool,classify:wrap(tool.classify),run:wrap(tool.run),...(tool.revision?{revision:wrap(tool.revision)}:{}),...(tool.reads?{reads:wrap(tool.reads)}:{}),...(tool.summary?{summary:wrap(tool.summary)}:{}),...(typeof tool.authority==='function'?{authority:wrap(tool.authority)}:{}),...(tool.target?{target:wrap(tool.target)}:{})};
}
